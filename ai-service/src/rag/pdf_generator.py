from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

import docx
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Pt, RGBColor

from .models import PipelineId

PIPELINE_THEMES: dict[PipelineId, dict[str, Any]] = {
    PipelineId.BMR_REVIEW: {"hex": "1B365D", "rgb": RGBColor(0x1B, 0x36, 0x5D), "label": "PRODUCTION & BATCH RELEASE"},
    PipelineId.QC_COA: {"hex": "0D6E6E", "rgb": RGBColor(0x0D, 0x6E, 0x6E), "label": "QUALITY CONTROL LABORATORY"},
    PipelineId.METHOD_TRANSFER: {"hex": "2E3A87", "rgb": RGBColor(0x2E, 0x3A, 0x87), "label": "ANALYTICAL VALIDATION"},
    PipelineId.DEVIATION_CAPA: {"hex": "8B2635", "rgb": RGBColor(0x8B, 0x26, 0x35), "label": "QUALITY INVESTIGATION & CAPA"},
    PipelineId.SOP_AUTHORING: {"hex": "2F4F4F", "rgb": RGBColor(0x2F, 0x4F, 0x4F), "label": "QUALITY MANAGEMENT SYSTEM"},
    PipelineId.APQR: {"hex": "1E5631", "rgb": RGBColor(0x1E, 0x56, 0x31), "label": "ANNUAL PRODUCT QUALITY REVIEW"},
    PipelineId.BATCH_RECALL: {"hex": "990000", "rgb": RGBColor(0x99, 0x00, 0x00), "label": "PHARMACOVIGILANCE & RECALL"},
}


def _shade_cell(cell: Any, hex_color: str) -> None:
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def _add_table(doc: docx.Document, headers: list[str], rows: list[list[str]], theme_hex: str = "1B365D") -> None:
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    hdr_cells = table.rows[0].cells
    for i, h in enumerate(headers):
        hdr_cells[i].text = h
        _shade_cell(hdr_cells[i], theme_hex)
        for run in hdr_cells[i].paragraphs[0].runs:
            run.bold = True
            run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            run.font.size = Pt(9.5)
    for r_idx, row_data in enumerate(rows, start=1):
        row_cells = table.rows[r_idx].cells
        for c_idx, val in enumerate(row_data):
            row_cells[c_idx].text = str(val)
            if r_idx % 2 == 0:
                _shade_cell(row_cells[c_idx], "F4F7FA")
            for run in row_cells[c_idx].paragraphs[0].runs:
                run.font.size = Pt(9)


def _find_fact(facts_payload: list[dict[str, Any]], tool_name: str) -> dict[str, Any]:
    return next((f for f in facts_payload if f.get("tool") == tool_name), {})


