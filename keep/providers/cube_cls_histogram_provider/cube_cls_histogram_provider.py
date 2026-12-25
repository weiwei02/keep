"""
Cube CLS Histogram Provider — query CLS hit frequency and render a clean PNG.

Atomic: does not push WeCom. Workflows pass image_base64/md5 to cube_wecom kind=image.
"""

from __future__ import annotations

import base64
import dataclasses
import hashlib
import io
import json
import logging
import math
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import pydantic

from keep.contextmanager.contextmanager import ContextManager
from keep.exceptions.provider_exception import ProviderException
from keep.providers.base.base_provider import BaseProvider
from keep.providers.models.provider_config import ProviderConfig, ProviderScope

logger = logging.getLogger(__name__)
CST = timezone(timedelta(hours=8))
HOUR_MS = 60 * 60 * 1000
HALF_HOUR_MS = 30 * 60 * 1000


@pydantic.dataclasses.dataclass
class CubeClsHistogramProviderAuthConfig:
    """Optional CLS credential override; defaults to ~/.tccli/default.credential."""

    credential_file: str = dataclasses.field(
        default="",
        metadata={
            "required": False,
            "description": "Optional Tencent Cloud credential file path",
        },
    )


def _clean(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        return ", ".join(_clean(v) for v in value if v not in (None, ""))
    return str(value).strip()


def _dig(alert: dict[str, Any], *keys: str) -> str:
    for key in keys:
        if key in alert and alert[key] not in (None, ""):
            return _clean(alert[key])
    labels = alert.get("labels")
    if isinstance(labels, dict):
        for key in keys:
            if key in labels and labels[key] not in (None, ""):
                return _clean(labels[key])
    return ""


_NUMERIC_RE = re.compile(r"^\d+(?:\.\d+)?$")
MIN_VALID_EPOCH_MS = 946_684_800_000  # 2000-01-01T00:00:00Z


def _parse_time(value: Any) -> Optional[datetime]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, (int, float)) or (isinstance(value, str) and _NUMERIC_RE.match(value.strip())):
        # Parse numeric epoch strings before fromisoformat; Python 3.11+ parses
        # "1798011200000" as basic ISO date 1798-01-12.
        n = float(value)
        if n > 1e12:
            n /= 1000.0
        dt = datetime.fromtimestamp(n, tz=timezone.utc)
    else:
        s = str(value).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(s)
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _parse_ms(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) or (isinstance(value, str) and _NUMERIC_RE.match(value.strip())):
        n = int(float(value))
        ms = n * 1000 if n < 10_000_000_000 else n
        return ms if ms >= MIN_VALID_EPOCH_MS else None
    dt = _parse_time(value)
    if not dt:
        return None
    ms = int(dt.timestamp() * 1000)
    return ms if ms >= MIN_VALID_EPOCH_MS else None


def _split_query(query: str) -> tuple[str, str]:
    q = (query or "").strip()
    if not q:
        return "", ""
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(q):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and (in_single or in_double):
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "|" and not in_single and not in_double:
            return q[:idx].strip(), q[idx + 1 :].strip()
    return q, ""


def _alert_window_ms(alert: dict[str, Any]) -> tuple[int, int]:
    """Build a 1-hour window around alert time, clamped at current time."""
    now_ms = int(time.time() * 1000)
    frm = _parse_ms(_dig(alert, "raw_logs_from"))
    to = _parse_ms(_dig(alert, "raw_logs_to"))

    center: Optional[int] = None
    if frm and to and to >= frm:
        if to - frm >= 50 * 60 * 1000:
            end_ms = min(to, now_ms)
            start_ms = min(frm, end_ms - HOUR_MS) if end_ms - frm < 50 * 60 * 1000 else frm
            return start_ms, end_ms
        center = (frm + to) // 2
    if center is None:
        for key in ("lastReceived", "firingStartTime", "firstTimestamp", "startedAt"):
            c = _parse_ms(_dig(alert, key))
            if c:
                center = c
                break
    if center is None:
        return now_ms - HOUR_MS, now_ms

    end_ms = min(center + HALF_HOUR_MS, now_ms)
    start_ms = end_ms - HOUR_MS
    return start_ms, end_ms


