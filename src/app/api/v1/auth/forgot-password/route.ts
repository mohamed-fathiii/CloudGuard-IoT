import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { appUser, appPasswordReset } from "@/db/schema";
import { sendPasswordResetEmail } from "@/lib/email";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const RESET_DURATION_MS = 30 * 60 * 1000;
const REQUEST_COOLDOWN_MS = 60 * 1000;
const GENERIC_MESSAGE =
  "If an account exists for that email, a password reset link will be sent.";

const requestSchema = z.object({
  email: z.string().trim().email().max(150).transform((value) => value.toLowerCase()),
});

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function response() {
  return NextResponse.json(
    { success: true, message: GENERIC_MESSAGE, data: null },
    { status: 200 },
  );
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Please enter a valid email address.",
        error: { code: "VALIDATION_ERROR", details: [] },
      },
      { status: 422 },
    );
  }

  const { email } = parsed.data;
  const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  try {
    const [user] = await db
      .select({
        userId: appUser.userId,
        email: appUser.email,
        active: appUser.active,
        passwordHash: appUser.passwordHash,
      })
      .from(appUser)
      .where(eq(appUser.email, email))
      .limit(1);

    if (!user || !user.active || !user.passwordHash) {
      return response();
    }

    const [recentRequest] = await db
      .select({ resetId: appPasswordReset.resetId })
      .from(appPasswordReset)
      .where(
        and(
          eq(appPasswordReset.userId, user.userId),
          eq(appPasswordReset.purpose, "PASSWORD_RESET"),
          gt(
            appPasswordReset.createdAt,
            new Date(Date.now() - REQUEST_COOLDOWN_MS),
          ),
        ),
      )
      .orderBy(desc(appPasswordReset.createdAt))
      .limit(1);

    if (recentRequest) {
      return response();
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_DURATION_MS);

    await db.transaction(async (tx) => {
      await tx
        .delete(appPasswordReset)
        .where(
          and(
            eq(appPasswordReset.userId, user.userId),
            eq(appPasswordReset.purpose, "PASSWORD_RESET"),
          ),
        );

      await tx.insert(appPasswordReset).values({
        userId: user.userId,
        tokenHash,
        purpose: "PASSWORD_RESET",
        expiresAt,
      });
    });

    const baseUrl = process.env.APP_BASE_URL || "https://cloudguard.coreitgroup.org";
    const resetUrl = new URL("/reset-password", baseUrl);
    resetUrl.searchParams.set("token", rawToken);

    try {
      await sendPasswordResetEmail(user.email, resetUrl.toString());
    } catch (mailError) {
      await db
        .delete(appPasswordReset)
        .where(eq(appPasswordReset.tokenHash, tokenHash));

      console.error("[auth/forgot-password] Email delivery failed:", mailError);

      return NextResponse.json(
        {
          success: false,
          message: "Unable to send the password reset email right now. Please try again later.",
          error: { code: "EMAIL_DELIVERY_FAILED", details: [] },
        },
        { status: 503 },
      );
    }

    await audit({
      actorType: "USER",
      actorId: user.userId,
      action: "PASSWORD_RESET_REQUESTED",
      entityType: "OTHER",
      ipAddress,
      details: { result: "EMAIL_SENT" },
    });

    return response();
  } catch (error) {
    console.error("[auth/forgot-password] Request failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to process the password reset request.",
        error: { code: "INTERNAL_ERROR", details: [] },
      },
      { status: 500 },
    );
  }
}
