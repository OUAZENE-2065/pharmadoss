# PharmaDoss — Pharmaceutical GMP Quality Documentation Copilot

> **Synthetic Demo Notice / Données Synthétiques :** All batch identifiers, analytical measurements, personas, and logs included in this repository are strictly **synthetic** for Kodikos 3.0 hackathon evaluation.

An internal B2B SaaS workbench supporting **QA Pharmacists**, **QC Pharmacists**, and **Pharmacist Technical Directors (*Pharmaciens Directeurs Techniques*)** in Algerian pharmaceutical manufacturing facilities under **Executive Decree No. 22-247**, **ANPP Guide Gd-DVIV01/V01 (Note 09-2026)**, and **Law No. 26-02** boundaries.

---

## Architecture Overview

- **`/backend`** — Modular **NestJS** REST API (TypeScript, port `4000`). Uses an in-memory map persisted automatically to `backend/data/store.json` and `backend/data/audit.json` (zero database required) plus immutable uploaded source storage in `backend/data/uploads/{runId}/`.
- **`/frontend`** — **Next.js** App Router UI (TypeScript + Tailwind CSS + centralized CSS custom properties in `src/app/globals.css`, port `3000`).
- **`/sample-data`** — Synthetic `.csv` and `.xlsx` files ready for 1-click judge testing.

### Non-Negotiable GMP & Kodikos Compliance Guardrails
- **Human-in-the-Loop Only:** Deterministic checks (`DETERMINISTIC`) are strictly separated from narrative suggestions (`AI`). Allowed system statuses are limited to `"Draft Ready for QA Review"`, `"Exceptions Detected"`, and `"Pending Pharmacist Sign-Off"` — the system never claims automated batch disposition or regulatory clearance.
- **Internal Reviewer Sign-Off Gate:** Final review emits `PHARMACIST_REVIEW_CONFIRMED` (checking Decree No. 22-247 separation-of-duties) and is explicitly marked as an internal QA gate, **not** a legally qualified electronic signature under Algerian Law No. 26-02.
- **Immutable Originals & ALCOA+ Trail:** Uploaded files and original draft text are never overwritten; human edits preserve `original_content`, and dismissing an exception requires a mandatory written reason.
- **Easy Rebranding:** Update `APP_CONFIG.name` in `backend/src/config/app.config.ts` and `frontend/src/config/app.config.ts` plus CSS variables in `frontend/src/app/globals.css`.

---

## Quick Start (Under 3 Minutes)

### Prerequisites
- **Node.js** `>= 20.x` (tested on `v24.14.0`) and **npm** `>= 10.x`

### 1. Start the NestJS Backend (`http://localhost:4000`)

```bash
cd backend
npm install
npm run start:dev
```

*(Or run `npm run build && npm run start` for production mode.)*

### 2. Start the Next.js Frontend (`http://localhost:3000`)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

*(Or run `npm run build && npm run start` for production mode.)*

Open **`http://localhost:3000`** in your browser, toggle **FR / EN** or switch synthetic personas in the top bar, pick any of the **7 GMP Modules**, click **Charger l’échantillon synthétique / Load Synthetic Sample**, and run the end-to-end verification and PDF/CSV export flow.

### 3. Automated Checks & Deterministic Unit Tests

```bash
cd backend
npm run build
npm test
```

Runs Node's built-in test runner (`node --test dist/ai-bridge/deterministic-calc.test.js`) validating pure deterministic GMP math (Module 3 replicate mean/SD/%RSD, Module 6 Shewhart UCL/CL/LCL + Cpk/Ppk + low-$n$ gate, Module 7 mass balance & unrecovered quarantine reconciliation).

---

## Deterministic vs. AI Verification & Benchmark Baseline

