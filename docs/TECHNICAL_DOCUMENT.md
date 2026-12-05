# PharmaDoss — Complete Technical Specification & Architecture

> Consolidated engineering specification covering Project Context, Dual-Mode System Architecture, the 7 GMP Documentary Modules, ALCOA+ / Decree No. 22-247 / ANPP Compliance Guardrails, and the Deployed 3-Tier Production Stack.

---

# Project Context: AI Pharma Documentation Copilot

## 1. Executive Summary & Core Philosophy
This project is an **internal B2B SaaS / middleware platform** designed for pharmaceutical manufacturers (initially targeting the Algerian market while remaining universally compatible with global GMP standards). 

The system uses AI and deterministic validation engines to **automate the compilation, cross-checking, and drafting of mandatory Good Manufacturing Practice (GMP) documents**.

### The "Human-in-the-Loop" Mandate (Non-Negotiable)
* **Augmentation, Not Replacement:** The AI model **does not** replace licensed pharmacists (QA, QC, Regulatory Affairs, or the Pharmacist Technical Director). It eliminates days of manual copy-pasting, spreadsheet reconciliation, and line-by-line page scanning.
* **Strict Regulatory Boundary:** In accordance with international frameworks (FDA-EMA Good AI Practice principles, EU GMP Annex 22) and Algerian law (Executive Decree No. 22-247), **AI can screen, extract, calculate, cross-check, and draft, but it can NEVER approve or release a medicine.**
* **Final Sign-Off:** Every generated document requires human verification and formal electronic/physical sign-off by a qualified pharmacist.

---

## 2. Market Context & Strategic Wedge (Why This Model Works)
* **The Problem:** Pharmaceutical manufacturers face severe internal bottlenecks moving batches from production → QC testing → QA review → market release. Manual transcription errors occur in ~1% of entries (affecting >40% of paper documents), and single-batch reviews can take 10–40 days.
* **Why an Internal Tool Succeeds:** Cross-company visibility platforms (between manufacturers and distributors) fail due to misaligned commercial incentives and fragmented IT. An **internal documentation copilot** succeeds because:
  1. **Single Buyer:** One manufacturer (COO, QA Director, Pharmacist Technical Director) owns the data, pays for the tool, and directly benefits from faster batch release and cleaner audits.
  2. **Hard Compliance Drivers:** Regulatory enforcement—such as Algeria's Executive Decree No. 22-247 (GMP), ANPP directives (e.g., Note N°49-2026 suspending ANPP fee-for-service QC testing, Note N°60-2026 enforcing analytical method transfers, Note N°09-2026 on recalls)—forces factories to maintain rigorous internal documentation.
  3. **Complementary Layer:** Rather than ripping out existing ERPs (SAP, Sage, Odoo, MEGA PHARMA, Silwane), the platform sits on top of them as an execution and documentation layer.

---

## 3. Target Users
* **Quality Assurance (QA) Pharmacists:** Auditing batch records, managing deviations/CAPAs, compiling Annual Product Quality Reviews (APQR), and maintaining SOPs.
* **Quality Control (QC) Pharmacists:** Compiling Certificates of Analysis (CoA), raw analytical dossiers, and Analytical Method Transfer reports.
* **Pharmacist Technical Director (Pharmacien Directeur Technique / QP):** Reviewing exception summaries and signing off on batch releases or emergency recall dossiers.

---

# System Architecture & Core UX Principles

## 1. Dual-Mode Data Ingestion Architecture
Because pharmaceutical factories (especially in Algeria) operate at varying levels of digital maturity, **every module must support two ingestion modes**:
1. **API / Database Connectors:** Automated pulls from modern factory systems.
2. **File Drop / OCR Ingestion:** Drag-and-drop uploads for scanned handwritten PDFs, Word templates, and Excel/CSV exports.

| Source Layer | Typical Factory Systems | Extracted Data |
| :--- | :--- | :--- |
| **ERP Connector / CSV** | SAP, Sage, Odoo, MEGA PHARMA, Silwane | Material lot numbers, weighed quantities, batch genealogy, yields, distributor dispatch logs |
| **LIMS / Lab Export** | Lab software, HPLC/GC PDF printouts, Excel | Raw assay results, dissolution, impurities, microbial counts, specification limits |
| **Shop-Floor / BMR Scan** | MES / eBR or high-res PDF scans of paper | Operator timestamps, signatures, in-process controls (IPC), equipment IDs, handwritten notes |
| **QMS / Document Store** | eQMS or shared network folders (Word/PDF) | Master formulas, approved SOPs, past deviations, CAPAs, calibration & training logs |

