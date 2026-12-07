import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { appSession } from "@/db/schema";
import { ok, fail } from "@/lib/envelope";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const COOKIE_NAME = "cg_session";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function clearSessionCookie(response: Response) {
  response.headers.append(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${
      process.env.NODE_ENV === "production" ? "; Secure" : ""
    }`,
  );

  return response;
}

export async function POST(req: NextRequest) {
  const rawToken = req.cookies.get(COOKIE_NAME)?.value;

  if (!rawToken) {
    return clearSessionCookie(ok({ loggedOut: true }, "Logged out successfully."));
  }

  try {
    const tokenHash = hashToken(rawToken);

    const [deletedSession] = await db
      .delete(appSession)
      .where(eq(appSession.tokenHash, tokenHash))
      .returning({
        userId: appSession.userId,
      });

    if (deletedSession) {
      await audit({
        actorType: "USER",
        actorId: deletedSession.userId,
        action: "LOGOUT",
        entityType: "OTHER",
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
      });
    }

    return clearSessionCookie(
      ok({ loggedOut: true }, "Logged out successfully."),
    );
  } catch (error) {
    console.error("[auth/logout] Logout failed:", error);

    return clearSessionCookie(
      fail(
        "DATABASE_UNAVAILABLE",
        "Unable to complete logout at this time.",
      ),
    );
  }
}