| GMP Scope | `DETERMINISTIC` Verification Engine (Exact Rule & Math) | `AI` Engine Scope (`AI_MODE=mock` / `live`) |
| :--- | :--- | :--- |
| **M1 — BMR / Dossier de lot** | Parses `.csv`/`.xlsx` rows; computes yield vs `[97.0%, 100.5%]`; checks calibration expiry against batch date (`EQ-BAL-04`) | Scans operator notes for unlogged interventions & flags `"UNLOGGED_DEVIATION_IN_NOTES"` with row citation |
| **M2 — QC Laboratory & CoA** | Cross-checks LIMS assay/dissolution readings vs pharmacopeia limits (`Q >= 80%`); computes recovery percentage | Synthesizes Phase I/II OOS review draft referencing failed replicate row |
| **M3 — Analytical Method Transfer** | Locks pre-approved `acceptance_criteria` in `STAGE_2_REPORT`; computes originating vs receiving mean, SD, `%RSD`, and delta | Drafts comparative protocol / stage-2 conclusion narrative with cell-level links |
| **M4 — Deviation & CAPA** | Parses MES/LIMS/QMS/ERP timeline; tracks shared API genealogy (`affected_batch_ids`); keeps CAPA owner unassigned (`[MISSING DATA]`) | Proposes candidate root causes strictly tagged as `"Hypotheses for Pharmacist Review"` |
| **M5 — Written Quality SOPs** | Regex-scans uploaded SOP matrix/revisions for retired forms (`FR-QA-009 v1.0`) & unlinked RACI roles | Drafts structured SOP sections & revision change-summary table |
| **M6 — APQR / RQP** | Computes Shewhart `UCL/CL/LCL`, `Cpk`/`Ppk` from uploaded batch ledger; detects `MISSING_DOSSIER` completeness gaps & `n < 30` statistical caution | Summarizes yearly CAPA trends, recall/deviation correlations & SPC narrative |
| **M7 — Batch Recall (ANPP)** | Enforces exact balance `Manufactured = Quarantined + Returned + Unrecovered` using live `quarantined_units` & wholesale recovery `<= 100%`; emits deterministic-only audit events (`RULE_CHECK_FAILED` / `OCR_EXTRACTED`) | *Not used on Stage 1 / Stage 2 quantitative recall reconciliation* |

**Measured Standalone Baseline (`sample-data/`):**
- **Build & Type Check:** NestJS (`npm run build`) + Next.js production bundle (`npm run build`) clean (`0` errors).
- **Deterministic Test Suite:** `npm test` executes in `< 300 ms` across all arithmetic & statistical invariants (`3/3` passing).
- **Standalone Parse-to-Draft Latency (`AI_MODE=mock`):** Parses real multi-row CSV/XLSX workbooks and renders cited draft sections + PDFKit dossier output locally without external network dependencies.

---

## Environment Variables & HTTP AI Seam Contract

### Backend Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | NestJS HTTP server port |
| `AI_MODE` | `mock` | `mock` runs built-in Algerian-pharma synthetic generation + real CSV/XLSX cell parsing; `live` forwards runs to the AI microservice |
| `AI_BASE_URL` | `http://localhost:8000` | Base URL of the external Python/FastAPI AI service when `AI_MODE=live` |

### Frontend Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000` | NestJS backend origin |

### Standardized AI Service Contract (`AI_MODE=live`)
When `AI_MODE=live`, `POST /api/runs/:moduleId` forwards `multipart/form-data` (`files[]`, `inputs` JSON string, `user` JSON string) to:

```text
POST {AI_BASE_URL}/ai/run/:moduleId
```

Expected JSON response schema:
```json
{
  "module_id": "module_1",
  "status": "Exceptions Detected",
  "is_synthetic_data": true,
  "template_version": "MBR-AMX500-v2.1",
  "summary": {
    "total_checks": 42,
    "deterministic_flags": 1,
    "ai_flags": 1,
    "missing_data_count": 0
  },
  "draft_sections": [
    {
      "section_id": "sec_1",
      "title": "Bilan Matière & Réconciliation",
      "generated_by": "DETERMINISTIC",
      "verified": true,
      "content": "...",
      "tables": [{ "headers": ["..."], "rows": [["..."]] }],
      "charts": [],
      "citations": [
        {
          "citation_id": "cit_1",
          "label": "98.4%",
          "source_ref": {
            "file_id": "file_001",
            "file_name": "synthetic_bmr_lot089.csv",
            "location_type": "cell",
            "location": "Sheet1!D4",
            "bounding_box": null
          }
        }
      ]
    }
  ],
  "exceptions": [
    {
      "exception_id": "exp_01",
      "source_engine": "AI",
      "severity": "HIGH",
      "category": "UNLOGGED_DEVIATION_IN_NOTES",
      "title": "...",
      "description": "...",
      "suggested_action": "...",
      "confidence": 0.91,
      "verified": false,
      "source_ref": {
        "file_id": "file_001",
        "file_name": "synthetic_bmr_lot089.csv",
        "location_type": "row",
        "location": "6",
        "bounding_box": null
      }
    }
  ],
  "audit_events": [
    { "action": "RULE_CHECK_FAILED", "timestamp": "2026-12-04T10:00:00Z", "details": "..." }
  ]
}
```

