# Field-Fill Specification (General)

This document says, for every field of `document_fields` and `facts_payload`, **how its value is produced**, for any document of the same type: any company, layout, language, product, dosage form, instrument, or ERP/WMS system. The sample files used during design (ASEAN BMR, ANPP reference-standard CoA, NCI SOP 20201, Health Canada recalls) are **test fixtures only**. Nothing below depends on their wording, numbers, page layout, or product.

Input examples are in `inputs/`. Field names refer to `pipeline_output_json_schemas_v2.md`.

---

## 0. Generalization Principles

| # | Principle | What it means in practice |
|---|---|---|
| P1 | **No constants taken from documents** | Every limit, tolerance, range, interval, specification, shelf life and yield range comes from the effective master record (`LOOKUP`) or from the pharmacopoeial/regulatory text (`LOOKUP`/`RAG`). A value printed on a filled form is **cross-checked** against the master, never trusted as the limit. If no limit exists anywhere, the status is `NOT_EVALUATED` with reason `NO_LIMIT_DEFINED`, and an exception is raised. |
| P2 | **Fields found by label and type, not by position** | A field registry defines each field by multilingual labels, data type and validators. Page numbers, row numbers and coordinates are never used to find a value. |
| P3 | **Formula registry** | Formulas are stored by `formula_id` and chosen by dosage form, test type and method. If the master record prints its own formula, it is parsed into a safe expression and used as the authority; the registry formula is then only a cross-check. |
| P4 | **Source-mapping configuration for tabular systems** | ERP, WMS, LIMS, CDS and CSV exports are mapped to canonical columns by a stored mapping, not by fixed column names. |
| P5 | **New template = new profile, not new code** | A parsing profile (labels, section dictionary, table layouts) is added per template family. An unknown layout falls back to vision-model key-value extraction and requires pharmacist confirmation. |
| P6 | **Normalise before comparing** | Units, dates, decimal separators, digits (Latin / Arabic-Indic) and languages (EN/FR/AR) are normalised first. |

---

## 1. Shared Machinery

### 1.1 Fill methods and order

| Method | Meaning |
|---|---|
| `INPUT` | Copied from `ui_inputs`. |
| `PARSE` | Native extraction (PDF text layer, DOCX, XLSX, CSV, XML, JSON). |
| `OCR` | OCR plus handwriting vision on scans; checkbox, signature and stamp detection. Per-field confidence; below the threshold the field is `ILLEGIBLE`. |
| `LOOKUP` | Exact structured lookup by key in the Factory Master & QMS store, or in the structured regulatory/compendial store. Never semantic. |
| `RAG` | Semantic search with metadata filters. Narrative grounding only. |
| `FORMULA` | Deterministic tool from the formula registry. |
| `RULE` | Deterministic rule engine. |
| `LLM` | Orchestrator draft from `facts_payload` and retrieved chunks, schema-constrained and cited. |

**Order of attempts:** `INPUT` → `LOOKUP` → `PARSE`/`OCR` → `FORMULA`/`RULE` → `RAG` → `LLM`. The first method that can supply the value wins; the others cross-check it. `LLM` never produces a number, limit, date, signature or disposition. **Confidence ranking when sources disagree:** `LOOKUP`/`INPUT` > native `PARSE` > high-confidence `OCR` > vision key-value > low-confidence `OCR` (marked `ILLEGIBLE` for the pharmacist). Disagreement raises an exception; it is never silently resolved.

### 1.2 Field registry entry

Every field is declared once; adding a language or a template only extends `labels`.

```json
{
  "field_path": "document_fields.batch_header.batch_no",
  "type": "identifier",
  "labels": {
    "en": ["Batch No", "Batch Number", "Lot No"],
    "fr": ["N° de lot", "Numéro de lot"],
    "ar": ["رقم التشغيلة", "رقم الدفعة"]
  },
  "sources": ["INPUT", "PARSE", "OCR"],
  "validators": [{"type": "regex", "ref": "site_config.batch_no_grammar"}, {"type": "not_null"}],
  "cross_checks": ["INPUT", "PAGE_FURNITURE_MAJORITY", "ERP_BATCH_MASTER"],
  "on_conflict": "RAISE_EXCEPTION"
}
```

### 1.3 Generic extraction techniques

| Technique | Used for | How |
|---|---|---|
| Layout analysis | All scanned/PDF sources | Detect columns, reading order, headers, footers, tables. |
| Page-furniture detection | Header/footer blocks | A text block repeated on ≥ 60 % of pages is page furniture: parsed once per page, values compared across pages (a page that differs raises an exception). |
| Table recognition | Any table | Detect ruled or whitespace-aligned tables; map header cells to registry column labels with the label dictionary; stitch multi-page tables by repeated header or identical column geometry. |
| Fill-in slot detection | Forms and records | A slot is a run of underscores, dotted leader, empty bordered cell in a record column, or a checkbox glyph. Each slot is typed by the nearest preceding label (e.g. "Temperature:" → temperature). |
| Key-value extraction | Header blocks, certificates | `label : value`, label cell + adjacent cell, or vision-model extraction when neither applies. |
| Handwriting, signature, stamp and checkbox detection | Scans | Signature present = ink detected in a signature-typed cell; stamp = image-region detection; checkbox = filled / empty classifier. |
| Section segmentation | Narrative documents | Headings detected by numbering, font weight/size, or capitalisation; each mapped to a canonical section through a multilingual heading dictionary, with an embedding classifier as fallback. |
| Normalisation | All values | Dates (ISO, d/m/y, m/y, month names in EN/FR/AR; ambiguity resolved by the site locale setting), decimal comma/point, thousands separators, Arabic-Indic digits, unit conversion through a unit table with dimensional checking. |