---

## 2. Hybrid Intelligence Engine (Deterministic + Generative)
To guarantee pharmaceutical-grade accuracy, the backend strictly separates **mathematical/logical verification** from **narrative drafting**:

* **Deterministic Engines (Python/SQL/Rules — Zero AI Guesswork):**
  * All math: mass balances, label yield reconciliation, assay potency calculations, SPC charts ($C_{pk}$, $P_{pk}$), t-tests/TOST equivalence tests, and recall stock reconciliation.
  * All hard compliance checks: ALCOA+ blank-field detection, chronological timestamp validation, specification limit comparisons (OOS/OOT), and equipment calibration expiry checks.
* **AI / ML Engines (OCR, Vision, & Grounded LLMs):**
  * Document AI / Vision OCR for extracting handwritten shop-floor entries, signatures, and strike-throughs from scanned BMRs.
  * Semantic search / RAG for linking current deviations to historical CAPAs and SOPs.
  * Grounded LLM drafting for synthesizing structured narrative sections (SOP steps, investigation summaries, APQR executive conclusions) **strictly constrained to retrieved source data**.

---

## 3. Core UX Principle: Split-Screen Evidence Viewer
To build trust with licensed pharmacists and enable rapid verification before sign-off, **every document module must use a two-pane split-screen interface**:

* **Left Pane (Generated Draft / Report):**
  * Structured document sections, auto-populated tables, statistical charts, and highlighted exception flags (e.g., red for OOS/missing signature, amber for OOT/drift).
  * Editable by the pharmacist with full tracked-changes history.
* **Right Pane (Source Evidence Viewer):**
  * **Value-Level Traceability:** Every generated number, table cell, or factual claim in the Left Pane is a clickable citation.
  * Clicking a citation immediately opens and highlights the exact source line in the Right Pane (e.g., the specific row in the LIMS CSV, the ERP dispatch invoice, or the bounding box on page 142 of the scanned BMR PDF).
* **Sign-Off Gate:**
  * The export/finalize button remains locked until the pharmacist reviews all flagged exceptions and applies their authenticated electronic signature.

---

# Target Document Specifications (The 7 High-Effort Modules)

The system focuses exclusively on **7 high-effort, mandatory GMP documents** (excluding short/trivial forms like 1-page release certificates or automated XML serialization logs). All 7 are universal GMP requirements enforced locally in Algeria by the ANPP and Executive Decree No. 22-247.

---

## Module 1: Batch Manufacturing Record (BMR / Dossier de lot)
* **Effort & Size:** 50–500+ pages; 1–5 days shop-floor entry + 2–6 hours QA reconciliation.
* **UI Inputs:** Product code, Batch number (Lot N°), Production & Packaging line IDs.
* **Data/Files Needed:** Master Batch Record (MBR) template, scanned shop-floor BMR PDFs (or MES logs), ERP material issue logs, equipment cleaning/calibration logs, label reconciliation sheets.
* **Processing Required:**
  * OCR + handwriting recognition for timestamps, weights, IPC values, and operator initials.
  * Rule-based ALCOA+ compliance engine (blank fields, date sequences, strike-throughs, calibration validity).
  * Mass-balance and label-yield calculator.
* **Generated Output:** Compiled, indexed BMR packet + **Exception Summary Report** (Review-by-Exception) flagging only anomalies, missing signatures, or out-of-range steps.

## Module 2: QC Laboratory Dossier & Certificate of Analysis (CoA)
* **Effort & Size:** 1–3 pages (CoA) + 20–80 pages (raw QC file); 1–5 days.
* **UI Inputs:** Batch number (Lot N°), material type (Raw Material vs. Finished Product), pharmacopeia standard (EP, USP, or internal AMM spec).
* **Data/Files Needed:** Approved Product Specification Sheet, raw instrument exports (HPLC/GC chromatograms, UV-Vis, Karl Fischer, dissolution CSV/PDFs), reference standard certificates, analyst qualification matrix.
* **Processing Required:**
  * Deterministic formula engine (assay potency, relative retention times, impurity percentages directly from raw peak areas).
  * Specification comparator auto-flagging Out-of-Specification (OOS) or Out-of-Trend (OOT) values.
