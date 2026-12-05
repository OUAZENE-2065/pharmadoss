from __future__ import annotations

from typing import Any, Optional

from .models import Namespace, RetrievedChunk, StructuredRecord
from .store import RAGStore


class DualModeRetriever:
    """
    Enforces the two retrieval modes from the architecture:
    1. Exact structured lookup (Namespace 2 limits/specs) — never semantic.
    2. Metadata-filtered semantic top-k search for narrative grounding.
    """

    def __init__(self, store: RAGStore) -> None:
        self.store = store

    def exact_lookup(
        self,
        key: str,
        namespace: Namespace = Namespace.FACTORY_MASTER_QMS,
        filters: Optional[dict[str, Any]] = None,
    ) -> list[StructuredRecord]:
        return self.store.exact_lookup(namespace=namespace, key=key, filters=filters)

    def semantic_search(
        self,
        query: str,
        namespaces: list[Namespace],
        filters: Optional[dict[str, Any]] = None,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        effective_filters = dict(filters or {})
        # Enforce approved/effective status when querying Factory Master & QMS
        if Namespace.FACTORY_MASTER_QMS in namespaces and "version_status" not in effective_filters:
            effective_filters["version_status"] = "approved"
        return self.store.search_chunks(
            query=query,
            namespaces=namespaces,
            filters=effective_filters,
            top_k=top_k,
        )