def _region_label(alert: dict[str, Any]) -> str:
    cn = _dig(alert, "region_cn")
    code = _dig(alert, "region")
    if cn and code and code not in cn:
        return f"{cn}（{code}）"
    return cn or code or ""


def _build_metric_expr(alert: dict[str, Any], lucene: str, sql: str) -> tuple[str, str, str]:
    """
    Determine (effective_lucene, count_expr, metric_label).

    For success-rate / fail-rate alerts whose lucene matches ALL requests and computes
    failures inside SQL CASE WHEN, chart the failure count rather than total QPS.
    """
    name = _dig(alert, "name", "alert_name", "title_cn")
    is_rate_alert = any(k in name for k in ("成功率", "失败率", "错误率", "限流率", "占比")) or (
        "case" in sql.lower() and "when" in sql.lower()
    )

    if sql and is_rate_alert:
        # 1) Reuse explicit failure sum(CASE ... END) when present in the alarm SQL.
        for m in re.finditer(
            r"sum\s*\(\s*case\b[\s\S]*?\bend\s*\)(?:\s+as\s+(?:\"([^\"]+)\"|'([^']+)'|(\w+)))?",
            sql,
            flags=re.IGNORECASE,
        ):
            expr = m.group(0)
            alias = (m.group(1) or m.group(2) or m.group(3) or "").lower()
            inner = re.sub(r"\s+as\s+.*$", "", expr, flags=re.IGNORECASE).strip()
            inner_l = inner.lower()
            is_fail_alias = any(k in alias for k in ("fail", "失败", "err", "异常"))
            is_fail_case = bool(
                re.search(r"then\s+0\b", inner_l) and re.search(r"else\s+1\b", inner_l)
            ) or bool(
                re.search(r"then\s+1\b", inner_l) and re.search(r"else\s+0\b", inner_l)
            )
            if is_fail_alias or is_fail_case:
                # Skip success-rate numerators like THEN 1.00 ... ELSE 0.00.
                if "1.00" in inner_l or "0.00" in inner_l:
                    continue
                # Skip outer-query CASE referencing subquery aggregate aliases (e.g. ok_cnt / err_cnt)
                # that cannot be resolved in a single-level histogram SELECT.
                if re.search(r"\b(ok_cnt|err_cnt|fail_cnt|total_cnt|req_cnt)\b", inner_l):
                    continue
                return lucene, inner, "失败次数"

        # 2) Success-rate SQL using THEN 1.00 ... ELSE 0.00: count failures via inverted CASE.
        m_succ = re.search(
            r"sum\s*\(\s*(case\b[\s\S]*?\bend)\s*\)",
            sql,
            flags=re.IGNORECASE,
        )
        if m_succ and ("1.00" in m_succ.group(1) or "0.00" in m_succ.group(1)):
            inv = re.sub(r"\bthen\s+1(?:\.0+)?\b", "THEN 0", m_succ.group(1), flags=re.IGNORECASE)
            inv = re.sub(r"\belse\s+0(?:\.0+)?\b", "ELSE 1", inv, flags=re.IGNORECASE)
            return lucene, f"sum({inv})", "失败次数"

        # 3) Ratio query with explicit RetCode range filter (e.g. WHERE RetCode >= 130500 AND RetCode < 140000).
        m_rc_range = re.search(
            r"RetCode\s*(>=|>)\s*(\d+)\s+AND\s+RetCode\s*(<=|<)\s*(\d+)",
            sql,
            flags=re.IGNORECASE,
        )
        if m_rc_range and "retcode" not in lucene.lower():
            op1, lo, op2, hi = m_rc_range.groups()
            return lucene, f"sum(CASE WHEN RetCode {op1} {lo} AND RetCode {op2} {hi} THEN 1 ELSE 0 END)", "错误次数"

        # 4) Fallback for RetCode-based rate queries without explicit failure sum.
        if "retcode" in sql.lower() and "retcode" not in lucene.lower():
            return f"({lucene}) AND NOT RetCode:200", "count(*)", "失败次数"

    return lucene, "count(*)", "命中次数"


