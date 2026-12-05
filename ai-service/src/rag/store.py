from __future__ import annotations

import json
import math
import re
import sqlite3
from collections import Counter
from pathlib import Path
from typing import Any, Optional

from .models import AuditEvent, Chunk, DocType, ManifestEntry, Namespace, RetrievedChunk, StructuredRecord

_TOKEN_RE = re.compile(r"[a-zA-Z0-9_À-ÿ]{2,}")


def _tokenize(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN_RE.findall(text)]


class RAGStore:
    """SQLite-backed Vector (TF-IDF cosine) + Structured + Audit Store."""

    def __init__(self, db_path: str | Path = "src/rag/rag_store.db") -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(self.db_path))
        self.conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        cur = self.conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS manifest (
                file_path TEXT PRIMARY KEY,
                sha256 TEXT NOT NULL,
                doc_id TEXT NOT NULL,
                namespace TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                version TEXT NOT NULL,
                status TEXT NOT NULL,
                quarantined INTEGER NOT NULL,
                reason TEXT NOT NULL,
                indexed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chunks (
                chunk_id TEXT PRIMARY KEY,
                doc_id TEXT NOT NULL,
                namespace TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                text TEXT NOT NULL,
                page INTEGER,
                row_id TEXT,
                bbox TEXT,
                section TEXT,
                metadata TEXT NOT NULL,
                tf_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS structured_records (
                record_id TEXT PRIMARY KEY,
                namespace TEXT NOT NULL,
                doc_id TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                key TEXT NOT NULL,
                value_json TEXT NOT NULL,
                metadata TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_log (
                event_id TEXT PRIMARY KEY,
                action TEXT NOT NULL,
                actor_id TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                snapshot_id TEXT,
                details TEXT NOT NULL,
                timestamp TEXT NOT NULL
            );
            """
        )
        self.conn.commit()

    def close(self) -> None:
        self.conn.close()

    # --- Manifest ---
    def get_manifest_entry(self, file_path: str) -> Optional[ManifestEntry]:
        row = self.conn.execute("SELECT * FROM manifest WHERE file_path = ?", (file_path,)).fetchone()
        if not row:
            return None
        return ManifestEntry(
            file_path=row["file_path"],
            sha256=row["sha256"],
            doc_id=row["doc_id"],
            namespace=Namespace(row["namespace"]),
            doc_type=DocType(row["doc_type"]),
            version=row["version"],
            status=row["status"],
            quarantined=bool(row["quarantined"]),
            reason=row["reason"],
            indexed_at=row["indexed_at"],
        )

    def upsert_manifest(self, entry: ManifestEntry) -> None:
        self.conn.execute(
            """
            INSERT OR REPLACE INTO manifest
            (file_path, sha256, doc_id, namespace, doc_type, version, status, quarantined, reason, indexed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry.file_path,
                entry.sha256,
                entry.doc_id,
                entry.namespace.value,
                entry.doc_type.value,
                entry.version,
                entry.status,
                int(entry.quarantined),
                entry.reason,
                entry.indexed_at,
            ),
        )
        self.conn.commit()

    def get_manifest_summary(self) -> dict[str, Any]:
        rows = self.conn.execute("SELECT * FROM manifest ORDER BY file_path").fetchall()
        return {
            "total_files": len(rows),
            "indexed": sum(1 for r in rows if not r["quarantined"]),
            "quarantined": sum(1 for r in rows if r["quarantined"]),
            "entries": [dict(r) for r in rows],
        }

    # --- Chunks ---
    def delete_chunks_for_doc(self, doc_id: str) -> None:
        self.conn.execute("DELETE FROM chunks WHERE doc_id = ?", (doc_id,))
        self.conn.commit()

    def add_chunks(self, chunks: list[Chunk]) -> None:
        rows = []
        for c in chunks:
            tokens = _tokenize(c.text)
            tf = dict(Counter(tokens))
            rows.append(
                (
                    c.chunk_id,
                    c.doc_id,
                    c.namespace.value,
                    c.doc_type.value,
                    c.text,
                    c.page,
                    c.row_id,
                    json.dumps(c.bbox) if c.bbox is not None else None,
                    c.section,
                    json.dumps(c.metadata),
                    json.dumps(tf),
                )
            )
        self.conn.executemany(
            """
            INSERT OR REPLACE INTO chunks
            (chunk_id, doc_id, namespace, doc_type, text, page, row_id, bbox, section, metadata, tf_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
        self.conn.commit()

    def clear_ephemeral_snapshot(self, snapshot_id: str) -> None:
        """Discard Namespace 4 search chunks after a run while keeping audit logs."""
        self.conn.execute(
            "DELETE FROM chunks WHERE namespace = ? AND json_extract(metadata, '$.snapshot_id') = ?",
            (Namespace.ACTIVE_BATCH_EVIDENCE.value, snapshot_id),
        )
        self.conn.commit()

    def search_chunks(
        self,
        query: str,
        namespaces: list[Namespace],
        filters: Optional[dict[str, Any]] = None,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        q_tokens = _tokenize(query)
        if not q_tokens:
            return []
        q_tf = Counter(q_tokens)

        ns_values = [ns.value for ns in namespaces]
        placeholders = ",".join("?" for _ in ns_values)
        rows = self.conn.execute(
            f"SELECT * FROM chunks WHERE namespace IN ({placeholders})",
            ns_values,
        ).fetchall()

        if not rows:
            return []

        # Apply metadata filters
        filtered_rows = []
        for r in rows:
            meta = json.loads(r["metadata"])
            if filters:
                match = True
                for k, v in filters.items():
                    if v is not None and meta.get(k) != v:
                        match = False
                        break
                if not match:
                    continue
            filtered_rows.append((r, meta))

        if not filtered_rows:
            return []

        # Compute IDF across filtered corpus
        n_docs = len(filtered_rows)
        df: Counter[str] = Counter()
        parsed_tfs: list[dict[str, int]] = []
        for r, _ in filtered_rows:
            tf = json.loads(r["tf_json"])
            parsed_tfs.append(tf)
            for term in q_tf:
                if term in tf:
                    df[term] += 1

        q_vec: dict[str, float] = {}
        for term, count in q_tf.items():
            idf = math.log((n_docs + 1) / (df[term] + 1)) + 1.0
            q_vec[term] = count * idf
        q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

        scored: list[RetrievedChunk] = []
        for (r, meta), tf in zip(filtered_rows, parsed_tfs):
            dot = 0.0
            d_norm_sq = 0.0
            for term, count in tf.items():
                w = float(count)
                d_norm_sq += w * w
                if term in q_vec:
                    dot += w * q_vec[term]
            if dot <= 0.0:
                continue
            d_norm = math.sqrt(d_norm_sq) or 1.0
            score = dot / (q_norm * d_norm)
            chunk = Chunk(
                chunk_id=r["chunk_id"],
                doc_id=r["doc_id"],
                namespace=Namespace(r["namespace"]),
                doc_type=DocType(r["doc_type"]),
                text=r["text"],
                page=r["page"],
                row_id=r["row_id"],
                bbox=json.loads(r["bbox"]) if r["bbox"] else None,
                section=r["section"],
                metadata=meta,
            )
            scored.append(RetrievedChunk(chunk=chunk, score=round(score, 4)))

        scored.sort(key=lambda x: x.score, reverse=True)
        return scored[:top_k]

    # --- Structured Store ---
    def add_structured_record(self, rec: StructuredRecord) -> None:
        self.conn.execute(
            """
            INSERT OR REPLACE INTO structured_records
            (record_id, namespace, doc_id, doc_type, key, value_json, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec.record_id,
                rec.namespace.value,
                rec.doc_id,
                rec.doc_type.value,
                rec.key,
                json.dumps(rec.value),
                json.dumps(rec.metadata),
            ),
        )
        self.conn.commit()

    def exact_lookup(
        self,
        namespace: Namespace,
        key: str,
        filters: Optional[dict[str, Any]] = None,
    ) -> list[StructuredRecord]:
        rows = self.conn.execute(
            "SELECT * FROM structured_records WHERE namespace = ? AND key = ?",
            (namespace.value, key),
        ).fetchall()
        results: list[StructuredRecord] = []
        for r in rows:
            meta = json.loads(r["metadata"])
            if filters and any(meta.get(k) != v for k, v in filters.items() if v is not None):
                continue
            results.append(
                StructuredRecord(
                    record_id=r["record_id"],
                    namespace=Namespace(r["namespace"]),
                    doc_id=r["doc_id"],
                    doc_type=DocType(r["doc_type"]),
                    key=r["key"],
                    value=json.loads(r["value_json"]),
                    metadata=meta,
                )
            )
        return results

    # --- Immutable Audit Log ---
    def log_audit(self, event: AuditEvent) -> None:
        self.conn.execute(
            """
            INSERT INTO audit_log (event_id, action, actor_id, actor_role, snapshot_id, details, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event.event_id,
                event.action,
                event.actor_id,
                event.actor_role,
                event.snapshot_id,
                json.dumps(event.details),
                event.timestamp,
            ),
        )
        self.conn.commit()

    def get_audit_log(self, snapshot_id: Optional[str] = None) -> list[dict[str, Any]]:
        if snapshot_id:
            rows = self.conn.execute(
                "SELECT * FROM audit_log WHERE snapshot_id = ? ORDER BY timestamp",
                (snapshot_id,),
            ).fetchall()
        else:
            rows = self.conn.execute("SELECT * FROM audit_log ORDER BY timestamp").fetchall()
        return [dict(r) for r in rows]
