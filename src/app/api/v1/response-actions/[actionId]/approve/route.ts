
/**
 * ================================================================
 *  POST /api/v1/response-actions/{actionId}/approve
 * ================================================================
 *  الموافقة على إجراء في وضع المحاكاة فقط (DRY_RUN).
 *  يتم تحديث حالة الإجراء إلى COMPLETED وتسجيل العملية في audit_log.
 *
 *  ملاحظة أمنية:
 *  EXECUTED mode غير مدعوم حاليًا في نسخة MVP.
 *  جميع عمليات الموافقة تتم في وضع DRY_RUN فقط.
 */

import type { NextRequest } from "next/server";
import { z } from "zod";
import { approveActionSchema } from "@/db/validators";
import { ok, validationFail, fail } from "@/lib/envelope";
import { withErrorHandling, jsonError } from "@/lib/api-error";
import { approveAction } from "@/lib/incidents";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(
  async (req: NextRequest, ctx: { params: Promise<{ actionId: string }> }) => {
    const { actionId } = await ctx.params;

    const idOk = z.string().uuid().safeParse(actionId);
    if (!idOk.success) {
      return fail("VALIDATION_ERROR", "actionId لازم يكون UUID صالح");
    }

    const body = await req.json().catch(() => ({}));
    const parsed = approveActionSchema.safeParse(body);

    if (!parsed.success) {
      return validationFail(parsed.error.flatten());
    }

    // MVP safety: only simulated execution is supported.
    if (parsed.data.mode !== "DRY_RUN") {
  return fail(
    "VALIDATION_ERROR",
    "EXECUTED mode is disabled. Only DRY_RUN is supported in the MVP."
  );
}

    try {
      const updated = await approveAction({
        actionId,
        performedBy: parsed.data.performedBy,
        mode: "DRY_RUN",
        comment: parsed.data.comment,
      });

      return ok(
        {
          id: updated.actionId,
          incidentId: updated.incidentId,
          actionType: updated.actionType,
          status: updated.status,
          execution: "DRY_RUN",
          performedBy: updated.performedBy,
          completedAt: updated.completedAt,
          description: updated.description,
        },
        "تمت الموافقة على الإجراء بنجاح في وضع المحاكاة (DRY_RUN)."
      );
    } catch (e) {
      /* تحويل أخطاء الـ Service إلى أكواد استجابة API */
      const msg = e instanceof Error ? e.message : "unknown";

      if (msg.startsWith("NOT_FOUND:")) {
        return fail("NOT_FOUND", msg.slice(10).trim());
      }

      if (msg.startsWith("CONFLICT:")) {
        return fail("CONFLICT", msg.slice(9).trim());
      }

      return jsonError(e);
    }
  }
);
