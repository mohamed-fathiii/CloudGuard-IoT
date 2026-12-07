import type { NextRequest } from "next/server";
import { db } from "@/db";
import { ok, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  deviceId: z.string().uuid().optional(),
  deviceName: z.string().min(1).max(100),
  action: z.enum(["POWER_OFF", "POWER_ON"]),
  requestedBy: z.string().max(100).optional(),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const payload = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Invalid payload", parsed.error.issues, 422);
  const { deviceId, deviceName, action, requestedBy } = parsed.data;

  let resolvedId = deviceId;
  if (!resolvedId) {
    const rows = await db.execute(sql`SELECT device_id as id FROM device WHERE device_name = ${deviceName} LIMIT 1`);
    const row: any = (Array.isArray(rows) ? (rows as any)[0] : (rows as any).rows?.[0]);
    resolvedId = row?.id;
  }
  if (!resolvedId) return fail("NOT_FOUND", `Device not found: ${deviceName}`, [], 404);

  const rows = await db.execute(sql`
    INSERT INTO device_command (device_id, device_name, action, status, requested_by)
    VALUES (${resolvedId}::uuid, ${deviceName}, ${action}, 'PENDING', ${requestedBy ?? null})
    RETURNING id, device_id, device_name, action, status, requested_by, created_at
  `);
  const cmd: any = (Array.isArray(rows) ? (rows as any)[0] : (rows as any).rows?.[0]);
  return ok({ command: cmd }, `Command queued: ${action} ${deviceName}`);
});

export const GET = withErrorHandling(async (req: NextRequest) => {
  const status = req.nextUrl.searchParams.get("status") || "PENDING";
  const rows = await db.execute(sql`
    SELECT id, device_id, device_name, action, status, requested_by, error, created_at, updated_at
    FROM device_command
    WHERE status = ${status}
    ORDER BY created_at ASC
    LIMIT 100
  `);
  return ok({ commands: (Array.isArray(rows) ? rows : ((rows as any).rows ?? [])) }, "OK");
});