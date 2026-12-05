import { describe, expect, it } from "vitest";
import { RESPONSE_STATUS_VALUES } from "../src/db/schema";

type ResponseStatus = (typeof RESPONSE_STATUS_VALUES)[number];

function isTimeConsistent(
  startedAt: Date | null,
  completedAt: Date | null,
): boolean {
  return (
    completedAt === null ||
    startedAt === null ||
    completedAt.getTime() >= startedAt.getTime()
  );
}

describe("Response Action Contract", () => {
  it("contains all approved response statuses", () => {
    expect(RESPONSE_STATUS_VALUES).toEqual([
      "PENDING",
      "IN_PROGRESS",
      "COMPLETED",
      "FAILED",
      "CANCELLED",
    ]);
  });

  it("accepts all defined response statuses", () => {
    const statuses: ResponseStatus[] = [
      "PENDING",
      "IN_PROGRESS",
      "COMPLETED",
      "FAILED",
      "CANCELLED",
    ];

    expect(statuses).toHaveLength(5);
    expect(statuses.every((status) =>
      (RESPONSE_STATUS_VALUES as readonly string[]).includes(status)
    )).toBe(true);
  });

  describe("Response Action Time Consistency", () => {
    const start = new Date("2026-12-05T08:00:00Z");
    const earlier = new Date("2026-12-05T07:00:00Z");
    const later = new Date("2026-12-05T09:00:00Z");

    it("accepts completedAt after startedAt", () => {
      expect(isTimeConsistent(start, later)).toBe(true);
    });

    it("rejects completedAt before startedAt", () => {
      expect(isTimeConsistent(start, earlier)).toBe(false);
    });

    it("accepts null completedAt", () => {
      expect(isTimeConsistent(start, null)).toBe(true);
    });

    it("accepts null startedAt", () => {
      expect(isTimeConsistent(null, later)).toBe(true);
    });
  });
});
