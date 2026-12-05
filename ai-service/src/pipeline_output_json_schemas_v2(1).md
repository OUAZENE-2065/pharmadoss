# Pipeline Output JSON Schemas (v2)

Every pipeline still returns the same top-level envelope. v2 adds a **`document_fields`** block (the structured content of the document, specific to each type), extends **`facts_payload`** with type-specific deterministic checks, and adds three small common keys.

* `document_fields`: what the document *contains* (extracted or drafted fields). The shape depends on the document type.
* `facts_payload`: what deterministic tools *computed or verified*. Every number in the draft comes from here.

The depth of `document_fields` follows the structure of the sample document of each type:

| Pipeline | Sample document | Structure of the sample | `document_fields` groups |
|---|---|---|---|
| `pipeline_bmr_review` | ASEAN sample BMR (8 pages, PDF form) | Dense form: 11 sections, signature blocks, process parameters, yield formulas | **14** |
| `pipeline_sop_authoring` | NCI BDP SOP 20201 (16 pages, PDF) | 15 numbered sections, up to 5 numbering levels, roles, forms, time limits | **14** |
| `pipeline_qc_coa` | ANPP secondary reference standard CoA template (1 page, DOCX) | One identity block, one results table, one declaration, one sign-off | **6** |
| `pipeline_batch_recall` | Health Canada recalls CSV (11 columns, ~34k rows) | Flat public notices: product, issue, class, instructions | **7** |

---

## 1. Common Envelope

Placeholders used below: `<Sign>` = `{"name": str|null, "signature_present": bool, "date": "YYYY-MM-DD"|null}`; `<Cit>` = a citation string such as `"[doc_id | p.3]"`.

```jsonc
{
  "schema_version": "2.0",                                  // NEW
  "status": "Draft Ready for QA Review",                    // only when verification_passed = true; otherwise "Draft Blocked - Verification Failed"
  "category": "<Pipeline Category>",
  "document_type": "BMR | COA | SOP | RECALL",              // NEW
  "snapshot_id": "snap_<12-hex>",
  "pipeline_id": "<pipeline_id>",
  "output_path": "outputs/<pipeline_id>_<snapshot_id>.json",
  "llm_used": false,
  "llm_error": null,
  "spec_records_count": 0,
  "source_files": [                                         // NEW
    {"file_name": "...", "sha256": "...", "pages": 8, "ingestion_method": "OCR | NATIVE_PDF | DOCX | CSV"}
  ],
  "document_fields": { },                                   // NEW: type-specific, see sections 2-5
  "facts_payload": [                                        // each entry is one deterministic tool run
    {"tool": "<tool_name>", "tool_run_id": "tr_<id>", "result": { }}
  ],
  "exceptions": [                                           // NEW: review-by-exception list, common to all types
    {"id": "EXC-001", "severity": "CRITICAL | MAJOR | MINOR", "section": "...", "rule": "<RULE_CODE>",
     "description": "...", "citation": "<Cit>"}
  ],
  "field_completeness": {                                   // NEW
    "expected": 0, "filled": 0,
    "missing": ["document_fields.<json.path>"], "illegible": []
  },
  "citations": [
    {"citation": "<Cit>", "doc_id": "...", "namespace": "...", "page": 1, "row_id": null, "score": 0.26, "excerpt": "..."}
  ],
  "verification_passed": true,
  "draft_markdown": "...",
  "sign_off_required": true
}
```

Rules that apply to all types:
* Any field that is blank in the source is `null`, listed in `field_completeness.missing`, and shown in `draft_markdown` as `[MISSING DATA - PHARMACIST INPUT REQUIRED]`.
* `facts_payload` is an array of `{tool, tool_run_id, result}` so that computed values can be cited by `tool_run_id`.

---

## 2. `pipeline_bmr_review` — `"category": "Manufacturing & Batch Release"`

### 2.1 `document_fields` (14 groups)