### 1.4 Generic expression grammar

| Expression | Recognised forms |
|---|---|
| Quantity | number + optional unit; number words in EN/FR ("forty-eight", "quarante-huit"); decimal comma. |
| Range | `a-b`, `a – b`, `a to b`, `between a and b`, `a ± t`, `target (lo–hi)`. |
| Limit | NMT / NLT / "not more than" / "not less than" / "less than" / `≤ ≥ < >` / "au plus" / "au moins" + quantity. |
| Duration | quantity with a time unit, or two timestamps (stop − start, handling midnight rollover and 12/24 h). |
| Frequency | "every N units", "N times per unit", daily / weekly / monthly / yearly and French equivalents. |
| Identifier | Site grammar from QMS configuration: document numbers, equipment IDs, lot/batch numbers. Never hard-coded patterns. |

### 1.5 Formula expressions printed in documents

When a master record prints a formula (for example a yield formula), the text is parsed into an expression tree and evaluated by a **whitelisted evaluator**: `+ − × ÷ ^`, `sqrt`, `abs`, `sum`, `mean`, `min`, `max`. Variable names are bound to extracted fields through the label dictionary. No other functions are allowed, units are checked for dimensional consistency, and an unbound variable makes the result `NOT_COMPUTABLE`, never a guess.

### 1.6 Source-mapping configuration (tabular systems)

```json
{
  "source_id": "wms_shipments_default",
  "format": "csv",
  "columns": {
    "lot_no":    ["lot", "batch", "lot_no", "n° lot"],
    "qty":       ["qty", "quantity", "qté"],
    "uom":       ["uom", "unit", "unité"],
    "consignee": ["customer", "consignee", "client", "destinataire"],
    "ship_date": ["ship_date", "date expédition"],
    "doc_type":  ["doc_type", "movement_type"]
  },
  "uom_conversion": "product_master.pack_size",
  "date_format": "auto",
  "row_filters": {"exclude_doc_types": ["CANCELLED"]}
}
```

Columns are matched by fuzzy label match plus data-type validation; the pharmacist confirms the mapping once per source, and it is stored.

---

## 2. `pipeline_bmr_review`

Applies to any dosage form (solid, liquid, semi-solid, sterile, API) and any batch-record layout.

### 2.1 `document_fields`

| Field(s) | Method | General technique |
|---|---|---|
| `batch_header.*` (product, strength, form, description, packaging, storage) | `PARSE` / `OCR` | Key-value extraction on the header block and the first product-details table (registry labels). Cross-check with the product master (`LOOKUP`). |
| `batch_header.batch_no`, `manufacturing_date`, `expiry_date` | `PARSE` / `OCR` | Page-furniture majority vote across all pages; cross-check with `ui_inputs`. Expiry check: `expiry = manufacturing_date + shelf_life` (shelf life from the product master; month arithmetic and end-of-month convention from site configuration). |
| `batch_header.batch_size` | `PARSE` + `LOOKUP` | Quantity expression normalised to the base unit (kg, L or units); cross-checked with `ui_inputs` and the MBR batch size. |
| `batch_header.approx_unit_count` | `FORMULA` | `theoretical_unit_count` (section 2.2). |
| `mbr_control.*` | `PARSE` + `LOOKUP` | Record ID, revision and effective date by key-value; `LOOKUP` the effective MBR by ID: a printed revision that is not the effective one raises `MBR_REVISION_NOT_EFFECTIVE`. |
| `issuance.*`, `post_production_review.*`, `product_release.dispositions[]`, `approved_by`, `prepared_by` | `OCR` | Signature slots typed by role label (prepared / approved / issued / reviewed / released). Signature present = ink detected; name and date by handwriting OCR. |
| `reference_documents[]` | `PARSE` | Any list or table under a heading mapped to "references": document ID (site grammar) + title; tables continued across pages are stitched. |
| `raw_materials[]` | `PARSE` + `OCR` + `LOOKUP` | Table recognition with column labels from the dictionary. Required quantity cross-checked with the MBR formula, scaled `qty = per_unit_qty × batch_size / reference_batch_size`. Lot, issued quantity and status joined from the ERP by the source mapping. |
| `equipment[]` | `PARSE` + `OCR` + `LOOKUP` | Table recognition. Calibration, maintenance, cleaning and qualification status by equipment ID from the equipment master. |
| `area_clearance.*` | `OCR` | Checklist items: item text plus typed slots (sign / date / check / free text). The checklist content is not interpreted, only its completion. |
| `process_steps[]` | `PARSE` + `OCR` + `LOOKUP` | Segment instruction rows (numbered, lettered or bulleted). Each row gives `instruction_text`, `required_parameters[]` and `record_slots[]`. **Required parameters** come first from the structured MBR parameter table (`LOOKUP` by step ID); fallback: parameter lexicon (temperature, time/duration, speed, pressure, humidity, pH, weight, volume, count, vacuum, flow) + quantity/range/limit expression in the same sentence. **Recorded values** from slots typed by their preceding label. **Stage** = nearest preceding heading, classified with a stage lexicon (dispensing, milling, blending, granulation, drying, compression, coating, filling, sterilisation, packaging, other). |
| `environmental_monitoring.*` | `LOOKUP` + `PARSE` + `OCR` | Required limits from the MBR/room specification; fallback: limit expressions in the step text. Readings: any table with a time column plus temperature, humidity, differential pressure or particle-count columns. |
| `in_process_controls[]` | `LOOKUP` + `PARSE` + `OCR` | Any check with a name, target, limits, frequency and a set of sample slots (unit weight, hardness, thickness, fill volume, pH, etc.). Limits from the MBR (`LOOKUP`). |
| `yield_inputs.*` | `OCR` + `LOOKUP` | Slots typed by the variable names in the yield formula (section 2.2); quantities received/issued from the ERP via the source mapping. |
| `packing_labelling.*` | `OCR` + `PARSE` | Pack size and counts; label reconciliation quantities (issued, used, destroyed, returned) from the label log via the source mapping. A section containing only a placeholder or a heading is flagged `section_present: false`. |
| `product_release.coa_no`, `coa_date` | `LOOKUP` | LIMS lookup by batch number. |
| `product_release.final_disposition` | `RULE` | `null` until all required release signatures are present; options (released / rejected / quarantine / reprocess) come from the form's checkboxes. Never drafted. |

