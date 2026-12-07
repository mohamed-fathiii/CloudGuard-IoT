import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { db } from "@/db";
import { appUser, appSession } from "@/db/schema";
import { ok, fail, validationFail } from "@/lib/envelope";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = "cg_session";

const loginSchema = z.object({
  email: z.string().email("Invalid email address.").toLowerCase().trim(),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);

  if (!parsed.success) {
    return validationFail(parsed.error.flatten());
  }

  const { email, password } = parsed.data;

  try {
    const [user] = await db
      .select()
      .from(appUser)
      .where(eq(appUser.email, email))
      .limit(1);

    if (!user || !user.active || !user.passwordHash) {
      await audit({
        actorType: "USER",
        actorId: email,
        action: "LOGIN_FAILED",
        entityType: "OTHER",
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
        details: { reason: "INVALID_CREDENTIALS" },
      });

      return fail("UNAUTHORIZED", "Invalid email or password.");
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      await audit({
        actorType: "USER",
        actorId: email,
        action: "LOGIN_FAILED",
        entityType: "OTHER",
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
        details: { reason: "INVALID_CREDENTIALS" },
      });

      return fail("UNAUTHORIZED", "Invalid email or password.");
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await db.insert(appSession).values({
      userId: user.userId,
      tokenHash,
      expiresAt,
    });

    await audit({
      actorType: "USER",
      actorId: user.userId,
      action: "LOGIN",
      entityType: "OTHER",
      ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
      details: { role: user.role },
    });

    const response = ok(
      {
        user: {
          id: user.userId,
          name: user.name,
          email: user.email,
          role: user.role,
          active: user.active,
          createdAt: user.createdAt.toISOString(),
        },
        expiresAt: expiresAt.toISOString(),
      },
      "Login successful.",
    );

    response.cookies.set(COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });

    return response;
  } catch (error) {
    console.error("[auth/login] Login failed:", error);

    return fail(
      "DATABASE_UNAVAILABLE",
      "Unable to complete login at this time.",
    );
  }
}
