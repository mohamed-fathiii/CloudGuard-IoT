import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(),
    update: vi.fn(),
    insert: vi.fn(),
  },
}));

vi.mock("@/lib/audit", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

import { db } from "@/db";
import { audit } from "@/lib/audit";
import { device, responseAction } from "@/db/schema";
import {
  maybeAutoIsolate,
  AUTO_ISOLATE_THRESHOLD,
} from "@/lib/incidents";

const mockedDb = vi.mocked(db) as unknown as {
  select: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  insert: ReturnType<typeof vi.fn>;
};

const mockedAudit = vi.mocked(audit);

function mockSelect(result: unknown[]) {
  const limit = vi.fn().mockResolvedValue(result);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });

  mockedDb.select.mockReturnValue({ from });

  return { limit, where };
}


function mockUpdate() {
  const returning = vi.fn().mockResolvedValue([
    { deviceId: "device-001" },
  ]);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });

  mockedDb.update.mockReturnValue({ set });

  return { set, where, returning };
}


function mockInsert() {
  const values = vi.fn().mockResolvedValue(undefined);

  mockedDb.insert.mockReturnValue({ values });

  return { values };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Automatic Device Isolation - DRY RUN", () => {
  it("does not isolate when deviceId is null", async () => {
    const result = await maybeAutoIsolate({
      deviceId: null,
      riskScore: 95,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
    expect(mockedDb.select).not.toHaveBeenCalled();
    expect(mockedDb.update).not.toHaveBeenCalled();
    expect(mockedDb.insert).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("does not isolate when risk score is below threshold", async () => {
    const result = await maybeAutoIsolate({
      deviceId: "device-001",
      riskScore: AUTO_ISOLATE_THRESHOLD - 1,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
    expect(mockedDb.select).not.toHaveBeenCalled();
    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it("does not isolate when device does not exist", async () => {
    mockSelect([]);

    const result = await maybeAutoIsolate({
      deviceId: "missing-device",
      riskScore: 95,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
    expect(mockedDb.update).not.toHaveBeenCalled();
    expect(mockedDb.insert).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("does not isolate a real device", async () => {
    mockSelect([
      {
        deviceId: "device-001",
        isSimulated: false,
      },
    ]);

    const result = await maybeAutoIsolate({
      deviceId: "device-001",
      riskScore: 95,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
    expect(mockedDb.update).not.toHaveBeenCalled();
    expect(mockedDb.insert).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });


it("rejects NaN and infinite risk scores", async () => {
  const invalidScores = [NaN, Infinity, -Infinity];

  for (const riskScore of invalidScores) {
    const result = await maybeAutoIsolate({
      deviceId: "device-001",
      riskScore,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
  }

  expect(mockedDb.select).not.toHaveBeenCalled();
  expect(mockedDb.update).not.toHaveBeenCalled();
  expect(mockedDb.insert).not.toHaveBeenCalled();
  expect(mockedAudit).not.toHaveBeenCalled();
});

it("does not create an action if the simulated device update affects no rows", async () => {
  mockSelect([
    {
      deviceId: "device-001",
      isSimulated: true,
    },
  ]);

  const returning = vi.fn().mockResolvedValue([]);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });

  mockedDb.update.mockReturnValue({ set });

  const result = await maybeAutoIsolate({
    deviceId: "device-001",
    riskScore: 95,
    incidentId: "incident-001",
  });

  expect(result).toBe(false);
  expect(where).toHaveBeenCalled();
  expect(mockedDb.insert).not.toHaveBeenCalled();
  expect(mockedAudit).not.toHaveBeenCalled();
});


  it("automatically isolates a simulated device at the threshold", async () => {
    mockSelect([
      {
        deviceId: "device-001",
        isSimulated: true,
      },
    ]);

    const { set } = mockUpdate();
    const { values } = mockInsert();

    const result = await maybeAutoIsolate({
      deviceId: "device-001",
      riskScore: AUTO_ISOLATE_THRESHOLD,
      incidentId: "incident-001",
    });

    expect(result).toBe(true);

    expect(mockedDb.update).toHaveBeenCalledWith(device);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "COMPROMISED",
      }),
    );

    expect(mockedDb.insert).toHaveBeenCalledWith(responseAction);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        incidentId: "incident-001",
        actionType: "ISOLATE_DEVICE",
        status: "COMPLETED",
        isAutomated: true,
        performedBy: "SYSTEM",
      }),
    );

    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "SYSTEM",
        actorId: "auto-response",
        action: "AUTO_ISOLATE_DEVICE",
        entityType: "DEVICE",
        entityId: "device-001",
        details: expect.objectContaining({
          riskScore: AUTO_ISOLATE_THRESHOLD,
          mode: "SIMULATED",
        }),
      }),
    );
  });

  it("does not isolate when risk score is exactly below threshold", async () => {
    mockSelect([
      {
        deviceId: "device-001",
        isSimulated: true,
      },
    ]);

    const result = await maybeAutoIsolate({
      deviceId: "device-001",
      riskScore: AUTO_ISOLATE_THRESHOLD - 1,
      incidentId: "incident-001",
    });

    expect(result).toBe(false);
    expect(mockedDb.update).not.toHaveBeenCalled();
    expect(mockedDb.insert).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });
});