```jsonc
"document_fields": {
  "batch_header": {
    "product_name": "Tongkat Ali Tablet", "strength": "250 mg", "dosage_form": "Tablet",
    "description": {"colour": "Pale", "shape": "Round / Biconvex"},
    "batch_no": "TT 1606001", "manufacturing_date": "2016-07-10", "expiry_date": "2017-07-09",
    "batch_size": {"value": 53, "unit": "kg"},
    "approx_unit_count": null,
    "packaging": "Bottle of 60's",
    "storage_conditions": "Ambient; tight container; protect from light and moisture",
    "finished_goods_spec_ref": "FG 0333"
  },
  "mbr_control": {
    "batch_record_id": "BMR-001", "revision_no": "0", "effective_date": "2016-01-01",
    "department": "Production", "total_pages": 8,
    "prepared_by": {"role": "Production Manager", "sign": "<Sign>"},
    "approved_by": {"role": "QA Manager", "sign": "<Sign>"}
  },
  "issuance": {"issued_by_qa": "<Sign>", "issued_to_production": "<Sign>"},
  "reference_sops": [{"sop_no": "SOP-015", "title": "Material Weighing and Dispensing"}],
  "raw_materials": [{
    "description": "Eurycoma Longifolia", "part_no": "R-0122", "qty_required_kg": 25.00,
    "lot_no": null, "qty_staged_kg": null, "exp_retest_date": null,
    "performed_by": "<Sign>", "verified_by": "<Sign>"
  }],
  "equipment": [{
    "description": "Weighing Balance 150 kg", "id_no": "WB-01",
    "previous_calibration_date": null, "calibration_due_date": null,
    "performed_by": "<Sign>", "verified_by": "<Sign>"
  }],
  "area_clearance": {
    "room": null, "logbooks_reviewed": null, "cleaning_sop_cited": "SOP-011", "cleaning_complete_date": null,
    "equipment_logbook_checks": [{"equipment_id": "OT-01", "entry": null}],
    "qa_clearance_sign_affixed": null, "performed_by": "<Sign>", "verified_by": "<Sign>"
  },
  "process_steps": [{
    "step_no": 3, "stage": "Dispensing & Raw Material Preparation", "location": "Dispensing Room 1",
    "action": "Wash and dry Eurycoma longifolia", "equipment_id": "OT-01",
    "required": {"temperature_c": 60, "duration_h": 8},
    "recorded": {"temperature_c": null, "time_start": null, "time_stop": null},
    "performed_by": "<Sign>", "verified_by": "<Sign>"
  }],
  "environmental_monitoring": {
    "required": {"temperature_c": [22, 24], "humidity_max_pct": 65, "interval_min": 30},
    "readings": [{"stage": "Tableting", "room": null, "time": null, "temperature_c": null, "humidity_pct": null}]
  },
  "in_process_controls": [{
    "check_name": "Unit weight", "unit": "mg", "target": 250, "limits": [240, 460], "frequency": null,
    "samples": [{"time": null, "value": null}],
    "equipment_settings": {"punches_dies_id": null, "machine_speed": 2}
  }],
  "yield_inputs": {
    "weight_of_output_kg": null, "weight_of_raw_materials_kg": null,
    "goods_received_at_start": null, "goods_produced": null, "rejects": null, "samples": null, "returned": null
  },
  "packing_labelling": {"pack_size": 60, "containers_packed": null, "label_batch_no_verified": null, "section_present": false},
  "post_production_review": {"production": "<Sign>", "quality_assurance": "<Sign>"},
  "product_release": {
    "release_sop": "SOP-010", "coa_no": null, "coa_date": null,
    "dispositions": [{"function": "Production", "sign": "<Sign>"}, {"function": "Quality Control", "sign": "<Sign>"}, {"function": "Quality Assurance", "sign": "<Sign>"}],
    "final_disposition": null
  }
}
```

### 2.2 `facts_payload` entries

