import { AlertDto } from "@/entities/alerts/model";

const HOUR_MS = 60 * 60 * 1000;
const HALF_HOUR_MS = 30 * 60 * 1000;

export function splitTopicNames(topicName?: string | null): string[] {
  return String(topicName || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseMs(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 10_000_000_000 ? value * 1000 : value;
  }
  const ms = new Date(String(value)).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function lastFiringMs(alert?: AlertDto | null): number | undefined {
  if (!alert) return undefined;
  const extra = alert as AlertDto & {
    firingStartTime?: unknown;
    startedAt?: unknown;
  };
  return (
    parseMs(extra.firingStartTime) ||
    parseMs(alert.lastReceived) ||
    parseMs(extra.startedAt)
  );
}

/** Prefer raw_logs_from/to; otherwise last firing time ± 30 minutes. */
export function defaultWindow(alert?: AlertDto | null): {
  fromMs?: number;
  toMs?: number;
} {
  const from = parseMs(alert?.raw_logs_from);
  const to = parseMs(alert?.raw_logs_to);
  if (from && to && to >= from) {
    return { fromMs: from, toMs: to };
  }
  const center = lastFiringMs(alert);
  if (center) {
    return { fromMs: center - HALF_HOUR_MS, toMs: center + HALF_HOUR_MS };
  }
  if (alert) return {};
  const now = Date.now();
  return { fromMs: now - HOUR_MS, toMs: now };
}
