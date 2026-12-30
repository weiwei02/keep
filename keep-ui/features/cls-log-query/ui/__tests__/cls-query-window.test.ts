import { defaultWindow, splitTopicNames } from "../cls-query-window";
import { AlertDto } from "@/entities/alerts/model";

function alert(partial: Partial<AlertDto>): AlertDto {
  return {
    id: "a1",
    event_id: "e1",
    name: "n",
    status: "firing",
    lastReceived: new Date("2026-12-30T04:00:00Z"),
    environment: "prod",
    source: ["tencent-cls"],
    pushed: false,
    fingerprint: "fp",
    ...partial,
  } as AlertDto;
}

const HALF_HOUR = 30 * 60 * 1000;

describe("cls query window", () => {
  it("uses current firing start minus 30m and resolve plus 30m for a resolved alert", () => {
    const start = Date.parse("2026-12-30T13:39:10.000Z");
    const resolved = Date.parse("2026-12-30T13:46:00.000Z");
    const win = defaultWindow(
      alert({
        status: "resolved" as AlertDto["status"],
        lastReceived: new Date(resolved),
        startedAt: "2026-12-30 07:12:15.059000",
        firstTimestamp: "2026-12-30 07:12:15.059000",
        firingStartTime: null,
        raw_logs_from: Date.parse("2026-12-30T13:41:51.000Z"),
        raw_logs_to: Date.parse("2026-12-30T13:47:51.000Z"),
      }),
      {
        nowMs: Date.parse("2026-12-30T14:00:00.000Z"),
        audits: [
          {
            action: "alert automatically resolved",
            description: "Alert recieved from provider with status resolved",
            timestamp: "2026-12-30T13:46:00.000Z",
          },
          {
            action: "alert was triggered",
            description: "Alert recieved from provider with status firing",
            timestamp: "2026-12-30T13:39:10.000Z",
          },
        ],
      }
    );
    expect(win.fromMs).toBe(start - HALF_HOUR);
    expect(win.toMs).toBe(resolved + HALF_HOUR);
    expect(win.fromMs).not.toBe(Date.parse("2026-12-30T13:41:51.000Z"));
    expect(win.toMs).not.toBe(Date.parse("2026-12-30T13:47:51.000Z"));
  });

  it("uses now as To for a still-firing alert", () => {
    const start = Date.parse("2026-12-30T13:39:10.026Z");
    const nowMs = Date.parse("2026-12-30T14:00:00.000Z");
    const win = defaultWindow(
      alert({
        status: "firing" as AlertDto["status"],
        lastReceived: new Date("2026-12-30T13:50:00.000Z"),
        firingStartTime: "2026-12-30T13:39:10.000Z",
        startedAt: "2026-12-30 07:12:15.059000",
        firstTimestamp: "2026-12-30 07:12:15.059000",
        raw_logs_from: Date.parse("2026-12-30T13:41:51.000Z"),
        raw_logs_to: Date.parse("2026-12-30T13:47:51.000Z"),
      }),
      {
        nowMs,
        audits: [
          {
            action: "alert was triggered",
            description: "Alert recieved from provider with status firing",
            timestamp: "2026-12-30T13:39:10.026919",
          },
        ],
      }
    );
    expect(win.fromMs).toBe(start - HALF_HOUR);
    expect(win.toMs).toBe(nowMs);
  });

  it("does not default to raw_logs_from/to", () => {
    const rawFrom = 1_700_000_000_000;
    const rawTo = 1_700_000_360_000;
    const start = Date.parse("2026-12-30T13:39:10.000Z");
    const nowMs = Date.parse("2026-12-30T14:00:00.000Z");
    const win = defaultWindow(
      alert({
        raw_logs_from: rawFrom,
        raw_logs_to: rawTo,
        firingStartTime: "2026-12-30T13:39:10.000Z",
        lastReceived: new Date("2026-12-30T13:50:00.000Z"),
      }),
      { nowMs }
    );
    expect(win.fromMs).toBe(start - HALF_HOUR);
    expect(win.toMs).toBe(nowMs);
    expect(win.fromMs).not.toBe(rawFrom);
    expect(win.toMs).not.toBe(rawTo);
  });

  it("does not use firstTimestamp or startedAt for a reused fingerprint", () => {
    const start = Date.parse("2026-12-30T13:39:10.000Z");
    const resolved = Date.parse("2026-12-30T13:46:00.000Z");
    const first = Date.parse("2026-12-30T07:12:15.059Z");
    const win = defaultWindow(
      alert({
        status: "resolved" as AlertDto["status"],
        lastReceived: new Date(resolved),
        startedAt: "2026-12-30T07:12:15.059Z",
        firstTimestamp: "2026-12-30T07:12:15.059Z",
        firingStartTime: null,
      }),
      {
        nowMs: Date.parse("2026-12-30T14:00:00.000Z"),
        audits: [
          {
            action: "alert was triggered",
            description: "Alert recieved from provider with status firing",
            timestamp: "2026-12-30T13:39:10.000Z",
          },
          {
            action: "alert automatically resolved",
            description: "Alert recieved from provider with status resolved",
            timestamp: "2026-12-30T13:46:00.000Z",
          },
        ],
      }
    );
    expect(win.fromMs).toBe(start - HALF_HOUR);
    expect(win.fromMs).not.toBe(first - HALF_HOUR);
    expect(win.toMs).toBe(resolved + HALF_HOUR);
  });

  it("splits comma-separated topic names", () => {
    expect(splitTopicNames("cube-stat-log,cube-stat-zy-log")).toEqual([
      "cube-stat-log",
      "cube-stat-zy-log",
    ]);
  });
});
