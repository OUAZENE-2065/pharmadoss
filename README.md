# PharmaDoss — Pharmaceutical GMP Quality Documentation Copilot

> **Synthetic Demo Notice / Données Synthétiques :** All batch numbers, analytical measurements, personas, and logs in this repository are **100% synthetic** and created strictly for **Kodikos 3.0** hackathon evaluation.

**PharmaDoss** is an internal B2B GMP documentation and verification workbench designed for **QA Pharmacists**, **QC Pharmacists**, and **Pharmacist Technical Directors (*Pharmaciens Directeurs Techniques / QP*)** in Algerian pharmaceutical manufacturing facilities—aligned with **Executive Decree No. 22-247**, **ANPP Guide Gd-DVIV01/V01 (Note 09-2026 & Note N° 34-2026)**, **Law No. 18-07 (ANPDP)**, **ALCOA+**, and **Law No. 26-02** boundaries.

---

## Live Demo, Deployment & Submission Links

- **Live Web App (Frontend — Vercel):** https://pharmadoss.vercel.app
- **Live Orchestration API (Backend — Render):** https://pharmadoss-backend.onrender.com
- **Live 7-Pipeline AI RAG Microservice (Render):** https://kodikos-kukm.onrender.com
- **Demo Video (Google Drive):** https://drive.google.com/file/d/1b5BkI-JFQgSXLT2GHPgvYRWdQexu9HmZ/view?usp=sharing
- **Figma Design, Responsive & Prototype:** https://www.figma.com/design/1bixUJG57bpSng1udroArP/Untitled?node-id=3-4&t=7qcR5wTkQq70Fci3-1
- **Repository:** https://github.com/OUAZENE-2065/pharmadoss

---

## Repository Structure

```text
pharmadoss/
├── frontend/      # Next.js 15 App Router UI (TypeScript + Tailwind CSS, port 3000)
├── backend/       # NestJS 11 API, deterministic GMP engine, JSON storage & A4 PDFKit exporter (port 4000)
├── ai-service/    # Python 3.12+ 7-pipeline GMP RAG microservice (Docker-ready, port 8000)
│   ├── src/rag/       # Dual-mode SQLite TF-IDF retriever, 9-step orchestrator & HTTP API
│   ├── gmp_datasets/  # Curated GMP & regulatory corpus ingested by the RAG service
│   ├── Dockerfile
│   └── requirements.txt
├── docs/          # Technical specification, Business Evidence Pack & Marketing Outreach Pack
│   ├── TECHNICAL_DOCUMENT.md       # Complete system architecture, 7-module specs & compliance rules
│   ├── Business_Evidence_Pack.pdf  # Customer validation, pricing, market sizing, GTM & legal map
│   ├── Marketing_Outreach_Pack.pdf # Positioning, 2-pillar outreach strategy & LinkedIn proof
│   └── linkedin-outreach-proof.jpg # Outreach proof screenshot to Algerian medicine fabricators
└── sample-data/   # Ready-to-run synthetic .csv / .xlsx demo files for all 7 modules
```

---

## Key Capabilities

1. **7 GMP Documentary Modules**
   - **M1 — Batch Manufacturing Record (`pipeline_bmr_review`)**: Mass-balance yield verification, equipment calibration expiry checks, and operator-note anomaly detection.
   - **M2 — QC Laboratory & CoA (`pipeline_qc_coa`)**: Assay/dissolution limit verification (`Q >= 80%`) and OOS Phase I/II review drafting.
   - **M3 — Analytical Method Transfer (`pipeline_method_transfer`)**: Originating vs. receiving lab replicate comparison (mean, SD, `%RSD`, delta) under locked acceptance criteria.
   - **M4 — Deviation & CAPA (`pipeline_deviation_capa`)**: Cross-system timeline synthesis (MES/LIMS/QMS/ERP), API genealogy tracking, and hypothesis tagging for pharmacist review.
   - **M5 — Written Quality SOPs (`pipeline_sop_authoring`)**: Retired-form detection, RACI consistency checks, and structured SOP authoring.
   - **M6 — Annual Product Quality Review (`pipeline_apqr`)**: Shewhart `UCL/CL/LCL`, `Cpk`/`Ppk` capability metrics, `n < 30` statistical gate, and completeness checks.
   - **M7 — Batch Recall / ANPP (`pipeline_batch_recall`)**: Deterministic mass-balance reconciliation (`Manufactured = Quarantined + Returned + Unrecovered`) aligned with ANPP Guide `Gd-DVIV01/V01`.
2. **Real-Time Live A4 PDF Studio (`Éditeur A4 temps réel`)**
   - Edit document titles, headers, footers, fonts (`Helvetica`, `Times-Roman`, `Courier`), hex palette, body size, section paragraphs, and dynamic tables directly on a live A4 sheet preview, then download a synchronized PDF via PDFKit.
