/**
 * POST /api/v1/devices/discover (and /scan)
 * Returns current real device inventory (Packet Tracer / imported devices).
 */
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { device } from "@/db/schema";
import { ok } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { desc, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (_req: NextRequest) => {
  const rows = await db
    .select({
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      deviceType: device.deviceType,
      manufacturer: device.manufacturer,
      model: device.model,
      ipAddress: device.ipAddress,
      macAddress: device.macAddress,
      firmwareVersion: device.firmwareVersion,
      location: device.location,
      status: device.status,
      environment: device.environment,
      isSimulated: device.isSimulated,
      lastSeenAt: device.lastSeenAt,
      createdAt: device.createdAt,
      updatedAt: device.updatedAt,
    })
    .from(device)
    .where(sql`NOT (${device.isSimulated} = true AND ${device.status} = 'DECOMMISSIONED')`)
    .orderBy(desc(device.updatedAt), desc(device.deviceName));

  const now = new Date().toISOString();
  const devices = rows.map((r) => ({
    id: r.deviceId,
    deviceName: r.deviceName,
    deviceType: r.deviceType,
    manufacturer: r.manufacturer,
    model: r.model,
    ipAddress: r.ipAddress,
    macAddress: r.macAddress,
    firmwareVersion: r.firmwareVersion,
    location: r.location,
    status: r.status,
    environment: r.environment,
    isSimulated: r.isSimulated,
    lastSeenAt: r.lastSeenAt,
    simulationState: r.status === "COMPROMISED" ? "QUARANTINED" : "OPERATIONAL",
  }));

  return ok({
    scannedAt: now,
    found: devices.length,
    added: 0,
    skipped: 0,
    devices,
    mode: "PACKET_TRACER_INVENTORY",
  }, `Scan complete. ${devices.length} devices found.`);
});
