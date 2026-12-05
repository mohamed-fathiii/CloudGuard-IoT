/**
 * ================================================================
 *  POST /api/v1/devices/discover
 * ================================================================
 *  سكان شبكة داخلية واكتشاف أجهزة IoT غير مسجّلة.
 *
 *  ⚠️ **محاكاة بالكامل** — مفيش nmap ولا أي أمر نظام بيتنفذ.
 *     المشروع كله في وضع SIMULATION (نفس مبدأ /cloud-resources/rescan).
 *     لما البشمهندس يطلب سكان حقيقي: نستبدل `simulateScan()` بـ nmap
 *     أو AWS API call. باقي الـ endpoint والقواعد زي ما هي.
 *
 *  الأمان: بياخد subnet ويولّد IPs بس من نطاق private معروف
 *  (10.x / 172.16-31.x / 192.168.x) — ومش بينفذ أي أمر.
 *
 *  Body:
 *    { subnet?: string, addDiscovered?: boolean, actor?: string }
 *    subnet         — افتراضي "10.0.2.0/24"
 *    addDiscovered  — لو true، بيضيف النتائج في جدول device
 *    actor          — مين نفّذ (بيتسجل في audit_log)
 *
 *  بيرجع:
 *    { scanId, subnet, scannedAt, durationMs, hostsFound, discovered[],
 *      added[], skipped[] }
 */

import type { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { device } from "@/db/schema";
import { ok, validationFail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------ schema */

const PRIVATE_CIDR =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}\/24|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\/24|192\.168\.\d{1,3}\.\d{1,3}\/24)$/;

const bodySchema = z.object({
  subnet: z
    .string()
    .regex(PRIVATE_CIDR, "subnet لازم يكون نطاق خاص بصيغة a.b.c.0/24 (RFC1918)")
    .default("10.0.2.0/24"),
  addDiscovered: z.boolean().default(false),
  actor: z.string().max(150).optional(),
});

/* ------------------------------------------------------- المحاكاة */

type Discovered = {
  ipAddress: string;
  macAddress: string;
  guessedType: "SENSOR" | "CAMERA" | "GATEWAY" | "ACTUATOR" | "SMART_LOCK" | "OTHER";
  manufacturer: string;
  openPorts: number[];
  hostname: string | null;
  confidence: number;
};

/**
 * بيولّد نتائج حتمية (deterministic) لكل subnet — نفس النطاق
 * بيرجّع نفس النتيجة دايماً، وبالتالي مفيش تكرار عشوائي في الداتابيز.
 */
function simulateScan(subnet: string): Discovered[] {
  const base = subnet.split("/")[0].split(".").slice(0, 3).join(".");
  const found: Discovered[] = [];

  const catalog: Array<Omit<Discovered, "ipAddress" | "macAddress">> = [
    { guessedType: "GATEWAY",    manufacturer: "CloudGuard", openPorts: [22, 1883, 8883], hostname: "edge-gw",      confidence: 0.94 },
    { guessedType: "SENSOR",     manufacturer: "AcmeIoT",    openPorts: [1883],           hostname: "temp-sensor",  confidence: 0.81 },
    { guessedType: "CAMERA",     manufacturer: "HikVision",  openPorts: [80, 554, 8000],  hostname: "ipcam",        confidence: 0.88 },
    { guessedType: "SMART_LOCK", manufacturer: "AcmeIoT",    openPorts: [1883, 443],      hostname: "doorlock",     confidence: 0.72 },
    { guessedType: "ACTUATOR",   manufacturer: "CloudGuard", openPorts: [502],            hostname: "valve",        confidence: 0.68 },
  ];

  /* 3 أجهزة في النطاق — عناوين ثابتة عشان النتيجة تبقى متوقعة */
  [101, 117, 133].forEach((host, i) => {
    const meta = catalog[i % catalog.length];
    found.push({
      ...meta,
      ipAddress: `${base}.${host}`,
      macAddress: `02:00:00:${String(i + 1).padStart(2, "0")}:${String(host).padStart(2, "0")}:ff`,
    });
  });

  return found;
}