def _render_pipeline_body(
    doc: docx.Document,
    pipeline_id: PipelineId,
    inputs: dict[str, Any],
    facts_payload: list[dict[str, Any]],
) -> None:
    alcoa = _find_fact(facts_payload, "alcoa_check")
    missing = "[MISSING DATA - PHARMACIST INPUT REQUIRED]"

    if pipeline_id == PipelineId.BMR_REVIEW:
        mb = _find_fact(facts_payload, "mass_balance_yield")
        doc.add_heading("1. Batch Manufacturing Record (BMR) Identification", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Product Code", str(inputs.get("product_code", missing))],
            ["Batch Number (Lot N°)", str(inputs.get("batch_number", missing))],
            ["Production / Packaging Line ID", str(inputs.get("line_id", missing))],
            ["ALCOA+ Completeness", f"{'PASSED' if alcoa.get('passed') else 'FAILED'} (Run: {alcoa.get('tool_run_id', 'N/A')})"],
        ])
        doc.add_heading("2. Mass-Balance & Yield Reconciliation", level=2)
        _add_table(doc, ["Parameter", "Value", "Tool Run ID"], [
            ["Input Quantity", str(mb.get("input_qty", missing)), str(mb.get("tool_run_id", "N/A"))],
            ["Output Quantity", str(mb.get("output_qty", missing)), str(mb.get("tool_run_id", "N/A"))],
            ["Waste / Rejects", str(mb.get("waste_qty", missing)), str(mb.get("tool_run_id", "N/A"))],
            ["Calculated Yield (%)", f"{mb.get('yield_pct', missing)}%", str(mb.get("tool_run_id", "N/A"))],
            ["Unaccounted Quantity", str(mb.get("unaccounted_qty", missing)), str(mb.get("tool_run_id", "N/A"))],
        ])
        doc.add_heading("3. Shop-Floor Review-by-Exception Checklist", level=2)
        _add_table(doc, ["Stage", "Verification Requirement", "Status"], [
            ["Dispensing & Weighing", "ERP material issue logs & balance calibration", missing],
            ["Compounding / Granulation", "In-Process Controls (IPC) & operator initials", missing],
            ["Packaging & Labeling", "Label reconciliation (Issued = Used + Returned + Destroyed)", missing],
        ])

    elif pipeline_id == PipelineId.QC_COA:
        oos = _find_fact(facts_payload, "assay_potency_oos")
        doc.add_heading("1. Certificate of Analysis (CoA) Header", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Batch Number (Lot N°)", str(inputs.get("batch_number", missing))],
            ["Material Type", str(inputs.get("material_type", missing))],
            ["Pharmacopeia Standard", str(inputs.get("pharmacopeia", "EP / USP / Internal AMM"))],
        ])
        doc.add_heading("2. Analytical Test Results & OOS/OOT Evaluation", level=2)
        _add_table(doc, ["Test", "Specification", "Measured Result", "Status", "Tool Run ID"], [
            [
                "Assay / Potency",
                f"{oos.get('spec_min', missing)} – {oos.get('spec_max', missing)}",
                str(oos.get("measured", missing)),
                str(oos.get("status", missing)),
                str(oos.get("tool_run_id", "N/A")),
            ],
            ["Dissolution / Impurities", missing, missing, missing, "N/A"],
            ["Microbial / Endotoxin", missing, missing, missing, "N/A"],
        ])

    elif pipeline_id == PipelineId.METHOD_TRANSFER:
        mt = _find_fact(facts_payload, "method_transfer_stats")
        orig = mt.get("originating", {})
        recv = mt.get("receiving", {})
        doc.add_heading("1. Analytical Method Transfer Protocol & Report", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Product Code", str(inputs.get("product_code", missing))],
            ["Test Name", str(inputs.get("test_name", missing))],
            ["Transfer Type", str(inputs.get("transfer_type", "Comparative Testing"))],
        ])
        doc.add_heading("2. Paired Laboratory Statistical Comparison", level=2)
        _add_table(doc, ["Laboratory", "Mean", "SD", "%RSD", "Tool Run ID"], [
            ["Originating Lab", str(orig.get("mean", missing)), str(orig.get("sd", missing)), str(orig.get("rsd_pct", missing)), str(mt.get("tool_run_id", "N/A"))],
            ["Receiving Lab", str(recv.get("mean", missing)), str(recv.get("sd", missing)), str(recv.get("rsd_pct", missing)), str(mt.get("tool_run_id", "N/A"))],
        ])
        doc.add_heading("3. Equivalence Acceptance Criteria", level=2)
        _add_table(doc, ["Metric", "Value", "Limit", "Result"], [
            ["Mean Difference (%)", str(mt.get("mean_diff_pct", missing)), f"<= {mt.get('max_diff_pct', 2.0)}%", "PASS" if mt.get("passed") else "FAIL"],
        ])

    elif pipeline_id == PipelineId.DEVIATION_CAPA:
        doc.add_heading("1. Deviation / OOS Event Summary", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Event Category", str(inputs.get("event_category", missing))],
            ["Affected Batch(es)", str(inputs.get("batch_number", missing))],
            ["Discovery Timestamp", str(inputs.get("discovery_timestamp", missing))],
            ["Incident Summary", str(inputs.get("summary", missing))],
        ])
        doc.add_heading("2. Phase I / Phase II Root Cause & Impact Assessment", level=2)
        _add_table(doc, ["Investigation Element", "Details"], [
            ["Chronological Timeline", missing],
            ["5-Whys / Fishbone Root Cause Hypothesis", missing],
            ["Impacted Batches (Shared Lot/Equipment)", missing],
        ])
        doc.add_heading("3. Proposed CAPA Action Plan", level=2)
        _add_table(doc, ["CAPA ID", "Action", "Owner", "Due Date"], [
            ["CAPA-01", missing, missing, missing],
        ])

    elif pipeline_id == PipelineId.SOP_AUTHORING:
        doc.add_heading("1. Standard Operating Procedure (SOP) Control Header", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["SOP Title", str(inputs.get("sop_title", missing))],
            ["Department", str(inputs.get("department", missing))],
            ["Trigger", str(inputs.get("trigger", "New / Periodic Revision"))],
        ])
        doc.add_heading("2. Procedure Scope, Responsibilities & Steps", level=2)
        _add_table(doc, ["Section", "Content"], [
            ["1. Purpose & Scope", f"Applies to {inputs.get('department', missing)} operations for {inputs.get('sop_title', missing)}."],
            ["2. Role Responsibility Matrix", missing],
            ["3. Step-by-Step Procedure", "Grounded in referenced SOPs in Section 4."],
            ["4. Operator Training Quiz", missing],
        ])

    elif pipeline_id == PipelineId.APQR:
        spc = _find_fact(facts_payload, "spc_capability")
        doc.add_heading("1. Annual Product Quality Review (APQR / RQP) Scope", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Product Code / AMM", str(inputs.get("product_code", missing))],
            ["Review Period", str(inputs.get("review_period", missing))],
        ])
        doc.add_heading("2. Statistical Process Control (SPC) Summary", level=2)
        _add_table(doc, ["Metric", "Value", "Tool Run ID"], [
            ["Process Mean", str(spc.get("mean", missing)), str(spc.get("tool_run_id", "N/A"))],
            ["Standard Deviation (SD)", str(spc.get("sd", missing)), str(spc.get("tool_run_id", "N/A"))],
            ["Process Capability (Cpk)", str(spc.get("cpk", missing)), str(spc.get("tool_run_id", "N/A"))],
        ])

    elif pipeline_id == PipelineId.BATCH_RECALL:
        rec = _find_fact(facts_payload, "recall_reconciliation")
        doc.add_heading("1. Post-Release Batch Recall & Withdrawal Alert", level=2)
        _add_table(doc, ["Field", "Value"], [
            ["Defective Batch Number(s)", str(inputs.get("batch_number", missing))],
            ["Defect Severity Class", str(inputs.get("severity_class", missing))],
            ["Linked Deviation / Complaint", str(inputs.get("deviation_id", missing))],
        ])
        doc.add_heading("2. Stock & Distribution Reconciliation Ledger", level=2)
        _add_table(doc, ["Metric", "Quantity", "Tool Run ID"], [
            ["Produced Quantity", str(rec.get("produced", missing)), str(rec.get("tool_run_id", "N/A"))],
            ["Distributed Quantity", str(rec.get("distributed", missing)), str(rec.get("tool_run_id", "N/A"))],
            ["Accounted (Returned + Quarantined + Destroyed)", str(rec.get("accounted", missing)), str(rec.get("tool_run_id", "N/A"))],
            ["Unrecovered Quantity", str(rec.get("unrecovered", missing)), str(rec.get("tool_run_id", "N/A"))],
            ["Recovery Rate (%)", f"{rec.get('recovery_pct', missing)}%", str(rec.get("tool_run_id", "N/A"))],
        ])