```jsonc
"facts_payload": [
  {"tool": "alcoa_check", "tool_run_id": "tr_01", "result": {
    "passed": false, "missing_fields": ["raw_materials[0].lot_no"],
    "chronology_errors": [], "strike_throughs": 0, "calibration_expired": []
  }},
  {"tool": "mass_balance_yield", "tool_run_id": "tr_02", "result": {
    "unit": "kg", "input_qty": 53.00, "output_qty": null, "waste_qty": null, "yield_pct": null, "unaccounted_qty": null,
    "dispensed_total_kg": 53.00, "batch_size_kg": 53, "dispensed_vs_batch_size_delta_kg": 0.00,
    "process_yield_spec_pct": [95, 100], "finished_product_yield_pct": null, "finished_product_yield_spec_pct": [90, 100],
    "theoretical_unit_count": 212000, "theoretical_count_basis": "bulk_quantity / unit_quantity, assumes 100% yield",
    "yield_status": "NOT_COMPUTABLE"
  }},
  {"tool": "calibration_check", "tool_run_id": "tr_03", "result": [
    {"equipment_id": "WB-01", "due_date": null, "batch_date": "2016-07-10", "status": "VALID | EXPIRED | MISSING"}
  ]},
  {"tool": "process_parameter_check", "tool_run_id": "tr_04", "result": [
    {"step_no": 3, "parameter": "drying_duration_h", "required": 8, "actual": null, "status": "PASS | FAIL | MISSING"}
  ]},
  {"tool": "environment_check", "tool_run_id": "tr_05", "result": {"readings_expected": null, "readings_found": 0, "excursions": []}},
  {"tool": "in_process_check", "tool_run_id": "tr_06", "result": {"checks": [{"check_name": "Unit weight", "n": 0, "mean": null, "out_of_range": [], "status": "MISSING"}]}},
  {"tool": "signature_matrix", "tool_run_id": "tr_07", "result": {
    "required": 0, "present": 0, "missing": ["issuance.issued_by_qa"], "performer_equals_verifier": []
  }},
  {"tool": "material_traceability", "tool_run_id": "tr_08", "result": {"all_lots_recorded": false, "expired_or_retest_overdue": []}},
  {"tool": "template_consistency_check", "tool_run_id": "tr_09", "result": {
    "sop_ref_conflicts": [
      {"cited": "SOP-011", "listed_as": "SOP-012 Facility Cleaning Procedures", "location": "Section 6, step 3"},
      {"cited": "SOP-010", "conflict": "listed as Temperature and Humidity Monitoring; Section 11 cites it as Product Release Procedure"}
    ],
    "spec_anomalies": [{"field": "weight_range_mg", "value": [240, 460], "reason": "upper limit is 84% above the 250 mg target"}],
    "empty_sections": ["D. Film Coating", "E. Packing & Labelling", "8. Sampling, Material Transfer & Storage"]
  }}
]
```

Also produced for this type: `exceptions[]` is the **Review-by-Exception Report**, and the draft adds `"release_readiness": {"ready": false, "blocking_exception_ids": ["EXC-001"]}` at the top level of `document_fields.product_release`.

---

## 3. `pipeline_qc_coa` — `"category": "Quality Control & Laboratory"`

The ANPP sample is the prototype CoA for a **secondary reference standard**, not a finished-product CoA. The schema therefore carries a `coa_subtype`, and the standard-specific fields are `null` for other subtypes.

### 3.1 `document_fields` (6 groups)

```jsonc
"document_fields": {
  "coa_subtype": "SECONDARY_REFERENCE_STANDARD",             // | FINISHED_PRODUCT | RAW_MATERIAL
  "issuing_lab": {
    "name": null, "on_letterhead": null, "official_stamp_present": null,
    "accreditation": "ISO_17034 | GMP_CERTIFIED | APPROVED_LOCAL_MANUFACTURER | null"
  },
  "material_identity": {
    "name": null, "lot_or_internal_id": null, "expiry_or_retest_date": null,
    "manufacturer_supplier": null, "standardization_method_ref": null,
    "weighed_amount": null, "storage_conditions": null,
    "safety_instructions": null, "sds_attached": null
  },
  "test_results": [{
    "parameter": "Dosage",                                    // Description | Identification | Dosage | Purity | Water content / LOD
    "method_ref": null, "technique": null,                    // e.g. HPLC, UV, FTIR
    "specification_text": null, "spec_min": null, "spec_max": null, "unit": "%",
    "result_value": null, "uncertainty_U": null,
    "replicate_count": null, "replicate_values": [],
    "impurity_total_pct": null,                               // Purity row only
    "raw_data_ref": null, "calc_sheet_ref": null
  }],
  "traceability_declaration": {
    "traceable_to_primary_sr": null, "primary_sr_lot_no": null,
    "primary_sr_source": "PHARMACOPOEIA | ISO_17034_BODY | null",
    "primary_sr_validity_declaration_attached": null, "primary_sr_coa_with_uncertainty_attached": null,
    "stability_period_validated": null, "equipment_qualified_si_traceable": null
  },
  "approval_chain": {"made_by": "<Sign>", "verified_by": "<Sign>", "approved_by": "<Sign>"}
}
```