### 2.2 `facts_payload` tools

| Tool | General formula or algorithm | Parameters from |
|---|---|---|
| `alcoa_check` | **Attributable:** each mandatory slot has a signature, name and date, and the user resolves in the personnel master. **Legible:** OCR confidence ≥ threshold. **Contemporaneous:** `\|entry_date − activity_date\| ≤ allowed_lag`; steps in chronological order; `stop > start`. **Original:** no strike-through, overwrite or correction fluid; each correction has initials, date and reason. **Accurate:** recomputed values equal recorded values; ERP/LIMS values agree with the record. **Complete:** no blank mandatory slot; "N/A" entries are initialled. | Site ALCOA configuration; slots flagged conditional in the MBR are exempt from the blank rule. |
| `mass_balance_yield` | `stage_yield_% = actual_output / theoretical_output × 100`<br>`balance: Σ inputs = Σ outputs + Σ losses + Σ samples + Σ rejects + Σ retained`<br>`unaccounted_qty = Σ inputs − (Σ outputs + Σ losses + Σ samples + Σ rejects + Σ retained)`<br>`balance_% = (Σ outputs + Σ losses + Σ samples + Σ rejects + Σ retained) / Σ inputs × 100`<br>`theoretical_unit_count = bulk_quantity_base / unit_quantity` (unit mass for tablets, fill mass for capsules, fill volume for liquids and vials)<br>`potency_adjusted_qty = nominal_qty × 100 / assay_%`, and on dried basis `× 100 / (100 − LOD_%)`, when the MBR calls for adjustment.<br>`label_variance = issued − (used + destroyed + returned + sampled)`<br>Mass ↔ volume conversion uses the density from the product master. | MBR (yield formula, ranges, theoretical basis, label variance limit). If the MBR prints a formula, it is evaluated as in section 1.5 and compared with the result above; a difference beyond tolerance is an exception. |
| `calibration_check` | `VALID` if `due_date ≥ date_of_last_use` (usage window taken from the earliest and latest recorded step that uses the equipment); `EXPIRED` if earlier; `MISSING` if null. Master status must be qualified and in service. Cleaning hold: `cleaned_at + max_hold ≥ first_use`. | Equipment master. |
| `process_parameter_check` | Comparator types: `EXACT`, `RANGE [lo, hi]`, `NMT`, `NLT`, `TARGET ± tol`, `MIN_DURATION`. `duration = stop − start` (midnight rollover and 12/24 h handled). `PASS` if the comparator is satisfied, `FAIL` if not, `MISSING` if the slot is blank. | MBR parameter table (comparator, value, tolerance). No tolerance → exact comparison and `tolerance_source: "NOT_DEFINED"`. |
| `environment_check` | Per parameter, the comparator above. `readings_expected = floor(duration / interval) + 1`; `max_gap ≤ interval + grace`; excursion duration = time from the first to the last consecutive out-of-limit reading. | MBR / room specification, classification of the area. |
| `in_process_check` | Per check: `n`, `mean = Σx / n`, `SD = sqrt(Σ(x − mean)² / (n − 1))`, `RSD_% = SD / mean × 100`, `min`, `max`, `out_of_range = {x : x < lo or x > hi}`. Pharmacopoeial uniformity or mass criteria are applied when the MBR cites them (criteria `LOOKUP`). | MBR limits and acceptance criteria. |
| `signature_matrix` | Slots enumerated by slot detection. `present` = signature detected and date non-null. `performer_equals_verifier` by user ID (name match when no ID). `unauthorised_signer` = signer role not in the allowed roles for that slot (role master). | Role master. |
| `material_traceability` | For each material: lot recorded; ERP status approved/released; `exp_retest_date ≥ use_date`; `\|qty_issued_ERP − qty_staged_record\| ≤ tolerance`; supplier approved. | ERP via source mapping; approved supplier list. |
| `template_consistency_check` | **Document-reference conflicts:** extract (ID, title) pairs wherever a document is cited, in either order (`title (ID)` or `ID: title`), using the site ID grammar; compare with the record's reference list; the same ID with a different title, or the same title with a different ID, is a conflict. **Spec anomalies:** printed value ≠ master value; if no master exists, internal plausibility: `target ∉ [lo, hi]`, or `(hi − lo) / target > w_max`, or `\|(hi − target) − (target − lo)\| / target > a_max` (`w_max`, `a_max` configurable). **Empty sections:** a section whose body is empty or only a placeholder. **Page continuity:** pages 1…N all present and the revision identical on every page. **Shelf life:** months between manufacture and expiry equal the master shelf life. | Site ID grammar, MBR, configuration. Findings become exceptions. |

