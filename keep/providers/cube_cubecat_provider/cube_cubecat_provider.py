"""
Cube Cubecat Provider — run read-only RCA via Knot cubecat and enrich Keep alerts.

Does not send WeCom. Workflows assemble notify separately with cube-wecom.
"""

from __future__ import annotations

import dataclasses
import json
import threading
import time
from typing import Any, Optional

import pydantic
import requests

from keep.contextmanager.contextmanager import ContextManager
from keep.exceptions.provider_exception import ProviderException
from keep.providers.base.base_provider import BaseProvider
from keep.providers.models.provider_config import ProviderConfig, ProviderScope


MODEL_PROFILES: dict[str, dict[str, str]] = {
    "cubecat-triage": {
        "label": "影响评估",
        "model": "hy4-flash",
        "reasoning_effort": "no_think",
    },
    "cubecat-minor": {
        "label": "轻度影响根因",
        "model": "deepseek-v4.1-flash",
        "reasoning_effort": "high",
    },
    "cubecat-severe": {
        "label": "严重影响根因",
        "model": "deepseek-v4.1-flash",
        "reasoning_effort": "max",
    },
    "cubecat-fast": {
        "label": "轻度影响根因(兼容)",
        "model": "deepseek-v4.1-flash",
        "reasoning_effort": "high",
    },
    "cubecat-warn": {
        "label": "轻度影响根因(兼容)",
        "model": "deepseek-v4.1-flash",
        "reasoning_effort": "high",
    },
    "cubecat-critical": {
        "label": "严重影响根因(兼容)",
        "model": "deepseek-v4.1-flash",
        "reasoning_effort": "max",
    },
}

_seen: dict[str, float] = {}
_lock = threading.Lock()


@pydantic.dataclasses.dataclass
class CubeCubecatProviderAuthConfig:
    """Knot / cubecat investigation backend configuration."""

    knot_bridge_url: str = dataclasses.field(
        default="http://127.0.0.1:18080",
        metadata={
            "required": False,
            "description": "Local knot_bridge base URL (investigate worker)",
        },
    )
    default_agent_id: str = dataclasses.field(
        default="7b7ae23f435d40a39b55857852a608eb",
        metadata={
            "required": False,
            "description": "Default Knot agent id (cubecat)",
        },
    )
    default_agent_name: str = dataclasses.field(
        default="cubecat",
        metadata={
            "required": False,
            "description": "Default agent display name",
        },
    )
    class_dedup_seconds: int = dataclasses.field(
        default=1800,
        metadata={
            "required": False,
            "description": "Skip re-investigate for same error_class within this window (seconds)",
        },
    )
    timeout_seconds: int = dataclasses.field(
        default=1800,
        metadata={
            "required": False,
            "description": "HTTP timeout for sync investigate",
        },
    )


