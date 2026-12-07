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
import { device, securityEvent } from "@/db/schema";
import { ok } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";

export const dynamic = "force-dynamic";


export const GET = withErrorHandling(async () => {
  /* ------------------------------------------------ العدّادات */
  /* استعلام واحد من غير FROM — كل عمود scalar subquery مستقل.
     بنستخدم db.execute بـ SQL خام عشان نتجنب أي التباس في تأهيل
     الأعمدة (PostgreSQL 42P01). */
  const countRes = await db.execute<{
    total_devices: number;
    total_cloud_resources: number;
    total_security_events: number;
    critical_events: number;
    open_incidents: number;
    approvals_pending: number;
    simulated_devices: number;
    closed_incidents: number;
  }>(sql`
    select
      (select count(*)::int from device)                                    as total_devices,
      (select count(*)::int from cloud_resource)                            as total_cloud_resources,
      (select count(*)::int from security_event)                            as total_security_events,
      (select count(*)::int from security_event where severity = 'CRITICAL') as critical_events,
      (select count(*)::int from incident
        where status not in ('RESOLVED','CLOSED','FALSE_POSITIVE'))         as open_incidents,
      (select count(*)::int from response_action where status = 'PENDING')  as approvals_pending,
      (select count(*)::int from device where is_simulated = true)          as simulated_devices,
      (select count(*)::int from incident
        where status in ('RESOLVED','CLOSED','FALSE_POSITIVE'))             as closed_incidents
  `);
  const cRow = ((Array.isArray(countRes) ? countRes[0] : (countRes as { rows?: unknown[] }).rows?.[0]) ?? {}) as Record<string, number>;

  const counts = {
    totalDevices: Number(cRow.total_devices ?? 0),
    totalCloudResources: Number(cRow.total_cloud_resources ?? 0),
    totalSecurityEvents: Number(cRow.total_security_events ?? 0),
    criticalEvents: Number(cRow.critical_events ?? 0),
    openIncidents: Number(cRow.open_incidents ?? 0),
    approvalsPending: Number(cRow.approvals_pending ?? 0),
    simulatedDevices: Number(cRow.simulated_devices ?? 0),
  };

  /* ---------------------------- توزيع مستوى الخطر على الأجهزة */
  /* أعلى تقييم لكل جهاز.
     ⚠️ في subquery جوه FROM ممنوع نأهّل العمود باسم الجدول الأب
     (PostgreSQL 42P01) — فبنسخدم db.execute بـ SQL خام هنا. */
  const riskRes = await db.execute<{ level: string; n: number }>(sql`
    select
      case
        when s.score >= 75 then 'CRITICAL'
        when s.score >= 50 then 'HIGH'
        when s.score >= 25 then 'MEDIUM'
        else 'LOW'
      end as level,
      count(*)::int as n
    from (
      select d.device_id,
             coalesce((
               select max(ra.risk_score)
               from risk_assessment ra
               join security_event se on se.event_id = ra.event_id
               where se.device_id = d.device_id
             ), 0) as score
      from device d
    ) as s
    group by 1
  `);
  const deviceRisk = (Array.isArray(riskRes) ? riskRes : []) as Array<{ level: string; n: number }>;
  const riskDistribution: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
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