### 2.3 Configuration artifacts this pipeline needs

Field registry and label dictionary; stage lexicon; parameter lexicon; site ID grammars; unit table; locale and date settings; ALCOA thresholds; MBR structured tables (parameters, limits, yield formula, shelf life, batch size); equipment master; personnel and role master; ERP/label-log source mappings.

### 2.4 RAG queries (generic)

| Namespace | Query template | Filters | k |
|---|---|---|---|
| 2. Factory Master | `"batch record review by exception criteria"` | `doc_type = SOP`, `doc_id = {review_sop_id}`, effective | 5 |
| 2. Factory Master | `"line clearance requirements {dosage_form}"` | `doc_type = SOP`, effective | 3 |
| 2. Factory Master | `"calibration status requirement before use"` | `factory_id`, effective | 3 |
| 3. Historical Cases | `"{product_name} deviation {stage} {parameter}"` for each exception | `factory_id`, `product_code`, last 24 months | 5 |
| 1. Regulatory | `"batch record documentation requirements GMP"` | `jurisdiction ∈ {national, EU, ICH}` | 3 |

---

## 3. `pipeline_qc_coa`

Applies to finished product, raw material, intermediate, stability, reference-standard and microbiology certificates. Each `coa_subtype` loads a **requirement profile** (`profile_id`) listing the mandatory tests, fields and evidence; profiles are stored in configuration and cited from the regulatory index, so no requirement is hard-coded in a tool.

### 3.1 `document_fields`

| Field(s) | Method | General technique |
|---|---|---|
| `coa_subtype` | `INPUT` | Selects the requirement profile. |
| `issuing_lab.*` | `LOOKUP` + `OCR` | Name and accreditation from the lab profile. Letterhead and stamp: image-region detection on the final page. |
| `material_identity.*` | `INPUT` + `LOOKUP` | Name, lot, expiry/retest, supplier, storage, label claim from inputs and the material/product master. Safety text from the SDS hazard section, by section-heading match. `sds_attached` = file present. |
| `test_results[]` | `LOOKUP` + `PARSE` + `FORMULA` | **One row per test in the approved specification** (`LOOKUP`, version effective at the test date). `technique` and `method_ref` from the method. Raw data parsed by an **instrument profile** (CDS export, spectrum file, balance or titrator output; peak table columns such as name, retention time, area, height, width, tailing, plates mapped by label). The reportable result follows the method (single value or mean of n). Specification text parsed with the limit grammar (range, NMT, NLT, Q-value and stage criteria). |
| `test_results[].spec_min`, `spec_max`, `unit` | `LOOKUP` | Structured specification. Monograph wording as text from `RAG`. |
| `test_results[].raw_data_ref`, `calc_sheet_ref` | `RULE` | File ID plus page or row of the chromatogram, spectrum or calculation sheet; used as the citation anchor. |
| `traceability_declaration.*` | `PARSE` + `RULE` + `LOOKUP` | From the primary-standard certificate: source class (pharmacopoeial reference standard, accredited reference material producer, national metrology institute, in-house primary), lot matching the input, validity date ≥ analysis date, uncertainty value present. Stability and equipment qualification by `LOOKUP`. `traceable_to_primary_sr = true` only if all checks pass. |
| `approval_chain.*` | `INPUT` + `LOOKUP` | Analyst and approver IDs from inputs; qualification checked against the analyst qualification matrix for each technique. Signatures stay `null` until the sign-off workflow. |

### 3.2 `facts_payload` tools