class CubeCubecatProvider(BaseProvider):
    """Investigate Cube alerts with Knot cubecat; enrich Keep; never push WeCom."""

    PROVIDER_DISPLAY_NAME = "Cube Cubecat"
    PROVIDER_CATEGORY = ["AI", "Monitoring"]
    PROVIDER_TAGS = ["alert"]
    PROVIDER_SCOPES = [
        ProviderScope(
            name="investigate",
            mandatory=True,
            alias="Investigate via Knot",
        )
    ]

    def __init__(
        self, context_manager: ContextManager, provider_id: str, config: ProviderConfig
    ):
        super().__init__(context_manager, provider_id, config)

    def validate_config(self):
        self.authentication_config = CubeCubecatProviderAuthConfig(
            **self.config.authentication
        )

    def dispose(self):
        pass

    def validate_scopes(self) -> dict[str, bool | str]:
        return {"investigate": True}

    def _notify(self, **kwargs):
        # Allow action-style steps to call the same investigate path.
        return self._query(**kwargs)

    def _query(
        self,
        profile: str = "cubecat-fast",
        model: str = "",
        reasoning_effort: str = "",
        agent_id: str = "",
        agent_name: str = "",
        title_prefix: str = "告警排查",
        prompt_prefix: str = "",
        fingerprint: str = "",
        alert_name: str = "",
        name: str = "",
        severity: str = "",
        status: str = "",
        source: Any = "",
        message: str = "",
        description: str = "",
        region: str = "",
        error_class: str = "",
        class_dedup_seconds: Optional[int] = None,
        skip_class_dedup: bool = False,
        raw_alert: Any = None,
        alert: Any = None,
        **kwargs,
    ):
        cfg = self.authentication_config
        alert_obj: dict[str, Any] = {}
        for candidate in (raw_alert, alert, kwargs.get("raw_alert"), kwargs.get("alert")):
            if isinstance(candidate, dict):
                alert_obj = dict(candidate)
                break
            if isinstance(candidate, str):
                s = candidate.strip()
                if s.startswith("{") and s.endswith("}"):
                    try:
                        obj = json.loads(s)
                        if isinstance(obj, dict):
                            alert_obj = obj
                            break
                    except Exception:
                        pass

        fp = (fingerprint or str(alert_obj.get("fingerprint") or "")).strip()
        aname = (alert_name or name or str(alert_obj.get("name") or "")).strip()
        sev = str(severity or alert_obj.get("severity") or "").strip()
        st = str(status or alert_obj.get("status") or "").strip()
        msg = message or str(alert_obj.get("message") or "")
        desc = description or str(alert_obj.get("description") or "")
        reg = region or str(alert_obj.get("region") or "")
        if not reg and isinstance(alert_obj.get("labels"), dict):
            reg = str(alert_obj["labels"].get("region") or "")

        eclass = (error_class or "").strip()
        if not eclass:
            labels = alert_obj.get("labels") if isinstance(alert_obj.get("labels"), dict) else {}
            eclass = str(
                alert_obj.get("error_class")
                or labels.get("error_class")
                or kwargs.get("error_class")
                or ""
            ).strip()

        dedup_window = (
            int(class_dedup_seconds)
            if class_dedup_seconds is not None
            else int(cfg.class_dedup_seconds)
        )
        # P0 / critical profiles skip class dedup so every P0 still gets RCA.
        prof = (profile or "").strip() or "cubecat-fast"
        is_p0ish = prof == "cubecat-critical" or str(
            alert_obj.get("tier")
            or (alert_obj.get("labels") or {}).get("tier")
            or ""
        ).upper() == "P0"

        dedup_key = eclass or fp or f"{aname}:{reg}"
        agent = (agent_id or cfg.default_agent_id).strip()
        full_key = f"{agent}:{dedup_key}"

        if not skip_class_dedup and not is_p0ish and dedup_key and dedup_window > 0:
            now = time.time()
            with _lock:
                last = _seen.get(full_key)
                if last is not None and (now - last) < dedup_window:
                    return {
                        "status": "deduped",
                        "key": full_key,
                        "error_class": eclass,
                        "fingerprint": fp,
                        "diagnosis": "",
                        "markdown_body": "",
                    }
                _seen[full_key] = now

        if prof not in MODEL_PROFILES and not model:
            # Allow custom profile names only when model is overridden.
            if prof not in MODEL_PROFILES:
                raise ProviderException(
                    f"Unknown profile {prof!r}; use one of {sorted(MODEL_PROFILES)} or pass model="
                )

        base = cfg.knot_bridge_url.rstrip("/")
        url = f"{base}/profiles/{prof}/investigate_sync" if prof in MODEL_PROFILES else f"{base}/investigate_sync"

        body: dict[str, Any] = {
            "agent_id": agent,
            "agent_name": (agent_name or cfg.default_agent_name).strip() or "cubecat",
            "profile": prof if prof in MODEL_PROFILES else "",
            "model": (model or "").strip(),
            "reasoning_effort": (reasoning_effort or "").strip(),
            "title_prefix": title_prefix or "告警排查",
            "prompt_prefix": prompt_prefix or "",
            "send_wecom": False,
            "alert_name": aname,
            "severity": sev,
            "status": st,
            "source": source if source not in (None, "") else alert_obj.get("source") or [],
            "fingerprint": fp,
            "message": msg,
            "description": desc,
            "region": reg,
            "raw_alert": alert_obj or {
                "name": aname,
                "fingerprint": fp,
                "severity": sev,
                "status": st,
                "message": msg,
                "description": desc,
                "region": reg,
                "error_class": eclass,
                "labels": {"error_class": eclass, "tier": alert_obj.get("tier") or ""},
            },
        }

        try:
            resp = requests.post(url, json=body, timeout=int(cfg.timeout_seconds))
            resp.raise_for_status()
            data = resp.json() if resp.content else {}
        except Exception as exc:
            return {
                "status": "failed",
                "key": full_key,
                "error_class": eclass,
                "fingerprint": fp,
                "profile": prof,
                "model": model,
                "reasoning_effort": reasoning_effort,
                "impact": None,
                "diagnosis": "",
                "markdown_body": "",
                "error": str(exc),
                "conversation_id": "",
                "triage_elapsed_sec": None,
                "body": {"status": "failed", "error": str(exc)},
            }

        if not isinstance(data, dict):
            raise ProviderException(f"unexpected investigate response: {data!r}")

        # Bridge may itself dedupe by fingerprint; normalize.
        status_out = data.get("status") or "ok"
        diagnosis = data.get("diagnosis") or ""
        markdown_body = data.get("wecom_markdown") or diagnosis
        return {
            "status": status_out,
            "key": data.get("key") or full_key,
            "error_class": eclass,
            "fingerprint": fp,
            "profile": data.get("profile") or prof,
            "model": data.get("model") or model,
            "reasoning_effort": data.get("reasoning_effort") or reasoning_effort,
            "impact": data.get("impact"),
            "diagnosis": diagnosis,
            "markdown_body": markdown_body,
            "error": data.get("error") or "",
            "conversation_id": data.get("conversation_id") or "",
            "triage_elapsed_sec": data.get("triage_elapsed_sec"),
            "body": data,
        }
