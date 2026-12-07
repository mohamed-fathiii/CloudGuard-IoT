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
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appUser, ROLE_VALUES } from "@/db/schema";
import { ok, fail, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";
import {
  getAuthenticatedUser,
  unauthorizedResponse,
  forbiddenResponse,
} from "@/lib/auth/authorization";

export const dynamic = "force-dynamic";

const shape = (r: typeof appUser.$inferSelect) => ({
  id: r.userId,
  name: r.name,
  email: r.email,
  role: r.role,
  active: r.active,
  invitationPending: r.passwordHash === null,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

type Ctx = { params: Promise<{ userId: string }> };

export const GET = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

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
  email: z.string().trim().email("Invalid email address.").max(150)
    .transform((value) => value.toLowerCase()).optional(),
  role: z.enum(ROLE_VALUES).optional(),
  active: z.boolean().optional(),
});

export const PATCH = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

  const { userId } = await ctx.params;
  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "userId لازم يكون UUID صالح");
  }

  const body = await req.json().catch(() => null);
  if (!body) return fail("VALIDATION_ERROR", "JSON غير صالح في الـ body");

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { name, email, role, active } = parsed.data;

  if (userId === currentUser.userId && role !== undefined && role !== "ADMINISTRATOR") {
    return fail("FORBIDDEN", "You cannot remove your own administrator role.");
  }
  if (userId === currentUser.userId && active === false) {
    return fail("FORBIDDEN", "You cannot deactivate your own account.");
  }

  if ([name, email, role, active].every((v) => v === undefined)) {
    return fail("VALIDATION_ERROR", "مفيش أي حقل للتحديث (name / email / role / active).");
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Lock all active administrators to serialize admin-role changes.
      const activeAdmins = await tx
        .select({ userId: appUser.userId })
        .from(appUser)
        .where(
          and(
            eq(appUser.role, "ADMINISTRATOR"),
            eq(appUser.active, true),
          ),
        )
        .for("update");

      const targetIsActiveAdmin = activeAdmins.some(
        (admin) => admin.userId === userId,
      );

      const willRemainAdmin =
        (role ?? "ADMINISTRATOR") === "ADMINISTRATOR" &&
        (active ?? true) === true;

      if (
        targetIsActiveAdmin &&
        !willRemainAdmin &&
        activeAdmins.length <= 1
      ) {
        return { row: null, blocked: true };
      }

      const [updatedRow] = await tx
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

      return { row: updatedRow ?? null, blocked: false };
    });

    if (result.blocked) {
      return fail(
        "CONFLICT",
        "The last active administrator cannot be demoted or deactivated.",
        [],
        409,
      );
    }

    const row = result.row;
    if (!row) return fail("NOT_FOUND", "المستخدم غير موجود.");

    try {
      await audit({
        actorType: "USER",
        actorId: currentUser.userId,
        action: "UPDATE_USER",
        entityType: "OTHER",
        entityId: row.userId,
        details: { name: row.name, role: row.role, active: row.active },
      });
    } catch (auditError) {
      console.error("[users/update] Success audit could not be recorded:", auditError);
    }

    return ok(shape(row), "تم تحديث المستخدم.");
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "23505") {
      return fail("CONFLICT", "الإيميل مستخدم بالفعل.", [{ field: "email", message: "duplicate" }], 409);
    }
    throw e;
  }
});

export const DELETE = withErrorHandling(async (req: NextRequest, ctx: Ctx) => {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) return unauthorizedResponse();
  if (currentUser.role !== "ADMINISTRATOR") return forbiddenResponse();

  const { userId } = await ctx.params;
  if (!z.string().uuid().safeParse(userId).success) {
    return fail("VALIDATION_ERROR", "userId لازم يكون UUID صالح");
  }

  if (userId === currentUser.userId) {
    return fail("FORBIDDEN", "You cannot deactivate your own account.");
  }

  const result = await db.transaction(async (tx) => {
    // Lock all active administrators before checking the remaining count.
    const activeAdmins = await tx
      .select({ userId: appUser.userId })
      .from(appUser)
      .where(
        and(
          eq(appUser.role, "ADMINISTRATOR"),
          eq(appUser.active, true),
        ),
      )
      .for("update");

    if (
      activeAdmins.some((admin) => admin.userId === userId) &&
      activeAdmins.length <= 1
    ) {
      return { row: null, blocked: true };
    }

    const [updatedRow] = await tx
      .update(appUser)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(appUser.userId, userId))
      .returning();

    return { row: updatedRow ?? null, blocked: false };
  });

  if (result.blocked) {
    return fail(
      "CONFLICT",
      "The last active administrator cannot be deactivated.",
      [],
      409,
    );
  }

  const row = result.row;
  if (!row) return fail("NOT_FOUND", "المستخدم غير موجود.");

  try {
    await audit({
      actorType: "USER",
      actorId: currentUser.userId,
      action: "DEACTIVATE_USER",
      entityType: "OTHER",
      entityId: row.userId,
      details: { email: row.email },
    });
  } catch (auditError) {
    console.error("[users/deactivate] Success audit could not be recorded:", auditError);
  }

  return ok(shape(row), "تم تعطيل المستخدم.");
});
