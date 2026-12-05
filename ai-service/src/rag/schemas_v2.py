from __future__ import annotations

from typing import Any

from .models import PipelineId

DOCUMENT_TYPES_V2: dict[PipelineId, str] = {
    PipelineId.BMR_REVIEW: "BMR",
    PipelineId.QC_COA: "COA",
    PipelineId.METHOD_TRANSFER: "METHOD_TRANSFER",
    PipelineId.DEVIATION_CAPA: "DEVIATION_CAPA",
    PipelineId.SOP_AUTHORING: "SOP",
    PipelineId.APQR: "APQR",
    PipelineId.BATCH_RECALL: "RECALL",
}


def _sign(name: str | None = None, present: bool = False, date: str | None = None) -> dict[str, Any]:
    return {"name": name, "signature_present": present, "date": date}


def build_document_fields_v2(
    pipeline_id: PipelineId,
    inputs: dict[str, Any],
    facts_payload_v2: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build v2 document_fields for pipelines 1, 2, 5, 7 (and empty dict for others)."""
    if pipeline_id == PipelineId.BMR_REVIEW:
        return {
            "batch_header": {
                "product_name": inputs.get("product_name"),
                "strength": inputs.get("strength"),
                "dosage_form": inputs.get("dosage_form"),
                "description": {"colour": inputs.get("colour"), "shape": inputs.get("shape")},
                "batch_no": inputs.get("batch_number"),
                "manufacturing_date": inputs.get("manufacturing_date"),
                "expiry_date": inputs.get("expiry_date"),
                "batch_size": {"value": inputs.get("input_qty"), "unit": inputs.get("unit", "kg")},
                "approx_tablet_count": inputs.get("approx_tablet_count"),
                "packaging": inputs.get("packaging"),
                "storage_conditions": inputs.get("storage_conditions"),
                "finished_goods_spec_ref": inputs.get("product_code"),
            },
            "mbr_control": {
                "batch_record_id": inputs.get("batch_record_id"),
                "revision_no": inputs.get("revision_no"),
                "effective_date": inputs.get("effective_date"),
                "department": "Production",
                "total_pages": inputs.get("total_pages"),
                "prepared_by": {"role": "Production Manager", "sign": _sign()},
                "approved_by": {"role": "QA Manager", "sign": _sign()},
            },
            "issuance": {"issued_by_qa": _sign(), "issued_to_production": _sign()},
            "reference_sops": inputs.get("reference_sops", []),
            "raw_materials": inputs.get("raw_materials", []),
            "equipment": inputs.get("equipment", []),
            "area_clearance": {
                "room": inputs.get("room"),
                "logbooks_reviewed": None,
                "cleaning_sop_cited": None,
                "cleaning_complete_date": None,
                "equipment_logbook_checks": [],
                "qa_clearance_sign_affixed": None,
                "performed_by": _sign(),
                "verified_by": _sign(),
            },
            "process_steps": inputs.get("process_steps", []),
            "environmental_monitoring": {"required": {}, "readings": []},
            "in_process_controls": {
                "punches_dies_id": None,
                "tablet_press_speed_no": None,
                "target_weight_mg": None,
                "weight_range_mg": None,
                "stabilisation_discard_count": None,
                "weight_checks": [],
            },
            "yield_inputs": {
                "weight_of_tablets_kg": inputs.get("output_qty"),
                "weight_of_raw_materials_kg": inputs.get("input_qty"),
                "goods_received_at_start": inputs.get("input_qty"),
                "goods_produced": inputs.get("output_qty"),
                "rejects": inputs.get("waste_qty"),
                "samples": None,
                "returned": None,
            },
            "packing_labelling": {
                "pack_size": None,
                "containers_packed": None,
                "label_batch_no_verified": None,
                "section_present": False,
            },
            "post_production_review": {"production": _sign(), "quality_assurance": _sign()},
            "product_release": {
                "release_sop": None,
                "coa_no": None,
                "coa_date": None,
                "dispositions": [
                    {"function": "Production", "sign": _sign()},
                    {"function": "Quality Control", "sign": _sign()},
                    {"function": "Quality Assurance", "sign": _sign()},
                ],
                "final_disposition": None,
            },
        }

    if pipeline_id == PipelineId.QC_COA:
        return {
            "coa_header": {
                "batch_number": inputs.get("batch_number"),
                "material_type": inputs.get("material_type"),
                "pharmacopeia_standard": inputs.get("pharmacopeia", "EP / USP / AMM"),
            },
            "reference_standard": {
                "name": inputs.get("reference_standard_name"),
                "internal_code": inputs.get("reference_standard_code"),
                "stability_validated": inputs.get("stability_validated"),
            },
            "results_table": [
                {
                    "test": "Assay / Potency",
                    "specification": f"{inputs.get('spec_min', 95.0)} - {inputs.get('spec_max', 105.0)}",
                    "measured": inputs.get("measured"),
                    "status": next(
                        (f["result"].get("status") for f in facts_payload_v2 if f["tool"] == "assay_potency_oos"),
                        None,
                    ),
                }
            ],
            "analyst": _sign(),
            "declaration": {"compliant": None, "remarks": None},
            "sign_off": {"qc_pharmacist": _sign(), "qa_director": _sign()},
        }

    if pipeline_id == PipelineId.SOP_AUTHORING:
        return {
            "sop_header": {
                "sop_number": inputs.get("sop_number"),
                "title": inputs.get("sop_title"),
                "department": inputs.get("department"),
                "revision": inputs.get("revision", "01"),
                "effective_date": inputs.get("effective_date"),
            },
            "purpose": inputs.get("purpose"),
            "scope": inputs.get("scope"),
            "definitions_abbreviations": inputs.get("definitions", []),
            "responsibilities": inputs.get("responsibilities", []),
            "materials_equipment": inputs.get("materials_equipment", []),
            "safety_precautions": inputs.get("safety_precautions", []),
            "procedure_steps": inputs.get("procedure_steps", []),
            "acceptance_criteria": inputs.get("acceptance_criteria", []),
            "documentation_records": inputs.get("documentation_records", []),
            "references": inputs.get("references", []),
            "attachments": inputs.get("attachments", []),
            "revision_history": inputs.get("revision_history", []),
            "approvals": {"author": _sign(), "qa_reviewer": _sign(), "director": _sign()},
        }

    if pipeline_id == PipelineId.BATCH_RECALL:
        return {
            "recall_notice": {
                "batch_number": inputs.get("batch_number"),
                "severity_class": inputs.get("severity_class"),
                "linked_deviation_id": inputs.get("deviation_id"),
            },
            "product_details": {
                "product_name": inputs.get("product_name"),
                "product_code": inputs.get("product_code"),
            },
            "issue_description": inputs.get("issue_description"),
            "distribution_summary": {
                "produced": inputs.get("produced"),
                "in_house": inputs.get("in_house"),
                "returned": inputs.get("returned"),
                "quarantined": inputs.get("quarantined"),
                "destroyed": inputs.get("destroyed"),
            },
            "action_instructions": inputs.get("action_instructions"),
            "regulatory_notification": {"authority": "ANPP", "notified_at": None},
            "closure_sign_off": {"qp_sign": _sign()},
        }

    return {}


def compute_field_completeness(document_fields: dict[str, Any]) -> dict[str, Any]:
    """Count expected/filled/missing leaf fields in document_fields."""
    missing: list[str] = []
    expected = 0
    filled = 0

    def _walk(obj: Any, prefix: str) -> None:
        nonlocal expected, filled
        if isinstance(obj, dict):
            if not obj:
                expected += 1
                missing.append(prefix)
                return
            for k, v in obj.items():
                _walk(v, f"{prefix}.{k}" if prefix else k)
        elif isinstance(obj, list):
            expected += 1
            if len(obj) > 0:
                filled += 1
            else:
                missing.append(prefix)
        else:
            expected += 1
            if obj is not None and str(obj).strip() != "":
                filled += 1
            else:
                missing.append(prefix)

    _walk(document_fields, "document_fields")
    return {"expected": expected, "filled": filled, "missing": missing, "illegible": []}