### 3.2 `facts_payload` entries

```jsonc
"facts_payload": [
  {"tool": "alcoa_check", "tool_run_id": "tr_01", "result": {"passed": false, "missing_fields": []}},
  {"tool": "assay_potency_oos", "tool_run_id": "tr_02", "result": {
    "measured": null, "uncertainty_U": null, "spec_min": null, "spec_max": null,
    "n_replicates": null, "mean": null, "sd": null, "rsd_pct": null,
    "interval_vs_spec": "FULLY_WITHIN | STRADDLES_LIMIT | OUTSIDE",   // measured ± U compared with the limits
    "status": "PASS | OOS"
  }},
  {"tool": "purity_check", "tool_run_id": "tr_03", "result": {"total_impurity_pct": null, "purity_pct": null, "formula": "100 - total_impurity_pct", "spec_min": null, "status": "PASS | OOS"}},
  {"tool": "water_content_check", "tool_run_id": "tr_04", "result": {"values": [], "n": 0, "mean": null, "spec_max": null, "status": "PASS | OOS | INSUFFICIENT_TRIALS"}},
  {"tool": "expiry_check", "tool_run_id": "tr_05", "result": {"expiry_or_retest_date": null, "days_remaining": null, "status": "VALID | EXPIRED | MISSING"}},
  {"tool": "evidence_checklist", "tool_run_id": "tr_06", "result": {
    "profile_id": "anpp_secondary_reference_standard_v1",
    "identification_ftir_or_two_techniques": null,
    "assay_trials_min_3": null, "water_trials_min_3": null,
    "spectra_or_chromatograms_attached": null, "calc_sheets_attached": null,
    "traceability_to_primary_sr": null, "sds_attached": null, "letterhead_and_stamp": null,
    "passed": false, "missing_items": []
  }}
]
```

`evidence_checklist` is driven by a requirement `profile_id` (for the ANPP sample profile it encodes the requirements stated in the template itself): FTIR (or two other confirmation techniques) for identification, at least three assay/impurity trials against the primary standard with uncertainties, at least three water-content trials with raw data and calculation sheets, traceability to a pharmacopoeial or ISO 17034 primary standard, and letterhead with a mandatory stamp. Any OOS result sets an exception that blocks CoA issuance and flags a hand-off to `pipeline_deviation_capa`.

---

## 4. `pipeline_sop_authoring` — `"category": "Quality Management System"`

### 4.1 `document_fields` (14 groups)

```jsonc
"document_fields": {
  "sop_header": {
    "sop_number": "20201", "title": "Distribution of Products and Materials to External Recipients",
    "revision": "08", "organization": "Frederick National Laboratory", "department": "Biopharmaceutical Development Program",
    "total_pages": 16, "effective_date": null, "supersedes_revision": "07", "next_review_date": null
  },
  "approval_block": {"author": "<Sign>", "reviewers": ["<Sign>"], "qa_approver": "<Sign>"},
  "revision_history": [{"revision": "08", "date": null, "change_summary": null, "change_control_id": null}],
  "purpose_and_scope": {
    "purpose": "Controls, processes and documentation for requesting approval to distribute products and materials",
    "applies_to": ["BDP employees involved in distribution requests"],
    "covers": ["GLP", "cGMP", "R&D products and materials"],
    "exclusions": [
      {"what": "QC samples", "redirect_to": "SOP 22953"},
      {"what": "Distribution of documentation", "redirect_to": "SOP 21417"}
    ]
  },
  "roles_responsibilities": [{
    "role": "Requestor (BDP Staff)", "abbreviation": null,
    "duties": ["Consults with MMIC on shipment details", "Completes the NCI Frederick Shipping Wizard"]
  }],
  "definitions": [{"term": "Blanket Distribution Request", "definition": "..."}],
  "procedure_sections": [{
    "section_no": "8", "title": "DISTRIBUTION REQUEST SUBMISSION",
    "steps": [{
      "step_no": "8.5.1.2.1", "level": 5, "text": "...", "actor_role": "Requestor",
      "requirement_type": "MANDATORY | NOTE | CONDITIONAL",
      "form_refs": [], "sop_refs": [], "system_refs": ["eDMS"]
    }]
  }],
  "time_limits": [
    {"rule": "Minimum notice, domestic shipments", "value": 48, "unit": "hours", "source_step": "5.1"},
    {"rule": "Minimum notice, international shipments", "value": 5, "unit": "business_days", "source_step": "5.2"},
    {"rule": "QA notice for GMP label defacement", "value": 48, "unit": "hours", "source_step": "5.4"},
    {"rule": "Approval escalation", "value": 1, "unit": "days", "source_step": "9.2.3"}
  ],
  "forms_and_numbering": {
    "forms": [{"form_id": "20303-02", "title": "Inventory Withdrawal Requests", "used_in_step": "7.3"}],
    "record_numbering": {"pattern": "DISTR-YYYY-NNN", "assigned_by": "eDMS"}
  },
  "systems_used": [{"name": "eDMS", "purpose": "Distribution request workflow and archive"}, {"name": "Shipping Wizard", "purpose": "EHS shipment scheduling"}],
  "approval_workflow": [
    {"step_name": "Distribution Initiation", "role": "Requestor"},
    {"step_name": "DISTR BQAD Review", "role": "BQAD"},
    {"step_name": "BRB Approval", "role": "Chief, BRB", "escalation_after_days": 1, "escalates_to": "other BRB approvers"}
  ],
  "records_and_retention": [{"record": "Material Distribution Request", "location": "eDMS; Archive Room", "responsible_role": "BQAD", "retention_period": null}],
  "references": [{"doc_id": "21403", "title": "Origination, Modification, and Control of Labeling for GMP and GLP Products", "type": "SOP | EHS_PROCEDURE | FORM | REGULATION"}],
  "attachments": [{"id": "Attachment 1", "title": "eDMS Workflow"}]
}
```

