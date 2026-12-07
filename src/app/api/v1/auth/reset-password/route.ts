import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { db } from "@/db";
import { appPasswordReset, appSession, appUser } from "@/db/schema";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const resetSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i, "Invalid reset token."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long.")
    .regex(/[A-Z]/, "Password must contain an uppercase letter.")
    .regex(/[0-9]/, "Password must contain a number."),
});

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = resetSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Please provide a valid reset token and password.",
        error: { code: "VALIDATION_ERROR", details: [] },
      },
      { status: 422 },
    );
  }

  const tokenHash = hashToken(parsed.data.token);
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);

  try {
    const userId = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(appPasswordReset)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(appPasswordReset.tokenHash, tokenHash),
            isNull(appPasswordReset.usedAt),
            gt(appPasswordReset.expiresAt, new Date()),
          ),
        )
        .returning({
          userId: appPasswordReset.userId,
          purpose: appPasswordReset.purpose,
        });

      if (!claimed) {
        return null;
      }

      const [user] = await tx
        .select({
          userId: appUser.userId,
          active: appUser.active,
          passwordHash: appUser.passwordHash,
        })
        .from(appUser)
        .where(eq(appUser.userId, claimed.userId))
        .limit(1);

      if (!user || !user.active) {
        throw new Error("RESET_ACCOUNT_UNAVAILABLE");
      }

      if (
        (claimed.purpose === "INVITATION" && user.passwordHash !== null) ||
        (claimed.purpose === "PASSWORD_RESET" && user.passwordHash === null)
      ) {
        throw new Error("RESET_TOKEN_PURPOSE_MISMATCH");
      }

      await tx
        .update(appUser)
        .set({
          passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(appUser.userId, user.userId));

      await tx
        .delete(appSession)
        .where(eq(appSession.userId, user.userId));

      return user.userId;
    });

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          message: "This password reset link is invalid or has expired.",
          error: { code: "INVALID_RESET_TOKEN", details: [] },
        },
        { status: 400 },
      );
    }

    await audit({
      actorType: "USER",
      actorId: userId,
      action: "PASSWORD_RESET_COMPLETED",
      entityType: "OTHER",
      details: { result: "PASSWORD_UPDATED_AND_SESSIONS_REVOKED" },
    });

    return NextResponse.json({
      success: true,
      message: "Password updated successfully.",
      data: null,
    });
  } catch (error) {
    console.error("[auth/reset-password] Request failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to reset the password right now.",
        error: { code: "INTERNAL_ERROR", details: [] },
      },
      { status: 500 },
    );
  }
}
