import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { appSession, appUser } from "@/db/schema";
import { ok, fail } from "@/lib/envelope";

export const dynamic = "force-dynamic";

const COOKIE_NAME = "cg_session";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function unauthorizedResponse() {
  const response = fail(
    "UNAUTHORIZED",
    "Authentication required.",
  );

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });

  return response;
}

export async function GET(req: NextRequest) {
  const rawToken = req.cookies.get(COOKIE_NAME)?.value;

  if (!rawToken) {
    return unauthorizedResponse();
  }

  try {
    const tokenHash = hashToken(rawToken);

    const [session] = await db
      .select({
        userId: appUser.userId,
        name: appUser.name,
        email: appUser.email,
        role: appUser.role,
        active: appUser.active,
        createdAt: appUser.createdAt,
        expiresAt: appSession.expiresAt,
      })
      .from(appSession)
      .innerJoin(appUser, eq(appSession.userId, appUser.userId))
      .where(
        and(
          eq(appSession.tokenHash, tokenHash),
          gt(appSession.expiresAt, new Date()),
          eq(appUser.active, true),
        ),
      )
      .limit(1);

    if (!session) {
      return unauthorizedResponse();
    }

    return ok(
      {
        user: {
          id: session.userId,
          name: session.name,
          email: session.email,
          role: session.role,
          active: session.active,
          createdAt: session.createdAt.toISOString(),
        },
        expiresAt: session.expiresAt.toISOString(),
      },
      "Session is valid.",
    );
  } catch (error) {
    console.error("[auth/session] Session verification failed:", error);

    return fail(
      "DATABASE_UNAVAILABLE",
      "Unable to verify session at this time.",
    );
  }
}
