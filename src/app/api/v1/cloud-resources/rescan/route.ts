/**
 * ================================================================
 *  POST /api/v1/cloud-resources/rescan
 * ================================================================
 *  Real AWS inventory scan (read-only). Uses instance IAM role via AWS CLI.
 */

import type { NextRequest } from "next/server";
import { z } from "zod";
import { execFileSync } from "node:child_process";
import { db } from "@/db";
import { cloudResource } from "@/db/schema";
import { ok, fail } from "@/lib/envelope";
import { withErrorHandling } from "@/lib/api-error";
import { audit } from "@/lib/audit";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const rescanSchema = z.object({
  actor: z.string().min(1).max(100).optional(),
});

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "eu-north-1";

type Row = {
  resourceName: string;
  resourceType: "EC2" | "S3" | "IAM" | "LAMBDA" | "RDS" | "VPC" | "CLOUDFRONT" | "OTHER";
  provider: "AWS";
  providerResourceId: string;
  region: string;
  environment: "PRODUCTION";
  status: "ACTIVE" | "INACTIVE" | "TERMINATED" | "ERROR";
  tags: Record<string, unknown>;
  lastScannedAt: Date;
};

function aws(args: string[]): any {
  const out = execFileSync("aws", args, { encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out);
}

function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

function nameFromTags(tags: any[] | undefined, fallback: string): string {
  const t = (tags || []).find((x: any) => x.Key === "Name" || x.key === "Name");
  return (t?.Value || t?.value || fallback).toString().slice(0, 150);
}

function tagsObj(tags: any[] | undefined): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const t of tags || []) {
    const k = t.Key || t.key;
    const v = t.Value || t.value;
    if (k) o[String(k)] = String(v ?? "");
  }
  return o;
}

function ec2Status(s: string | undefined): Row["status"] {
  if (s === "running") return "ACTIVE";
  if (s === "stopped") return "INACTIVE";
  if (s === "terminated") return "TERMINATED";
  return "ERROR";
}

