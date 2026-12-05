/**
 * ================================================================
 *  /api/v1/settings
 * ================================================================
 *  GET   — إعدادات النظام
 *  PATCH — تعديل جزئي (merge عميق على الـ jsonb)
 *
 *  ⚠️ الجدول `app_setting` إضافة M2 خارج نطاق الـ ERD —
 *     الواجهة بتحتاج صفحة /settings. صف واحد بـ setting_key='default'.
 *
 *  القيم الافتراضية مطابقة للـ schema الرسمي:
 *    riskThresholds  → نفس حدود ck_risk_assessment_level_matches_score
 *    retentionDays   → سياسة الـ retention
 */

import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSetting } from "@/db/schema";
import { ok, fail, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const KEY = "default";

/* ------------------------------------------------------- الافتراضي */

const DEFAULTS = {
  riskThresholds: {
    LOW: { min: 0, max: 24 },
    MEDIUM: { min: 25, max: 49 },
    HIGH: { min: 50, max: 74 },
    CRITICAL: { min: 75, max: 100 },
  },
  correlationWindowMinutes: 30,
  allowedTargets: ["ISOLATE_DEVICE", "BLOCK_IP", "DISABLE_ACCOUNT"],
  responseMode: "APPROVAL_REQUIRED" as const,
  cooldownMinutes: 15,
  retentionDays: 90,
  awsIntegration: "SIMULATED" as const,
};

/* ------------------------------------------------------------ GET */

export const GET = withErrorHandling(async () => {
  const [row] = await db.select().from(appSetting).where(eq(appSetting.settingKey, KEY)).limit(1);

  if (!row) {
    /* مفيش صف → نرجّع الافتراضي بدون كتابة (GET مش بيكتب) */
    return ok(DEFAULTS, "الإعدادات الافتراضية (لسه محفوظة في الداتابيز).");
  }

  return ok(row.config, "إعدادات النظام.");
});

/* ---------------------------------------------------------- PATCH */

const range = z.object({ min: z.number().int().min(0).max(100), max: z.number().int().min(0).max(100) });

const patchSchema = z
  .object({
    riskThresholds: z
      .object({
        LOW: range.optional(),
        MEDIUM: range.optional(),
        HIGH: range.optional(),
        CRITICAL: range.optional(),
      })
      .optional(),
    correlationWindowMinutes: z.number().int().min(1).max(1440).optional(),
    allowedTargets: z.array(z.string().max(50)).max(20).optional(),
    responseMode: z.enum(["APPROVAL_REQUIRED", "GUARDED_AUTOMATIC"]).optional(),
    cooldownMinutes: z.number().int().min(0).max(1440).optional(),
    retentionDays: z.number().int().min(1).max(3650).optional(),
    awsIntegration: z.enum(["SIMULATED", "NOT_CONNECTED"]).optional(),
    actor: z.string().max(150).optional(),
  })
  .refine((v) => Object.keys(v).filter((k) => k !== "actor").length > 0, {
    message: "مفيش أي حقل للتحديث.",
  });

export const PATCH = withErrorHandling(async (req: NextRequest) => {
  const body = await req.json().catch(() => null);
  if (!body) return fail("VALIDATION_ERROR", "JSON غير صالح في الـ body");

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { actor, ...patch } = parsed.data;

  /* نجيب الحالي (أو الافتراضي) ونعمل merge عميق */
  const [existing] = await db.select().from(appSetting).where(eq(appSetting.settingKey, KEY)).limit(1);
  const current = (existing?.config ?? DEFAULTS) as Record<string, unknown>;

  const merged: Record<string, unknown> = { ...current, ...patch };
  if (patch.riskThresholds) {
    merged.riskThresholds = {
      ...(current.riskThresholds as Record<string, unknown>),
      ...patch.riskThresholds,
    };
  }

  /* تحقق منطقي: الحدود تصاعدية ومش متداخلة */
  const t = merged.riskThresholds as Record<string, { min: number; max: number }>;
  const order = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
  for (let i = 0; i < order.length; i++) {
    const cur = t[order[i]];
    if (cur.min > cur.max) {
      return fail("VALIDATION_ERROR", `riskThresholds.${order[i]}: min أكبر من max.`);
    }
    if (i > 0 && cur.min <= t[order[i - 1]].max) {
      return fail(
        "VALIDATION_ERROR",
        `riskThresholds.${order[i]}.min لازم يكون أكبر من ${order[i - 1]}.max (${t[order[i - 1]].max}).`,
      );
    }
  }

  const [row] = await db
    .insert(appSetting)
    .values({ settingKey: KEY, config: merged, updatedBy: actor ?? "api", updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSetting.settingKey,
      set: { config: merged, updatedBy: actor ?? "api", updatedAt: new Date() },
    })
    .returning();

  await audit({
    actorType: "USER",
    actorId: actor ?? "api",
    action: "UPDATE_SETTINGS",
    entityType: "OTHER",
    entityId: row.settingKey,
    details: { changed: Object.keys(patch) },
  });

  return ok(row.config, "تم تحديث الإعدادات.");
});