* **Generated Output:** Standardized CoA + indexed Raw Analytical Dossier linking every result to its chromatogram and instrument ID.

## Module 3: Analytical Method Transfer Protocol & Report
* **Effort & Size:** 15–60 pages (+ raw chromatograms); 2–6 weeks (up to 12 weeks for full revalidation).
* **UI Inputs:** Product & test name, transfer type (Comparative Testing, Co-validation, Full Revalidation), Originating vs. Receiving lab names, acceptance criteria (e.g., $\le 2.0\%$ mean difference, RSD limits).
* **Data/Files Needed:** Originating Method Validation Report (ICH Q2), Standard Analytical Procedure (SOP), paired lab datasets (CSV/Excel from both labs), receiving lab instrument IQ/OQ/PQ records.
* **Processing Required:**
  * Statistical engine (mean, standard deviation, %RSD, two-sample t-test / TOST equivalence test).
  * Two-stage generator: Stage 1 drafts the Transfer Protocol; Stage 2 ingests paired lab data to generate the Final Transfer Report.
* **Generated Output:** ANPP-compliant Transfer Protocol and Final Statistical Transfer Report.

## Module 4: Deviation / OOS Investigation & CAPA Report
* **Effort & Size:** 5–40+ pages; 3–5 days (Phase I) to 15–45 days (Phase II).
* **UI Inputs:** Event category (Lab OOS, Manufacturing Deviation, Equipment Failure, Raw Material), affected batch number(s), discovery timestamp, brief 2–3 sentence incident summary.
* **Data/Files Needed:** BMR & LIMS records for affected batch, equipment maintenance/calibration logs, environmental monitoring data, historical Deviation/CAPA database (past 24 months), ERP batch genealogy.
* **Processing Required:**
  * Chronological timeline reconstructor (operator actions + machine logs + lab timestamps).
  * Semantic search across historical deviations to surface recurring root causes.
  * Impact-assessment logic listing all other batches sharing the same raw material lot or equipment.
* **Generated Output:** Structured Phase I / Phase II Investigation Report (5-Whys / Fishbone root cause draft, impacted batch list, proposed CAPA table with owners/due dates).

## Module 5: Written Quality Unit SOPs (Procédures Opératoires Standardisées)
* **Effort & Size:** 5–25 pages per SOP; 1–3 weeks.
* **UI Inputs:** SOP title, department (QA, QC, Production, Warehouse), trigger (New, Periodic Revision, Regulatory Update), role responsibility matrix.
* **Data/Files Needed:** Company SOP Master Template, previous SOP version (if revising), linked Change Control/CAPA, reference regulatory text (e.g., Decree 22-247, ANPP note) or equipment manual.
* **Processing Required:**
  * Grounded technical writer LLM restricted strictly to uploaded regulatory/equipment sources.
  * Cross-reference checker verifying cited form numbers and sub-SOPs exist and are active.
* **Generated Output:** Formatted SOP Draft + Redline / Change Summary Table + Operator Training Quiz Questions.

## Module 6: Annual Product Quality Review (APQR / RQP)
* **Effort & Size:** 50–250+ pages per product/year; 4–6 weeks per product.
* **UI Inputs:** Product name / AMM registration number, 12-month review period.
* **Data/Files Needed:** ERP Batch Master List (manufactured, rejected, reworked), LIMS Export (all assay, dissolution, impurity, stability results), QMS Export Logs (deviations, OOS, CAPAs, change controls, complaints, recalls, supplier audits), previous year's APQR.
* **Processing Required:**
  * Statistical Process Control (SPC) engine computing control charts, mean, standard deviation, and process capability indices ($C_{pk}$, $P_{pk}$).
  * Trend-detection rules flagging gradual assay drift or rising rejection rates.
* **Generated Output:** Complete APQR document with auto-generated statistical charts, summary tables, and executive conclusions on process stability/revalidation needs.