| Tool | General formula or algorithm | Parameters from |
|---|---|---|
| `system_suitability_check` | `RSD_% = SD / mean × 100` of replicate standard injections; tailing `T = W₀.₀₅ / (2 f)`; plates `N = 16 (t_R / W)²` (tangent) or `5.54 (t_R / W_h)²` (half height); resolution `Rs = 2 (t_R2 − t_R1) / (W₁ + W₂)`. A failed suitability invalidates the run: the dependent results are `NOT_EVALUATED`. | Method. |
| `calibration_curve` | Least squares `y = m·x + b`; `r²`; back-calculated `x = (y − b) / m`; residuals per level. | Method limits (`r²`, residuals). |
| `assay_potency_oos` | Registry formulas by method type:<br>**External standard:** `Assay_% = (A_u / A_s) × (W_s / V_s) × (V_u / W_u) × P_s`; dried basis `× 100 / (100 − LOD_%)`.<br>**Calibration curve:** `C_u = (A_u − b) / m`; `Content_% = C_u × V_u × DF / W_u × 100` (units consistent).<br>**Internal standard:** `RF = (A_s / A_IS,s) / C_s`; `C_u = (A_u / A_IS,u) / RF`.<br>**Dosage form, % label claim:** `content_per_unit = C_u × V_u × (m_avg / W_u)`; `%LC = content_per_unit / label_claim × 100`.<br>**Secondary vs primary standard:** `Potency_% = (A_sec / A_prim) × (W_prim / W_sec) × (V_sec / V_prim) × P_prim`.<br>Replicates: `mean`, `SD`, `RSD_%`. `status = PASS` if `spec_min ≤ rounded_result ≤ spec_max` else `OOS`. | Method (formula type, dilutions), specification, primary-standard purity. |
| `dissolution_check` | `Q_n_% = [C_n × V_medium + Σ_{i<n} C_i × V_aliquot] / LC × 100`, with `C_n = (A_n / A_s) × C_s` (correction term only when aliquots are withdrawn). Acceptance by stage (S1 → S2 → S3) with the table in the cited pharmacopoeia, evaluated by a stage engine. | Pharmacopoeial acceptance table, specification Q value. |
| `content_uniformity_check` | `AV = \|M − X̄\| + k·s` with `M` the reference value from the pharmacopoeial rule (`M = X̄` inside the band; otherwise the nearest band limit) and `k` by sample size (2.4 for n = 10, 2.0 for n = 30). `PASS` if `AV ≤ L1`, with stage-2 rule when required. | Pharmacopoeia (band, `k`, `L1`, `L2`). |
| `impurity_check` | External standard: `imp_i_% = (A_i / A_s) × (C_s / C_u) × (1 / RRF_i) × 100`. Area normalisation: `imp_i_% = (A_i / RRF_i) / Σ_j (A_j / RRF_j) × 100`. `impurity_total_pct = Σ imp_i_%` above the reporting threshold. `purity_pct = 100 − impurity_total_pct`. | Specification (individual and total limits, reporting and disregard thresholds), RRF table. |
| `potency_assignment_mass_balance` (reference standards) | `Potency_% = (100 − water_% − residual_solvents_% − inorganic_residue_%) × chromatographic_purity_% / 100` | Method; certificate. |
| `water_content_check` | Loss on drying `LOD_% = (W_initial − W_dried) / W_initial × 100`. Karl Fischer `Water_% = (V_KF [mL] × F [mg/mL]) / W_sample [mg] × 100`. `n`, `mean`, comparison with the limit. | Specification, minimum number of trials from the profile. |
| `microbial_count_check` | `CFU/g = (mean colonies per plate × dilution_factor) / volume_plated_mL`, expressed per gram or mL of the initial sample as defined by the method; comparison with the limit and the absence criteria for specified organisms. | Method, specification. |
| `identification_check` | FTIR/UV spectrum: Pearson correlation `r` between sample and reference over the method range, match if `r ≥ r_min`; UV `λmax` within tolerance; HPLC `\|RT_sample − RT_std\| / RT_std ≤ tol`; TLC `Rf` within tolerance; qualitative tests recorded as pass/fail by the analyst. | Method. |
| `uncertainty_budget` | Type A: `u = s / √n`. Type B: certificate `u = U_cert / k_cert`; rectangular `u = a / √3`. `u_c = sqrt(Σ (c_i · u_i)²)`; `U = k · u_c` (k from configuration, default 2). | Certificates and calibration records. |
| `result_vs_spec` | Reportable result rounded to the decimal places of the specification limit (convention of the cited pharmacopoeia, parameterised). `interval_vs_spec`: `FULLY_WITHIN` if `result − U ≥ lo` and `result + U ≤ hi`; `OUTSIDE` if entirely beyond a limit; otherwise `STRADDLES_LIMIT`. Conformity statement follows the site **decision rule** (default: simple acceptance on the reportable result; optional guard band `w`). | Specification, site decision rule. |
| `oot_check` | Individuals chart on history: `centre = mean(x)`, `σ̂ = mean(\|x_i − x_{i−1}\|) / 1.128`, limits `centre ± 3σ̂`. For stability data: regression with the confidence-interval approach of ICH Q1E. | Historical results (namespace 3 / LIMS). |
| `expiry_check` | `days_remaining = expiry_or_retest_date − today`. | Dates. |
| `evidence_checklist` | Boolean checks from `profile_id`: required identification techniques, minimum replicate counts per test, raw data and calculation sheets attached, traceability, SDS, letterhead/stamp, qualified analysts, instruments calibrated at the test date, specification version effective at the test date, no unexplained manual reintegration (CDS audit trail). | Requirement profile. |

### 3.3 Configuration artifacts

