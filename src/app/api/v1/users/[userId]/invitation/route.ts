import type { NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { appPasswordReset, appUser } from "@/db/schema";
import { ok, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";
import {
  getAuthenticatedUser,
  unauthorizedResponse,
  forbiddenResponse,
} from "@/lib/auth/authorization";
import { sendUserInvitationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string }> };

export const POST = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const currentUser = await getAuthenticatedUser(req);

  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

  const { userId } = await ctx.params;

  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "Invalid userId.");
  }

  const [user] = await db
    .select({
      userId: appUser.userId,
      name: appUser.name,
      email: appUser.email,
      active: appUser.active,
      passwordHash: appUser.passwordHash,
    })
    .from(appUser)
    .where(eq(appUser.userId, userId))
    .limit(1);

  if (!user) {
    return fail("NOT_FOUND", "User not found.");
  }

  if (!user.active) {
    return fail("FORBIDDEN", "Cannot invite an inactive user.");
  }

  if (user.passwordHash) {
    return fail("CONFLICT", "This user has already set a password.");
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  await db.transaction(async (tx) => {
    await tx
      .delete(appPasswordReset)
      .where(
        and(
          eq(appPasswordReset.userId, user.userId),
          eq(appPasswordReset.purpose, "INVITATION"),
        ),
      );

    await tx.insert(appPasswordReset).values({
      userId: user.userId,
      tokenHash,
      purpose: "INVITATION",
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
  });

  const baseUrl =
    process.env.APP_BASE_URL || "https://cloudguard.coreitgroup.org";

  const setupUrl = new URL("/reset-password", baseUrl);
  setupUrl.searchParams.set("token", rawToken);

  try {
    await sendUserInvitationEmail(
      user.email,
      user.name,
      setupUrl.toString(),
    );
  } catch (error) {
    console.error("[users/invitation] Email delivery failed:", error);

    try {
      await audit({
        actorType: "USER",
        actorId: currentUser.userId,
        action: "RESEND_USER_INVITATION_FAILED",
        entityType: "OTHER",
        entityId: user.userId,
        details: { email: user.email },
      });
    } catch (auditError) {
      console.error("[users/invitation] Failure audit could not be recorded:", auditError);
    }

    return fail(
      "INTERNAL_ERROR",
      "The invitation could not be delivered. The account remains available for another retry.",
      [{ field: "email", message: "invitation_delivery_failed" }],
      503,
    );
  }

  try {
    await audit({
      actorType: "USER",
      actorId: currentUser.userId,
      action: "RESEND_USER_INVITATION",
      entityType: "OTHER",
      entityId: user.userId,
      details: { email: user.email },
    });
  } catch (auditError) {
    console.error("[users/invitation] Success audit could not be recorded:", auditError);
  }

  return ok(
    {
      userId: user.userId,
      email: user.email,
      invitationSent: true,
      expiresInMinutes: 30,
    },
    "Invitation email sent successfully.",
  );
});
