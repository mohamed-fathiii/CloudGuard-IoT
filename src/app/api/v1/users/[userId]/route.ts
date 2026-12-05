/**
 * ================================================================
 *  /api/v1/users/[userId]
 * ================================================================
 *  GET   — مستخدم واحد
 *  PATCH — تعديل (name / role / active / email)
 *  DELETE — تعطيل (soft delete: active = false)
 *
 *  ⚠️ مفيش حذف فعلي — الـ audit_log محتاج يفضل يشاور على الـ actor.
 */

import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appUser, ROLE_VALUES } from "@/db/schema";
import { ok, fail, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const shape = (r: typeof appUser.$inferSelect) => ({
  id: r.userId,
  name: r.name,
  email: r.email,
  role: r.role,
  active: r.active,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

type Ctx = { params: Promise<{ userId: string }> };

export const GET = withErrorHandling(async (_req: NextRequest, ctx: Ctx) => {
  const { userId } = await ctx.params;
  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "userId لازم يكون UUID صالح");
  }

  const [row] = await db.select().from(appUser).where(eq(appUser.userId, userId)).limit(1);
  if (!row) return fail("NOT_FOUND", "المستخدم غير موجود.");

  return ok(shape(row), "بيانات المستخدم.");
});

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  email: z.string().email("إيميل غير صالح").max(150).optional(),
  role: z.enum(ROLE_VALUES).optional(),
  active: z.boolean().optional(),
  actor: z.string().max(150).optional(),
});

export const PATCH = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const { userId } = await ctx.params;
  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "userId لازم يكون UUID صالح");
  }

  const body = await req.json().catch(() => null);
  if (!body) return fail("VALIDATION_ERROR", "JSON غير صالح في الـ body");

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { name, email, role, active, actor } = parsed.data;
  if ([name, email, role, active].every((v) => v === undefined)) {
    return fail("VALIDATION_ERROR", "مفيش أي حقل للتحديث (name / email / role / active).");
  }

  try {
    const [row] = await db
      .update(appUser)
      .set({
        ...(name !== undefined ? { name } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(role !== undefined ? { role } : {}),
        ...(active !== undefined ? { active } : {}),
        updatedAt: new Date(),
      })
      .where(eq(appUser.userId, userId))
      .returning();

    if (!row) return fail("NOT_FOUND", "المستخدم غير موجود.");

    await audit({
      actorType: "USER",
      actorId: actor ?? row.email,
      action: "UPDATE_USER",
      entityType: "OTHER",
      entityId: row.userId,
      details: { name: row.name, role: row.role, active: row.active },
    });

    return ok(shape(row), "تم تحديث المستخدم.");
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "23505") {
      return fail("CONFLICT", "الإيميل مستخدم بالفعل.", [{ field: "email", message: "duplicate" }], 409);
    }
    throw e;
  }
});

export const DELETE = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const { userId } = await ctx.params;
  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "userId لازم يكون UUID صالح");
  }

  const actor = new URL(req.url).searchParams.get("actor") ?? "api";

  const [row] = await db
    .update(appUser)
    .set({ active: false, updatedAt: new Date() })
    .where(eq(appUser.userId, userId))
    .returning();

  if (!row) return fail("NOT_FOUND", "المستخدم غير موجود.");

  await audit({
    actorType: "USER",
    actorId: actor,
    action: "DEACTIVATE_USER",
    entityType: "OTHER",
    entityId: row.userId,
    details: { email: row.email },
  });

  return ok(shape(row), "تم تعطيل المستخدم (soft delete).");
});
