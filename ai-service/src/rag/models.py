from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional


class Namespace(str, Enum):
    REGULATORY_COMPENDIAL = "1_regulatory_compendial"
    FACTORY_MASTER_QMS = "2_factory_master_qms"
    HISTORICAL_CASE_MEMORY = "3_historical_case_memory"
    ACTIVE_BATCH_EVIDENCE = "4_active_batch_evidence"


class DocType(str, Enum):
    MBR_BMR = "MBR_BMR"
    COA_SPEC = "COA_SPEC"
    METHOD_TRANSFER = "METHOD_TRANSFER"
    DEVIATION_CAPA = "DEVIATION_CAPA"
    SOP = "SOP"
    APQR = "APQR"
    RECALL_FEED = "RECALL_FEED"
    UNKNOWN = "UNKNOWN"


class PipelineId(str, Enum):
    BMR_REVIEW = "pipeline_bmr_review"
    QC_COA = "pipeline_qc_coa"
    METHOD_TRANSFER = "pipeline_method_transfer"
    DEVIATION_CAPA = "pipeline_deviation_capa"
    SOP_AUTHORING = "pipeline_sop_authoring"
    APQR = "pipeline_apqr"
    BATCH_RECALL = "pipeline_batch_recall"


@dataclass
class Chunk:
    chunk_id: str
    doc_id: str
    namespace: Namespace
    doc_type: DocType
    text: str
    page: Optional[int] = None
    row_id: Optional[str] = None
    bbox: Optional[list[float]] = None
    section: Optional[str] = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class RetrievedChunk:
    chunk: Chunk
    score: float

    def citation_tag(self) -> str:
        loc = f"p.{self.chunk.page}" if self.chunk.page is not None else f"row:{self.chunk.row_id or 'N/A'}"
        return f"[{self.chunk.doc_id} | {loc}]"


@dataclass
class StructuredRecord:
    record_id: str
    namespace: Namespace
    doc_id: str
    doc_type: DocType
    key: str
    value: Any
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ManifestEntry:
    file_path: str
    sha256: str
    doc_id: str
    namespace: Namespace
    doc_type: DocType
    version: str = "1.0"
    status: str = "approved"
    quarantined: bool = False
    reason: str = ""
    indexed_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class AuditEvent:
    event_id: str
    action: str
    actor_id: str
    actor_role: str
    snapshot_id: Optional[str]
    details: dict[str, Any] = field(default_factory=dict)
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
