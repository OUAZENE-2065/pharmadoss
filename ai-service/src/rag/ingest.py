from __future__ import annotations

import csv
import hashlib
import json
import subprocess
import uuid
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

import docx

from .models import AuditEvent, Chunk, DocType, ManifestEntry, Namespace
from .store import RAGStore

# Subfolder -> (Namespace, DocType)
SUBFOLDER_MAP: dict[str, tuple[Namespace, DocType]] = {
    "01_BMR": (Namespace.FACTORY_MASTER_QMS, DocType.MBR_BMR),
    "02_QC_Lab_CoA": (Namespace.FACTORY_MASTER_QMS, DocType.COA_SPEC),
    "03_Method_Transfer": (Namespace.FACTORY_MASTER_QMS, DocType.METHOD_TRANSFER),
    "04_Deviation_CAPA": (Namespace.HISTORICAL_CASE_MEMORY, DocType.DEVIATION_CAPA),
    "05_Quality_SOPs": (Namespace.FACTORY_MASTER_QMS, DocType.SOP),
    "06_APQR_RQP": (Namespace.HISTORICAL_CASE_MEMORY, DocType.APQR),
    "07_Recall_Withdrawal": (Namespace.HISTORICAL_CASE_MEMORY, DocType.RECALL_FEED),
}

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".csv", ".json", ".zip", ".atom"}
MAX_FEED_RECORDS_PER_FILE = 250


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(65536), b""):
            h.update(block)
    return h.hexdigest()


def _classify_file(path: Path) -> tuple[Namespace, DocType]:
    subfolder = path.parent.name
    ns, doc_type = SUBFOLDER_MAP.get(subfolder, (Namespace.REGULATORY_COMPENDIAL, DocType.UNKNOWN))
    # Override for EDQM regulatory/compendial leaflet in 02_QC_Lab_CoA
    if "EDQM" in path.name.upper():
        ns = Namespace.REGULATORY_COMPENDIAL
    return ns, doc_type


