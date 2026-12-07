/**
 * POST /api/v1/devices/import
 * Upsert devices by device_name (used by Packet Tracer sync bridge).
 */
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { device } from "@/db/schema";
import { ok, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const row = z.object({
  deviceName: z.string().min(1).max(100),
  deviceType: z.string().min(1).max(30).default("IOT_DEVICE"),
  manufacturer: z.string().max(100).optional().nullable(),
  model: z.string().max(100).optional().nullable(),
  ipAddress: z.string().max(50).optional().nullable(),
  macAddress: z.string().max(50).optional().nullable(),
  location: z.string().max(150).optional().nullable(),
  status: z.enum(["ONLINE", "OFFLINE", "COMPROMISED", "MAINTENANCE", "DECOMMISSIONED"]).default("ONLINE"),
  environment: z.enum(["DEVELOPMENT", "TESTING", "STAGING", "PRODUCTION", "SIMULATION"]).default("PRODUCTION"),
  isSimulated: z.boolean().default(false),
});

const bodySchema = z.object({
  actor: z.string().max(100).optional(),
  devices: z.array(row).min(1).max(500),
});

export const POST = withErrorHandling(async (req: NextRequest) => {
  const payload = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Invalid payload", parsed.error.issues, 422);

  const now = new Date();
  let upserted = 0;
  for (const d of parsed.data.devices) {
    await db.insert(device).values({
      deviceName: d.deviceName,
      deviceType: d.deviceType,
      manufacturer: d.manufacturer ?? null,
      model: d.model ?? null,
      ipAddress: d.ipAddress ?? null,
      macAddress: d.macAddress ?? null,
      location: d.location ?? null,
      status: d.status,
      environment: d.environment,
      isSimulated: d.isSimulated,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: device.deviceName,
      set: {
        deviceType: d.deviceType,
        manufacturer: d.manufacturer ?? null,
        model: d.model ?? null,
        ipAddress: d.ipAddress ?? null,
        location: d.location ?? null,
        status: d.status,
        environment: d.environment,
        isSimulated: d.isSimulated,
        lastSeenAt: now,
        updatedAt: now,
      },
    });
    upserted++;
  }

  return ok({ upserted }, `Imported ${upserted} devices.`);
});
