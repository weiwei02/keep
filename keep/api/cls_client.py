"""Tencent CLS SearchLog client (TC3 signed HTTP, no SDK)."""

from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import time
from pathlib import Path
from typing import Any, Optional

import requests

DEFAULT_CREDENTIAL_FILE = os.path.expanduser("~/.tccli/default.credential")
CLS_VERSION = "2020-10-16"


def load_cls_credentials(
    secret_id: str = "",
    secret_key: str = "",
    token: str = "",
    credential_file: str = "",
) -> tuple[str, str, str]:
    sid = (secret_id or os.environ.get("TENCENTCLOUD_SECRET_ID") or "").strip()
    skey = (secret_key or os.environ.get("TENCENTCLOUD_SECRET_KEY") or "").strip()
    tok = (token or os.environ.get("TENCENTCLOUD_TOKEN") or "").strip()
    if sid and skey:
        return sid, skey, tok

    path = Path(os.path.expanduser(credential_file or DEFAULT_CREDENTIAL_FILE))
    if not path.is_file():
        raise FileNotFoundError(
            f"CLS credentials missing: set auth fields or {path}"
        )
    data = json.loads(path.read_text())
    sid = str(data.get("secretId") or data.get("secret_id") or "").strip()
    skey = str(data.get("secretKey") or data.get("secret_key") or "").strip()
    tok = str(data.get("token") or "").strip()
    if not sid or not skey:
        raise ValueError(f"invalid credential file: {path}")
    return sid, skey, tok