Allowed enums enforced by backend & frontend:
- `status`: `"Draft Ready for QA Review"` | `"Exceptions Detected"` | `"Pending Pharmacist Sign-Off"`
- `source_engine`: `"DETERMINISTIC"` | `"AI"`
- `severity`: `"HIGH"` | `"MEDIUM"` | `"LOW"`
- `location_type`: `"row"` | `"cell"` | `"pdf_page"`

---

## Sample Demo Files (`/sample-data`)

- [`sample-data/synthetic_bmr_lot089.csv`](sample-data/synthetic_bmr_lot089.csv) & [`sample-data/synthetic_bmr_lot089.xlsx`](sample-data/synthetic_bmr_lot089.xlsx) — **Module 1 (BMR):** Batch manufacturing & calibration log featuring expired scale `EQ-BAL-04` and an operator note citing an unlogged 20-minute press readjustment.
- [`sample-data/synthetic_qc_assay_lot089.csv`](sample-data/synthetic_qc_assay_lot089.csv) — **Module 2 (QC / CoA):** Assay & dissolution ledger with an OOS dissolution reading (`74.0%`, limit `Q >= 80%`).
- [`sample-data/synthetic_method_transfer_lot089.csv`](sample-data/synthetic_method_transfer_lot089.csv) — **Module 3 (Method Transfer):** Paired 6-replicate HPLC assay results between originating lab `LAB-DZ-01` and receiving lab `LAB-DZ-02`.
- [`sample-data/synthetic_deviation_dev087.csv`](sample-data/synthetic_deviation_dev087.csv) — **Module 4 (Deviation / CAPA):** Timestamped MES/LIMS/QMS/ERP chronology and shared API genealogy (`LOT-2026-089`, `LOT-2026-090`).
- [`sample-data/synthetic_sop_qa014.csv`](sample-data/synthetic_sop_qa014.csv) — **Module 5 (Quality SOPs):** SOP control matrix referencing retired form `FR-QA-009 v1.0` alongside active RACI roles.
- [`sample-data/synthetic_apqr_pct2026.csv`](sample-data/synthetic_apqr_pct2026.csv) — **Module 6 (APQR):** 8-batch review dataset (Jan–Nov 2026) with `LOT-2026-118` flagged `MISSING_DOSSIER` for completeness-gate testing.
- [`sample-data/synthetic_recall_wholesalers.csv`](sample-data/synthetic_recall_wholesalers.csv) — **Module 7 (Recall / ANPP):** Distributor shipment & return ledger aligned with ANPP Guide `Gd-DVIV01/V01`.

---

## Kodikos 3.0 Submission Artifacts & Links

- **Figma UI/UX Prototype:** [PharmaDoss Figma Design (`1bixUJG57bpSng1udroArP`)](https://www.figma.com/design/1bixUJG57bpSng1udroArP)
- **Pitch Deck:** _Add final Kodikos 3.0 pitch deck link before submission_
- **Live Walkthrough Video:** _Add final 3-minute demo video link before submission_

---

## Mandatory Kodikos 3.0 Declarations

### Open-Source Libraries Used
- **Backend:** `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`, `multer`, `xlsx` (SheetJS), `pdfkit`, `typescript`
- **Frontend:** `next`, `react`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`

### AI Coding Tools Used
- **Google Antigravity** (agentic IDE assistant) was used to scaffold, implement, and verify the NestJS backend, Next.js frontend, deterministic tests, synthetic sample files, and documentation.