3. **Runtime AI Service Connector (`Service IA`)**
   - Switch dynamically between local **Deterministic + Synthetic Demo (`mock`)** and the **Live Python AI RAG Service (`live`)**—pointing directly to our hosted Render deployment (**`https://kodikos-kukm.onrender.com`**) or local `http://localhost:8000`—with live status reflection in the top compliance banner.
4. **Portable PC Folder & JSON Persistence**
   - Configure a local folder path to export portable per-run `.json` dossiers, manage archived runs, and maintain an append-only ALCOA+ audit log without external database setup.

---

## Quick Start (Under 3 Minutes)

### Prerequisites
- **Node.js** `>= 20.x` and **npm** `>= 10.x`
- **Python** `>= 3.11` (for running `ai-service` locally; optional if connecting to a hosted Render URL or using built-in `mock` mode)

### Option A — Full 3-Service Stack (UI + Backend + Python AI RAG Service)

#### 1. Start the Python AI RAG Service (`http://localhost:8000`)
```bash
cd ai-service
pip install -r requirements.txt
# Windows PowerShell:
$env:PYTHONPATH="src"; python -m rag.api
# macOS / Linux:
# PYTHONPATH=src python3 -m rag.api
```
*(Or via Docker: `docker build -t pharmadoss-ai ./ai-service && docker run -p 8000:8000 pharmadoss-ai`)*  
*Note: `QWEN_API_KEY` / `DASHSCOPE_API_KEY` is optional; when unset, `ai-service` automatically executes deterministic RAG synthesis templates with citations.*

#### 2. Start the NestJS Backend (`http://localhost:4000`)
```bash
cd backend
npm install
npm run start:dev
```
*(Production mode: `npm run build && npm run start`)*

#### 3. Start the Next.js Frontend (`http://localhost:3000`)
```bash
cd frontend
npm install
npm run dev
```
*(Production mode: `npm run build && npm run start`)*

#### 4. Connect & Test End-to-End
1. Open **`http://localhost:3000`**.
2. Click the **AI RAG (`Service IA`)** button in the header, select **`live`**, keep the pre-filled hosted URL **`https://kodikos-kukm.onrender.com`** (or enter `http://localhost:8000` if running `ai-service/` locally), click **Test Health**, and save. *(Alternatively, leave in `mock` mode for instant standalone Node.js verification.)*
3. Choose any of the **7 GMP Modules**, click **Charger l’échantillon synthétique / Load Synthetic Sample**, inspect cited evidence and exceptions across the split pane, edit the dossier in **Live A4 Studio**, export PDF/CSV, and confirm **Pharmacist Review Sign-Off**.

---

## Environment Configuration

Copy the `.env.example` inside each folder if customizing defaults (all services work out-of-the-box with zero `.env` setup):

| Service | File | Variables | Default |
| :--- | :--- | :--- | :--- |
| **Frontend** | [`frontend/.env.example`](frontend/.env.example) | `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000` |
| **Backend** | [`backend/.env.example`](backend/.env.example) | `PORT`, `AI_MODE` (`mock` \| `live`), `AI_BASE_URL`, `PHARMADOSS_DATA_DIR` | `4000`, `mock`, `https://kodikos-kukm.onrender.com` |
| **AI Service** | [`ai-service/.env.example`](ai-service/.env.example) | `PORT`, `QWEN_API_KEY` *(optional)*, `QWEN_BASE_URL`, `QWEN_MODEL` | `8000` |

---

## AI Service API Contract (`ai-service/`)

- **Live Deployed RAG Endpoint:** `https://kodikos-kukm.onrender.com` (`GET /health` -> `{"status": "ok", "service": "gmp-7-pipeline-rag"}`)

The NestJS backend (`backend/src/ai-bridge/ai-bridge.service.ts`) integrates with `ai-service/` over HTTP:

- **`GET /health`** -> `{"status": "ok", "service": "gmp-7-pipeline-rag"}`
- **`POST /run`** — Accepts `{ pipeline_id, inputs, actor_id, actor_role }` for the 7 pipelines:
  1. `pipeline_bmr_review` (`product_code`, `batch_number`, opt: `input_qty`, `output_qty`, `waste_qty`)
  2. `pipeline_qc_coa` (`batch_number`, `material_type`, opt: `measured`, `spec_min`, `spec_max`)
  3. `pipeline_method_transfer` (`product_code`, `test_name`, opt: `originating_vals`, `receiving_vals`)
  4. `pipeline_deviation_capa` (`event_category`, `batch_number`)
  5. `pipeline_sop_authoring` (`sop_title`, `department`)
  6. `pipeline_apqr` (`product_code`, `review_period`, opt: `values`, `lsl`, `usl`)
  7. `pipeline_batch_recall` (`batch_number`, `severity_class`, opt: `produced`, `in_house`, `returned`, `quarantined`, `destroyed`)