def _tc3_headers(
    *,
    secret_id: str,
    secret_key: str,
    token: str,
    service: str,
    host: str,
    action: str,
    region: str,
    body: str,
) -> dict[str, str]:
    timestamp = int(time.time())
    date = datetime.datetime.utcfromtimestamp(timestamp).strftime("%Y-%m-%d")
    ct = "application/json; charset=utf-8"
    canonical_headers = (
        f"content-type:{ct}\nhost:{host}\nx-tc-action:{action.lower()}\n"
    )
    signed_headers = "content-type;host;x-tc-action"
    hashed_payload = hashlib.sha256(body.encode("utf-8")).hexdigest()
    canonical_request = (
        f"POST\n/\n\n{canonical_headers}\n{signed_headers}\n{hashed_payload}"
    )
    credential_scope = f"{date}/{service}/tc3_request"
    string_to_sign = (
        f"TC3-HMAC-SHA256\n{timestamp}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    secret_date = hmac.new(
        ("TC3" + secret_key).encode("utf-8"), date.encode("utf-8"), hashlib.sha256
    ).digest()
    secret_service = hmac.new(
        secret_date, service.encode("utf-8"), hashlib.sha256
    ).digest()
    secret_signing = hmac.new(
        secret_service, b"tc3_request", hashlib.sha256
    ).digest()
    signature = hmac.new(
        secret_signing, string_to_sign.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    authorization = (
        f"TC3-HMAC-SHA256 Credential={secret_id}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    headers = {
        "Authorization": authorization,
        "Content-Type": ct,
        "Host": host,
        "X-TC-Action": action,
        "X-TC-Timestamp": str(timestamp),
        "X-TC-Version": CLS_VERSION,
        "X-TC-Region": region,
    }
    if token:
        headers["X-TC-Token"] = token
    return headers


def cls_api_call(
    *,
    region: str,
    action: str,
    payload: dict[str, Any],
    secret_id: str = "",
    secret_key: str = "",
    token: str = "",
    credential_file: str = "",
    timeout: float = 30.0,
) -> dict[str, Any]:
    sid, skey, tok = load_cls_credentials(
        secret_id, secret_key, token, credential_file
    )
    service = "cls"
    host = f"cls.{region}.tencentcloudapi.com"
    body = json.dumps(payload)
    headers = _tc3_headers(
        secret_id=sid,
        secret_key=skey,
        token=tok,
        service=service,
        host=host,
        action=action,
        region=region,
        body=body,
    )
    resp = requests.post(
        f"https://{host}", headers=headers, data=body, timeout=timeout
    )
    resp.raise_for_status()
    data = resp.json()
    response = data.get("Response") or {}
    err = response.get("Error")
    if err:
        code = err.get("Code") or "Unknown"
        msg = err.get("Message") or str(err)
        raise RuntimeError(f"CLS {action} failed: {code}: {msg}")
    return response


def search_logs(
    *,
    region: str,
    topic_id: str = "",
    topic_name: str = "",
    query: str = "",
    from_ms: Optional[int] = None,
    to_ms: Optional[int] = None,
    limit: int = 50,
    context: str = "",
    sort: str = "desc",
    syntax_rule: int = 1,
    secret_id: str = "",
    secret_key: str = "",
    token: str = "",
    credential_file: str = "",
    timeout: float = 30.0,
) -> dict[str, Any]:
    if query is None or not str(query).strip():
        raise ValueError("query is required (do not default to *)")
    topic_id, topic_name = resolve_topic_id(
        region=region,
        topic_id=topic_id,
        topic_name=topic_name,
        secret_id=secret_id,
        secret_key=secret_key,
        token=token,
        credential_file=credential_file,
        timeout=timeout,
    )
    now = int(time.time() * 1000)
    to_ms = int(to_ms) if to_ms else now
    from_ms = int(from_ms) if from_ms else to_ms - 60 * 60 * 1000
    limit = max(1, min(int(limit or 50), 1000))
    payload: dict[str, Any] = {
        "TopicId": topic_id,
        "From": from_ms,
        "To": to_ms,
        "Query": str(query).strip(),
        "Limit": limit,
        "Sort": sort or "desc",
        "SyntaxRule": syntax_rule,
    }
    if context:
        payload["Context"] = context

    raw = cls_api_call(
        region=region,
        action="SearchLog",
        payload=payload,
        secret_id=secret_id,
        secret_key=secret_key,
        token=token,
        credential_file=credential_file,
        timeout=timeout,
    )

    results = []
    for item in raw.get("Results") or []:
        results.append(
            {
                "time": item.get("Time"),
                "source": item.get("Source") or item.get("HostName") or "",
                "topic_id": item.get("TopicId") or topic_id,
                "log_json": item.get("LogJson") or "",
                "raw_log": item.get("RawLog") or "",
                "filename": item.get("FileName") or "",
            }
        )

    analysis_results = raw.get("AnalysisResults") or []
    analysis_records = []
    for row in analysis_results:
        data = row.get("Data") if isinstance(row, dict) else None
        if isinstance(data, list):
            analysis_records.append(
                {kv.get("Key"): kv.get("Value") for kv in data if isinstance(kv, dict)}
            )
        elif isinstance(row, dict):
            analysis_records.append(row)

    return {
        "region": region,
        "topic_id": topic_id,
        "topic_name": topic_name,
        "query": payload["Query"],
        "from_ms": from_ms,
        "to_ms": to_ms,
        "limit": limit,
        "sort": payload["Sort"],
        "results": results,
        "analysis_results": analysis_records,
        "context": raw.get("Context") or "",
        "list_over": bool(raw.get("ListOver")),
        "col_names": raw.get("ColNames") or [],
        "analysis": bool(raw.get("Analysis")),
    }


def list_topics(
    *,
    region: str,
    offset: int = 0,
    limit: int = 100,
    secret_id: str = "",
    secret_key: str = "",
    token: str = "",
    credential_file: str = "",
    timeout: float = 30.0,
) -> list[dict[str, str]]:
    topics: list[dict[str, str]] = []
    offset = max(0, int(offset))
    limit = max(1, min(int(limit or 100), 100))
    while True:
        raw = cls_api_call(
            region=region,
            action="DescribeTopics",
            payload={"Offset": offset, "Limit": limit},
            secret_id=secret_id,
            secret_key=secret_key,
            token=token,
            credential_file=credential_file,
            timeout=timeout,
        )
        batch = raw.get("Topics") or []
        for t in batch:
            name = str(t.get("TopicName") or "").strip()
            tid = str(t.get("TopicId") or "").strip()
            if name and tid:
                topics.append({"topic_name": name, "topic_id": tid})
        total = int(raw.get("TotalCount") or 0)
        offset += len(batch)
        if not batch or offset >= total:
            break
    topics.sort(key=lambda x: x["topic_name"].lower())
    return topics


def resolve_topic_id(
    *,
    region: str,
    topic_id: str = "",
    topic_name: str = "",
    secret_id: str = "",
    secret_key: str = "",
    token: str = "",
    credential_file: str = "",
    timeout: float = 30.0,
) -> tuple[str, str]:
    tid = (topic_id or "").strip()
    name = (topic_name or "").strip()
    if tid and name:
        return tid, name
    if tid and not name:
        return tid, name
    if not name:
        raise ValueError("topic_name or topic_id is required")
    topics = list_topics(
        region=region,
        secret_id=secret_id,
        secret_key=secret_key,
        token=token,
        credential_file=credential_file,
        timeout=timeout,
    )
    matches = [t for t in topics if t["topic_name"] == name]
    if not matches:
        # case-insensitive fallback
        lower = name.lower()
        matches = [t for t in topics if t["topic_name"].lower() == lower]
    if not matches:
        raise ValueError(f"topic_name not found in {region}: {name}")
    if len(matches) > 1:
        raise ValueError(f"ambiguous topic_name in {region}: {name}")
    return matches[0]["topic_id"], matches[0]["topic_name"]

