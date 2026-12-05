/**
 * ================================================================
 *  GET /api/v1/dashboard/recent-incidents
 * ================================================================
 *  آخر الحوادث مرتّبة بالأحدث تحديثاً وللـ dashboard.
 *
 *  Query: limit (افتراضي 3، أقصى 50)
 */

import type { NextRequest } from "next/server";
import { desc, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { incident } from "@/db/schema";
import { ok, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";

export const dynamic = "force-dynamic";

const schema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(3),
});

export const GET = withErrorHandling(async (req: NextRequest) => {
  const parsed = schema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { limit } = parsed.data;

  const rows = await db
    .select({
      incidentId: incident.incidentId,
      title: incident.title,
      description: incident.description,
      severity: incident.severity,
      status: incident.status,
      riskScore: incident.riskScore,
      assignedTo: incident.assignedTo,
      openedAt: incident.openedAt,
      closedAt: incident.closedAt,
      updatedAt: incident.updatedAt,
      /* عدد الأحداث المرتبطة — العمود الأب مؤهّل */
      eventCount: sql<number>`(
        select count(*)::int from incident_event ie
        where ie.incident_id = ${incident}.${incident.incidentId}
      )`,
      /* أول جهاز مرتبط */
      deviceId: sql<string | null>`(
        select se.device_id from incident_event ie
        join security_event se on se.event_id = ie.event_id
        where ie.incident_id = ${incident}.${incident.incidentId}
          and se.device_id is not null
        limit 1
      )`,
      approvalPending: sql<boolean>`exists(
        select 1 from response_action ra
        where ra.incident_id = ${incident}.${incident.incidentId}
          and ra.status = 'PENDING'
      )`,
    })
    .from(incident)
    .orderBy(desc(incident.updatedAt))
    .limit(limit);

  const items = rows.map((r) => ({
    id: r.incidentId,
    title: r.title,
    description: r.description,
    severity: r.severity,
    status: r.status,
    riskScore: r.riskScore,
    assignedTo: r.assignedTo,
    openedAt: r.openedAt,
    closedAt: r.closedAt,
    updatedAt: r.updatedAt,
    eventCount: r.eventCount,
    deviceId: r.deviceId,
    approvalPending: r.approvalPending,
  }));

  return ok(items, `${items.length} حادث أخير.`);
});