### 4.2 `facts_payload` entries

```jsonc
"facts_payload": [
  {"tool": "alcoa_check", "tool_run_id": "tr_01", "result": {"passed": false, "missing_fields": ["sop_header.effective_date", "approval_block", "revision_history"]}},
  {"tool": "structure_validation", "tool_run_id": "tr_02", "result": {
    "template_id": "SOP_MASTER_TEMPLATE", "required_sections": 15, "present": 15,
    "missing_sections": [], "toc_page_mismatches": []
  }},
  {"tool": "cross_reference_check", "tool_run_id": "tr_03", "result": {
    "cited_documents": [{"doc_id": "22953", "in_reference_table": true, "active": null}],
    "unresolved": [],
    "title_mismatches": [{"doc_id": "22953", "in_text": "Distribution of Process Analytics Samples", "in_table": "Distribution of Process Analytic Samples"}]
  }},
  {"tool": "step_numbering_check", "tool_run_id": "tr_04", "result": {"max_depth": 5, "gaps": [], "duplicates": []}},
  {"tool": "role_coverage_check", "tool_run_id": "tr_05", "result": {
    "roles_defined": ["Requestor", "MMIC", "BQAD", "Associate Director RA", "Director of Regulatory Compliance", "Chief BRB"],
    "roles_used_but_undefined": ["Project Scientist", "PI", "Transportation Department", "EHS"],
    "roles_defined_but_unused": []
  }},
  {"tool": "time_limit_extraction", "tool_run_id": "tr_06", "result": {"count": 6, "unit_normalised": true}}
]
```

The sample SOP shows why `approval_block`, `revision_history`, and `effective_date` are separate fields: the document has a header with title, number and revision only, so these come back as missing and become exceptions. Additional pipeline outputs (not extracted from a source file, drafted by the LLM and attached to the envelope):

```jsonc
"redline_change_summary": [{"section": "9.2.3", "change_type": "ADDED | MODIFIED | DELETED", "old_text": null, "new_text": "...", "reason": "...", "change_control_id": null}],   // null for a new SOP
"training_quiz": [{"question": "...", "options": ["..."], "correct_index": 0, "source_step": "5.1"}]
```

---

## 5. `pipeline_batch_recall` — `"category": "Pharmacovigilance & Recall"`

The Health Canada CSV has 11 columns (`NID, Title, URL, Organization, Product, Issue, What you should do, Category, Recall class, Last updated, Archived`). It serves as a **precedent and format source** for the recall notice: its columns define the public-notice fields, and the batch-specific fields (lots, quantities, consignees) come from the ERP/WMS inputs described in the architecture.

### 5.1 `document_fields` (7 groups)

