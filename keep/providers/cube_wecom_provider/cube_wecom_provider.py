"""
Cube WeCom Provider — send readable alert / RCA markdown to a WeCom group robot.

Each Keep-installed provider instance is one notification channel (webhook URL in secrets).
Workflows assemble first-push and diagnosis-push via `kind` without hardcoding keys.
"""

from __future__ import annotations

import dataclasses
import re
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
    encoded = text.encode("utf-8")
    if len(encoded) <= max_bytes:
        return text
    suffix = "\n\n...（内容过长已截断，完整结果见 Keep 告警详情）"
    budget = max(0, max_bytes - len(suffix.encode("utf-8")))
    return encoded[:budget].decode("utf-8", errors="ignore") + suffix


def _clean(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        return ",".join(str(x) for x in value if x is not None and str(x).strip())
    return str(value).strip()


def _dig(alert: dict[str, Any], *keys: str) -> str:
    for key in keys:
        if key in alert and alert[key] not in (None, ""):
            return _clean(alert[key])
        labels = alert.get("labels")
        if isinstance(labels, dict) and labels.get(key) not in (None, ""):
            return _clean(labels.get(key))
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


class CubeWecomProvider(BaseProvider):
    """Push Cube alert cards to WeCom via a configured group robot webhook."""

    PROVIDER_DISPLAY_NAME = "Cube WeCom"
    PROVIDER_CATEGORY = ["Collaboration", "Monitoring"]
    PROVIDER_TAGS = ["messaging"]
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
        raw_alert: Any = None,
        alert: Any = None,
        **kwargs,
    ):
        """
        kind:
          - first: readable first-push card + Keep link
          - diagnosis: RCA body + Keep link
          - raw: use markdown/diagnosis as body with header + Keep link
        """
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

        kind = (kind or "first").strip().lower()
        prefix = (title_prefix or self.authentication_config.title_prefix or "告警通知").strip()
        content = self._build_markdown(
            kind=kind,
            alert=alert_obj,
            diagnosis=diagnosis or markdown or "",
            title_prefix=prefix,
        )
        self._send(content)
        return {"status": "ok", "kind": kind, "bytes": len(content.encode("utf-8")), "content": content}

    def _coerce_alert(self, raw_alert: Any, alert: Any, kwargs: dict) -> dict[str, Any]:
        for candidate in (raw_alert, alert, kwargs.get("raw_alert")):
            if isinstance(candidate, dict):
                return dict(candidate)
        # Flatten common top-level kwargs into a synthetic alert.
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
        ):
            if k in kwargs and kwargs[k] not in (None, ""):
                out[k if k != "alert_name" else "name"] = kwargs[k]
        return out

    def _build_markdown(self, kind: str, alert: dict[str, Any], diagnosis: str, title_prefix: str) -> str:
        name = _dig(alert, "name", "alert_name", "title_cn") or "未命名告警"
        sev = _dig(alert, "severity", "tier") or "-"
        status = _dig(alert, "status") or "-"
        region = _region_label(alert)
        message = _dig(alert, "message")
        description = _dig(alert, "description")
        fingerprint = _dig(alert, "fingerprint")
        keep_url = build_keep_alert_url(
            self.authentication_config.keep_ui_base_url, fingerprint
        )
        link_footer = f"\n\n[在 Keep 中查看告警详情]({keep_url})" if keep_url else ""
        link_budget = len(link_footer.encode("utf-8"))

        sev_l = sev.lower()
        if sev_l in ("critical", "high", "p0", "p1", "warning", "warn", "5", "4", "3"):
            sev_display = f'<font color="warning">{sev}</font>'
        else:
            sev_display = f'<font color="info">{sev}</font>'

        header = [
            f"### 【{title_prefix}】{name}",
            f"> **级别**：{sev_display} | **状态**：{status}",
        ]
        if region:
            header.append(f"> **地域**：{region}")
        meta_bits = []
        for label, key in (
            ("模块", "module"),
            ("错误码", "err_code"),
            ("机器", "local_ip"),
            ("沙箱", "sandbox_id"),
            ("AppId", "app_id"),
        ):
            val = _dig(alert, key)
            if val:
                meta_bits.append(f"**{label}**：{val}")
        if meta_bits:
            header.append("> " + " | ".join(meta_bits))

        if kind == "first":
            summary = message or self._summary_from_description(description) or "收到新的 P0/告警事件，正在排查根因。"
            body = f"\n**告警说明**\n> {summary}\n"
            if description and description != summary and len(description) < 800:
                # Keep description short in first push.
                short = _truncate_utf8(description, 600)
                body += f"\n**摘要**\n{short}\n"
            body += "\n正在调用 cubecat 定位根因，完成后将再次推送。\n"
        elif kind == "diagnosis":
            diag = (diagnosis or "").strip()
            if not diag:
                body = "\n**根因定位**\n> （空结果）\n"
            else:
                # Strip outer code fences if model wrapped markdown.
                m = re.search(r"```(?:markdown|md)?\s*\n([\s\S]*?)\n```", diag)
                if m:
                    diag = m.group(1).strip()
                body = f"\n{diag}\n"
        else:  # raw
            body = f"\n{(diagnosis or message or description).strip()}\n"

        header_text = "\n".join(header) + "\n"
        # Reserve link footer bytes before truncating body.
        max_body = max(256, WECOM_MAX_BYTES - len(header_text.encode("utf-8")) - link_budget)
        body = _truncate_utf8(body, max_body)
        return _truncate_utf8(header_text + body + link_footer, WECOM_MAX_BYTES)

    def _summary_from_description(self, description: str) -> str:
        if not description:
            return ""
        # First non-empty line / first paragraph.
        for line in description.splitlines():
            s = line.strip().lstrip("#").strip()
            if s and not s.startswith("|") and not s.startswith(">"):
                return s[:240]
        return description[:240]

    def _send(self, content: str) -> None:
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
