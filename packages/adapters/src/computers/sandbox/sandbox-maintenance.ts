import type { AdapterContext } from "@rakazo/adapter-kit";

/** Short budget for control-plane probes and reconnects after a dead handle. */
export const SANDBOX_RUNNING_CONNECT_TIMEOUT_MS = 15_000;

const MAINTENANCE_OPERATIONS = new Set(["computer.control-expire", "computer.sleep"]);

/** Jobs that must not resume a paused sandbox just to revoke control or sleep it. */
export function isSandboxMaintenanceOperation(context: AdapterContext): boolean {
  return MAINTENANCE_OPERATIONS.has(context.operationId);
}

export const CONTROL_EXPIRE_MAX_DEFERS = 5;
export const CONTROL_EXPIRE_RETRY_MS = 30_000;
export const COMPUTER_SLEEP_MAX_DEFERS = 5;

export function controlExpireBackoffMs(deferCount: number): number {
  return CONTROL_EXPIRE_RETRY_MS * 2 ** Math.min(deferCount, 4);
}

export function computerSleepBackoffMs(deferCount: number): number {
  return CONTROL_EXPIRE_RETRY_MS * 2 ** Math.min(deferCount, 4);
}