"""
Cube WeCom Provider — send markdown or image to a WeCom group robot.

Atomic: does not query CLS or render charts. Workflows assemble chart via
cube_cls_histogram, then pass image_base64/md5 with kind=image.
"""

from __future__ import annotations

import base64
import dataclasses
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote

import pydantic
import requests

from keep.contextmanager.contextmanager import ContextManager
from keep.exceptions.provider_exception import ProviderException
from keep.providers.base.base_provider import BaseProvider
from keep.providers.models.provider_config import ProviderConfig, ProviderScope
from keep.validation.fields import HttpsUrl


WECOM_MAX_BYTES = 3980
CST = timezone(timedelta(hours=8))


@pydantic.dataclasses.dataclass
class CubeWecomProviderAuthConfig:
    """Per-channel WeCom robot configuration."""

    webhook_url: HttpsUrl = dataclasses.field(
        metadata={
            "required": True,
            "description": "WeCom group robot webhook URL",
            "sensitive": True,
            "validation": "any_http_url",
        }
    )
    keep_ui_base_url: str = dataclasses.field(
        default="http://cube-keep.devcloud.woa.com",
        metadata={
            "required": False,
            "description": "Keep UI base URL for alert fingerprint deep links",
        },
    )
    title_prefix: str = dataclasses.field(
        default="告警通知",
        metadata={
            "required": False,
            "description": "Default title prefix for first-push cards",
        },
    )


def _truncate_utf8(text: str, max_bytes: int) -> str:
    raw = text.encode("utf-8")
    if len(raw) <= max_bytes:
        return text
    cut = raw[: max_bytes - 3]
    while cut:
        try:
            return cut.decode("utf-8") + "..."
        except UnicodeDecodeError:
            cut = cut[:-1]
    return "..."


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


def build_keep_alert_url(base: str, fingerprint: str) -> str:
    fp = (fingerprint or "").strip()
    base = (base or "").rstrip("/")
    if not fp or not base:
        return ""
    return f"{base}/alerts/fingerprint/{quote(fp, safe='')}"


def _region_label(alert: dict[str, Any]) -> str:
    cn = _dig(alert, "region_cn")
    code = _dig(alert, "region")
    if cn and code and code not in cn:
        return f"{cn}（{code}）"
    return cn or code or ""


def _parse_time(value: Any) -> Optional[datetime]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, (int, float)) or (isinstance(value, str) and re.fullmatch(r"\d+(?:\.\d+)?", value.strip())):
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


def _format_duration_cn(minutes: int) -> str:
    m = max(0, int(minutes))
    if m < 60:
        return f"{m} 分钟"
    h, rem = divmod(m, 60)
    return f"{h} 小时 {rem} 分" if rem else f"{h} 小时"


def _episode_stats(alert: dict[str, Any]) -> tuple[int, int]:
    try:
        ep_count = int(alert.get("episode_firing_count") or 0)
    except (TypeError, ValueError):
        ep_count = 0
    try:
        ep_dur = int(alert.get("episode_duration_min") or 0)
    except (TypeError, ValueError):
        ep_dur = 0
    return ep_count, ep_dur


def format_alert_time(alert: dict[str, Any]) -> str:
    for key in ("lastReceived", "firingStartTime", "firstTimestamp", "startedAt"):
        dt = _parse_time(_dig(alert, key) or alert.get(key))
        if dt:
            return dt.astimezone(CST).strftime("%Y-%m-%d %H:%M:%S CST")
    return ""


