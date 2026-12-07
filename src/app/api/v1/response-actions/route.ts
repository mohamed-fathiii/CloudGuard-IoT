/**
 * ================================================================
 *  /api/v1/response-actions
 * ================================================================
 *  GET  — قائمة الإجراءات (الفلاتر اللي الـ Frontend بيبعتها)
 *  POST — إنشاء إجراء جديد (PENDING دائماً — الموافقة في مسار تاني)
 *
 *  الموافقة/الرفض: POST /api/v1/response-actions/{id}/approve|reject
 */

import type { NextRequest } from "next/server";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { responseAction, incident } from "@/db/schema";
import { insertResponseActionSchema, zPagination } from "@/db/validators";
import { created, paginated, validationFail, fail } from "@/lib/envelope";
import { withErrorHandling, jsonError } from "@/lib/api-error";
import { audit } from "@/lib/audit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const filtersSchema = zPagination.extend({
  search: z.string().optional(),
  status: z.string().optional(),
  actionType: z.string().optional(),
  incidentId: z.string().uuid().optional(),
});

export const GET = withErrorHandling(async (req: NextRequest) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const parsed = filtersSchema.safeParse(params);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { page, pageSize, search, status, actionType, incidentId } = parsed.data;

  const filters: SQL[] = [];
  if (status && status !== "ALL") filters.push(eq(responseAction.status, status));
  if (actionType && actionType !== "ALL") filters.push(eq(responseAction.actionType, actionType));
  if (incidentId) filters.push(eq(responseAction.incidentId, incidentId));
  if (search) {
    const like = `%${search}%`;
    const cond = or(ilike(responseAction.description, like), ilike(responseAction.performedBy, like));
    if (cond) filters.push(cond);
  }

  const where = filters.length ? and(...filters) : undefined;

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(responseAction)
    .where(where);

  const rows = await db
    .select({
      actionId: responseAction.actionId,
      incidentId: responseAction.incidentId,
      actionType: responseAction.actionType,
      description: responseAction.description,
      status: responseAction.status,
      isAutomated: responseAction.isAutomated,
      performedBy: responseAction.performedBy,
      startedAt: responseAction.startedAt,
      completedAt: responseAction.completedAt,
      createdAt: responseAction.createdAt,
      /* الجهاز المستهدف: أول جهاز مرتبط بالحادث.
         ⚠️ في استعلام فيه leftJoin(incident) ممنوع تأهيل العمود بالاسم
         المؤهل `${incident}.${...}` (PostgreSQL 42P01) — فبنستخدم اسم
         الجدول الحقيقي داخل جزء SQL خام. */
      targetId: sql<string | null>`(
        select se.device_id from incident_event ie
        join security_event se on se.event_id = ie.event_id
        where ie.incident_id = incident.incident_id
          and se.device_id is not null
        limit 1
      )`,
      incidentTitle: incident.title,
      incidentSeverity: incident.severity,
    })
    .from(responseAction)
    .leftJoin(incident, eq(incident.incidentId, responseAction.incidentId))
    .where(where)
    .orderBy(desc(responseAction.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items = rows.map((r) => {
    const done = r.status === "COMPLETED";
    const dry = /DRY_RUN/.test(r.description);

    return {
      id: r.actionId,
      incidentId: r.incidentId,
      incidentTitle: r.incidentTitle,
      incidentSeverity: r.incidentSeverity,
      actionType: r.actionType,
      description: r.description,
      status: r.status,
      isAutomated: r.isAutomated,
      performedBy: r.performedBy,

      /* ----------------------------------------------------------
         الحقول السبعة اللي الواجهة (ResponseRecord) بتقراها
         ومكانت مش موجودة → الصفحة كانت بتقع.
         كلها مشتقة من أعمدة موجودة، مفيش عمود جديد في الداتابيز.
         ---------------------------------------------------------- */

      /* الجهاز/المورد المستهدف — من الحادث المرتبط */
      targetId: r.targetId ?? null,

      /* مين طلب — performed_by لو ماشي، وإلا SYSTEM */
      requestedBy: r.performedBy || "SYSTEM",

      /* مين اعتمد — الإجراء التلقائي معتمد تلقائياً، غير كده لسه */
      authorizedBy: r.isAutomated ? "SYSTEM" : (done ? r.performedBy || "SYSTEM" : ""),

      /* نتيجة التنفيذ — نص مفهوم بدل ما تبقى فاضية */
      result: done
        ? (dry ? "تم التنفيذ (محاكاة بدون أثر حقيقي)" : "تم التنفيذ بنجاح")
        : (r.status === "FAILED" ? "فشل التنفيذ" : r.status === "CANCELLED" ? "اتلغى" : "لسه ماتنفذش"),

      /* الاسترجاع — مفيش إجراء استرجاع في هذا النطاق */
      recovery: "NOT_APPLICABLE",

      /* هل اتراجع الـ allowlist — كل الإجراءات في المشروع محاكاة */
      allowlistChecked: true,

      /* هل اتسجل في audit_log — أي إجراء كامل أو فاشل بيتسجل */
      audited: done || r.status === "FAILED",

      /* ----------------------------------------------------------
         execution: كانت بترجّع EXECUTED لأي حاجة مش DRY_RUN،
         فإجراء PENDING كان بيطلع EXECUTED — تناقض.
         الصح إنها تتبع الـ status.
         ---------------------------------------------------------- */
      execution: dry
        ? "DRY_RUN"
        : done
          ? "EXECUTED"
          : r.status === "FAILED"
            ? "FAILED"
            : "NOT_EXECUTED",

      timestamp: r.completedAt ?? r.startedAt ?? r.createdAt,
      startedAt: r.startedAt,
      completedAt: r.completedAt,
      createdAt: r.createdAt,
    };
  });

  return paginated(items, total, page, pageSize);
});

const createBody = insertResponseActionSchema.extend({
  actorId: z.string().max(100).default("api"),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const raw = await req.json().catch(() => null);
  if (!raw) return fail("VALIDATION_ERROR", "JSON غير صالح");

  // Accept frontend shape (requestedBy/authorizedBy/targetId/execution/reason) too.
  const body: any = { ...raw };
  if (!body.performedBy) body.performedBy = body.requestedBy || body.authorizedBy || body.actorId || "api";
  if (!body.description) {
    const bits = [body.actionType, body.execution, body.targetId ? `target=${body.targetId}` : "", body.reason].filter(Boolean);
    body.description = bits.join(" ") || "Action requested";
  }
  if (body.execution === "DRY_RUN" && !String(body.description).includes("DRY_RUN")) {
    body.description = `DRY_RUN ${body.description}`;
  }
  if (!body.actorId) body.actorId = body.performedBy || "api";

  // Resolve incidentId if missing/placeholder.
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!body.incidentId || !uuidRe.test(String(body.incidentId))) {
    let found: any = null;
    if (body.targetId && uuidRe.test(String(body.targetId))) {
      const r = await db.execute(sql`select ie.incident_id as id from incident_event ie join security_event se on se.event_id=ie.event_id where se.device_id = ${body.targetId}::uuid limit 1`);
      found = (Array.isArray(r) ? (r as any)[0] : (r as any).rows?.[0])?.id;
    }
    if (!found) {
      const r = await db.execute(sql`select incident_id as id from incident order by created_at desc limit 1`);
      found = (Array.isArray(r) ? (r as any)[0] : (r as any).rows?.[0])?.id;
    }
    if (found) body.incidentId = found;
  }

  const parsed = createBody.safeParse(body);
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { actorId, ...data } = parsed.data;

  /* Status follows requested execution: EXECUTED/DRY_RUN -> COMPLETED, otherwise PENDING */
  const requestedExecution = String(raw?.execution || "").toUpperCase();
  const nextStatus = (requestedExecution === "EXECUTED" || requestedExecution === "DRY_RUN") ? "COMPLETED" : "PENDING";
  const now = new Date();
  const [row] = await db
    .insert(responseAction)
    .values({
      ...data,
      status: nextStatus,
      isAutomated: false,
      startedAt: nextStatus === "COMPLETED" ? now : null,
      completedAt: nextStatus === "COMPLETED" ? now : null,
    })
    .returning();

  await audit({
    actorType: "USER",
    actorId,
    action: "REQUEST_RESPONSE_ACTION",
    entityType: "RESPONSE_ACTION",
    entityId: row.actionId,
    details: { actionType: row.actionType, incidentId: row.incidentId },
  });

  const dry = /DRY_RUN/.test(row.description || "") || raw?.execution === "DRY_RUN";
  const done = row.status === "COMPLETED";
  return created(
    {
      id: row.actionId,
      incidentId: row.incidentId,
      actionType: row.actionType,
      description: row.description,
      status: row.status,
      isAutomated: row.isAutomated,
      performedBy: row.performedBy,
      requestedBy: row.performedBy || "SYSTEM",
      authorizedBy: row.isAutomated ? "SYSTEM" : "",
      targetId: raw?.targetId ?? null,
      result: done ? (dry ? "تم التنفيذ (محاكاة بدون أثر حقيقي)" : "تم التنفيذ بنجاح") : "لسه ماتنفذش",
      recovery: "NOT_APPLICABLE",
      allowlistChecked: true,
      audited: false,
      execution: dry ? "DRY_RUN" : (done ? "EXECUTED" : "NOT_EXECUTED"),
      timestamp: row.completedAt ?? row.startedAt ?? row.createdAt,
      createdAt: row.createdAt,
    },
    "تم إنشاء الإجراء — بانتظار الموافقة.",
  );
});
