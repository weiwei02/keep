"""CLS log search API for Keep UI."""

from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from keep.api.cls_client import list_topics, search_logs
from keep.identitymanager.authenticatedentity import AuthenticatedEntity
from keep.identitymanager.identitymanagerfactory import IdentityManagerFactory

router = APIRouter()
logger = logging.getLogger(__name__)


class ClsSearchRequest(BaseModel):
    region: str = Field(..., min_length=1)
    topic_name: str = ""
    topic_id: str = ""
    query: str = Field(..., min_length=1)
    from_ms: Optional[int] = None
    to_ms: Optional[int] = None
    limit: int = 50
    context: str = ""
    sort: str = "desc"


@router.get("/topics", description="List CLS topic names for a region")
def cls_topics(
    region: str = Query(..., min_length=1),
    authenticated_entity: AuthenticatedEntity = Depends(
        IdentityManagerFactory.get_auth_verifier(["read:alert"])
    ),
) -> dict[str, Any]:
    _ = authenticated_entity
    try:
        topics = list_topics(region=region.strip())
        return {"region": region.strip(), "topics": topics}
    except Exception as e:
        logger.exception("CLS list topics failed")
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/search", description="Search Tencent CLS logs")
def cls_search(
    body: ClsSearchRequest,
    authenticated_entity: AuthenticatedEntity = Depends(
        IdentityManagerFactory.get_auth_verifier(["read:alert"])
    ),
) -> dict[str, Any]:
    _ = authenticated_entity
    if not (body.topic_name or "").strip() and not (body.topic_id or "").strip():
        raise HTTPException(status_code=400, detail="topic_name is required")
    if not (body.query or "").strip():
        raise HTTPException(status_code=400, detail="query is required")
    try:
        return search_logs(
            region=body.region.strip(),
            topic_id=(body.topic_id or "").strip(),
            topic_name=(body.topic_name or "").strip(),
            query=body.query.strip(),
            from_ms=body.from_ms,
            to_ms=body.to_ms,
            limit=body.limit,
            context=body.context or "",
            sort=body.sort or "desc",
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except Exception as e:
        logger.exception("CLS search failed")
        raise HTTPException(status_code=400, detail=str(e)) from e