- **`POST /sign-off`** — Records internal pharmacist review against `{ snapshot_id, actor_id, actor_role }`.

---

## Automated Verification & Tests

```bash
# 1. Backend build + deterministic & PDF studio unit tests
cd backend
npm run build
npm test

# 2. Frontend production build & TypeScript check
cd ../frontend
npm run build

# 3. AI service module sanity check (from ai-service/)
cd ../ai-service
# PowerShell: $env:PYTHONPATH="src"; python -c "import rag.api; print('OK')"
# bash:       PYTHONPATH=src python3 -c "import rag.api; print('OK')"
```

---

## Compliance & Verification Guardrails

- **Human-in-the-Loop Only:** Deterministic verification (`DETERMINISTIC`) is strictly separated from AI narrative/rag synthesis (`AI`). The system uses draft/review statuses (`"Draft Ready for QA Review"`, `"Exceptions Detected"`, `"Pending Pharmacist Sign-Off"`, `"Draft Blocked - Verification Failed"`) and **never** outputs automated `"Batch Approved"` or `"Batch Released"` dispositions.
- **Internal Sign-Off vs. Law No. 26-02:** Pharmacist review confirmation enforces separation of duties (Executive Decree No. 22-247) and logs `PHARMACIST_REVIEW_CONFIRMED` as an **internal workflow gate**, explicitly distinguished from a qualified electronic signature under Algerian **Law No. 26-02**.
- **ALCOA+ Traceability:** Original uploaded inputs, generated titles/tables, exception dismissal rationales, and section edits preserve original values in the audit trail.

---

## Sample Datasets (`/sample-data`)

- [`sample-data/synthetic_bmr_lot089.csv`](sample-data/synthetic_bmr_lot089.csv) & [`.xlsx`](sample-data/synthetic_bmr_lot089.xlsx) — **M1 (BMR)**
- [`sample-data/synthetic_qc_assay_lot089.csv`](sample-data/synthetic_qc_assay_lot089.csv) — **M2 (QC / CoA)**
- [`sample-data/synthetic_method_transfer_lot089.csv`](sample-data/synthetic_method_transfer_lot089.csv) — **M3 (Method Transfer)**
- [`sample-data/synthetic_deviation_dev087.csv`](sample-data/synthetic_deviation_dev087.csv) — **M4 (Deviation / CAPA)**
- [`sample-data/synthetic_sop_qa014.csv`](sample-data/synthetic_sop_qa014.csv) — **M5 (Quality SOPs)**
- [`sample-data/synthetic_apqr_pct2026.csv`](sample-data/synthetic_apqr_pct2026.csv) — **M6 (APQR)**
- [`sample-data/synthetic_recall_wholesalers.csv`](sample-data/synthetic_recall_wholesalers.csv) — **M7 (Recall / ANPP)**

---

## Kodikos 3.0 Submission & Documentation Links

- **Live Deployed Application (Vercel):** https://pharmadoss.vercel.app
- **Demo Video (Google Drive):** https://drive.google.com/file/d/1b5BkI-JFQgSXLT2GHPgvYRWdQexu9HmZ/view?usp=sharing
- **Figma UI/UX, Responsive & Prototype:** https://www.figma.com/design/1bixUJG57bpSng1udroArP/Untitled?node-id=3-4&t=7qcR5wTkQq70Fci3-1
- **Technical Specification Document:** [`docs/TECHNICAL_DOCUMENT.md`](docs/TECHNICAL_DOCUMENT.md)
- **Business Evidence Pack (Criteria 1–6):** [`docs/Business_Evidence_Pack.pdf`](docs/Business_Evidence_Pack.pdf)
- **Marketing & Outreach Pack (2-Page Strategy + Proof):** [`docs/Marketing_Outreach_Pack.pdf`](docs/Marketing_Outreach_Pack.pdf)

---

## Mandatory Kodikos 3.0 Declarations

### Open-Source Libraries Used
- **Backend (`NestJS`):** `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs`, `multer`, `xlsx` (SheetJS), `pdfkit`, `typescript`
- **Frontend (`Next.js`):** `next`, `react`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`
- **AI Service (`Python`):** Python Standard Library (`http.server`, `sqlite3`, `json`, `csv`, `re`), `python-docx`, `pandas`, `numpy`

### AI Coding Tools Used
- **Google Antigravity** (agentic IDE assistant) was used to scaffold, integrate, verify, and document the application, deterministic tests, synthetic sample datasets, and repository documentation.
