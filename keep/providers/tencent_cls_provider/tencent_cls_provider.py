"""Tencent CLS provider — SearchLog for workflows and UI invoke."""

from __future__ import annotations

import dataclasses
from typing import Optional

import pydantic

from keep.api.cls_client import search_logs
from keep.contextmanager.contextmanager import ContextManager
from keep.providers.base.base_provider import BaseProvider
from keep.providers.models.provider_config import ProviderConfig, ProviderScope
from keep.providers.models.provider_method import ProviderMethod


@pydantic.dataclasses.dataclass
class TencentClsProviderAuthConfig:
    secret_id: str = dataclasses.field(
        default="",
        metadata={
            "required": False,
            "description": "Tencent Cloud SecretId (optional if ~/.tccli/default.credential exists)",
            "sensitive": True,
        },
    )
    secret_key: str = dataclasses.field(
        default="",
        metadata={
            "required": False,
            "description": "Tencent Cloud SecretKey",
            "sensitive": True,
        },
    )
    token: str = dataclasses.field(
        default="",
        metadata={
            "required": False,
            "description": "Optional temporary token",
            "sensitive": True,
        },
    )
    credential_file: str = dataclasses.field(
        default="~/.tccli/default.credential",
        metadata={
            "required": False,
            "description": "Fallback credential file path",
        },
    )
    default_region: str = dataclasses.field(
        default="ap-guangzhou",
        metadata={
            "required": False,
            "description": "Default CLS region",
        },
    )


class TencentClsProvider(BaseProvider):
    PROVIDER_DISPLAY_NAME = "Tencent CLS"
    PROVIDER_CATEGORY = ["Monitoring"]
    PROVIDER_TAGS = ["alert"]
    PROVIDER_METHODS = [
        ProviderMethod(
            name="Search logs",
            func_name="query",
            scopes=["search_logs"],
            description="Search CLS logs with Lucene/SQL query",
            type="view",
        )
    ]
    PROVIDER_SCOPES = [
        ProviderScope(
            name="search_logs",
            mandatory=True,
            alias="Search CLS logs",
        )
    ]

    def __init__(
        self, context_manager: ContextManager, provider_id: str, config: ProviderConfig
    ):
        super().__init__(context_manager, provider_id, config)

    def validate_config(self):
        self.authentication_config = TencentClsProviderAuthConfig(
            **self.config.authentication
        )

    def dispose(self):
        pass

    def validate_scopes(self) -> dict:
        return {"search_logs": True}

    def _query(
        self,
        region: str = "",
        topic_name: str = "",
        topic_id: str = "",
        query: str = "",
        from_ms: Optional[int] = None,
        to_ms: Optional[int] = None,
        limit: int = 50,
        context: str = "",
        sort: str = "desc",
        **kwargs,
    ):
        cfg = self.authentication_config
        region = (region or cfg.default_region or "").strip()
        topic_name = (topic_name or "").strip()
        topic_id = (topic_id or "").strip()
        query = (query or "").strip()
        if not region:
            raise ValueError("region is required")
        if not topic_name and not topic_id:
            raise ValueError("topic_name is required")
        if not query:
            raise ValueError("query is required")
        return search_logs(
            region=region,
            topic_id=topic_id,
            topic_name=topic_name,
            query=query,
            from_ms=from_ms,
            to_ms=to_ms,
            limit=limit,
            context=context or "",
            sort=sort or "desc",
            secret_id=cfg.secret_id,
            secret_key=cfg.secret_key,
            token=cfg.token,
            credential_file=cfg.credential_file,
        )