class CubeWecomProvider(BaseProvider):
    """Push Cube alert cards / images to WeCom via a configured group robot webhook."""

    PROVIDER_DISPLAY_NAME = "Cube WeCom"
    PROVIDER_CATEGORY = ["Collaboration", "Monitoring"]
    PROVIDER_TAGS = ["alert"]
    PROVIDER_SCOPES = [
        ProviderScope(
            name="send_webhook",
            mandatory=True,
            alias="Send WeCom webhook",
        )
    ]

    def __init__(
        self, context_manager: ContextManager, provider_id: str, config: ProviderConfig
    ):
        super().__init__(context_manager, provider_id, config)

    def validate_config(self):
        self.authentication_config = CubeWecomProviderAuthConfig(
            **self.config.authentication
        )

    def dispose(self):
        pass

    def validate_scopes(self) -> dict[str, bool | str]:
        return {"send_webhook": True}

    def _query(self, **kwargs):
        return self._notify(**kwargs)

    def _notify(
        self,
        kind: str = "first",
        fingerprint: str = "",
        alert_name: str = "",
        name: str = "",
        severity: str = "",
        status: str = "",
        message: str = "",
        description: str = "",
        diagnosis: str = "",
        markdown: str = "",
        title_prefix: str = "",
        footer: str = "",
        image_base64: str = "",
        image_md5: str = "",
        raw_alert: Any = None,
        alert: Any = None,
        **kwargs,
    ):
        """
        kind:
          - first: readable first-push card + Keep link
          - diagnosis: RCA body + Keep link (skipped when diagnosis empty)
          - raw: use markdown/diagnosis as body with header + Keep link
          - image: send WeCom image message from base64 (+ optional md5)
        """
        kind = (kind or "first").strip().lower()
        if kind == "image":
            return self._notify_image(image_base64=image_base64, image_md5=image_md5)

        alert_obj = self._coerce_alert(raw_alert, alert, kwargs)
        if fingerprint:
            alert_obj.setdefault("fingerprint", fingerprint)
        if alert_name or name:
            alert_obj.setdefault("name", alert_name or name)
        if severity:
            alert_obj.setdefault("severity", severity)
        if status:
            alert_obj.setdefault("status", status)
        if message:
            alert_obj.setdefault("message", message)
        if description:
            alert_obj.setdefault("description", description)

        diag = (diagnosis or markdown or "").strip()
        if kind == "diagnosis" and not diag:
            return {
                "status": "skipped",
                "kind": kind,
                "reason": "empty_diagnosis",
                "bytes": 0,
                "content": "",
            }

        prefix = (title_prefix or self.authentication_config.title_prefix or "告警通知").strip()
        content = self._build_markdown(
            kind=kind,
            alert=alert_obj,
            diagnosis=diag,
            title_prefix=prefix,
            footer=footer,
        )
        self._send_markdown(content)
        return {"status": "ok", "kind": kind, "bytes": len(content.encode("utf-8")), "content": content}

    def _notify_image(self, *, image_base64: str, image_md5: str = "") -> dict[str, Any]:
        b64 = (image_base64 or "").strip()
        if not b64:
            return {"status": "skipped", "kind": "image", "reason": "empty_image"}
        try:
            png = base64.b64decode(b64, validate=False)
        except Exception as exc:
            raise ProviderException(f"invalid image_base64: {exc}") from exc
        if not png:
            return {"status": "skipped", "kind": "image", "reason": "empty_image"}
        if len(png) > 2 * 1024 * 1024:
            raise ProviderException("image exceeds WeCom 2MB limit")
        md5 = (image_md5 or "").strip() or hashlib.md5(png).hexdigest()
        self._send_image(png_bytes=png, md5=md5, b64=b64)
        return {"status": "ok", "kind": "image", "bytes": len(png), "md5": md5}

    def _coerce_alert(self, raw_alert: Any, alert: Any, kwargs: dict) -> dict[str, Any]:
        for candidate in (raw_alert, alert, kwargs.get("raw_alert"), kwargs.get("alert")):
            if isinstance(candidate, dict):
                return dict(candidate)
            if isinstance(candidate, str):
                s = candidate.strip()
                if s.startswith("{") and s.endswith("}"):
                    try:
                        obj = json.loads(s)
                        if isinstance(obj, dict):
                            return obj
                    except Exception:
                        pass
        out: dict[str, Any] = {}
        for k in (
            "fingerprint",
            "name",
            "alert_name",
            "severity",
            "status",
            "message",
            "description",
            "region",
            "region_cn",
            "tier",
            "module",
            "err_code",
            "err_msg",
            "local_ip",
            "sandbox_id",
            "app_id",
            "source",
            "labels",
            "lastReceived",
            "firstTimestamp",
            "firingStartTime",
            "startedAt",
            "episode_started_at",
            "episode_duration_min",
            "episode_firing_count",
        ):
            if k in kwargs and kwargs[k] not in (None, ""):
                out[k if k != "alert_name" else "name"] = kwargs[k]
        return out

    def _build_markdown(
        self,
        kind: str,
        alert: dict[str, Any],
        diagnosis: str,
        title_prefix: str,
        footer: str = "",
    ) -> str:
        name = _dig(alert, "name", "alert_name", "title_cn") or "未命名告警"
        sev = _dig(alert, "severity", "tier") or "-"
        status = _dig(alert, "status") or "-"
        region = _region_label(alert)
        message = _dig(alert, "message")
        description = _dig(alert, "description")
        fingerprint = _dig(alert, "fingerprint")
        alert_time = format_alert_time(alert)
        keep_url = build_keep_alert_url(
            self.authentication_config.keep_ui_base_url, fingerprint
        )
        link_footer = f"\n\n[在 Keep 中查看告警详情]({keep_url})" if keep_url else ""
        extra = (footer or "").strip()
        if extra:
            link_footer = f"\n\n{extra}" + link_footer
        link_budget = len(link_footer.encode("utf-8"))

        sev_l = sev.lower()
        if sev_l in ("critical", "high", "p0", "p1", "warning", "warn", "5", "4", "3"):
            sev_display = f'<font color="warning">{sev}</font>'
        else:
            sev_display = f'<font color="info">{sev}</font>'

        ep_count, _ = _episode_stats(alert)
        display_prefix = title_prefix
        if kind == "first" and ep_count > 1 and "持续未恢复" not in display_prefix:
            display_prefix = f"持续未恢复 · {display_prefix}"
        header = [
            f"### 【{display_prefix}】{name}",
            f"> **级别**：{sev_display} | **状态**：{status}",
        ]
        if alert_time:
            header.append(f"> **报警时间**：{alert_time}")
        if region:
            header.append(f"> **地域**：{region}")
        meta_bits = []
        for label, key in (
            ("接口", "接口"),
            ("集群", "集群"),
            ("模块", "module"),
            ("错误码", "err_code"),
            ("机器", "local_ip"),
            ("沙箱", "sandbox_id"),
            ("AppId", "app_id"),
        ):
            val = _dig(alert, key)
            if not val and key in ("接口", "集群"):
                labels = alert.get("labels") if isinstance(alert.get("labels"), dict) else {}
                val = labels.get(key) if labels else None
            if val:
                meta_bits.append(f"**{label}**：{val}")
        if meta_bits:
            header.append("> " + " | ".join(meta_bits))
        impact_cn = _dig(alert, "ai_impact_level_cn")
        if kind == "diagnosis" and impact_cn:
            parts = []
            scope = _dig(alert, "ai_impact_scope")
            if scope:
                parts.append(scope)
            rec = alert.get("ai_impact_recoverable")
            if rec is True:
                parts.append("可恢复")
            elif rec is False:
                parts.append("不可自动恢复")
            reason = _dig(alert, "ai_impact_reason")
            suffix = f"（{' / '.join(parts)}）" if parts else ""
            header.append(f"> **影响评估**：{impact_cn}{suffix}" + (f" — {reason}" if reason else ""))

        if kind == "first":
            summary = message or self._summary_from_description(description) or "收到新的 P0/告警事件，正在排查根因。"
            body = f"\n**告警说明**\n> {summary}\n"
            facts = self._key_facts(alert, description)
            if facts:
                body += "\n**关键信息**\n" + facts + "\n"
            body += "\n正在调用 cubecat 定位根因，完成后将再次推送。\n"
        elif kind == "diagnosis":
            diag = (diagnosis or "").strip()
            m = re.search(r"```(?:markdown|md)?\s*\n([\s\S]*?)\n```", diag)
            if m:
                diag = m.group(1).strip()
            body = f"\n**根因定位**\n{diag}\n"
        else:  # raw
            body = f"\n{(diagnosis or message or description).strip()}\n"

        header_text = "\n".join(header) + "\n"
        max_body = max(256, WECOM_MAX_BYTES - len(header_text.encode("utf-8")) - link_budget)
        body_clean = body.rstrip()
        if len(body_clean.encode("utf-8")) > max_body:
            note = "\n\n> 内容过长已省略，完整结论见 Keep 详情"
            budget = max(128, max_body - len(note.encode("utf-8")))
            cut = body_clean.encode("utf-8")[:budget].decode("utf-8", errors="ignore")
            nl = cut.rfind("\n")
            if nl > len(cut) // 2:
                cut = cut[:nl].rstrip()
            body_clean = cut + note
        return header_text + body_clean + link_footer

    def _key_facts(self, alert: dict[str, Any], description: str) -> str:
        lines: list[str] = []
        alert_time = format_alert_time(alert)
        if alert_time:
            lines.append(f"- 报警时间：{alert_time}")
        wanted = ("接口", "集群", "错误码分布", "告警名称", "地域", "级别", "所属模块", "业务线", "日志主题", "触发规则", "持续", "触发次数")
        ep_count, ep_dur = _episode_stats(alert)
        show_episode = ep_count > 1 or ep_dur >= 5
        episode_injected = False
        seen = set()
        for raw in (description or "").splitlines():
            s = raw.strip().lstrip("-* ").strip()
            if not s or "：" not in s:
                continue
            key = s.split("：", 1)[0].strip()
            if key == "业务线" and s.split("：", 1)[1].strip() in ("共享底座", "shared"):
                continue
            if any(w in key for w in wanted) and key not in seen:
                seen.add(key)
                if show_episode and "持续：" in s:
                    ep_text = f"本波累计：{_format_duration_cn(ep_dur)}（第 {max(1, ep_count)} 次触发）"
                    s = re.sub(r"持续：\s*\d+\s*分钟", lambda m: ep_text + f"，本轮 {m.group(0)}", s, count=1)
                    episode_injected = True
                lines.append(f"- {s}")
            if len(lines) >= 12:
                break
        if show_episode and not episode_injected:
            lines.append(f"- 本波累计：{_format_duration_cn(ep_dur)}（第 {max(1, ep_count)} 次触发）")
        if not lines:
            return ""
        return "\n".join(lines)

    def _summary_from_description(self, description: str) -> str:
        if not description:
            return ""
        for line in description.splitlines():
            s = line.strip().lstrip("#").strip()
            if s and not s.startswith("|") and not s.startswith(">"):
                return s[:240]
        return description[:240]

    def _send_markdown(self, content: str) -> None:
        url = str(self.authentication_config.webhook_url)
        try:
            resp = requests.post(
                url,
                json={"msgtype": "markdown", "markdown": {"content": content}},
                timeout=10,
            )
            resp.raise_for_status()
            data = resp.json() if resp.content else {}
            if isinstance(data, dict) and data.get("errcode", 0) != 0:
                raise ProviderException(f"WeCom webhook error: {data}")
        except ProviderException:
            raise
        except Exception as exc:
            raise ProviderException(f"Failed to send WeCom markdown: {exc}") from exc

    def _send_image(self, *, png_bytes: bytes, md5: str, b64: str) -> None:
        url = str(self.authentication_config.webhook_url)
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                resp = requests.post(
                    url,
                    json={"msgtype": "image", "image": {"base64": b64, "md5": md5}},
                    timeout=15,
                )
                resp.raise_for_status()
                data = resp.json() if resp.content else {}
                if isinstance(data, dict) and data.get("errcode", 0) != 0:
                    raise ProviderException(f"WeCom image webhook error: {data}")
                return
            except ProviderException:
                raise
            except Exception as exc:
                last_exc = exc
                if attempt == 0:
                    continue
                raise ProviderException(f"Failed to send WeCom image: {exc}") from exc
        if last_exc:
            raise ProviderException(f"Failed to send WeCom image: {last_exc}") from last_exc
