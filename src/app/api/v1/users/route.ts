/**
 * ================================================================
 *  /api/v1/users
 * ================================================================
 *  GET  — قائمة المستخدمين (search + role + active + pagination)
 *  POST — إنشاء مستخدم جديد
 *
 *  User management is restricted to ADMINISTRATOR sessions.
 *  New accounts are created without a password and receive a
 *  single-use, time-limited invitation link to set their password.
 *  Passwords are managed by the M2 session authentication flow.
 */

import type { NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appUser, appPasswordReset, ROLE_VALUES } from "@/db/schema";
import { zPagination } from "@/db/validators";
import { paginated, created, validationFail, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";
import { getAuthenticatedUser, unauthorizedResponse, forbiddenResponse } from "@/lib/auth/authorization";
import { sendUserInvitationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------ GET */

const filtersSchema = zPagination.extend({
  search: z.string().optional(),
  role: z.string().optional(),
  active: z.enum(["true", "false", "ALL"]).optional(),
  sort: z.enum(["name-asc", "name-desc", "created-desc"]).optional(),
});

export const GET = withErrorHandling(async (req: NextRequest) => {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

  const parsed = filtersSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { page, pageSize, search, role, active, sort } = parsed.data;

  const filters: SQL[] = [];
  if (search) {
    const like = `%${search}%`;
    const cond = or(ilike(appUser.name, like), ilike(appUser.email, like));
    if (cond) filters.push(cond);
  }
  if (role && role !== "ALL") filters.push(eq(appUser.role, role));
  if (active && active !== "ALL") filters.push(eq(appUser.active, active === "true"));

  const where = filters.length ? and(...filters) : undefined;

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(appUser)
    .where(where);

  const orderBy =
    sort === "name-asc"
      ? [asc(appUser.name)]
      : sort === "name-desc"
        ? [desc(appUser.name)]
        : [desc(appUser.createdAt)];

  const rows = await db
    .select()
    .from(appUser)
    .where(where)
    .orderBy(...orderBy)
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items = rows.map((r) => ({
    id: r.userId,
    name: r.name,
    email: r.email,
    role: r.role,
    active: r.active,
    invitationPending: r.passwordHash === null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  return paginated(items, total, page, pageSize);
});

/* ----------------------------------------------------------- POST */

const insertSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().trim().email("Invalid email address.").max(150).transform((value) => value.toLowerCase()),
  role: z.enum(ROLE_VALUES),
  active: z.boolean().default(true),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

  const body = await req.json().catch(() => null);
  if (!body) return fail("VALIDATION_ERROR", "JSON غير صالح في الـ body");

  const parsed = insertSchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { name, email, role, active } = parsed.data;

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  try {
    const [row] = await db.transaction(async (tx) => {
      const [createdRow] = await tx
        .insert(appUser)
        .values({ name, email, role, active, passwordHash: null })
        .returning();

      await tx.insert(appPasswordReset).values({
        userId: createdRow.userId,
        tokenHash,
        purpose: "INVITATION",
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      });

      return [createdRow];
    });

    const baseUrl = process.env.APP_BASE_URL || "https://cloudguard.coreitgroup.org";
    const setupUrl = new URL("/reset-password", baseUrl);
    setupUrl.searchParams.set("token", rawToken);

    try {
      await sendUserInvitationEmail(row.email, row.name, setupUrl.toString());
    } catch (mailError) {
      console.error("[users/create] Invitation email delivery failed:", mailError);

      try {
        await audit({
          actorType: "USER",
          actorId: currentUser.userId,
          action: "CREATE_USER_INVITATION_FAILED",
          entityType: "OTHER",
          entityId: row.userId,
          details: { email: row.email, role: row.role },
        });
      } catch (auditError) {
        console.error("[users/create] Failure audit could not be recorded:", auditError);
      }

      return fail(
        "INTERNAL_ERROR",
        "The account was created, but the invitation email could not be sent. An administrator must resend the invitation.",
        [{ field: "email", message: "invitation_delivery_failed" }],
        503,
      );
    }

    try {
      await audit({
        actorType: "USER",
        actorId: currentUser.userId,
        action: "CREATE_USER",
        entityType: "OTHER",
        entityId: row.userId,
        details: { name: row.name, email: row.email, role: row.role, invitation: "sent" },
      });
    } catch (auditError) {
      console.error("[users/create] Success audit could not be recorded:", auditError);
    }

    return created(
      {
        id: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
        active: row.active,
        invitationSent: true,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      "User created and invitation email sent.",
    );
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "23505") {
      return fail("CONFLICT", "This email address is already in use.", [{ field: "email", message: "duplicate" }], 409);
    }
    throw e;
  }
});
