import { describe, expect, it } from "vitest";
import {
  controlExpireBackoffMs,
  CONTROL_EXPIRE_MAX_DEFERS,
  isSandboxMaintenanceOperation,
} from "./sandbox-maintenance.js";

describe("sandbox maintenance operations", () => {
  it("marks control-expire and sleep as maintenance", () => {
    expect(
      isSandboxMaintenanceOperation({
        operationId: "computer.control-expire",
        traceId: "t",
        spaceId: "s",
        userId: "u",
        signal: new AbortController().signal,
      }),
    ).toBe(true);
    expect(
      isSandboxMaintenanceOperation({
        operationId: "computer.sleep",
        traceId: "t",
        spaceId: "s",
        userId: "u",
        signal: new AbortController().signal,
      }),
    ).toBe(true);
    expect(
      isSandboxMaintenanceOperation({
        operationId: "run.continue",
        traceId: "t",
        spaceId: "s",
        userId: "u",
        signal: new AbortController().signal,
      }),
    ).toBe(false);
  });

  it("grows control-expire backoff and caps defer retries", () => {
    expect(controlExpireBackoffMs(0)).toBe(30_000);
    expect(controlExpireBackoffMs(1)).toBe(60_000);
    expect(CONTROL_EXPIRE_MAX_DEFERS).toBe(5);
  });
});