Requirement profiles; instrument profiles; specification tables; method register (formula type, dilutions, suitability limits); RRF table; pharmacopoeial acceptance tables; rounding rule; decision rule; `k` factor; analyst qualification matrix; instrument calibration register.

### 3.4 RAG queries (generic)

| Namespace | Query template | Filters | k |
|---|---|---|---|
| 1. Regulatory | `"{coa_subtype} certificate requirements traceability"` | `jurisdiction`, regulator notes | 3 |
| 1. Regulatory | `"{pharmacopoeia} monograph {material} {test}"` | `doc_type = monograph` | 5 |
| 2. Factory Master | `"analytical method {method_ref}"` | `doc_type = SOP`, effective | 3 |
| 2. Factory Master | `"analyst qualification {technique}"` | `factory_id` | 3 |
| 3. Historical Cases | `"{material} OOS investigation {test}"` | `factory_id`, last 24 months | 3 |

---

## 4. `pipeline_sop_authoring`

Applies to any SOP: new or revised, any company layout, numbering style, or language.

### 4.1 `document_fields`

| Field(s) | Method | General technique |
|---|---|---|
| `sop_header.*` | `PARSE` + `INPUT` | Key-value extraction on the header block (title, number, revision, organisation, department, page count) with multilingual labels. Page count: highest `N` in "page n of N" forms, else the PDF page count. New revision values come from `ui_inputs`. |
| `sop_header.effective_date`, `next_review_date` | `INPUT` + `LOOKUP` | `next_review_date = effective_date + review_interval` (interval from the SOP master template). |
| `approval_block.*` | `PARSE` + `RULE` | Look for approval/review/effective-date labels in the header, footer and signature page. No hit → `null` and an exception. Signatures are added by the workflow, never drafted. |
| `revision_history[]` | `PARSE` + `INPUT` + `RAG` + `LLM` | Existing table if present; new row from inputs; summary drafted from the linked change control, cited. |
| `purpose_and_scope.*` | `PARSE` | Sections mapped to "purpose" and "scope" by the heading dictionary (e.g. Purpose / Objet / الغرض; Scope / Domaine d'application / النطاق). Exclusions: sentences with a negation pattern ("does not apply", "excluded", "ne s'applique pas") plus a document ID, which becomes `redirect_to`. |
| `roles_responsibilities[]` | `PARSE` | Section mapped to "responsibilities". A role is a sub-heading or the subject of a duty list; duties are the bullets or sentences under it; abbreviations from parentheses. |
| `definitions[]` | `PARSE` | Section mapped to "definitions"; split each entry at the first separator (`:`, `–`, `=`) or table column. |
| `procedure_sections[].steps[]` | `PARSE` | Hierarchy from numbering (decimal `1.2.3`, legal `Article 5`, lettered `A.`, `(a)`, roman `i.`) or, if absent, indentation and font. `level` = depth. Step text continues until the next marker. |
| `steps[].requirement_type` | `RULE` | Modal-verb lexicon per language: mandatory (`must`, `shall`, `required`, `doit`, `يجب`), conditional (`if`, `when applicable`, `le cas échéant`), note (`NOTE`, `Remarque`), else informational. |
| `steps[].actor_role` | `RULE` + `LLM` | Subject matched against the role lexicon (role matrix input plus roles from the responsibilities section). If none matches, the orchestrator may only choose a role from the lexicon (constrained output) or return `null`. |
| `steps[].sop_refs`, `form_refs`, `system_refs` | `RULE` | Document and form IDs by the site ID grammar from QMS configuration; systems by a dictionary of site systems. |
| `time_limits[]` | `RULE` | Quantity grammar (section 1.4) in EN/FR including number words; comparator (minimum, at least, within, no later than, au plus tard, dans un délai de); units normalised to `hours`, `business_days`, `days`, `weeks`, `months`, `years`; frequencies stored as `per_day` / `per_week` / `per_month`. `source_step` = enclosing step number. |
| `forms_and_numbering.*` | `RULE` + `PARSE` | Forms by the form-ID grammar. Record-numbering convention: token pattern made of letters, year token (`YYYY`, `YY`) and sequence token (`N+`, `#`) joined by separators. |
| `systems_used[]` | `RULE` + `LLM` | Names by dictionary; purpose drafted from the sentences mentioning each system (constrained, cited). |
| `approval_workflow[]` | `PARSE` + `RULE` | From the section mapped to "review/approval": ordered roles, step names, and escalation phrases ("escalated to X after N days"). Workflow diagrams (images) are not interpreted; the pharmacist cross-checks them. |
| `records_and_retention[]` | `PARSE` + `RAG` | Records and locations from the section mapped to "records". `retention_period` from the regulatory index (`RAG`); no result above the score threshold → `null`. |
| `references[]`, `attachments[]` | `PARSE` | Reference table or list: document ID + title; `type` from the ID grammar. Attachments from the section mapped to "attachments/annexes". |
| `redline_change_summary[]` | `FORMULA` + `RAG` + `LLM` | Diff below; reason from the change control. |
| `training_quiz[]` | `LLM` + `RULE` | Generated from `MANDATORY` steps and `time_limits`; each item carries `source_step`; a verifier checks that the correct answer is supported by that step's text. |

### 4.2 `facts_payload` tools

| Tool | General algorithm | Parameters from |
|---|---|---|
| `alcoa_check` | Required header and approval fields present for the document class (title, number, revision, effective date, author, reviewer, approver, revision history). | SOP master template. |
| `structure_validation` | Required sections for the document class compared with detected canonical sections (heading dictionary, then embedding fallback). TOC page numbers compared with the actual heading pages. | SOP master template (`LOOKUP`). |
| `cross_reference_check` | `cited = ⋃ ID matches`; `unresolved = cited − reference_list`; form IDs resolve through their parent document; `active` from the QMS register. **Title mismatch:** same ID with normalised titles whose similarity is below 1.00 but at or above a threshold. | Site ID grammar, QMS register. |
| `step_numbering_check` | Parse markers into tuples; siblings consecutive, no duplicate, no skipped parent. | Numbering style detected. |
| `role_coverage_check` | `used_but_undefined = roles_in_steps − roles_in_responsibilities`; `defined_but_unused = roles_in_responsibilities − roles_in_steps`. | Role matrix. |
| `time_limit_extraction` | Count and normalise every limit; each needs a value, a unit and a source step. | Grammar. |
| `regulatory_coverage_check` (optional) | For each requirement retrieved from the regulatory text for the SOP topic, search the SOP for a covering step (semantic match above a threshold) and list uncovered requirements for the pharmacist. | Regulatory index. |

Redline diff (revision mode):

```text
1. Align old and new steps by number; then by text similarity for steps that moved
   (greedy best match, similarity ≥ threshold).
2. new only → ADDED;  old only → DELETED;  aligned but different → MODIFIED.
3. MODIFIED: word-level diff; old_text and new_text kept verbatim.
```

### 4.3 RAG queries (generic)

| Namespace | Query template | Filters | k |
|---|---|---|---|
| 2. Factory Master | `"SOP master template structure and required sections {document_class}"` | `doc_type = template`, effective | 2 |
| 2. Factory Master | `"change control {change_control_id} description and justification"` | `doc_type = change_control` | 3 |
| 1. Regulatory | `"{sop_topic} requirements"` (topic from the title) | `jurisdiction`, regulator notes | 5 |
| 1. Regulatory | `"retention period {record_type}"` | `jurisdiction` | 3 |
| 2. Factory Master | `"{sop_topic} related SOPs and forms"` | `factory_id`, effective | 5 |

---

## 5. `pipeline_batch_recall`

Applies to any product type, any regulator's precedent dataset, and any ERP/WMS export.

### 5.1 `document_fields`

| Field(s) | Method | General technique |
|---|---|---|
| `recall_identification.recall_id` | `RULE` | QMS sequence in the site format. |
| `recall_identification.stage`, `initiating_firm`, `date_initiated` | `INPUT` | From inputs. |
| `recall_identification.title` | `LLM` | Template `"{product} {strength} {form}: {issue_detail}"`, verified to contain only values already present in `document_fields`. |
| `recall_identification.issuing_authority`, `status`, `last_updated` | `RULE` | Authority from the jurisdiction setting; status from workflow state; timestamp at generation. |
| `product.*` | `INPUT` + `LOOKUP` | From inputs, validated against the product master and the registered authorisation record. Category mapped to the precedent taxonomy of the selected source. |
| `product.lots[]` | `INPUT` + `LOOKUP` | Lot IDs normalised (case, whitespace, hyphens) and matched in the ERP batch master; manufacturing and expiry dates from it. An unmatched lot stops the run. |
| `recall_reason.*` | `INPUT` + `RAG` + `LLM` | Category normalised to the issue vocabulary of the precedent source by nearest-neighbour match. Hazard assessment drafted from the linked deviation or complaint and the recall guide, cited and marked for pharmacist confirmation. |
| `classification.*` | `INPUT` + `RULE` + `LLM` | Class proposed by the pharmacist; validated against the class definitions retrieved from the applicable regulation or guide. Precedents are shown for reference and **never** assign the class. Rationale drafted with citations. |
| `public_instructions.*` | `RAG` + `LLM` | Audience-specific sections (consumer or patient, pharmacist or wholesaler, healthcare professional) from the recall guide and similar precedents. Required content elements come from the guide; `notice_completeness_check` verifies each is present. |
| `distribution.*` | `PARSE` + `FORMULA` | Source-mapped shipment data filtered to the recalled lots; net shipped per consignee, region and date (section 5.2). |
| `stage2_closure.returns[]` | `OCR` + `FORMULA` | Return forms and destruction certificates parsed for consignee, lot, quantity, date, certificate ID; consignees joined to the shipment list by name similarity plus tax or registration ID when available (below threshold → manual match). |
| `stage2_closure.effectiveness_check`, `closure_date` | `INPUT` | Entered at stage 2; closure allowed only when `unrecovered` is zero or each remaining unit is explained. |

### 5.2 `facts_payload` tools

| Tool | General formula or algorithm | Parameters from |
|---|---|---|
| `alcoa_check` | Mandatory notice fields present; every returned quantity has a supporting document. | Guide's required content. |
| `recall_reconciliation` | All quantities converted to **sellable units**: `qty_units = qty × uom_factor`.<br>`distributed_net = Σ shipped − Σ pre-recall returns and credit notes` (per consignee and lot; cancelled movements excluded)<br>`accounted = returned + quarantined_at_consignee + destroyed_certified`<br>`unrecovered = distributed_net − accounted`<br>`recovery_pct = accounted / distributed_net × 100`<br>`produced = distributed_net + in_house_stock + samples_and_rejects + other_documented_losses`<br>`unreconciled_qty = produced_ERP − (distributed_net + in_house_stock + samples_and_rejects + other_documented_losses)`<br>The same formulas per consignee and per region (`by_region`). | Source mappings; product master (pack sizes). |
| `consignee_response_tracking` | Per consignee: `notified_date`, `response_status` (confirmed / pending / no response), `days_since_notification = today − notified_date`. | Notification log. |
| `lot_scope_check` | Graph traversal over ERP genealogy: start from the recalled lots, follow shared nodes (raw-material lots, intermediate lots, equipment, campaign) within the production time window; every other lot reachable in at most `d` links is listed for scope review. | ERP genealogy; configured depth `d`. |
| `recall_class_normalization` | Parse `(type\|class\|classe)\s*(I{1,3}\|[1-3])` and map through the source's `class_scheme` to a canonical `I / II / III`. Blank, placeholder (`--`) or two-class ranges → `null`, `needs_review = true`, raw value kept. | Per-source `class_scheme` mapping. |
| `precedent_match` | Hybrid score `α · cosine(embedding) + (1 − α) · BM25` over `Title + Product + Issue`, after filtering by category and issuing body; return top-k with the source row ID. | Precedent source mapping; α from configuration. |
| `notice_completeness_check` | Each required element of the regulator's notice (product, lots, reason, hazard, action, contact, class) is present and non-empty. | Guide. |

### 5.3 Precedent source mapping (any regulator)

```json
{
  "source_id": "precedent_regulator_a",
  "columns": {
    "id": ["NID", "recall_id"], "title": ["Title"], "product": ["Product"],
    "issue": ["Issue", "reason"], "class": ["Recall class", "classification"],
    "instructions": ["What you should do", "actions"], "category": ["Category"],
    "date": ["Last updated", "date"], "issuing_body": ["Organization"], "archived": ["Archived"]
  },
  "class_scheme": {"Type I": "I", "Class 1": "I", "Class I": "I", "Classe I": "I",
                   "Type II": "II", "Class 2": "II", "Class II": "II", "Classe II": "II",
                   "Type III": "III", "Class 3": "III", "Class III": "III", "Classe III": "III"},
  "text_cleaning": ["decode_html_entities", "strip_tags", "split_glued_sentences", "collapse_whitespace"],
  "split_glued_sentences": "(?<=[a-z0-9.)])(?=[A-Z][a-z])"
}
```

### 5.4 RAG queries (generic)

| Namespace | Query template | Filters | k |
|---|---|---|---|
| 1. Regulatory | `"batch recall classification definitions and timelines"` | `jurisdiction`, regulator notes | 5 |
| 1. Regulatory | `"recall notice template official guide"` | `doc_type = recall_guide` | 3 |
| 3. Historical Cases | `"deviation {linked_deviation_id} root cause and impacted lots"` | `factory_id`, `product_code` | 3 |
| 3. Historical Cases | `"complaint {linked_complaint_id}"` | `factory_id`, `product_code` | 3 |
| Precedent source | `"{title} {product} {issue_detail}"` | category and issuing-body filters from the mapping | 5 |

---

## 6. Proving the Fill Rules Are General

1. **Leave-one-template-out test:** for each pipeline, build the profile from some templates and test extraction accuracy on a template the profile has never seen. Report field-level accuracy per template.
2. **Fixtures, not rules:** the samples become unit-test cases. For example, `theoretical_unit_count(53 kg, 250 mg) = 212,000`, the title-mismatch detector on the NCI reference table, and class normalisation on the Health Canada rows. A tool passes only if it also passes synthetic cases with other units, languages and dosage forms.
3. **Unknown layout:** fields fall back to vision key-value extraction, are flagged `LOW_CONFIDENCE`, and need pharmacist confirmation before the run can complete.
4. **Onboarding a new template or source:** add a parsing profile or source mapping, run the test set, and review the mapping once. No pipeline code changes.

---

## 7. Schema Changes Required by Generalization

| Old (sample-specific) | New (general) |
|---|---|
| `batch_header.approx_tablet_count` | `batch_header.approx_unit_count` |
| `mass_balance_yield.theoretical_tablet_count` | `theoretical_unit_count` |
| `in_process_controls` (tablet weight fields) | `in_process_controls[]` list of `{check_name, unit, target, limits, frequency, samples[], equipment_settings}` |
| `tablet_weight_check` | `in_process_check` |
| `anpp_evidence_checklist` | `evidence_checklist` with `profile_id` |
| `assay_potency_oos` (single object) | stays, plus the tools `system_suitability_check`, `dissolution_check`, `content_uniformity_check`, `impurity_check`, `water_content_check`, `microbial_count_check`, `identification_check`, `uncertainty_budget`, `result_vs_spec` as the requirement profile demands |
| `recall_reconciliation` (single object) | stays, plus `consignee_response_tracking` and `notice_completeness_check` |