```jsonc
"document_fields": {
  "recall_identification": {
    "recall_id": null, "stage": 1,                              // 1 = emergency alert, 2 = closure report
    "title": null, "issuing_authority": "ANPP", "initiating_firm": null,
    "status": "DRAFT | ALERT_ISSUED | CLOSED", "date_initiated": null, "last_updated": null
  },
  "product": {
    "product_name": null, "dosage_form": null, "strength": null, "category": "Drugs",
    "marketing_authorization_no": null, "pack_sizes": [],
    "lots": [{"lot_no": null, "manufacturing_date": null, "expiry_date": null}]
  },
  "recall_reason": {
    "issue_category": "Product quality", "issue_detail": null,        // e.g. "Out-of-specification (dissolution)"
    "linked_deviation_id": null, "linked_complaint_id": null, "health_hazard_assessment": null
  },
  "classification": {
    "recall_class": "I | II | III | null", "recall_class_raw": null,
    "recall_level": "WHOLESALE | RETAIL | CONSUMER | null", "rationale": null
  },
  "public_instructions": {
    "consumers": [], "pharmacies_and_wholesalers": [], "healthcare_professionals": [],
    "contact": {"name": null, "phone": null, "email": null, "hours": null},
    "adverse_event_reporting": null
  },
  "distribution": {
    "countries_or_regions": [],
    "consignees": [{"name": null, "region": null, "qty_shipped": null, "ship_date": null}]
  },
  "stage2_closure": {
    "returns": [{"consignee": null, "qty_returned": null, "return_date": null, "destruction_certificate_id": null}],
    "effectiveness_check": null, "closure_date": null
  }
}
```

### 5.2 `facts_payload` entries

```jsonc
"facts_payload": [
  {"tool": "alcoa_check", "tool_run_id": "tr_01", "result": {"passed": false, "missing_fields": []}},
  {"tool": "recall_reconciliation", "tool_run_id": "tr_02", "result": {
    "produced": null, "distributed": null, "accounted": null, "unrecovered": null, "recovery_pct": null,
    "returned": null, "quarantined": null, "destroyed": null,
    "in_house_stock": null, "samples_and_rejects": null,
    "formulas": {
      "accounted": "returned + quarantined + destroyed",
      "unrecovered": "distributed - accounted",
      "recovery_pct": "accounted / distributed * 100",
      "produced_check": "distributed + in_house_stock + samples_and_rejects"
    },
    "unreconciled_qty": null,
    "by_region": [{"region": null, "distributed": null, "accounted": null, "unrecovered": null}]
  }},
  {"tool": "lot_scope_check", "tool_run_id": "tr_03", "result": {"lots_in_recall": [], "lots_shipped_not_in_recall": [], "shared_raw_material_lots": []}},
  {"tool": "recall_class_normalization", "tool_run_id": "tr_04", "result": {
    "raw": null, "normalised": null, "needs_review": false,
    "mapping": "Type I / Class 1 -> I; Type II / Class 2 -> II; Type III / Class 3 -> III"
  }},
  {"tool": "precedent_match", "tool_run_id": "tr_05", "result": [
    {"source": "HealthCanada_Recalls_EN.csv", "row_id": 83036, "title": "Teva-5 ASA 400mg tablets: Out-of-specification (dissolution)", "issue": "Product quality", "recall_class": "Type II", "score": 0.0}
  ]}
]
```

---

## 6. Notes on the Sample Data (for ingestion)

* **BMR:** section totals reconcile (the six raw materials sum to 53.00 kg, equal to the 53 kg batch size), which is why `dispensed_vs_batch_size_delta_kg` is a useful deterministic check. Film coating, packing, and section 8 are empty placeholders in the sample.
* **CSV:** `Recall class` is empty in about 18,000 rows and mixes two vocabularies (`Type I/II/III` and `Class 1/2/3`), plus values such as `--` and ranges like `Type II - Type III`. The text columns contain HTML residue (`&nbsp;`) and sentences glued together without spaces. Clean these at ingestion, and filter by `Category` (for example `Drugs`, `Natural health products`) since most rows are vehicles, food, and consumer products.
* **Not covered:** `pipeline_method_transfer`, `pipeline_deviation_capa`, and `pipeline_apqr` have no sample document yet, so no type-specific fields are defined for them. They keep the common envelope.
