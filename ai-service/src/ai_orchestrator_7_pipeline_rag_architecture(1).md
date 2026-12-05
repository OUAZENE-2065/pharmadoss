# AI Architecture: Single-Orchestrator LLM & 7-Pipeline RAG

## 1. High-Level Architectural Pattern
The AI core is built around a **Hub-and-Spoke Orchestration Pattern**:
* **Central Brain (Single Orchestrator LLM):** One central LLM acts as the planner, intent router, tool-caller, and narrative synthesizer. It is a general-purpose LLM driven by prompts, schemas, and tools; no per-document fine-tuning is required.
* **Shared RAG Knowledge Base (Multi-Index Vector + Structured Store):** Retrieves regulatory frameworks, historical factory records, SOPs, and active batch evidence with strict metadata isolation.
* **7 Specialized Execution Pipelines:** Seven modular, domain-specific pipelines (one per GMP document type). Each pipeline is a fixed configuration (ingestion steps, deterministic tools, retrieval filters, output schema) that **combines deterministic tool execution (math, stats, rule checks) with RAG-grounded drafting**. All pipelines share the same RAG store, the same deterministic tool library, and the same orchestrator.

```
                   +---------------------------------------+
                   |        Pharmacist UI (Split-Pane)     |
                   +-------------------+-------------------+
                                       |
                                       v
                   +---------------------------------------+
                   |       Central Orchestrator LLM        |
                   |  (Routing, Retrieval Planning,        |
                   |   Synthesis)                          |
                   +-------------------+-------------------+
                                       |
                                       v
                   +---------------------------------------+
                   |            7 Doc Pipelines            |
                   |  (BMR, CoA, Method Transfer, CAPA,    |
                   |   SOP, APQR, Recall)                  |
                   +---------+-------------------+---------+
                             |                   |
                  uses       v                   v       uses
          +---------------------------+  +---------------------------+
          |      Shared RAG Store     |  |   Deterministic Tool API  |
          | (Vector + Structured +    |  |  (Python Math / SPC /     |
          |  Metadata & Anchors)      |  |   ALCOA+ Rules)           |
          +---------------------------+  +---------------------------+
```

---

## 2. Role of the Central Orchestrator LLM
Rather than maintaining seven separate fine-tuned models, **one central LLM** coordinates all workflows through structured function/tool calling:
1. **Intent & Pipeline Routing:** Identifies the target document type (`BMR`, `COA`, `METHOD_TRANSFER`, `DEVIATION_CAPA`, `SOP`, `APQR`, `RECALL`) and validates that mandatory UI inputs and files are present.
2. **Retrieval Planning (RAG Query Generation):** Formulates targeted metadata-filtered queries to pull relevant SOPs, regulations (Algerian Executive Decree 22-247, ANPP notes, ICH/USP/EP), and historical records.
3. **Deterministic Tool Invocation:** Each pipeline definition fixes which deterministic tools run and in what order; the orchestrator supplies parameters and may call additional read-only tools. **All** calculations, statistical tests, and hard ALCOA+ rule checks are executed by deterministic Python tools, never computed inside LLM weights.
4. **Citation-Bound Synthesis:** Assembles the final structured JSON/Markdown draft where every numerical value comes from deterministic tool outputs and every narrative claim includes a clickable source anchor for the Right-Pane Evidence Viewer. Anchors are `doc_id`, `page`, `row_id`, `bbox` for source documents, and `tool_run_id` for computed values.
5. **Completeness & Exception Gating:** Flags missing inputs (`[MISSING DATA - PHARMACIST INPUT REQUIRED]`) and locks final disposition until pharmacist sign-off.

---

## 3. Shared RAG Knowledge Architecture
To prevent cross-batch contamination and hallucinations, the RAG layer partitions knowledge into **four strictly scoped namespaces**. Metadata filters are applied per namespace:

1. **Regulatory & Compendial Index (Global/National)** — filtered by `jurisdiction`, `document_version`, and `effective_date` (not by factory or batch):
   * Algerian Executive Decree No. 22-247, ANPP Notes (e.g., N°49-2026, N°60-2026, N°09-2026), EU/FDA GMP, ICH Q2/Q10, EP/USP monographs.
2. **Factory Master & QMS Index (Versioned)** — filtered by `factory_id`, `product_code`, and `version_status = approved/effective`:
   * Approved Master Batch Records (MBRs), Product Specifications, active Quality Unit SOPs, and equipment IQ/OQ/PQ & calibration logs.
