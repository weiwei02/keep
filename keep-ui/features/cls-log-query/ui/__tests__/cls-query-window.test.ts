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

describe("cls query window", () => {
  it("prefers raw_logs_from/to over last firing time", () => {
    const win = defaultWindow(
      alert({
        raw_logs_from: 1_700_000_000_000,
        raw_logs_to: 1_700_000_360_000,
        lastReceived: new Date("2026-12-30T04:00:00Z"),
      })
    );
    expect(win.fromMs).toBe(1_700_000_000_000);
    expect(win.toMs).toBe(1_700_000_360_000);
  });

  it("falls back to last firing time when raw log window is missing", () => {
    const firing = new Date("2026-12-30T04:00:00Z").getTime();
    const win = defaultWindow(
      alert({
        lastReceived: new Date(firing),
      })
    );
    expect(win.fromMs).toBe(firing - 30 * 60 * 1000);
    expect(win.toMs).toBe(firing + 30 * 60 * 1000);
  });

  it("splits comma-separated topic names", () => {
    expect(splitTopicNames("cube-stat-log,cube-stat-zy-log")).toEqual([
      "cube-stat-log",
      "cube-stat-zy-log",
    ]);
  });
});
