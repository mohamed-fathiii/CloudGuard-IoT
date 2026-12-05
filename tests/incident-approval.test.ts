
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
  },
}));

vi.mock("@/lib/audit", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

import { db } from "@/db";
import { audit } from "@/lib/audit";
import { responseAction } from "@/db/schema";
import {
  approveAction,
  rejectAction,
} from "@/lib/incidents";

const mockedDb = vi.mocked(db) as unknown as {
  select: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};

const mockedAudit = vi.mocked(audit);

const pendingAction = {
  actionId: "action-001",
  incidentId: "incident-001",
  actionType: "ISOLATE_DEVICE",
  description: "Simulated device isolation",
  status: "PENDING",
  isAutomated: false,
  performedBy: "SYSTEM",
};

function mockSelect(result: unknown[]) {
  const limit = vi.fn().mockResolvedValue(result);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });

  mockedDb.select.mockReturnValue({ from });
}

function mockUpdate(result: unknown[]) {
  const returning = vi.fn().mockResolvedValue(result);
  const where = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where });

  mockedDb.update.mockReturnValue({ set });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Incident Response Approval", () => {
  it("approves a pending action using DRY_RUN", async () => {
    const updatedAction = {
      ...pendingAction,
      status: "COMPLETED",
      performedBy: "admin",
    };

    mockSelect([pendingAction]);
    mockUpdate([updatedAction]);

    const result = await approveAction({
      actionId: "action-001",
      performedBy: "admin",
      mode: "DRY_RUN",
      comment: "Test approval",
    });

    expect(result.status).toBe("COMPLETED");
    expect(result.performedBy).toBe("admin");
    expect(mockedDb.update).toHaveBeenCalledWith(responseAction);
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "APPROVE_RESPONSE_ACTION",
        entityId: "action-001",
        details: expect.objectContaining({
          mode: "DRY_RUN",
          simulated: true,
        }),
      }),
    );
  });

  it("does not allow real execution in MVP", async () => {
    await expect(
      approveAction({
        actionId: "action-001",
        performedBy: "admin",
        mode: "EXECUTED",
      }),
    ).rejects.toThrow("UNSUPPORTED_MODE");

    expect(mockedDb.select).not.toHaveBeenCalled();
    expect(mockedDb.update).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("does not approve an action that does not exist", async () => {
    mockSelect([]);

    await expect(
      approveAction({
        actionId: "missing-action",
        performedBy: "admin",
        mode: "DRY_RUN",
      }),
    ).rejects.toThrow("NOT_FOUND");

    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it("does not approve an action that is not pending", async () => {
    mockSelect([
      {
        ...pendingAction,
        status: "COMPLETED",
      },
    ]);

    await expect(
      approveAction({
        actionId: "action-001",
        performedBy: "admin",
        mode: "DRY_RUN",
      }),
    ).rejects.toThrow("CONFLICT");

    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it("handles concurrent approval attempts safely", async () => {
    mockSelect([pendingAction]);
    mockUpdate([]);

    await expect(
      approveAction({
        actionId: "action-001",
        performedBy: "admin",
        mode: "DRY_RUN",
      }),
    ).rejects.toThrow("CONFLICT");

    expect(mockedAudit).not.toHaveBeenCalled();
  });
});

describe("Incident Response Rejection", () => {
  it("rejects a pending action", async () => {
    const rejectedAction = {
      ...pendingAction,
      status: "CANCELLED",
      performedBy: "admin",
    };

    mockSelect([pendingAction]);
    mockUpdate([rejectedAction]);

    const result = await rejectAction({
      actionId: "action-001",
      performedBy: "admin",
      comment: "False alarm",
    });

    expect(result.status).toBe("CANCELLED");
    expect(result.performedBy).toBe("admin");
    expect(mockedDb.update).toHaveBeenCalledWith(responseAction);
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "REJECT_RESPONSE_ACTION",
        entityId: "action-001",
      }),
    );
  });

  it("does not reject an action that does not exist", async () => {
    mockSelect([]);

    await expect(
      rejectAction({
        actionId: "missing-action",
        performedBy: "admin",
      }),
    ).rejects.toThrow("NOT_FOUND");

    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it("does not reject an action that is not pending", async () => {
    mockSelect([
      {
        ...pendingAction,
        status: "COMPLETED",
      },
    ]);

    await expect(
      rejectAction({
        actionId: "action-001",
        performedBy: "admin",
      }),
    ).rejects.toThrow("CONFLICT");

    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it("handles concurrent rejection attempts safely", async () => {
    mockSelect([pendingAction]);
    mockUpdate([]);

    await expect(
      rejectAction({
        actionId: "action-001",
        performedBy: "admin",
      }),
    ).rejects.toThrow("CONFLICT");

    expect(mockedAudit).not.toHaveBeenCalled();
  });
});