function collect(): Row[] {
  const now = new Date();
  const rows: Row[] = [];

  // EC2 instances
  rows.push(...safe(() => {
    const data = aws(["ec2", "describe-instances", "--region", REGION, "--output", "json"]);
    const out: Row[] = [];
    for (const r of data.Reservations || []) {
      for (const i of r.Instances || []) {
        out.push({
          resourceName: nameFromTags(i.Tags, i.InstanceId),
          resourceType: "EC2",
          provider: "AWS",
          providerResourceId: i.InstanceId,
          region: REGION,
          environment: "PRODUCTION",
          status: ec2Status(i.State?.Name),
          tags: tagsObj(i.Tags),
          lastScannedAt: now,
        });
      }
    }
    return out;
  }, []));

  // VPCs
  rows.push(...safe(() => {
    const data = aws(["ec2", "describe-vpcs", "--region", REGION, "--output", "json"]);
    return (data.Vpcs || []).map((v: any) => ({
      resourceName: nameFromTags(v.Tags, v.VpcId),
      resourceType: "VPC" as const,
      provider: "AWS" as const,
      providerResourceId: v.VpcId,
      region: REGION,
      environment: "PRODUCTION" as const,
      status: (v.State === "available" ? "ACTIVE" : "INACTIVE") as Row["status"],
      tags: { ...tagsObj(v.Tags), cidr: v.CidrBlock, isDefault: v.IsDefault },
      lastScannedAt: now,
    }));
  }, []));

  // RDS
  rows.push(...safe(() => {
    const data = aws(["rds", "describe-db-instances", "--region", REGION, "--output", "json"]);
    return (data.DBInstances || []).map((d: any) => ({
      resourceName: d.DBInstanceIdentifier,
      resourceType: "RDS" as const,
      provider: "AWS" as const,
      providerResourceId: d.DBInstanceArn || d.DBInstanceIdentifier,
      region: REGION,
      environment: "PRODUCTION" as const,
      status: (d.DBInstanceStatus === "available" ? "ACTIVE" : d.DBInstanceStatus === "stopped" ? "INACTIVE" : "ERROR") as Row["status"],
      tags: { engine: d.Engine, class: d.DBInstanceClass },
      lastScannedAt: now,
    }));
  }, []));

  // S3 (global)
  rows.push(...safe(() => {
    const data = aws(["s3api", "list-buckets", "--output", "json"]);
    return (data.Buckets || []).map((b: any) => ({
      resourceName: b.Name,
      resourceType: "S3" as const,
      provider: "AWS" as const,
      providerResourceId: `arn:aws:s3:::${b.Name}`,
      region: "global",
      environment: "PRODUCTION" as const,
      status: "ACTIVE" as const,
      tags: {},
      lastScannedAt: now,
    }));
  }, []));

  // Lambda
  rows.push(...safe(() => {
    const data = aws(["lambda", "list-functions", "--region", REGION, "--output", "json"]);
    return (data.Functions || []).map((f: any) => ({
      resourceName: f.FunctionName,
      resourceType: "LAMBDA" as const,
      provider: "AWS" as const,
      providerResourceId: f.FunctionArn || f.FunctionName,
      region: REGION,
      environment: "PRODUCTION" as const,
      status: (f.State === "Active" ? "ACTIVE" : f.State === "Inactive" ? "INACTIVE" : "ERROR") as Row["status"],
      tags: { runtime: f.Runtime },
      lastScannedAt: now,
    }));
  }, []));

  // CloudFront (global)
  rows.push(...safe(() => {
    const data = aws(["cloudfront", "list-distributions", "--output", "json"]);
    const items = data.DistributionList?.Items || [];
    return items.map((d: any) => ({
      resourceName: (d.Aliases?.Items?.[0] || d.DomainName || d.Id) as string,
      resourceType: "CLOUDFRONT" as const,
      provider: "AWS" as const,
      providerResourceId: d.ARN || d.Id,
      region: "global",
      environment: "PRODUCTION" as const,
      status: (d.Enabled ? "ACTIVE" : "INACTIVE") as Row["status"],
      tags: { domain: d.DomainName },
      lastScannedAt: now,
    }));
  }, []));

  // Load balancers -> OTHER
  rows.push(...safe(() => {
    const data = aws(["elbv2", "describe-load-balancers", "--region", REGION, "--output", "json"]);
    return (data.LoadBalancers || []).map((lb: any) => ({
      resourceName: lb.LoadBalancerName,
      resourceType: "OTHER" as const,
      provider: "AWS" as const,
      providerResourceId: lb.LoadBalancerArn || lb.LoadBalancerName,
      region: REGION,
      environment: "PRODUCTION" as const,
      status: (lb.State?.Code === "active" ? "ACTIVE" : "INACTIVE") as Row["status"],
      tags: { kind: "LoadBalancer", type: lb.Type },
      lastScannedAt: now,
    }));
  }, []));

  // IAM users -> IAM
  rows.push(...safe(() => {
    const data = aws(["iam", "list-users", "--output", "json"]);
    return (data.Users || []).map((u: any) => ({
      resourceName: u.UserName,
      resourceType: "IAM" as const,
      provider: "AWS" as const,
      providerResourceId: u.Arn || u.UserId,
      region: "global",
      environment: "PRODUCTION" as const,
      status: "ACTIVE" as const,
      tags: { kind: "User" },
      lastScannedAt: now,
    }));
  }, []));

  // IAM roles (CloudGuard only to keep it relevant)
  rows.push(...safe(() => {
    const data = aws(["iam", "list-roles", "--output", "json"]);
    return (data.Roles || [])
      .filter((r: any) => /cloudguard|CloudGuard/i.test(r.RoleName || ""))
      .map((r: any) => ({
        resourceName: r.RoleName,
        resourceType: "IAM" as const,
        provider: "AWS" as const,
        providerResourceId: r.Arn || r.RoleId,
        region: "global",
        environment: "PRODUCTION" as const,
        status: "ACTIVE" as const,
        tags: { kind: "Role" },
        lastScannedAt: now,
      }));
  }, []));

  return rows;
}

export const POST = withErrorHandling(async (req: NextRequest) => {
  const payload = await req.json().catch(() => ({}));
  const parsed = rescanSchema.safeParse(payload ?? {});
  const actor = parsed.success ? (parsed.data.actor ?? "api") : "api";

  let rows: Row[];
  try {
    rows = collect();
  } catch (e: any) {
    return fail("INTERNAL_ERROR", `AWS scan failed: ${e?.message || "unknown error"}`, [], 500);
  }

  const now = new Date();
  for (const r of rows) {
    await db
      .insert(cloudResource)
      .values({ ...r, updatedAt: now, createdAt: now })
      .onConflictDoUpdate({
        target: cloudResource.providerResourceId,
        set: {
          resourceName: r.resourceName,
          resourceType: r.resourceType,
          region: r.region,
          environment: r.environment,
          status: r.status,
          tags: r.tags,
          lastScannedAt: now,
          updatedAt: now,
        },
      });
  }

  const all = await db.select().from(cloudResource).where(sql`environment != 'SIMULATION'`);

  await audit({
    actorType: "USER",
    actorId: actor,
    action: "RESCAN_CLOUD_RESOURCES",
    entityType: "OTHER",
    details: { resourceCount: all.length, discovered: rows.length, mode: "AWS_LIVE", region: REGION },
  });

  return ok(
    all.map((r) => ({
      id: r.resourceId,
      resourceName: r.resourceName,
      resourceType: r.resourceType,
      provider: r.provider,
      providerResourceId: r.providerResourceId,
      region: r.region,
      environment: r.environment,
      status: r.status,
      simulated: r.environment === "SIMULATION",
      lastScannedAt: r.lastScannedAt,
    })),
    `Scan complete. ${rows.length} AWS resources synced.`,
  );
});
