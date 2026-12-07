import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { appSession, appUser } from "@/db/schema";
import { fail } from "@/lib/envelope";

const COOKIE_NAME = "cg_session";

export type AuthenticatedUser = {
  userId: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
};

export async function getAuthenticatedUser(
  req: NextRequest,
): Promise<AuthenticatedUser | null> {
  const rawToken = req.cookies.get(COOKIE_NAME)?.value;

  if (!rawToken) return null;

  const tokenHash = createHash("sha256")
    .update(rawToken)
    .digest("hex");

  const [user] = await db
    .select({
      userId: appUser.userId,
      name: appUser.name,
      email: appUser.email,
      role: appUser.role,
      active: appUser.active,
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

  return user ?? null;
}

export function unauthorizedResponse() {
  const response = fail("UNAUTHORIZED", "Authentication required.");

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });

  return response;
}

export function forbiddenResponse() {
  return fail(
    "FORBIDDEN",
    "Administrator permissions are required.",
  );
}
