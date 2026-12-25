"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Button,
  Textarea,
  TextInput,
  Select,
  SelectItem,
  Title,
} from "@tremor/react";
import { useApi } from "@/shared/lib/hooks/useApi";
import { showErrorToast } from "@/shared/ui";
import { AlertDto } from "@/entities/alerts/model";

export type ClsSearchResult = {
  region: string;
  topic_id: string;
  topic_name?: string;
  query: string;
  from_ms: number;
  to_ms: number;
  limit: number;
  results: Array<{
    time?: number;
    source?: string;
    log_json?: string;
    raw_log?: string;
  }>;
  analysis_results: Array<Record<string, unknown>>;
  context: string;
  list_over: boolean;
  analysis: boolean;
};

type ClsTopic = { topic_name: string; topic_id: string };
type ChartPoint = { ts: string; count: number };

const HOUR_MS = 60 * 60 * 1000;
const HALF_HOUR_MS = 30 * 60 * 1000;

function msToLocalInput(ms?: number | null): string {
  if (!ms) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToMs(value: string): number | undefined {
  if (!value) return undefined;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

function formatTs(ms?: number): string {
  if (!ms) return "-";
  return new Date(ms).toLocaleString();
}

function previewLog(item: ClsSearchResult["results"][number]): string {
  const raw = item.log_json || item.raw_log || "";
  return raw.length > 800 ? `${raw.slice(0, 800)}…` : raw;
}

function parseAlertCenterMs(alert?: AlertDto | null): number | undefined {
  if (!alert) return undefined;
  const candidates: unknown[] = [
    alert.lastReceived,
    (alert as any).firingStartTime,
    (alert as any).startedAt,
  ];
  for (const c of candidates) {
    if (c == null || c === "") continue;
    const ms = c instanceof Date ? c.getTime() : new Date(String(c)).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  const from = alert.raw_logs_from;
  const to = alert.raw_logs_to;
  if (typeof from === "number" && typeof to === "number" && to >= from) {
    return Math.floor((from + to) / 2);
  }
  if (typeof from === "number") return from;
  return undefined;
}

/** Alert-nearby 1h window: [center-30m, center+30m]. Standalone: last 1h. */
function defaultWindow(alert?: AlertDto | null): {
  fromMs?: number;
  toMs?: number;
} {
  const center = parseAlertCenterMs(alert);
  if (center) {
    return { fromMs: center - HALF_HOUR_MS, toMs: center + HALF_HOUR_MS };
  }
  if (alert) return {};
  const now = Date.now();
  return { fromMs: now - HOUR_MS, toMs: now };
}

function lucenePart(query: string): string {
  const i = query.indexOf("|");
  return (i >= 0 ? query.slice(0, i) : query).trim();
}

function formatBucketLabel(raw: unknown): string {
  const s = String(raw ?? "");
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return s || "-";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function rowsToChart(
  rows: Array<Record<string, unknown>>
): ChartPoint[] {
  return rows
    .map((row) => {
      const ts = row.ts ?? row.Timestamp ?? row.timestamp;
      const c = row.c ?? row.count ?? row.Count;
      const count = Number(c);
      return {
        ts: formatBucketLabel(ts),
        count: Number.isFinite(count) ? count : 0,
        _sort: Date.parse(String(ts ?? "")) || 0,
      };
    })
    .sort((a, b) => a._sort - b._sort)
    .map(({ ts, count }) => ({ ts, count }));
}

type Props = {
  alert?: AlertDto | null;
  compact?: boolean;
  title?: string;
};

const REGIONS = [
  "ap-guangzhou",
  "ap-shanghai",
  "ap-beijing",
  "ap-nanjing",
  "ap-chongqing",
  "ap-chengdu",
  "ap-hongkong",
  "ap-singapore",
  "ap-tokyo",
  "ap-seoul",
  "ap-jakarta",
  "ap-bangkok",
  "na-ashburn",
  "na-siliconvalley",
  "eu-frankfurt",
];

export function ClsLogQueryPanel({ alert, compact = false, title }: Props) {
  const api = useApi();
  const defaults = useMemo(() => {
    const labels = (alert?.labels || {}) as Record<string, unknown>;
    const region = String(alert?.region || labels.region || "").trim();
    const topicName = String(
      alert?.raw_logs_topic_name ||
        alert?.topic_name ||
        labels.topic_name ||
        ""
    ).trim();
    // Only the alert's own raw-log query. Never invent "*".
    const query = String(alert?.raw_logs_query || "").trim();
    const { fromMs, toMs } = defaultWindow(alert);
    return { region, topicName, query, fromMs, toMs };
  }, [alert]);

  const [region, setRegion] = useState(defaults.region);
  const [topicName, setTopicName] = useState(defaults.topicName);
  const [query, setQuery] = useState(defaults.query);
  const [fromLocal, setFromLocal] = useState(msToLocalInput(defaults.fromMs));
  const [toLocal, setToLocal] = useState(msToLocalInput(defaults.toMs));
  const [limit, setLimit] = useState(50);
  const [topics, setTopics] = useState<ClsTopic[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ClsSearchResult | null>(null);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [contextStack, setContextStack] = useState<string[]>([""]);
  const [autoSearchedFor, setAutoSearchedFor] = useState("");

  useEffect(() => {
    setRegion(defaults.region);
    setTopicName(defaults.topicName);
    setQuery(defaults.query);
    setFromLocal(msToLocalInput(defaults.fromMs));
    setToLocal(msToLocalInput(defaults.toMs));
    setData(null);
    setChartData([]);
    setContextStack([""]);
    setAutoSearchedFor("");
  }, [defaults]);

  useEffect(() => {
    if (!region) {
      setTopics([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setTopicsLoading(true);
      try {
        const resp = await api.get<{ region: string; topics: ClsTopic[] }>(
          `/cls/topics?region=${encodeURIComponent(region)}`
        );
        if (!cancelled) setTopics(resp?.topics || []);
      } catch (error) {
        if (!cancelled) {
          setTopics([]);
          showErrorToast(error, "加载 Topic 列表失败");
        }
      } finally {
        if (!cancelled) setTopicsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [region, api]);

  const topicOptions = useMemo(() => {
    const names = new Set(topics.map((t) => t.topic_name));
    if (topicName && !names.has(topicName)) {
      return [{ topic_name: topicName, topic_id: "" }, ...topics];
    }
    return topics;
  }, [topics, topicName]);

  const fetchHistogram = async (
    regionVal: string,
    topic: string,
    baseQuery: string,
    fromMs?: number,
    toMs?: number
  ) => {
    const lucene = lucenePart(baseQuery);
    if (!lucene) {
      setChartData([]);
      return;
    }
    const histQuery =
      `${lucene} | SELECT histogram(cast(__TIMESTAMP__ as timestamp), interval 1 minute) AS ts, ` +
      `count(*) AS c GROUP BY ts ORDER BY ts LIMIT 10000`;
    try {
      const hist = await api.post<ClsSearchResult>("/cls/search", {
        region: regionVal,
        topic_name: topic,
        query: histQuery,
        from_ms: fromMs,
        to_ms: toMs,
        limit: 100,
        sort: "desc",
      });
      setChartData(rowsToChart(hist.analysis_results || []));
    } catch {
      // Chart is auxiliary; keep log results even if histogram fails.
      setChartData([]);
    }
  };

  const runSearch = async (context = "", resetStack = true) => {
    const q = query.trim();
    if (!region.trim()) {
      showErrorToast(new Error("请选择 region"));
      return;
    }
    if (!topicName.trim()) {
      showErrorToast(new Error("请选择 topic name"));
      return;
    }
    if (!q) {
      showErrorToast(new Error("请填写查询语句（告警默认语句，勿用 *）"));
      return;
    }
    const fromMs = localInputToMs(fromLocal);
    const toMs = localInputToMs(toLocal);
    setLoading(true);
    try {
      const resultPromise = api.post<ClsSearchResult>("/cls/search", {
        region,
        topic_name: topicName.trim(),
        query: q,
        from_ms: fromMs,
        to_ms: toMs,
        limit,
        context,
        sort: "desc",
      });
      const histPromise =
        resetStack && !context
          ? fetchHistogram(region, topicName.trim(), q, fromMs, toMs)
          : Promise.resolve();
      const result = await resultPromise;
      setData(result);
      if (resetStack) setContextStack([""]);
      await histPromise;
    } catch (error) {
      showErrorToast(error, "CLS 查询失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!alert) return;
    const key = `${defaults.region}|${defaults.topicName}|${defaults.query}|${defaults.fromMs}|${defaults.toMs}`;
    if (!defaults.region || !defaults.topicName || !defaults.query) return;
    if (autoSearchedFor === key) return;
    setAutoSearchedFor(key);
    void runSearch("", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alert, defaults, autoSearchedFor]);

  const onNext = async () => {
    if (!data?.context || data.list_over) return;
    setContextStack((prev) => [...prev, data.context]);
    await runSearch(data.context, false);
  };

  const onPrev = async () => {
    if (contextStack.length <= 1) return;
    const nextStack = contextStack.slice(0, -1);
    setContextStack(nextStack);
    await runSearch(nextStack[nextStack.length - 1] || "", false);
  };

  return (
    <div className="space-y-3">
      {title ? <Title>{title}</Title> : null}
      <div className={`grid gap-2 ${compact ? "grid-cols-1" : "grid-cols-2"}`}>
        <div>
          <div className="text-xs text-gray-500 mb-1">Region</div>
          <Select
            value={region || undefined}
            onValueChange={(v) => {
              setRegion(v);
              setTopicName("");
              setData(null);
              setChartData([]);
            }}
            placeholder="选择地域"
          >
            {REGIONS.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </Select>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">Topic</div>
          <Select
            value={topicName || undefined}
            onValueChange={setTopicName}
            placeholder={topicsLoading ? "加载中…" : "选择 topic name"}
            disabled={!region}
          >
            {topicOptions.map((t) => (
              <SelectItem key={t.topic_name} value={t.topic_name}>
                {t.topic_name}
              </SelectItem>
            ))}
          </Select>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">
            From（默认告警前后各 30 分钟）
          </div>
          <input
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            type="datetime-local"
            value={fromLocal}
            onChange={(e) => setFromLocal(e.target.value)}
          />
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">To</div>
          <input
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            type="datetime-local"
            value={toLocal}
            onChange={(e) => setToLocal(e.target.value)}
          />
        </div>
      </div>
      <div>
        <div className="text-xs text-gray-500 mb-1">
          Query（默认=告警 raw_logs_query，可改）
        </div>
        <Textarea
          rows={compact ? 3 : 5}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="来自告警的检索语句"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <TextInput
          className="max-w-[100px]"
          type="number"
          value={String(limit)}
          onChange={(e) =>
            setLimit(Math.max(1, Math.min(1000, Number(e.target.value) || 50)))
          }
        />
        <Button loading={loading} onClick={() => runSearch("", true)}>
          查询
        </Button>
        <Button
          variant="secondary"
          disabled={loading || contextStack.length <= 1}
          onClick={onPrev}
        >
          上一页
        </Button>
        <Button
          variant="secondary"
          disabled={loading || !data?.context || data.list_over}
          onClick={onNext}
        >
          下一页
        </Button>
        {data ? (
          <span className="text-xs text-gray-500">
            {data.topic_name || topicName}
            {" · "}
            {data.analysis
              ? `分析 ${data.analysis_results.length} 行`
              : `${data.results.length} 条`}
            {data.list_over ? " · 末页" : ""}
          </span>
        ) : null}
      </div>

      {chartData.length > 0 ? (
        <div className="border rounded p-2">
          <div className="text-xs text-gray-500 mb-1">
            命中频率（1 分钟桶，告警附近 1 小时）
          </div>
          <BarChart
            className={compact ? "h-40" : "h-52"}
            data={chartData}
            index="ts"
            categories={["count"]}
            colors={["orange"]}
            showLegend={false}
            showAnimation={false}
            yAxisWidth={40}
          />
        </div>
      ) : null}

      {data?.analysis ? (
        <div className="overflow-auto border rounded max-h-80">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="bg-gray-50">
                {Object.keys(data.analysis_results[0] || {}).map((k) => (
                  <th key={k} className="px-2 py-1 text-left font-medium">
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.analysis_results.map((row, idx) => (
                <tr key={idx} className="border-t">
                  {Object.keys(data.analysis_results[0] || {}).map((k) => (
                    <td key={k} className="px-2 py-1 align-top">
                      {String(row[k] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!data?.analysis && data?.results?.length ? (
        <div className="space-y-2 max-h-[28rem] overflow-auto">
          {data.results.map((item, idx) => (
            <div key={idx} className="border rounded p-2 text-xs bg-gray-50">
              <div className="flex justify-between gap-2 text-gray-500 mb-1">
                <span>{formatTs(item.time)}</span>
                <span className="truncate">{item.source || ""}</span>
              </div>
              <pre className="whitespace-pre-wrap break-all m-0 text-[11px] text-gray-900">
                {previewLog(item)}
              </pre>
            </div>
          ))}
        </div>
      ) : null}

      {data && !data.analysis && data.results.length === 0 ? (
        <div className="text-sm text-gray-500">无匹配日志</div>
      ) : null}
    </div>
  );
}
