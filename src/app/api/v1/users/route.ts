/**
 * ================================================================
 *  /api/v1/users
 * ================================================================
 *  GET  — قائمة المستخدمين (search + role + active + pagination)
 *  POST — إنشاء مستخدم جديد
 *
 *  ⚠️ الجدول `app_user` إضافة M2 خارج نطاق الـ ERD الرسمي —
 *     الواجهة بتحتاج صفحة /users. مفيش FK من الجداول الثمانية عليه.
 *
 *  ملاحظة أمنية: مفيش password هنا. الـ auth الحقيقي مسؤولية M1
 *  (Auth.js). الجدول ده للعرض والإدارة بس.
 */

import type { NextRequest } from "next/server";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appUser, ROLE_VALUES } from "@/db/schema";
import { zPagination } from "@/db/validators";
import { paginated, created, validationFail, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------ GET */

const filtersSchema = zPagination.extend({
  search: z.string().optional(),
  role: z.string().optional(),
  active: z.enum(["true", "false", "ALL"]).optional(),
  sort: z.enum(["name-asc", "name-desc", "created-desc"]).optional(),
});

export const GET = withErrorHandling(async (req: NextRequest) => {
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
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  return paginated(items, total, page, pageSize);
});

/* ----------------------------------------------------------- POST */

const insertSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email("إيميل غير صالح").max(150),
  role: z.enum(ROLE_VALUES),
  active: z.boolean().default(true),
  actor: z.string().max(150).optional(),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const body = await req.json().catch(() => null);
  if (!body) return fail("VALIDATION_ERROR", "JSON غير صالح في الـ body");

  const parsed = insertSchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { name, email, role, active, actor } = parsed.data;

  try {
    const [row] = await db
      .insert(appUser)
      .values({ name, email, role, active })
      .returning();

    await audit({
      actorType: "USER",
      actorId: actor ?? email,
      action: "CREATE_USER",
      entityType: "OTHER",
      entityId: row.userId,
      details: { name: row.name, email: row.email, role: row.role },
    });

    return created(
      {
        id: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
        active: row.active,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      "تم إنشاء المستخدم.",
    );
  } catch (e) {
    /* 23505 = unique_violation */
    if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "23505") {
      return fail("CONFLICT", "الإيميل مستخدم بالفعل.", [{ field: "email", message: "duplicate" }], 409);
    }
    throw e;
  }
});
