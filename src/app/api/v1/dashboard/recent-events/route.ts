/**
 * ================================================================
 *  GET /api/v1/dashboard/recent-events
 * ================================================================
 *  آخر الأحداث الأمنية مرتّبة بالأحدث — للوحة التحكم.
 *
 *  Query: limit (افتراضي 6، أقصى 50)
 *
 *  بيرجّع مصفوفة مباشرة (مش paginated) لأن الواجهة بتنادي:
 *    apiFetch<SecurityEvent[] | Page<SecurityEvent>>(...)
 *    return Array.isArray(raw) ? raw : raw.items;
 *  → الشكلين مقبولين، بس المصفوفة أبسط وأسرع.
 */

import type { NextRequest } from "next/server";
import { desc, sql, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { securityEvent, device, cloudResource } from "@/db/schema";
import { ok, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";

export const dynamic = "force-dynamic";

const schema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(6),
});

export const GET = withErrorHandling(async (req: NextRequest) => {
  const parsed = schema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { limit } = parsed.data;

  const rows = await db
    .select({
      eventId: securityEvent.eventId,
      sourceType: securityEvent.sourceType,
      deviceId: securityEvent.deviceId,
      resourceId: securityEvent.resourceId,
      eventType: securityEvent.eventType,
      severity: securityEvent.severity,
      title: securityEvent.title,
      description: securityEvent.description,
      sourceIp: securityEvent.sourceIp,
      destinationIp: securityEvent.destinationIp,
      rawPayload: securityEvent.rawPayload,
      detectedAt: securityEvent.detectedAt,
      createdAt: securityEvent.createdAt,
      deviceName: device.deviceName,
      resourceName: cloudResource.resourceName,
      /* آخر تقييم خطر للحدث.
         ⚠️ في استعلام فيه FROM security_event ممنوع نأهّل العمود
         بالاسم المؤهل `${securityEvent}.${...}` (PostgreSQL 42P01) —
         فبنسخدم جزء SQL خام فيه اسم الجدول الحقيقي. */
      riskScore: sql<number>`coalesce((
        select ra.risk_score from risk_assessment ra
        where ra.event_id = security_event.event_id
        order by ra.assessed_at desc limit 1
      ), 0)::int`,
      riskLevel: sql<string>`coalesce((
        select ra.risk_level from risk_assessment ra
        where ra.event_id = security_event.event_id
        order by ra.assessed_at desc limit 1
      ), 'LOW')`,
    })
    .from(securityEvent)
    .leftJoin(device, eq(device.deviceId, securityEvent.deviceId))
    .leftJoin(cloudResource, eq(cloudResource.resourceId, securityEvent.resourceId))
    .orderBy(desc(securityEvent.detectedAt))
    .limit(limit);

  const items = rows.map((r) => ({
    id: r.eventId,
    sourceType: r.sourceType,
    deviceId: r.deviceId,
    resourceId: r.resourceId,
    deviceName: r.deviceName,
    resourceName: r.resourceName,
    eventType: r.eventType,
    severity: r.severity,
    title: r.title,
    description: r.description,
    sourceIp: r.sourceIp,
    destinationIp: r.destinationIp,
    riskScore: r.riskScore,
    riskLevel: r.riskLevel,
    detectedAt: r.detectedAt,
    createdAt: r.createdAt,
  }));

  return ok(items, `${items.length} حدث أخير.`);
});
