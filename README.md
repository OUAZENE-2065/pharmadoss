# PharmaDoss — Pharmaceutical GMP Quality Documentation Copilot

> **Synthetic Demo Notice / Données Synthétiques :** All batch identifiers, analytical measurements, personas, and logs included in this repository are strictly **synthetic** for Kodikos 3.0 hackathon evaluation.

An internal B2B SaaS workbench supporting **QA Pharmacists**, **QC Pharmacists**, and **Pharmacist Technical Directors (*Pharmaciens Directeurs Techniques*)** in Algerian pharmaceutical manufacturing facilities under **Executive Decree No. 22-247**, **ANPP Guide Gd-DVIV01/V01 (Note 09-2026)**, and **Law No. 26-02** boundaries.

---

## Architecture Overview

- **`/backend`** — Modular **NestJS** REST API (TypeScript, port `4000`). Uses an in-memory map persisted automatically to `backend/data/store.json` and `backend/data/audit.json` (zero database required) plus immutable uploaded source storage in `backend/data/uploads/{runId}/`.
- **`/frontend`** — **Next.js** App Router UI (TypeScript + Tailwind CSS + centralized CSS custom properties in `src/app/globals.css`, port `3000`).
- **`/sample-data`** — Synthetic `.csv` and `.xlsx` files ready for 1-click judge testing.

### Non-Negotiable GMP & Kodikos Compliance Guardrails
- **Human-in-the-Loop Only:** Deterministic checks (`DETERMINISTIC`) are separated from narrative suggestions (`AI`). Never outputs `"Batch Approved"` or `"Batch Released"`.
- **Internal Reviewer Sign-Off Gate:** Final review emits `PHARMACIST_REVIEW_CONFIRMED` and is explicitly marked as an internal QA gate, **not** a legally qualified electronic signature under Algerian Law No. 26-02.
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

- [`sample-data/synthetic_bmr_lot089.csv`](sample-data/synthetic_bmr_lot089.csv) & [`sample-data/synthetic_bmr_lot089.xlsx`](sample-data/synthetic_bmr_lot089.xlsx) — Module 1 BMR batch log featuring expired equipment calibration (`EQ-BAL-04`) and an operator note citing an unlogged 20-minute press readjustment.
- [`sample-data/synthetic_qc_assay_lot089.csv`](sample-data/synthetic_qc_assay_lot089.csv) — Module 2 QC assay/dissolution ledger with an OOS dissolution reading (`74.0%`, limit `Q >= 80%`).
- [`sample-data/synthetic_recall_wholesalers.csv`](sample-data/synthetic_recall_wholesalers.csv) — Module 7 distributor shipment & return ledger aligned with ANPP Guide `Gd-DVIV01/V01`.

---

## Mandatory Kodikos 3.0 Declarations

### Open-Source Libraries Used
- **Backend:** `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`, `multer`, `xlsx` (SheetJS), `pdfkit`, `typescript`
- **Frontend:** `next`, `react`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`

### AI Coding Tools Used
- **Google Antigravity** (agentic IDE assistant) was used to scaffold, implement, and verify the NestJS backend, Next.js frontend, synthetic sample files, and documentation.