## Module 7: Post-Release Batch Recall & Withdrawal Dossier
* **Effort & Size:** 10–50+ pages; 24–72 hours (initial alert) + 2–4 weeks (closure).
* **UI Inputs:** Defective batch number(s), defect severity class (Class I, II, III), nature of defect, linked Deviation/Complaint ID.
* **Data/Files Needed:** ERP/WMS Distribution Logs (produced, quarantined, shipped by wholesaler, invoice, date, quantity), ANPP Official Notification Templates, (Stage 2) Wholesaler Return Notes & Destruction Certificates.
* **Processing Required:**
  * Instant batch-genealogy and shipment aggregator mapping 100% of distributed units.
  * Reconciliation calculator: $\text{Manufactured Qty} = \text{Warehouse Quarantine} + \text{Returned Qty} + \text{Unrecovered Qty}$ (% recovery rate).
* **Generated Output:** Stage 1 Emergency Notification Package (ANPP alert + distribution list) and Stage 2 Final Recall Closure Report (reconciliation ledger + root-cause summary).

---

# Compliance, Data Integrity & AI Guardrails

Any developer or AI assistant contributing to this codebase must adhere to the following non-negotiable pharmaceutical engineering rules.

## 1. ALCOA+ Data Integrity Rules
All data handled and generated by the system must satisfy ALCOA+ principles:
* **Attributable:** Every edit, AI generation event, and human approval must log User ID, Role, and Timestamp.
* **Legible & Contemporaneous:** Source files are stored immutably; raw uploads are never overwritten.
* **Original & Accurate:** Deterministic calculations must pull from raw source data, never from LLM-generated text.
* **Complete, Consistent, Enduring, Available:** Full audit trails must be exportable for ANPP, EMA, or FDA inspections.

## 2. AI Hallucination & Safety Guardrails
1. **No LLM Math:** Never prompt an LLM to calculate yields, potency, $C_{pk}$, t-tests, or recall reconciliation percentages. Route all numerical computations to deterministic code (e.g., Python `scipy`/`pandas`) and pass the verified results into the document template.
2. **Mandatory Source Grounding:** Any narrative text generated by an LLM (e.g., Deviation root-cause summary, SOP steps) must include inline citations pointing to specific document IDs, page numbers, or database row IDs. If source data is missing, the AI must output `[MISSING DATA - PHARMACIST INPUT REQUIRED]` rather than guessing.
3. **No Autonomous Disposition:** The system must never output "Batch Approved" or "Batch Released" on its own. It may only output statuses such as `Draft Ready for QA Review`, `Exceptions Detected`, or `Pending Pharmacist Sign-Off`.

## 3. Audit Trail & Versioning Requirements
* **Immutable Audit Log:** Track every action: `FILE_UPLOADED`, `OCR_EXTRACTED`, `RULE_CHECK_FAILED`, `AI_DRAFT_GENERATED`, `HUMAN_EDITED`, `EXCEPTION_RESOLVED`, `PHARMACIST_SIGNED`.
* **Template Version Control:** Master Batch Records (MBRs), Product Specifications, and SOP Templates must be strictly versioned so that historical reports always reference the exact specification active on the date of manufacture.

---

## Deployed Production Stack (Kodikos 3.0)

| Layer | Technology | Hosting / Endpoint |
| :--- | :--- | :--- |
| **Frontend UI** | Next.js 15 (App Router, TypeScript, Tailwind CSS) | Vercel — https://pharmadoss.vercel.app |
| **Backend Orchestrator & PDF Studio** | NestJS 11 (TypeScript, PDFKit A4 Engine, SheetJS .xlsx/.csv, JSON Store) | Render — https://pharmadoss-backend.onrender.com |
| **AI 7-Pipeline RAG Microservice** | Python 3.12+ (SQLite TF-IDF Dual-Mode Retriever + Deterministic Tools + 9-Step Orchestrator) | Render — https://kodikos-kukm.onrender.com |
| **Design System & Prototype** | Figma (1440px Desktop, 1024px Tablet, 390px Mobile + Interactive Prototype) | https://www.figma.com/design/1bixUJG57bpSng1udroArP/Untitled?node-id=3-4 |