/* ---------------------------------------------------------- handler */

export const POST = withErrorHandling(async (req: NextRequest) => {
  const body = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) return validationFail(parsed.error.flatten());

  const { subnet, addDiscovered, actor } = parsed.data;
  const started = Date.now();

  /* 1) المحاكاة */
  const discovered = simulateScan(subnet);

  /* 2) استبعاد الموجود بالفعل — بمقارنة الـ IP */
  const existingRows = await db
    .select({ ip: sql<string | null>`${device.ipAddress}::text`, name: device.deviceName })
    .from(device);

  const existingByIp = new Map<string, string>();
  for (const r of existingRows) {
    if (r.ip) existingByIp.set(r.ip, r.name);
  }

  const fresh = discovered.filter((d) => !existingByIp.has(d.ipAddress));
  const alreadyKnown = discovered
    .filter((d) => existingByIp.has(d.ipAddress))
    .map((d) => ({ ipAddress: d.ipAddress, existingDevice: existingByIp.get(d.ipAddress)! }));

  /* 3) الإضافة — لو مطلوب */
  const added: Array<{ id: string; deviceName: string; ipAddress: string }> = [];
  const skipped: Array<{ ipAddress: string; reason: string }> = [];

  if (addDiscovered) {
    for (const host of fresh) {
      /* MAC فريد — لو موجود بالفعل نتخطاه بدل ما نكسر الـ unique index */
      const nameFor = `${host.guessedType.charAt(0)}${host.guessedType.slice(1).toLowerCase()} ${host.ipAddress.split(".").pop()}`;
      try {
        const [row] = await db
          .insert(device)
          .values({
            deviceName: nameFor,
            deviceType: host.guessedType,
            manufacturer: host.manufacturer,
            model: null,
            ipAddress: host.ipAddress,
            macAddress: host.macAddress,
            firmwareVersion: null,
            location: `${subnet} (discovered)`,
            status: "ONLINE",
            environment: "SIMULATION",
            isSimulated: true,
            lastSeenAt: new Date(),
          })
          .returning();
        added.push({ id: row.deviceId, deviceName: row.deviceName, ipAddress: host.ipAddress });
      } catch (e) {
        const code = typeof e === "object" && e !== null && "code" in e ? (e as { code?: string }).code : undefined;
        skipped.push({
          ipAddress: host.ipAddress,
          reason: code === "23505" ? "تكرار في الاسم أو الـ MAC" : "فشل الإضافة",
        });
      }
    }
  } else {
    for (const host of fresh) skipped.push({ ipAddress: host.ipAddress, reason: "addDiscovered=false" });
  }

  /* 4) التسجيل في audit_log */
  await audit({
    actorType: "USER",
    actorId: actor ?? "api",
    action: "NETWORK_SCAN",
    entityType: "DEVICE",
    details: {
      subnet,
      hostsFound: discovered.length,
      added: added.length,
      skipped: skipped.length,
      alreadyKnown: alreadyKnown.length,
      mode: "SIMULATED",
      note: "No nmap or OS command was executed — simulated discovery per project scope.",
    },
    ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined,
  });

  return ok(
    {
      scanId: `scan-${started.toString(36)}`,
      subnet,
      scannedAt: new Date(started).toISOString(),
      durationMs: Date.now() - started,
      hostsFound: discovered.length,
      discovered: discovered.map((d) => ({
        ipAddress: d.ipAddress,
        macAddress: d.macAddress,
        guessedType: d.guessedType,
        manufacturer: d.manufacturer,
        openPorts: d.openPorts,
        hostname: d.hostname,
        confidence: d.confidence,
      })),
      added,
      alreadyKnown,
      skipped,
      mode: "SIMULATED",
    },
    addDiscovered
      ? `تم السكان — ${discovered.length} مضيف، اتضاف ${added.length}.`
      : `تم السكان — ${discovered.length} مضيف (بدون إضافة).`,
  );
});
