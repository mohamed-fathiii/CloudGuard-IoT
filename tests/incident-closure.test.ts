import { describe, expect, it } from "vitest";
import { INCIDENT_STATUS_VALUES } from "../src/db/schema";

const FINAL_STATUSES = [
  "RESOLVED",
  "CLOSED",
  "FALSE_POSITIVE",
] as const;

function isClosureConsistent(
  status: (typeof INCIDENT_STATUS_VALUES)[number],
  closedAt: Date | null,
): boolean {
  const isFinal = (FINAL_STATUSES as readonly string[]).includes(status);

  return isFinal ? closedAt !== null : closedAt === null;
}

describe("Incident Closure Rules", () => {
  it.each(["OPEN", "INVESTIGATING", "CONTAINED"] as const)(
    "%s must not have closedAt",
    (status) => {
      expect(isClosureConsistent(status, null)).toBe(true);
      expect(isClosureConsistent(status, new Date())).toBe(false);
    },
  );

  it.each(["RESOLVED", "CLOSED", "FALSE_POSITIVE"] as const)(
    "%s must have closedAt",
    (status) => {
      expect(isClosureConsistent(status, new Date())).toBe(true);
      expect(isClosureConsistent(status, null)).toBe(false);
    },
  );
});