3. **Historical Case Memory (Episodic RAG)** — filtered by `factory_id` and `product_code` (cross-product search only when explicitly enabled by the pipeline):
   * Past 24+ months of Deviations, OOS investigations, CAPAs, Change Controls, and prior-year APQRs (used for semantic root-cause matching and trend continuity).
4. **Active Batch / Event Evidence Store (Ephemeral per Run)** — filtered by `factory_id`, `product_code`, `batch_number`, and `snapshot_id`:
   * Chunked OCR text + bounding boxes from uploaded BMR scans, parsed LIMS CSV/PDF chromatograms, and ERP/WMS batch genealogy tables.
   * The search index is discarded after the run, but the underlying files remain stored under the immutable `snapshot_id` for audit and reproducibility.

**Two retrieval modes:** limits, specifications, and acceptance criteria (used by deterministic tools) are fetched by **exact structured lookup** from namespace 2, never by semantic similarity. Semantic top-$k$ search is used only for narrative grounding (SOP text, regulations, historical cases).

### 3.1 Knowledge Base Ingestion (the `datasets/gmp_datasets/` folder)
All static knowledge (namespaces 1–3) is organized under `datasets/gmp_datasets/` in **module-aligned subfolders**, tracked alongside `datasets/gmp_datasets_manifest.csv`. Namespace 4 (Active Batch Evidence) is not part of this folder; it is built per run from the pharmacist's uploads.

Ingestion is an offline, repeatable job (re-run whenever `datasets/gmp_datasets/` changes):

1. **Scan & Hash:** Walk `datasets/gmp_datasets/` (and cross-check `datasets/gmp_datasets_manifest.csv`), compute a content hash for each file, and record it. Unchanged files are skipped on re-runs.
2. **Classify by Subfolder & Filename:** Map each subfolder and file format (`.pdf`, `.docx`, `.csv`, `.json`, `.zip`, `.atom`) to its target RAG namespace and `doc_type`:

   | Subfolder | Current Dataset Files | `doc_type` | Namespace |
   |---|---|---|---|
   | `01_BMR/` | `ASEAN_Sample_Batch_Manufacturing_Record_Annex5.pdf`, `ANPP_composition_dossier_liberation_de_lot.docx` | Sample MBR/BMR & batch release dossier checklist | 2. Factory Master & QMS |
   | `02_QC_Lab_CoA/` | `ANPP_template_CA_SR_secondaire_2025.docx`, `EDQM_CRS_Endotoxin_BRP_Batch5_Leaflet.pdf` | CoA template & reference standard leaflet | 2. Factory Master & QMS (template) / 1. Regulatory & Compendial (EDQM) |
   | `03_Method_Transfer/` | *(Currently empty — awaiting ICH Q2 / transfer protocols)* | Validation & transfer protocols/reports | 2. Factory Master & QMS / 3. Historical Case Memory |
   | `04_Deviation_CAPA/` | *(Currently empty — awaiting factory Deviation/OOS/CAPA records)* | Deviation / OOS / CAPA records | 3. Historical Case Memory |
   | `05_Quality_SOPs/` | `NCI_BDP_SOP_20201_Distribution_External_Recipients.pdf`, `NCI_BDP_SOP_21404_GMP_Abbreviations.pdf`, `NCI_BDP_SOP_GMP_Banking.pdf` | Active Quality Unit SOPs | 2. Factory Master & QMS |
   | `06_APQR_RQP/` | *(Currently empty — awaiting prior-year APQR/RQP records)* | Prior-year APQR / RQP reports | 3. Historical Case Memory |
   | `07_Recall_Withdrawal/` | `HealthCanada_Recalls_{EN,FR}.{csv,json}`, `openFDA_drug_enforcement_bulk.json.zip`, `UK_MHRA_drug_device_alerts.atom` | Public recall & drug enforcement feeds | 1. Regulatory & Compendial / 3. Historical Case Memory |

