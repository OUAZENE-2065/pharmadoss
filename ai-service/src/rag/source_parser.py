from __future__ import annotations

import csv
import hashlib
import json
import re
import subprocess
from pathlib import Path
from typing import Any

import docx

_KV_RE = re.compile(r"^([A-Za-zÀ-ÿ0-9 _/\-°\(\)]{2,45})\s*:\s*(.+)$")
_WORKSPACE_ROOT = Path.cwd().resolve()
_MAX_SOURCE_FILE_BYTES = 50 * 1024 * 1024  # 50 MB


def _is_safe_path(path: Path) -> bool:
    """Prevent path traversal outside workspace and block reading .env/secrets."""
    try:
        resolved = path.resolve()
    except OSError:
        return False
    if not resolved.is_relative_to(_WORKSPACE_ROOT):
        return False
    if resolved.name.startswith(".env") or ".git" in resolved.parts:
        return False
    return True

# Multilingual label -> canonical input key
LABEL_MAP: dict[str, str] = {
    "title": "product_name",
    "product name": "product_name",
    "nom du produit": "product_name",
    "strength": "strength",
    "dosage": "strength",
    "dosage form": "dosage_form",
    "forme pharmaceutique": "dosage_form",
    "batch record": "batch_record_id",
    "revision no.": "revision_no",
    "revision": "revision_no",
    "revision number": "revision_no",
    "effective date": "effective_date",
    "department": "department",
    "sop number": "sop_number",
    "nom du standard de référence secondaire": "reference_standard_name",
    "numéro de lot/code d'identification interne": "reference_standard_code",
}


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(65536), b""):
            h.update(block)
    return h.hexdigest()


def parse_source_files(file_paths: list[str]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Parse uploaded source_files (.pdf, .docx, .csv, .json) into:
    1) source_files metadata list for v2.0 JSON
    2) extracted key-value fields mapped to canonical input keys
    """
    source_meta: list[dict[str, Any]] = []
    extracted: dict[str, Any] = {}

    for fp in file_paths:
        path = Path(fp)
        if not path.is_file() or not _is_safe_path(path):
            continue
        if path.stat().st_size > _MAX_SOURCE_FILE_BYTES:
            continue
        ext = path.suffix.lower()
        sha = _sha256(path)
        pages = 1
        method = "PARSE"
        lines: list[str] = []

        if ext == ".pdf":
            method = "NATIVE_PDF"
            res = subprocess.run(["pdftotext", str(path), "-"], capture_output=True, text=True, check=True)
            raw_pages = res.stdout.split("\f")
            pages = max(len([p for p in raw_pages if p.strip()]), 1)
            lines = res.stdout.splitlines()
        elif ext == ".docx":
            method = "DOCX"
            d = docx.Document(str(path))
            lines = [p.text for p in d.paragraphs if p.text.strip()]
            for t in d.tables:
                for row in t.rows:
                    cells = [c.text.strip() for c in row.cells if c.text.strip()]
                    if len(cells) >= 2:
                        lines.append(f"{cells[0]}: {cells[1]}")
        elif ext == ".csv":
            method = "CSV"
            with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
                reader = csv.DictReader(f)
                rows = list(reader)
                pages = len(rows)
                if rows:
                    for k, v in rows[0].items():
                        if v:
                            lines.append(f"{k}: {v}")
        elif ext == ".json":
            method = "JSON"
            data = json.loads(path.read_text(encoding="utf-8", errors="replace"))
            if isinstance(data, dict):
                for k, v in data.items():
                    if isinstance(v, (str, int, float)):
                        lines.append(f"{k}: {v}")

        for line in lines:
            m = _KV_RE.match(line.strip())
            if not m:
                continue
            raw_key = m.group(1).strip().lower()
            val = m.group(2).strip()
            if not val or val.startswith("_"):
                continue
            canon = LABEL_MAP.get(raw_key)
            if canon and canon not in extracted:
                extracted[canon] = val

        source_meta.append({
            "file_name": path.name,
            "sha256": sha,
            "pages": pages,
            "ingestion_method": method,
        })

    return source_meta, extracted
