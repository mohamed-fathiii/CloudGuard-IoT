import { describe, expect, it } from "vitest";
import { INCIDENT_STATUS_VALUES } from "../src/db/schema";

describe("Incident Lifecycle Contract", () => {
  it("contains all approved incident statuses", () => {
    expect(INCIDENT_STATUS_VALUES).toEqual([
      "OPEN",
      "INVESTIGATING",
      "CONTAINED",
      "RESOLVED",
      "CLOSED",
      "FALSE_POSITIVE",
    ]);
  });
});
