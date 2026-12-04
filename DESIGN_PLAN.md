# Design Plan: Pharmacist GMP Documentation & Evidence Workbench (Algeria)

## 1. Root-Folder Grounding & Scope Boundaries

This design plan synthesizes all specifications and data definitions in the workspace root folder:
- [Spécification_des_besoins_7_modules_documentaires_pour_pharmaciens.pdf](file:///c:/Users/acer%20i7/Programation/2026/kodikos/Sp%C3%A9cification_des_besoins_7_modules_documentaires_pour_pharmaciens.pdf) (Revised 4 Dec 2026)
- [Algerian_Pharma_Research_Updated_Verified.pdf](file:///c:/Users/acer%20i7/Programation/2026/kodikos/Algerian_Pharma_Research_Updated_Verified.pdf) (4 Dec 2026)
- [gmp_datasets_manifest.csv](file:///c:/Users/acer%20i7/Programation/2026/kodikos/gmp_datasets_manifest.csv) · [fetch_gmp_datasets.py](file:///c:/Users/acer%20i7/Programation/2026/kodikos/fetch_gmp_datasets.py) · [extract_r_benchmarks.R](file:///c:/Users/acer%20i7/Programation/2026/kodikos/extract_r_benchmarks.R)

### Critical Architectural & Regulatory Rules
1. **Two-Layer Architecture (EU GMP Annex 22 Direction):**
   - **Deterministic Core:** Data ingestion (ERP/LIMS/QMS/MES/WMS CSV & Excel first), rule validation, calculations, statistical checks (`VCA`/`ILS`/`expirest`/`qcc`), cross-checks, and provenance indexing.
   - **LLM Narrative Layer:** Drafts narrative summaries **strictly from retrieved, authorized records** with inline provenance citations. Never affirms an OOS root cause, never invents values, and never approves or releases a batch.
2. **Pharmacist Retains Authority (Law No. 26-02 & Decree No. 22-247):**
   - The system generates drafts and exception lists; **only the authorized pharmacist / Quality Unit approves and signs**. Qualified electronic signatures follow **Law No. 26-02 of 17 February 2026** (which repeals Law 15-04).
3. **Explicit Exclusions from Initial Scope:**
   - **Removed:** Serialization, aggregation, EPCIS mandates, separate batch-release checklist / certificate / serialization log modules, and any unverified preparation-time or page-count promises.
   - **Spreadsheets Before Scans:** Prioritize structured CSV/Excel exports from ERP, LIMS, QMS, MES, and WMS; defer handwritten/Arabic/French OCR to Phase 2 (with explicit confidence scores and human verification flags).

---

## 2. Shared Data Model & Universal Two-Pane Pattern

### 2.1 Shared Master Reference Data (Entered Once, Reused Across Modules 1–7)
- Product list with ANPP registration number (`N° DE` / `AMM`) and dosage form/strength
- Approved specifications and Master Batch Records (theoretical yield, limits)
- Equipment registry and calibration/cleaning status
- Role matrix (Executes / Verifies / Approves — separation of duties)
- Unified identifier schema (Product, Batch/Lot, Material Lot, Equipment) and ALCOA+ audit trail

### 2.2 Consistent Two-Pane Interface Across All 7 Modules
| Left Pane: Controlled Draft / Report | Right Pane: Source-Evidence Viewer |
| :--- | :--- |
| Structured sections, extracted tables, SPC/trend charts, editable fields, unresolved exceptions, reviewer comments, and approval status. | Original PDF/Excel/CSV or database record with exact file, page/row/cell highlight, document version, extraction confidence, timestamp, and related records. |

- **Provenance & Correction Audit Trail:** Every generated number links to its exact source (`file + page/cell + version`). Rejecting or editing an extracted value requires a recorded reason while preserving the original value in the audit trail.

---

## 3. Module Specifications & Build Sequence

### Suggested Implementation Order
1. **Foundation:** Shared Master Reference Data, Source-Evidence Provenance Linking, and ALCOA+ Audit Trail.
2. **Phase 1 Core (`Modules 1 & 4`):** High-frequency batch review and high-value investigation assembly.
3. **Phase 2 QC & Governance (`Modules 2 & 5`):** Analytical cross-checking and controlled SOP revision.
4. **Phase 3 Specialized & Periodic (`Modules 3, 6 & 7`):** Method transfer statistics, product-by-product APQR, and ANPP recall dossier.

### Module Summary Matrix
| Module | Primary Inputs | Deterministic Rules & Outputs | Human / AI Boundary |
| :--- | :--- | :--- | :--- |
| **1. BMR Compilation & Audit** | Product code, lot #, lines, ERP/MES/Excel exports, master BMR, cleaning/calibration logs, label reconciliation | Rule checks (blanks, date order, cross-outs, calibration validity at use date), mass balance & label yield; outputs **Indexed Dossier + Exception Report** | OCR handwritten values marked *Unverified*; replaces separate checklist |
| **2. QC Dossier & CoA** | Lot #, material type, approved spec, LIMS/instrument exports, reference standards, analyst matrix | Spec comparator (OOS/OOT flags), **cross-check / recoupement** (flags discrepancies without silently overwriting validated LIMS results), optional ANPP sampling table check | AI never invents or alters lab results; outputs draft CoA + raw-data index |
| **3. Method Transfer** | Product/test, SU & RU labs, method/version, validation report, paired lab datasets | Predefined deterministic statistics (mean, SD, %RSD, t-test / TOST via isolated R oracle); 2-stage output (**Protocol before testing**, **Report after**) | Scientific lead locks acceptance criteria before results are examined |
| **4. Deviation / OOS & CAPA** | Event category, lots, discovery timestamp, BMR/LIMS/maintenance/env logs, 24-mo history, ERP genealogy | Deterministic **event chronology** + **impact assessment** (shared raw material or equipment lots) + cited search of past deviations | Root cause stays blank or labeled **« Hypothèses à examiner par le pharmacien »** |
| **5. Quality Unit SOPs** | SOP title/ID, dept, trigger, approved template, prior version, CC/CAPA, Decree 22-247 / ANPP notes | Deterministic **broken-reference checker** & **redline version diff**; grounded step-by-step draft | Must not invent regulatory rules or unapproved process steps |
| **6. APQR / RQP** | Product/AMM, review period, ERP batch list, LIMS, QMS logs, prior APQR | **Data Completeness Gate** (blocks output if batches/fields missing), SPC charts + Cpk/Ppk with small-lot-count warning, drift rules | Build product by product; pharmacist confirms revalidation recommendation |
| **7. Recall & Withdrawal** | Lots, defect, **ANPP severity class (Guide Gd-DVIV01/V01 / Note 09-2026)**, ERP/WMS dispatches, returns/destruction | Distributor/region map, **quantity reconciliation** (`Fabriqué = En quarantaine + Retourné + Non récupéré`), Stage 1 emergency notice + Stage 2 closure | Official ANPP template populated deterministically (not LLM-written); human approves |

---

## 4. Three Candidate HTML/CSS Design Directions

All three prototypes implement the **Two-Pane Draft + Source-Evidence Viewer**, **Provenance Links**, **ALCOA+ Correction Modal**, and **Modern Web Guidance** accessibility patterns (semantic landmarks, keyboard tabs, `@container` tables, native `<dialog>`, light/dark & Forced Colors support):

1. **[design-1-clinical-cockpit.html](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-1-clinical-cockpit.html)** ([design-1.css](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-1.css)) — **Clinical Cockpit:** Left 7-module rail + Top Shared Master Context Bar + Split Two-Pane Workspace (Left: Module Draft/Exception Table; Right: Live Source-Evidence Cell Inspector).
2. **[design-2-regulatory-dossier.html](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-2-regulatory-dossier.html)** ([design-2.css](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-2.css)) — **Regulatory Dossier:** Editorial archival Swiss-grid layout in French with formal ANPP/Decree 22-247 draft sheet on the left and clickable Provenance & Regulatory Evidence Rail on the right.
3. **[design-3-traceability-bento.html](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-3-traceability-bento.html)** ([design-3.css](file:///c:/Users/acer%20i7/Programation/2026/kodikos/design-3.css)) — **Modular Traceability Bento:** Build-order stepper (Foundation → Mods 1 & 4 → Mods 2 & 5 → Mods 3, 6 & 7) + Two-Pane Bento cards featuring Module 1 Exception Report, Module 4 Hypotheses, Module 6 Completeness Gate, and Module 7 ANPP Reconciliation.