def generate_gmp_pdf(
    pipeline_id: PipelineId,
    snapshot_id: str,
    inputs: dict[str, Any],
    facts_payload: list[dict[str, Any]],
    citations: list[dict[str, Any]],
    output_dir: str | Path = "outputs",
) -> Path:
    """Build a pipeline-specific, multi-page GMP .docx dossier and convert it to .pdf."""
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"{pipeline_id.value}_{snapshot_id}"
    docx_path = out_dir / f"{stem}.docx"
    pdf_path = out_dir / f"{stem}.pdf"

    theme = PIPELINE_THEMES.get(pipeline_id, PIPELINE_THEMES[PipelineId.BMR_REVIEW])
    doc = docx.Document()

    # Medical/GMP Header & Footer
    section = doc.sections[0]
    header_p = section.header.paragraphs[0]
    header_p.text = f"ANPP / EXECUTIVE DECREE 22-247  |  {theme['label']}  |  {snapshot_id}"
    footer_p = section.footer.paragraphs[0]
    footer_p.text = "ALCOA+ CONTROLLED PHARMACEUTICAL DOCUMENT — HUMAN PHARMACIST SIGN-OFF REQUIRED"

    # Cover Page
    title = doc.add_heading(f"{pipeline_id.value.upper().replace('_', ' ')} — GMP DOSSIER", level=1)
    title.runs[0].font.color.rgb = theme["rgb"]
    doc.add_paragraph(
        "CONFIDENTIAL — GOOD MANUFACTURING PRACTICE (GMP) CONTROLLED DOCUMENT\n"
        "Compliant with Executive Decree No. 22-247 (ANPP) & ALCOA+ Data Integrity Principles."
    )
    _add_table(doc, ["Control Field", "Value"], [
        ["Department / Unit", theme["label"]],
        ["Pipeline", pipeline_id.value],
        ["Snapshot ID", snapshot_id],
        ["Document Status", "Draft Ready for QA Review (Pending Pharmacist Sign-Off)"],
        ["Autonomous Disposition", "PROHIBITED — Human Pharmacist Sign-Off Required"],
    ], theme_hex=theme["hex"])

    # Pipeline-Specific Body
    _render_pipeline_body(doc, pipeline_id, inputs, facts_payload)

    # Grounded RAG Evidence Appendix
    doc.add_heading("4. Grounded Regulatory & QMS Evidence", level=2)
    if citations:
        cite_rows = [
            [str(c.get("citation", "")), f"{float(c.get('score', 0)):.2f}", str(c.get("excerpt", ""))]
            for c in citations
        ]
        _add_table(doc, ["Source Citation", "Score", "Grounded Excerpt"], cite_rows, theme_hex=theme["hex"])
    else:
        doc.add_paragraph("[MISSING DATA - PHARMACIST INPUT REQUIRED]")

    # Pharmacist Sign-Off Gate
    doc.add_heading("5. Pharmacist Review & Sign-Off Gate", level=2)
    doc.add_paragraph(
        "By signing below, the licensed pharmacist certifies that all deterministic calculations, "
        "exceptions, and cited source documents have been reviewed in accordance with ALCOA+."
    )
    _add_table(doc, ["Role", "Name", "Decision", "Signature", "Date"], [
        ["QA Pharmacist", "[MISSING DATA - PHARMACIST INPUT REQUIRED]", "Pending Review", "________________", "________"],
        ["QC Pharmacist", "[MISSING DATA - PHARMACIST INPUT REQUIRED]", "Pending Review", "________________", "________"],
        ["Pharmacist Technical Director (QP)", "[MISSING DATA - PHARMACIST INPUT REQUIRED]", "Pending Sign-Off", "________________", "________"],
    ])

    doc.save(str(docx_path))

    subprocess.run(
        [
            "libreoffice",
            "-env:UserInstallation=file:///tmp/lo_profile",
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            str(out_dir),
            str(docx_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    docx_path.unlink(missing_ok=True)
    return pdf_path