def _extract_pdf_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    res = subprocess.run(
        ["pdftotext", str(path), "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    pages = res.stdout.split("\f")
    chunks: list[Chunk] = []
    for idx, page_text in enumerate(pages, start=1):
        cleaned = page_text.strip()
        if not cleaned:
            continue
        chunks.append(
            Chunk(
                chunk_id=f"{doc_id}::p{idx}",
                doc_id=doc_id,
                namespace=ns,
                doc_type=doc_type,
                text=cleaned,
                page=idx,
                metadata=meta,
            )
        )
    return chunks


def _extract_docx_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    document = docx.Document(str(path))
    chunks: list[Chunk] = []
    for idx, para in enumerate(document.paragraphs, start=1):
        text = para.text.strip()
        if text:
            chunks.append(
                Chunk(
                    chunk_id=f"{doc_id}::para{idx}",
                    doc_id=doc_id,
                    namespace=ns,
                    doc_type=doc_type,
                    text=text,
                    row_id=f"para:{idx}",
                    metadata=meta,
                )
            )
    for t_idx, table in enumerate(document.tables, start=1):
        for r_idx, row in enumerate(table.rows, start=1):
            cells = [c.text.strip() for c in row.cells if c.text.strip()]
            if cells:
                chunks.append(
                    Chunk(
                        chunk_id=f"{doc_id}::t{t_idx}r{r_idx}",
                        doc_id=doc_id,
                        namespace=ns,
                        doc_type=doc_type,
                        text=" | ".join(cells),
                        row_id=f"table:{t_idx}:row:{r_idx}",
                        metadata=meta,
                    )
                )
    return chunks


def _extract_csv_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    chunks: list[Chunk] = []
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader, start=1):
            if idx > MAX_FEED_RECORDS_PER_FILE:
                break
            text = " | ".join(f"{k}: {v}" for k, v in row.items() if v)
            if text:
                chunks.append(
                    Chunk(
                        chunk_id=f"{doc_id}::row{idx}",
                        doc_id=doc_id,
                        namespace=ns,
                        doc_type=doc_type,
                        text=text,
                        row_id=f"row:{idx}",
                        metadata=meta,
                    )
                )
    return chunks


def _extract_json_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    with path.open("r", encoding="utf-8", errors="replace") as f:
        data = json.load(f)
    records = data if isinstance(data, list) else data.get("results", [data])
    chunks: list[Chunk] = []
    for idx, rec in enumerate(records[:MAX_FEED_RECORDS_PER_FILE], start=1):
        text = json.dumps(rec, ensure_ascii=False)
        chunks.append(
            Chunk(
                chunk_id=f"{doc_id}::rec{idx}",
                doc_id=doc_id,
                namespace=ns,
                doc_type=doc_type,
                text=text,
                row_id=f"rec:{idx}",
                metadata=meta,
            )
        )
    return chunks


def _extract_zip_json_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    chunks: list[Chunk] = []
    with zipfile.ZipFile(path, "r") as zf:
        for name in zf.namelist():
            if name.endswith(".json"):
                with zf.open(name) as f:
                    data = json.load(f)
                records = data.get("results", data if isinstance(data, list) else [data])
                for idx, rec in enumerate(records[:MAX_FEED_RECORDS_PER_FILE], start=1):
                    chunks.append(
                        Chunk(
                            chunk_id=f"{doc_id}::{name}::rec{idx}",
                            doc_id=doc_id,
                            namespace=ns,
                            doc_type=doc_type,
                            text=json.dumps(rec, ensure_ascii=False),
                            row_id=f"{name}:rec:{idx}",
                            metadata=meta,
                        )
                    )
                break
    return chunks


def _extract_atom_chunks(path: Path, doc_id: str, ns: Namespace, doc_type: DocType, meta: dict[str, Any]) -> list[Chunk]:
    tree = ET.parse(path)
    root = tree.getroot()
    ns_atom = {"atom": "http://www.w3.org/2005/Atom"}
    entries = root.findall("atom:entry", ns_atom) or root.findall("entry")
    chunks: list[Chunk] = []
    for idx, entry in enumerate(entries[:MAX_FEED_RECORDS_PER_FILE], start=1):
        title = entry.findtext("atom:title", default="", namespaces=ns_atom) or entry.findtext("title", default="")
        summary = entry.findtext("atom:summary", default="", namespaces=ns_atom) or entry.findtext("summary", default="")
        updated = entry.findtext("atom:updated", default="", namespaces=ns_atom) or entry.findtext("updated", default="")
        text = f"Title: {title} | Updated: {updated} | Summary: {summary}".strip()
        chunks.append(
            Chunk(
                chunk_id=f"{doc_id}::entry{idx}",
                doc_id=doc_id,
                namespace=ns,
                doc_type=doc_type,
                text=text,
                row_id=f"entry:{idx}",
                metadata=meta,
            )
        )
    return chunks


def ingest_datasets(
    datasets_dir: str | Path = "datasets/gmp_datasets",
    store: RAGStore | None = None,
    actor_id: str = "system_ingestor",
) -> dict[str, Any]:
    """Scan, hash, classify, verify, chunk, and index datasets/gmp_datasets/."""
    own_store = store is None
    if store is None:
        store = RAGStore()

    base = Path(datasets_dir)
    stats = {"scanned": 0, "indexed": 0, "skipped_unchanged": 0, "quarantined": 0, "chunks_added": 0}

    for path in sorted(base.rglob("*")):
        if not path.is_file():
            continue
        stats["scanned"] += 1
        rel_path = str(path)
        sha = _sha256_file(path)

        existing = store.get_manifest_entry(rel_path)
        if existing and existing.sha256 == sha:
            stats["skipped_unchanged"] += 1
            continue

        ns, doc_type = _classify_file(path)
        doc_id = path.stem

        if path.suffix.lower() not in SUPPORTED_EXTENSIONS or doc_type == DocType.UNKNOWN:
            entry = ManifestEntry(
                file_path=rel_path,
                sha256=sha,
                doc_id=doc_id,
                namespace=ns,
                doc_type=doc_type,
                quarantined=True,
                reason=f"Unsupported extension '{path.suffix}' or unknown doc_type",
            )
            store.upsert_manifest(entry)
            stats["quarantined"] += 1
            continue

        meta = {
            "source_path": rel_path,
            "version_status": "approved",
            "version": "1.0",
            "factory_id": "DEFAULT_FACTORY",
        }

        try:
            ext = path.suffix.lower()
            if ext == ".pdf":
                chunks = _extract_pdf_chunks(path, doc_id, ns, doc_type, meta)
            elif ext == ".docx":
                chunks = _extract_docx_chunks(path, doc_id, ns, doc_type, meta)
            elif ext == ".csv":
                chunks = _extract_csv_chunks(path, doc_id, ns, doc_type, meta)
            elif ext == ".json":
                chunks = _extract_json_chunks(path, doc_id, ns, doc_type, meta)
            elif ext == ".zip":
                chunks = _extract_zip_json_chunks(path, doc_id, ns, doc_type, meta)
            elif ext == ".atom":
                chunks = _extract_atom_chunks(path, doc_id, ns, doc_type, meta)
            else:
                chunks = []

            store.delete_chunks_for_doc(doc_id)
            if chunks:
                store.add_chunks(chunks)

            store.upsert_manifest(
                ManifestEntry(
                    file_path=rel_path,
                    sha256=sha,
                    doc_id=doc_id,
                    namespace=ns,
                    doc_type=doc_type,
                    quarantined=False,
                )
            )
            store.log_audit(
                AuditEvent(
                    event_id=str(uuid.uuid4()),
                    action="FILE_UPLOADED",
                    actor_id=actor_id,
                    actor_role="SYSTEM",
                    snapshot_id=None,
                    details={"file_path": rel_path, "doc_id": doc_id, "chunks": len(chunks)},
                )
            )
            stats["indexed"] += 1
            stats["chunks_added"] += len(chunks)
        except Exception as exc:
            store.upsert_manifest(
                ManifestEntry(
                    file_path=rel_path,
                    sha256=sha,
                    doc_id=doc_id,
                    namespace=ns,
                    doc_type=doc_type,
                    quarantined=True,
                    reason=str(exc),
                )
            )
            stats["quarantined"] += 1

    if own_store:
        store.close()
    return stats