3. **Verify by Content:** Subfolder and filename are hints, not proof. Check the document's title page or header against the classification. Files with unknown/corrupted formats (e.g., incomplete `.part` downloads) or contradicting content go to a **quarantine list for human review** and are not indexed.
4. **Extract Metadata:** Populate `doc_id`, `doc_type`, `version`, `status`, `effective_date`, `factory_id`, and `product_code` from the filename and document header. Namespace 2 documents without a version and approved/effective status are not retrievable.
5. **Version Handling:** When several versions of one document exist, keep all of them, mark only the latest approved one as active, and exclude superseded versions from retrieval by default.
6. **Type-Specific Chunking:** Chunk according to the document structure (SOPs by section heading, regulations by article, historical cases/recall feeds by record). Tables of limits and specifications are parsed into the **structured store** for exact lookup, not only embedded as text. Keep page and position data so citations can anchor back to the source.
7. **Index & Manifest:** Embed and index the chunks, and update `ingestion_manifest` listing each file's hash, classification, status, and index version. The active manifest version is recorded in every run's `snapshot_id` (Section 5, step 2), so any draft can be reproduced against the exact knowledge base it used.

---

## 4. The 7 Specialized Document Pipelines

Each pipeline defines a fixed sequence of **Ingestion → Structured Lookup → Deterministic Tools → Semantic RAG Retrieval → Orchestrated Drafting**:

### Pipeline 1: Batch Manufacturing Record (`pipeline_bmr_review`)
* **Ingestion:** OCR + Handwriting Vision parser on scanned BMR PDFs (low-confidence handwriting or OCR fields are flagged for pharmacist verification); CSV parser on ERP material issue & label logs.
* **Deterministic Tools:** ALCOA+ rule checker (blank fields, timestamp chronology, strike-throughs, calibration expiry) + mass-balance & label-reconciliation/yield calculator.
* **RAG Retrieval:** Active Master Batch Record (MBR) limits (structured lookup) + `01_BMR/` templates/checklists (`ASEAN_Sample_Batch_Manufacturing_Record_Annex5.pdf`, `ANPP_composition_dossier_liberation_de_lot.docx`) + site BMR review SOP (`05_Quality_SOPs/`).
* **LLM Output:** Indexed BMR summary + **Review-by-Exception Report** highlighting only anomalies and missing signatures.

### Pipeline 2: QC Lab Dossier & Certificate of Analysis (`pipeline_qc_coa`)
* **Ingestion:** Instrument output parser (HPLC/GC peak areas, dissolution, microbial counts) + reference standard certificates.
* **Deterministic Tools:** Assay potency & impurity formula engine + OOS/OOT specification comparator.
* **RAG Retrieval:** Approved Product Specification Sheet and registered AMM (*Autorisation de Mise sur le Marché*) specification (structured lookup) + `02_QC_Lab_CoA/` CoA templates & reference standard leaflets (`ANPP_template_CA_SR_secondaire_2025.docx`, `EDQM_CRS_Endotoxin_BRP_Batch5_Leaflet.pdf`) + EP/USP monograph criteria + analyst qualification matrix.
* **LLM Output:** Formatted 1–3 page CoA + indexed Raw Analytical Dossier linking every result to its chromatogram. Any OOS result blocks CoA issuance and is flagged for hand-off to Pipeline 4.

### Pipeline 3: Analytical Method Transfer (`pipeline_method_transfer`)
* **Ingestion:** Paired CSV/Excel lab datasets (Originating vs. Receiving lab) + validation PDFs.
* **Deterministic Tools:** Statistical engine (mean, SD, %RSD, two-sample t-test, TOST equivalence test against acceptance criteria).
* **RAG Retrieval:** Originating ICH Q2 Validation Report, analytical SOP, and the applicable ANPP method-transfer note (currently N°60-2026).
* **LLM Output:** Two-stage generation: (1) Pre-test Transfer Protocol, (2) Post-test Statistical Transfer Report. Stage 2 takes the approved Stage 1 protocol as input, and its acceptance criteria are fixed before test data is analysed.

### Pipeline 4: Deviation / OOS Investigation & CAPA (`pipeline_deviation_capa`)
* **Ingestion:** Event metadata + BMR/LIMS extracts + equipment/environmental monitoring logs around event timestamp.
* **Deterministic Tools:** Chronological timeline builder + ERP batch-genealogy tracer (shared raw material lots or equipment).
* **RAG Retrieval:** Semantic search over past 24 months of Deviations/CAPAs + site OOS/CAPA handling SOP.
* **LLM Output:** Structured Phase I / Phase II Investigation Report (5-Whys / Fishbone draft, impacted lots list, proposed CAPA table). Root-cause statements are presented as hypotheses supported by cited evidence, not as conclusions.

