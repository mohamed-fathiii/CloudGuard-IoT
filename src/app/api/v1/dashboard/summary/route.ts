/**
 * ================================================================
 *  GET /api/v1/dashboard/summary
 * ================================================================
 *  كل العدّادات والتوزيعات اللي لوحة التحكم بتحتاجها في نداء واحد.
 *
 *  ملاحظة: الواجهة الحالية بتحسب الـ summary محليًا من الـ list
 *  endpoints (`computeSummary` في services.ts) — الـ endpoint ده
 *  اختياري بس بيوفّر 4 نداءات ويقلل الحمل على الـ RDS.
 *
 *  الشكل مطابق لـ `DashboardSummary` في Frontend/src/lib/types.ts
 */

import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  device,
  cloudResource,
  securityEvent,
  incident,
  riskAssessment,
  responseAction,
} from "@/db/schema";
import { ok } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";

export const dynamic = "force-dynamic";

const CLOSED = sql`(${incident.status} IN ('RESOLVED','CLOSED','FALSE_POSITIVE'))`;
const OPEN = sql`(${incident.status} NOT IN ('RESOLVED','CLOSED','FALSE_POSITIVE'))`;

export const GET = withErrorHandling(async () => {
  /* ------------------------------------------------ العدّادات */
  const [counts] = await db
    .select({
      totalDevices: sql<number>`(select count(*)::int from ${device})`,
      totalCloudResources: sql<number>`(select count(*)::int from ${cloudResource})`,
      totalSecurityEvents: sql<number>`(select count(*)::int from ${securityEvent})`,
      criticalEvents: sql<number>`(select count(*)::int from ${securityEvent} where ${securityEvent.severity} = 'CRITICAL')`,
      openIncidents: sql<number>`(select count(*)::int from ${incident} where ${OPEN})`,
      approvalsPending: sql<number>`(select count(*)::int from ${responseAction} ra where ra.status = 'PENDING')`,
      simulatedDevices: sql<number>`(select count(*)::int from ${device} where ${device.isSimulated} = true)`,
      closedIncidents: sql<number>`(select count(*)::int from ${incident} where ${CLOSED})`,
    })
    .from(device)
    .limit(1);

  /* ---------------------------- توزيع مستوى الخطر على الأجهزة */
  /* أعلى تقييم لكل جهاز — العمود الأب مؤهّل باسم الجدول */
  const deviceRisk = await db
    .select({
      level: sql<string>`case
        when s.score >= 75 then 'CRITICAL'
        when s.score >= 50 then 'HIGH'
        when s.score >= 25 then 'MEDIUM'
        else 'LOW' end`,
      n: sql<number>`count(*)::int`,
    })
    .from(
      sql`(
        select ${device.deviceId} as device_id,
               coalesce((
                 select max(ra.risk_score)
                 from ${riskAssessment} ra
                 join ${securityEvent} se on se.event_id = ra.event_id
                 where se.device_id = ${device}.${device.deviceId}
               ), 0) as score
        from ${device}
      ) as s`,
    )
    .groupBy(sql`1`);

  const riskDistribution = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 } as Record<string, number>;
  for (const r of deviceRisk) riskDistribution[r.level] = r.n;

  /* ------------------------------- توزيع الشدّة على الأحداث */
  const sevRows = await db
    .select({ severity: securityEvent.severity, n: sql<number>`count(*)::int` })
    .from(securityEvent)
    .groupBy(securityEvent.severity);

  const severityDistribution = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 } as Record<string, number>;
  for (const r of sevRows) severityDistribution[r.severity] = r.n;

  /* ------------------------------------ توزيع حالة الأجهزة */
  const stRows = await db
    .select({ status: device.status, n: sql<number>`count(*)::int` })
    .from(device)
    .groupBy(device.status);
  const deviceStatusDistribution: Record<string, number> = {};
  for (const r of stRows) deviceStatusDistribution[r.status] = r.n;

  /* ------------------- state المحاكاة مشتق من status (زي /devices) */
  const simulationStateDistribution: Record<string, number> = {
    QUARANTINED: deviceStatusDistribution.COMPROMISED ?? 0,
    OPERATIONAL: Object.entries(deviceStatusDistribution).reduce(
      (acc, [k, v]) => (k === "COMPROMISED" ? acc : acc + v),
      0,
    ),
  };

  /* ------------------------------ اتجاه الأحداث آخر 24 ساعة */
  const buckets = await db
    .select({
      hour: sql<string>`to_char(date_trunc('hour', ${securityEvent.detectedAt}), 'HH24:00')`,
      events: sql<number>`count(*)::int`,
      critical: sql<number>`sum(case when ${securityEvent.severity} = 'CRITICAL' then 1 else 0 end)::int`,
    })
    .from(securityEvent)
    .where(sql`${securityEvent.detectedAt} >= now() - interval '24 hours'`)
    .groupBy(sql`date_trunc('hour', ${securityEvent.detectedAt})`)
    .orderBy(sql`date_trunc('hour', ${securityEvent.detectedAt})`);

  const trend = buckets.map((b) => ({
    label: b.hour,
    events: b.events,
    critical: b.critical ?? 0,
  }));

  return ok(
    {
      totalDevices: counts.totalDevices,
      totalCloudResources: counts.totalCloudResources,
      totalSecurityEvents: counts.totalSecurityEvents,
      criticalEvents: counts.criticalEvents,
      openIncidents: counts.openIncidents,
      approvalsPending: counts.approvalsPending,
      simulatedDevices: counts.simulatedDevices,
      riskDistribution,
      severityDistribution,
      deviceStatusDistribution,
      simulationStateDistribution,
      trend,
    },
    "ملخص لوحة التحكم.",
  );
});