def _fill_buckets(
    raw_points: list[tuple[datetime, int]],
    from_ms: int,
    to_ms: int,
    interval_minutes: int,
) -> list[tuple[datetime, int]]:
    """Fill missing time buckets with 0 so timeline spacing stays accurate."""
    step_sec = max(1, interval_minutes) * 60
    by_bucket: dict[int, int] = {}
    for ts, count in raw_points:
        epoch = int(ts.timestamp())
        aligned = (epoch // step_sec) * step_sec
        by_bucket[aligned] = by_bucket.get(aligned, 0) + count

    start_sec = (int(from_ms // 1000) // step_sec) * step_sec
    end_sec = (int(to_ms // 1000) // step_sec) * step_sec
    if by_bucket:
        start_sec = min(start_sec, min(by_bucket.keys()))
        end_sec = max(end_sec, max(by_bucket.keys()))

    # Guard against absurd bucket counts if caller passes a huge window.
    if end_sec > start_sec and ((end_sec - start_sec) // step_sec) > 180:
        start_sec = end_sec - 180 * step_sec

    filled: list[tuple[datetime, int]] = []
    cur = start_sec
    while cur <= end_sec:
        dt = datetime.fromtimestamp(cur, tz=timezone.utc).astimezone(CST)
        filled.append((dt, by_bucket.get(cur, 0)))
        cur += step_sec
    return filled


def _histogram_points(
    alert: dict[str, Any], *, credential_file: str = "", interval_minutes: int = 1
) -> tuple[list[tuple[datetime, int]], dict[str, Any]]:
    region = _dig(alert, "region")
    topic_id = _dig(alert, "topic_id", "raw_logs_topic")
    topic_name = _dig(alert, "topic_name", "raw_logs_topic_name")
    query = _dig(alert, "raw_logs_query")
    if not query and region:
        alarm_id = _dig(alert, "alarm_id")
        if alarm_id:
            try:
                from keep.api.cls_client import cls_api_call
                resp = cls_api_call(
                    region=region,
                    action="DescribeAlarms",
                    payload={"Filters": [{"Key": "alarmId", "Values": [alarm_id]}], "Limit": 1},
                    credential_file=credential_file or "",
                    timeout=10.0,
                )
                for al in resp.get("Alarms") or []:
                    for tgt in al.get("AlarmTargets") or []:
                        if tgt.get("Query") and (not topic_id or tgt.get("TopicId") == topic_id):
                            query = str(tgt["Query"]).strip()
                            if not topic_id and tgt.get("TopicId"):
                                topic_id = str(tgt["TopicId"])
                            break
                    if query:
                        break
            except Exception as exc:
                logger.warning("DescribeAlarms fallback failed region=%s alarm_id=%s: %s", region, alarm_id, exc)
    lucene, sql = _split_query(query)
    meta: dict[str, Any] = {
        "region": region,
        "topic_id": topic_id,
        "topic_name": topic_name,
        "lucene": lucene,
        "metric_label": "命中次数",
    }
    if not region or not lucene or (not topic_id and not topic_name):
        return [], meta

    from_ms, to_ms = _alert_window_ms(alert)
    mins = max(1, int(interval_minutes or 1))
    eff_lucene, count_expr, metric_label = _build_metric_expr(alert, lucene, sql)
    hist_query = (
        f"{eff_lucene} | SELECT histogram(cast(__TIMESTAMP__ as timestamp), interval {mins} minute) AS ts, "
        f"{count_expr} AS c GROUP BY ts ORDER BY ts LIMIT 10000"
    )
    meta.update(
        {
            "from_ms": from_ms,
            "to_ms": to_ms,
            "hist_query": hist_query,
            "metric_label": metric_label,
        }
    )

    from keep.api.cls_client import search_logs

    def _run(q: str) -> dict[str, Any]:
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                return search_logs(
                    region=region,
                    topic_id=topic_id,
                    topic_name=topic_name,
                    query=q,
                    from_ms=from_ms,
                    to_ms=to_ms,
                    limit=100,
                    sort="asc",
                    credential_file=credential_file or "",
                    timeout=20.0,
                )
            except Exception as exc:
                last_exc = exc
                msg = str(exc).lower()
                transient = any(k in msg for k in ("timed out", "timeout", "connection", "reset", "eof", "502", "503", "504"))
                if attempt == 0 and transient:
                    logger.warning("CLS histogram transient error (retrying): %s", exc)
                    time.sleep(0.5)
                    continue
                raise
        raise last_exc  # pragma: no cover

    try:
        result = _run(hist_query)
    except Exception:
        # If extracted CASE SQL fails for any edge syntax, fall back to plain count(*).
        if count_expr != "count(*)":
            fallback_q = (
                f"{lucene} | SELECT histogram(cast(__TIMESTAMP__ as timestamp), interval {mins} minute) AS ts, "
                f"count(*) AS c GROUP BY ts ORDER BY ts LIMIT 10000"
            )
            meta["hist_query"] = fallback_q
            meta["metric_label"] = "命中次数"
            result = _run(fallback_q)
        else:
            raise

    raw_points: list[tuple[datetime, int]] = []
    for row in result.get("analysis_results") or []:
        if not isinstance(row, dict):
            continue
        raw_ts = row.get("ts") or row.get("Timestamp") or row.get("timestamp")
        raw_c = row.get("c") or row.get("count") or row.get("Count") or 0
        try:
            count = int(round(float(raw_c)))
        except (TypeError, ValueError):
            count = 0
        ts = _parse_time(raw_ts)
        if ts is None:
            continue
        raw_points.append((ts.astimezone(CST), max(0, count)))

    if not raw_points or all(c == 0 for _, c in raw_points):
        return [], meta

    filled = _fill_buckets(raw_points, from_ms, to_ms, mins)
    return filled, meta


def _find_cjk_font() -> str:
    for path in (
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if Path(path).is_file():
            return path
    return ""


def _fmt_num(n: int) -> str:
    if n >= 100_000:
        return f"{n / 1000:.0f}k"
    if n >= 10_000:
        return f"{n / 1000:.1f}k"
    return f"{n:,}"


def render_histogram_png(
    points: list[tuple[datetime, int]],
    *,
    title: str = "CLS 命中频率（1分钟）",
    ylabel: str = "命中次数",
    subtitle: str = "",
    width: int = 1440,
    height: int = 580,
) -> bytes:
    """Thread-safe high-DPI dark-theme bar chart PNG via matplotlib Figure API."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    from matplotlib.font_manager import FontProperties
    from matplotlib.ticker import MaxNLocator

    font_path = _find_cjk_font()
    fp_title = FontProperties(fname=font_path, size=15) if font_path else FontProperties(size=15)
    fp_sub = FontProperties(fname=font_path, size=10.5) if font_path else FontProperties(size=10.5)
    fp_axis = FontProperties(fname=font_path, size=11) if font_path else FontProperties(size=11)
    fp_tick = FontProperties(fname=font_path, size=10) if font_path else FontProperties(size=10)
    fp_val = FontProperties(fname=font_path, size=9.5) if font_path else FontProperties(size=9.5)

    labels = [ts.strftime("%H:%M") for ts, _ in points] or ["-"]
    values = [count for _, count in points] or [0]
    n = len(values)
    total = sum(values)
    peak = max(values) if values else 0

    dpi = 160
    fig = Figure(figsize=(max(width, 1280) / dpi, max(height, 520) / dpi), dpi=dpi)
    FigureCanvasAgg(fig)
    fig.patch.set_facecolor("#161b22")
    ax = fig.add_subplot(111)
    ax.set_facecolor("#161b22")

    x = list(range(n))
    bar_w = 0.78 if n > 20 else 0.62
    bars = ax.bar(x, values, color="#ea782a", width=bar_w, edgecolor="#f5a268", linewidth=0.4)

    # Sparse X ticks: show at most 11 labels, evenly spaced, never overlapping.
    max_ticks = 11
    if n <= max_ticks:
        tick_idxs = list(range(n))
    else:
        step = max(1, math.ceil((n - 1) / (max_ticks - 1)))
        tick_idxs = list(range(0, n, step))
        if (n - 1) - tick_idxs[-1] >= max(2, step // 2):
            tick_idxs.append(n - 1)
    ax.set_xticks(tick_idxs)
    ax.set_xticklabels([labels[i] for i in tick_idxs], fontproperties=fp_tick, color="#c9d1d9")

    ax.yaxis.set_major_locator(MaxNLocator(nbins=5, integer=True))
    ax.tick_params(axis="y", colors="#c9d1d9", labelsize=10)
    for lbl in ax.get_yticklabels():
        lbl.set_fontproperties(fp_tick)

    ax.set_ylabel(ylabel, fontproperties=fp_axis, color="#c9d1d9", labelpad=8)
    ax.grid(axis="y", color="#30363d", linestyle="--", linewidth=0.7, alpha=0.9)
    ax.set_axisbelow(True)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax.spines[spine].set_color("#484f58")

    # Title + summary subtitle.
    sub_text = subtitle or f"峰值 {_fmt_num(peak)}  ·  窗口累计 {_fmt_num(total)}  ·  共 {n} 个桶"
    ax.set_title(title, fontproperties=fp_title, color="#f0f6fc", loc="left", pad=22)
    ax.text(0.0, 1.02, sub_text, transform=ax.transAxes, fontproperties=fp_sub, color="#8b949e")

    ymax = max(values) if values else 1
    ax.set_ylim(0, ymax * 1.18 if ymax > 0 else 1)

    # Smart value labels: annotate all non-zero bars if <=12, otherwise only spaced peaks.
    nonzero_idxs = [i for i, v in enumerate(values) if v > 0]
    if len(nonzero_idxs) <= 12:
        label_idxs = nonzero_idxs
    else:
        min_gap = max(4, n // 9)
        label_idxs: list[int] = []
        for idx in sorted(nonzero_idxs, key=lambda i: values[i], reverse=True):
            if all(abs(idx - chosen) >= min_gap for chosen in label_idxs):
                label_idxs.append(idx)
            if len(label_idxs) >= 6:
                break

    for idx in label_idxs:
        rect = bars[idx]
        val = values[idx]
        ax.text(
            rect.get_x() + rect.get_width() / 2,
            rect.get_height() + ymax * 0.015,
            _fmt_num(val),
            ha="center",
            va="bottom",
            fontproperties=fp_val,
            color="#f0f6fc",
        )

    fig.tight_layout(pad=1.2)
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=dpi, facecolor=fig.get_facecolor(), edgecolor="none")
    return buf.getvalue()


class CubeClsHistogramProvider(BaseProvider):
    """Build CLS hit-frequency PNG for workflow orchestration."""

    PROVIDER_DISPLAY_NAME = "Cube CLS Histogram"
    PROVIDER_CATEGORY = ["Monitoring"]
    PROVIDER_TAGS = ["alert"]
    PROVIDER_SCOPES = [
        ProviderScope(
            name="search_logs",
            mandatory=True,
            alias="Query CLS histogram",
        )
    ]

    def __init__(
        self, context_manager: ContextManager, provider_id: str, config: ProviderConfig
    ):
        super().__init__(context_manager, provider_id, config)

    def validate_config(self):
        self.authentication_config = CubeClsHistogramProviderAuthConfig(
            **(self.config.authentication or {})
        )

    def dispose(self):
        pass

    def validate_scopes(self) -> dict[str, bool | str]:
        return {"search_logs": True}

    def _notify(self, **kwargs):
        return self._query(**kwargs)

    def _query(
        self,
        raw_alert: Any = None,
        alert: Any = None,
        region: str = "",
        topic_id: str = "",
        topic_name: str = "",
        raw_logs_query: str = "",
        query: str = "",
        from_ms: Any = None,
        to_ms: Any = None,
        interval_minutes: Any = 1,
        **kwargs,
    ):
        alert_obj = self._coerce_alert(raw_alert, alert, kwargs)
        if region:
            alert_obj["region"] = region
        if topic_id:
            alert_obj["topic_id"] = topic_id
        if topic_name:
            alert_obj["topic_name"] = topic_name
        q = (raw_logs_query or query or "").strip()
        if q:
            alert_obj["raw_logs_query"] = q
        if from_ms not in (None, ""):
            alert_obj["raw_logs_from"] = from_ms
        if to_ms not in (None, ""):
            alert_obj["raw_logs_to"] = to_ms

        try:
            try:
                interval = int(interval_minutes or 1)
            except (TypeError, ValueError):
                interval = 1
            points, meta = _histogram_points(
                alert_obj,
                credential_file=self.authentication_config.credential_file,
                interval_minutes=interval,
            )
        except Exception as exc:
            logger.warning("CLS histogram failed: %s", exc)
            return {
                "status": "error",
                "reason": str(exc),
                "image_base64": "",
                "image_md5": "",
                "points": 0,
                "footer_hint": "",
            }

        if not points:
            return {
                "status": "skipped_no_data",
                "image_base64": "",
                "image_md5": "",
                "points": 0,
                "footer_hint": "",
                **{
                    k: meta.get(k)
                    for k in (
                        "region",
                        "topic_id",
                        "topic_name",
                        "lucene",
                        "from_ms",
                        "to_ms",
                        "hist_query",
                    )
                },
            }

        region_label = _region_label(alert_obj) or meta.get("region") or ""
        alert_name = _dig(alert_obj, "name", "alert_name", "title_cn")
        metric_label = meta.get("metric_label") or "命中次数"
        kind_label = "失败数" if metric_label == "失败次数" else ("错误数" if metric_label == "错误次数" else "命中频率")
        short_name = (alert_name[:34] + "…") if len(alert_name) > 35 else alert_name
        title = f"CLS {kind_label}（{interval}分钟） {region_label}".strip()
        if short_name:
            title = f"{short_name} · {kind_label}（{interval}m）"
        start_s = points[0][0].strftime("%H:%M")
        end_s = points[-1][0].strftime("%H:%M")
        peak = max(c for _, c in points)
        total = sum(c for _, c in points)
        subtitle = (
            f"{region_label}  |  {meta.get('topic_name') or meta.get('topic_id')}  |  "
            f"{start_s}~{end_s} CST  |  峰值 {_fmt_num(peak)}  ·  累计 {_fmt_num(total)}"
        )

        png = render_histogram_png(points, title=title, ylabel=metric_label, subtitle=subtitle)
        if len(png) > 2 * 1024 * 1024:
            raise ProviderException("histogram PNG exceeds 2MB")
        b64 = base64.b64encode(png).decode("ascii")
        md5 = hashlib.md5(png).hexdigest()
        return {
            "status": "ok",
            "image_base64": b64,
            "image_md5": md5,
            "png_bytes": len(png),
            "points": len(points),
            "title": title,
            "metric_label": metric_label,
            "footer_hint": "（下条消息附 CLS 1分钟柱状图）",
            **{
                k: meta.get(k)
                for k in (
                    "region",
                    "topic_id",
                    "topic_name",
                    "lucene",
                    "from_ms",
                    "to_ms",
                    "hist_query",
                )
            },
        }

    def _coerce_alert(self, raw_alert: Any, alert: Any, kwargs: dict) -> dict[str, Any]:
        def _as_dict(candidate: Any) -> dict[str, Any] | None:
            if isinstance(candidate, dict):
                return dict(candidate)
            if isinstance(candidate, str):
                s = candidate.strip()
                if s.startswith("{") and s.endswith("}"):
                    try:
                        obj = json.loads(s)
                    except Exception:
                        return None
                    if isinstance(obj, dict):
                        return obj
            return None

        for candidate in (raw_alert, alert, kwargs.get("raw_alert"), kwargs.get("alert")):
            hit = _as_dict(candidate)
            if hit is not None:
                return hit
        out: dict[str, Any] = {}
        for k in (
            "fingerprint",
            "name",
            "region",
            "region_cn",
            "topic_id",
            "topic_name",
            "raw_logs_query",
            "raw_logs_from",
            "raw_logs_to",
            "raw_logs_topic",
            "raw_logs_topic_name",
            "lastReceived",
            "firstTimestamp",
            "firingStartTime",
            "startedAt",
            "labels",
        ):
            if k in kwargs and kwargs[k] not in (None, ""):
                out[k] = kwargs[k]
        labels = out.get("labels") if isinstance(out.get("labels"), dict) else {}
        if not out.get("region") and labels.get("region"):
            out["region"] = labels.get("region")
        if not out.get("topic_name") and labels.get("topic_name"):
            out["topic_name"] = labels.get("topic_name")
        return out