### Pipeline 5: Written Quality Unit SOPs (`pipeline_sop_authoring`)
* **Ingestion:** SOP metadata, role matrix, previous SOP version (if revision), and reference manuals/directives.
* **Deterministic Tools:** Structural schema validator + cross-reference checker (verifying cited form IDs and active sub-SOPs) + redline diff generator (revisions).
* **RAG Retrieval:** Company SOP Master Template + `05_Quality_SOPs/` reference SOPs (`NCI_BDP_SOP_20201_Distribution_External_Recipients.pdf`, `NCI_BDP_SOP_21404_GMP_Abbreviations.pdf`, `NCI_BDP_SOP_GMP_Banking.pdf`) + regulatory text (Decree 22-247, ANPP notes) + linked Change Control/CAPA.
* **LLM Output:** Formatted SOP draft + Redline Change Summary Table + Operator Training Quiz.

### Pipeline 6: Annual Product Quality Review (`pipeline_apqr`)
* **Ingestion:** 12-month ERP batch master list + LIMS batch/stability exports + QMS logs (deviations, CAPAs, complaints, recalls).
* **Deterministic Tools:** Statistical Process Control (SPC) engine ($C_{pk}$, $P_{pk}$, control charts, Nelson/Western Electric drift rules).
* **RAG Retrieval:** Previous year's APQR (to verify closure of prior recommendations) + regulatory APQR checklist.
* **LLM Output:** 50–250 page APQR draft with embedded SPC charts, summary tables, and revalidation recommendations. Generated **section by section** (see Section 5, step 6) rather than in a single call.

### Pipeline 7: Post-Release Batch Recall Dossier (`pipeline_batch_recall`)
* **Ingestion:** Defective lot IDs + ERP/WMS shipment logs + (Stage 2) wholesaler return & destruction certificates.
* **Deterministic Tools:** Regional/wholesaler shipment aggregator + stock reconciliation engine:
  * $\text{Distributed} = \text{Returned} + \text{Quarantined} + \text{Destroyed} + \text{Unrecovered}$
  * $\text{Produced} = \text{Distributed} + \text{In-house Stock} + \text{Samples/Rejects}$
* **RAG Retrieval:** ANPP Note N°09-2026 & Official Recall Guide templates + `07_Recall_Withdrawal/` recall & enforcement datasets (`HealthCanada_Recalls_{EN,FR}.{csv,json}`, `openFDA_drug_enforcement_bulk.json.zip`, `UK_MHRA_drug_device_alerts.atom`) + linked Deviation/Complaint record.
* **LLM Output:** Stage 1 Emergency ANPP Alert & Distribution Package + Stage 2 Final Recall Reconciliation & Closure Report. Any unreconciled quantity is flagged explicitly.

---

## 5. Orchestration Execution Contract (Step-by-Step)
Whenever a pharmacist triggers a document run, the backend enforces this strict execution lifecycle:
1. **Intent Routing & Input Validation:** The orchestrator selects the pipeline and checks that mandatory inputs and files are present; missing items are reported before anything runs.
2. **Context Lock:** Bind the run to an immutable `snapshot_id` of uploaded files, active master templates, and the knowledge base `ingestion_manifest` version (which covers the regulatory index versions).
3. **Structured Lookup:** Fetch exact limits, specifications, and acceptance criteria (MBR, product spec, validation criteria) needed by the deterministic tools.
4. **Deterministic Pre-Pass:** Execute all math, stats, and rule-check tools; store verified outputs in a structured `facts_payload`, each with a `tool_run_id` and its input references.
5. **Semantic RAG Retrieval:** Using the orchestrator's retrieval plan, fetch top-$k$ regulatory, SOP, and historical chunks with exact source coordinates.
6. **LLM Synthesis:** Pass `facts_payload` + retrieved chunks to the Orchestrator LLM with strict schema enforcement (JSON Schema / Pydantic) requiring inline citation tags on every claim. Long documents (e.g., APQR) are generated per section with a shared `facts_payload`, then assembled. Multi-stage pipelines (Method Transfer, Recall) run this lifecycle once per stage.
7. **Post-Generation Verification:** Automatically check that (a) every number in the draft matches a `facts_payload` value, (b) every citation resolves to a real chunk or tool run, and (c) no mandatory section is empty. Failures are regenerated or flagged, never silently passed.
8. **Audit & Render:** Log `AI_DRAFT_GENERATED` to the immutable audit trail and render the output into the Left Pane alongside clickable Right-Pane evidence links.
9. **Human Review & Sign-Off:** The pharmacist reviews, edits, and approves with an electronic signature. Edits and approval are logged (`AI_DRAFT_EDITED`, `DOCUMENT_APPROVED`); final disposition stays locked until this step completes.
