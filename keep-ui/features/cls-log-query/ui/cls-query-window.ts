import { AlertDto } from "@/entities/alerts/model";

const HOUR_MS = 60 * 60 * 1000;
const HALF_HOUR_MS = 30 * 60 * 1000;

export type QueryWindowAudit = {
  action?: string | null;
  description?: string | null;
  timestamp?: unknown;
};

export type DefaultWindowOptions = {
  audits?: QueryWindowAudit[] | null;
  nowMs?: number;
};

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
  const raw = String(value).trim();
  // Keep audit timestamps are UTC but often omit the trailing Z.
  const normalized =
    raw.includes("T") && !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? `${raw}Z` : raw;
  const ms = new Date(normalized).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function isResolvedStatus(status: unknown): boolean {
  return String(status || "").toLowerCase() === "resolved";
}

function auditText(event: QueryWindowAudit): string {
  return `${event.action || ""} ${event.description || ""}`.toLowerCase();
}

function isTriggerAudit(event: QueryWindowAudit): boolean {
  const text = auditText(event);
  return text.includes("alert was triggered") || text.includes("status firing");
}

function isResolveAudit(event: QueryWindowAudit): boolean {
  const text = auditText(event);
  return (
    text.includes("automatically resolved") ||
    text.includes("status resolved") ||
    text.includes("reported recovery")
  );
}

function latestAuditMs(
  audits: QueryWindowAudit[] | null | undefined,
  pred: (event: QueryWindowAudit) => boolean,
  notAfterMs?: number
): number | undefined {
  let latest: number | undefined;
  for (const event of audits || []) {
    if (!pred(event)) continue;
    const ms = parseMs(event.timestamp);
    if (!ms) continue;
    if (notAfterMs != null && ms > notAfterMs) continue;
    if (latest == null || ms > latest) latest = ms;
  }
  return latest;
}

function currentFiringStartMs(
  alert: AlertDto,
  audits?: QueryWindowAudit[] | null,
  resolveMs?: number
): number | undefined {
  const extra = alert as AlertDto & { firingStartTime?: unknown };
  return (
    latestAuditMs(audits, isTriggerAudit, resolveMs) ||
    parseMs(extra.firingStartTime) ||
    (isResolvedStatus(alert.status) ? undefined : parseMs(alert.lastReceived))
  );
}

/** Default detail-page window: current episode start-30m to resolve+30m, or now if still firing. */
export function defaultWindow(
  alert?: AlertDto | null,
  options?: DefaultWindowOptions
): {
  fromMs?: number;
  toMs?: number;
} {
  if (!alert) {
    const now = options?.nowMs ?? Date.now();
    return { fromMs: now - HOUR_MS, toMs: now };
  }

  const now = options?.nowMs ?? Date.now();
  const resolved = isResolvedStatus(alert.status);
  const resolveMs = resolved
    ? latestAuditMs(options?.audits, isResolveAudit) || parseMs(alert.lastReceived)
    : undefined;
  const startMs = currentFiringStartMs(alert, options?.audits, resolveMs);
  if (!startMs) return {};

  if (resolved) {
    if (!resolveMs) return {};
    return { fromMs: startMs - HALF_HOUR_MS, toMs: resolveMs + HALF_HOUR_MS };
  }
  return { fromMs: startMs - HALF_HOUR_MS, toMs: now };
}
