import type { NextRequest } from "next/server";
import { db } from "@/db";
import { ok, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const schema = z.object({
  id: z.string().uuid(),
  status: z.enum(["DONE", "FAILED"]),
  error: z.string().max(500).optional().nullable(),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const payload = await req.json().catch(() => null);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Invalid payload", parsed.error.issues, 422);
  const { id, status, error } = parsed.data;
  const rows = await db.execute(sql`
    UPDATE device_command
    SET status = ${status}, error = ${error ?? null}, updated_at = now()
    WHERE id = ${id}::uuid
    RETURNING id, device_name, action, status, error
  `);
  const cmd: any = (Array.isArray(rows) ? (rows as any)[0] : (rows as any).rows?.[0]);
  if (!cmd) return fail("NOT_FOUND", "Command not found", [], 404);
  return ok({ command: cmd }, "Updated");
});