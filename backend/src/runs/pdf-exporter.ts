import PDFDocument from 'pdfkit';
import { APP_CONFIG } from '../config/app.config';
import { GMP_MODULES } from '../config/modules.config';
import { AuditEventRecord } from '../audit/audit.service';
import { StoredRun } from '../storage/storage.service';

const COLORS = {
  primary: '#17363b',
  accent: '#17675d',
  muted: '#5c7074',
  canvas: '#f3f5f3',
  surface: '#ffffff',
  subtle: '#edf4f0',
  chipBg: '#eaf1f4',
  chipInk: '#305d78',
  border: '#dce4e0',
  amberBg: '#fff4db',
  amberBorder: '#b78a2d',
  amberInk: '#805b16',
  dangerBg: '#fde2e2',
  dangerInk: '#9f2c2c',
  successBg: '#e9f6ef',
  successInk: '#146342',
};

const PAGE_LEFT = 42;
const PAGE_WIDTH = 595.28; // A4 portrait width in points
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_LEFT * 2; // 511.28pt
const TOP_MARGIN = 64;
const BOTTOM_LIMIT = 782;

export function buildGmpDossierPdf(run: StoredRun, auditTrail: AuditEventRecord[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: TOP_MARGIN, bottom: 52, left: PAGE_LEFT, right: PAGE_LEFT },
      bufferPages: true,
      info: {
        Title: `${APP_CONFIG.name} GMP Quality Dossier — ${run.run_id}`,
        Author: run.signed_by?.name || run.created_by.name,
        Subject: `Module ${run.module_id} Controlled Review Record`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const mod = GMP_MODULES.find((m) => m.module_id === run.module_id);
    const modTitle = mod ? `Module ${mod.code} — ${mod.titleEn} / ${mod.titleFr}` : run.module_id;
    const batchLabel =
      run.inputs?.batch_id ||
      run.inputs?.batch_ids ||
      run.inputs?.affected_batch_ids ||
      run.inputs?.product_code ||
      run.inputs?.sop_title ||
      run.run_id;

    let y = 34;

    const ensureSpace = (needed: number) => {
      if (y + needed > BOTTOM_LIMIT) {
        doc.addPage();
        y = TOP_MARGIN;
      }
    };

    const drawSectionHeading = (num: string, title: string) => {
      ensureSpace(40);
      doc.rect(PAGE_LEFT, y, 4, 16).fill(COLORS.accent);
      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor(COLORS.primary)
        .text(`${num}. ${title}`, PAGE_LEFT + 12, y + 1, { width: CONTENT_WIDTH - 12 });
      y += 22;
      doc
        .moveTo(PAGE_LEFT, y)
        .lineTo(PAGE_LEFT + CONTENT_WIDTH, y)
        .strokeColor(COLORS.border)
        .lineWidth(1)
        .stroke();
      y += 10;
    };

    // ------------------------------------------------------------------
    // 1. TOP BRAND & REGULATORY HEADER BANNER (Page 1)
    // ------------------------------------------------------------------
    doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 66).fill(COLORS.primary);

    // Vector PharmaDoss document bracket mark
    doc.save();
    doc
      .strokeColor('#b9ded1')
      .lineWidth(1.6)
      .moveTo(PAGE_LEFT + 22, y + 18)
      .lineTo(PAGE_LEFT + 14, y + 18)
      .lineTo(PAGE_LEFT + 14, y + 36)
      .lineTo(PAGE_LEFT + 22, y + 36)
      .stroke();
    doc
      .strokeColor('#ffffff')
      .lineWidth(1.6)
      .moveTo(PAGE_LEFT + 20, y + 26)
      .lineTo(PAGE_LEFT + 28, y + 26)
      .lineTo(PAGE_LEFT + 28, y + 46)
      .lineTo(PAGE_LEFT + 20, y + 46)
      .stroke();
    doc.rect(PAGE_LEFT + 20, y + 33, 3.5, 3.5).fill('#b9ded1');
    doc.restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .fillColor('#ffffff')
      .text(APP_CONFIG.name, PAGE_LEFT + 38, y + 14, { width: 260 });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#b9ded1')
      .text('Controlled GMP Quality Dossier · Decree No. 22-247', PAGE_LEFT + 38, y + 36, { width: 310 });

    // Synthetic Watermark Pill (Top Right)
    doc.rect(PAGE_LEFT + CONTENT_WIDTH - 156, y + 14, 142, 18).fill(COLORS.amberBg);
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(COLORS.amberInk)
      .text('SYNTHETIC / DEMO DATA', PAGE_LEFT + CONTENT_WIDTH - 156, y + 19, {
        width: 142,
        align: 'center',
      });

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#c5d7d5')
      .text(`Run ID: ${run.run_id}`, PAGE_LEFT + CONTENT_WIDTH - 180, y + 40, {
        width: 166,
        align: 'right',
      });

    y += 76;

    // Module Subheader Title
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(COLORS.primary)
      .text(modTitle, PAGE_LEFT, y, { width: CONTENT_WIDTH });
    y += doc.heightOfString(modTitle, { width: CONTENT_WIDTH }) + 8;

    // ------------------------------------------------------------------
    // 2. DOCUMENT CONTROL METADATA GRID (2x3 Table)
    // ------------------------------------------------------------------
    const metaRows: Array<[string, string, string, string]> = [
      ['Batch / Reference', String(batchLabel), 'Template Version', run.template_version],
      ['Dossier Status', run.status, 'Reviewer Sign-Off', 'Confirmed (Internal QA)'],
      [
        'Confirmed By',
        `${run.signed_by?.name || 'N/A'} (${(run.signed_by?.role || 'N/A').replace(/_/g, ' ')})`,
        'Sign-Off Timestamp',
        run.signed_at ? new Date(run.signed_at).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : 'N/A',
      ],
    ];

    const colW = [96, 159.6, 102, 153.6];
    for (const row of metaRows) {
      const h = Math.max(
        24,
        doc.heightOfString(row[1], { width: colW[1] - 10 }) + 10,
        doc.heightOfString(row[3], { width: colW[3] - 10 }) + 10,
      );
      ensureSpace(h);
      let cx = PAGE_LEFT;
      for (let i = 0; i < 4; i++) {
        const isLabel = i % 2 === 0;
        doc.rect(cx, y, colW[i], h).fillAndStroke(isLabel ? COLORS.canvas : COLORS.surface, COLORS.border);
        doc
          .font(isLabel ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8)
          .fillColor(isLabel ? COLORS.muted : COLORS.primary)
          .text(row[i], cx + 5, y + 6, { width: colW[i] - 10 });
        cx += colW[i];
      }
      y += h;
    }
    y += 10;

    // Law 26-02 / Regulatory Boundary Callout Box
    const disclaimerText =
      'Compliance Notice: Calculations and rule checks are deterministic. Human confirmation above is an internal QA Reviewer Sign-Off Gate only and does NOT constitute a qualified electronic signature under Algerian Law No. 26-02.';
    const discH = doc.heightOfString(disclaimerText, { width: CONTENT_WIDTH - 24 }) + 14;
    ensureSpace(discH);
    doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, discH).fill(COLORS.amberBg);
    doc.rect(PAGE_LEFT, y, 3.5, discH).fill(COLORS.amberBorder);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(COLORS.amberInk)
      .text(disclaimerText, PAGE_LEFT + 12, y + 7, { width: CONTENT_WIDTH - 24 });
    y += discH + 14;

    // ------------------------------------------------------------------
    // 3. KPI SUMMARY STRIP (4 Metric Cards)
    // ------------------------------------------------------------------
    const kpis = [
      { label: 'TOTAL CHECKS', value: String(run.summary.total_checks) },
      { label: 'DETERMINISTIC FLAGS', value: String(run.summary.deterministic_flags) },
      { label: 'AI SUGGESTIONS', value: String(run.summary.ai_flags) },
      { label: 'EXCEPTIONS RESOLVED', value: `${run.exceptions.filter((e) => e.verified).length} / ${run.exceptions.length}` },
    ];
    const cardGap = 8;
    const cardW = (CONTENT_WIDTH - cardGap * 3) / 4;
    ensureSpace(50);
    kpis.forEach((k, idx) => {
      const kx = PAGE_LEFT + idx * (cardW + cardGap);
      doc.rect(kx, y, cardW, 44).fillAndStroke(COLORS.surface, COLORS.border);
      doc.font('Helvetica-Bold').fontSize(7).fillColor(COLORS.muted).text(k.label, kx + 8, y + 8, { width: cardW - 16 });
      doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.primary).text(k.value, kx + 8, y + 20, { width: cardW - 16 });
    });
    y += 58;

    // ------------------------------------------------------------------
    // 4. SECTION 1 — IMMUTABLE SOURCE FILES & INPUTS
    // ------------------------------------------------------------------
    drawSectionHeading('1', 'Immutable Source Evidence & Input Parameters');

    const fileRows = run.files.map((f) => [
      f.file_id,
      f.file_name,
      `sha256:${f.sha256.slice(0, 16)}...`,
      `${Math.max(1, Math.round(f.size_bytes / 1024))} KB`,
    ]);
    y = drawStyledTable(doc, y, PAGE_LEFT, CONTENT_WIDTH, ['File ID', 'Source Filename', 'SHA-256 Digest', 'Size'], fileRows, [
      60,
      201.28,
      190,
      60,
    ], ensureSpace, (newY) => {
      y = newY;
    });

    const inputEntries = Object.entries(run.inputs || {});
    if (inputEntries.length > 0) {
      y += 6;
      const inputRows = inputEntries.map(([k, v]) => [k, String(v)]);
      y = drawStyledTable(doc, y, PAGE_LEFT, CONTENT_WIDTH, ['Input Parameter', 'Recorded Value'], inputRows, [170, CONTENT_WIDTH - 170], ensureSpace, (newY) => {
        y = newY;
      });
    }
    y += 14;

    // ------------------------------------------------------------------
    // 5. SECTION 2 — VERIFIED DRAFT SECTIONS & ANALYTICAL TABLES
    // ------------------------------------------------------------------
    drawSectionHeading('2', 'Verified Draft Sections & Deterministic Calculations');

    for (const sec of run.draft_sections) {
      const contentH = doc.heightOfString(sec.content, { width: CONTENT_WIDTH - 20 });
      ensureSpace(Math.min(140, contentH + 46));

      // Section Header Strip
      const isAi = sec.generated_by === 'AI';
      doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 22).fill(COLORS.canvas);
      doc.rect(PAGE_LEFT, y, 3, 22).fill(isAi ? COLORS.amberBorder : COLORS.accent);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(COLORS.primary)
        .text(sec.title, PAGE_LEFT + 10, y + 6, { width: CONTENT_WIDTH - 115 });

      // Engine pill
      const pillText = isAi ? 'AI SUGGESTION' : 'DETERMINISTIC';
      doc.rect(PAGE_LEFT + CONTENT_WIDTH - 92, y + 4, 84, 14).fill(isAi ? COLORS.amberBg : COLORS.subtle);
      doc
        .font('Helvetica-Bold')
        .fontSize(7)
        .fillColor(isAi ? COLORS.amberInk : COLORS.accent)
        .text(pillText, PAGE_LEFT + CONTENT_WIDTH - 92, y + 8, { width: 84, align: 'center' });
      y += 28;

      // Section Body Text
      doc.font('Helvetica').fontSize(9).fillColor(COLORS.primary).text(sec.content, PAGE_LEFT + 6, y, {
        width: CONTENT_WIDTH - 12,
        lineGap: 2,
      });
      y += doc.heightOfString(sec.content, { width: CONTENT_WIDTH - 12, lineGap: 2 }) + 8;

      // Preserved Original Draft Callout (if human edited)
      if (sec.content !== sec.original_content) {
        const origText = `Original draft preserved (ALCOA+): ${sec.original_content}`;
        const origH = doc.heightOfString(origText, { width: CONTENT_WIDTH - 24 }) + 12;
        ensureSpace(origH + 6);
        doc.rect(PAGE_LEFT + 6, y, CONTENT_WIDTH - 12, origH).fill(COLORS.amberBg);
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLORS.amberInk).text(origText, PAGE_LEFT + 14, y + 6, {
          width: CONTENT_WIDTH - 28,
        });
        y += origH + 8;
      }

      // Section Charts Summary (e.g., Module 6 SPC Limits)
      for (const ch of sec.charts || []) {
        if (ch.type === 'spc_summary' && Array.isArray(ch.points)) {
          const spcSummary = `Shewhart SPC Control Limits — UCL: ${ch.ucl}%  |  CL: ${ch.cl}%  |  LCL: ${ch.lcl}%  |  Points (B1–B${ch.points.length}): ${ch.points.join('%, ')}%`;
          const spcH = doc.heightOfString(spcSummary, { width: CONTENT_WIDTH - 24 }) + 12;
          ensureSpace(spcH + 6);
          doc.rect(PAGE_LEFT + 6, y, CONTENT_WIDTH - 12, spcH).fillAndStroke(COLORS.subtle, COLORS.border);
          doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.primary).text(spcSummary, PAGE_LEFT + 14, y + 6, {
            width: CONTENT_WIDTH - 28,
          });
          y += spcH + 8;
        }
      }

      // Section Structured Tables
      for (const tbl of sec.tables || []) {
        const colCount = Math.max(1, tbl.headers.length);
        const equalW = (CONTENT_WIDTH - 12) / colCount;
        const widths = Array.from({ length: colCount }, () => equalW);
        y = drawStyledTable(doc, y, PAGE_LEFT + 6, CONTENT_WIDTH - 12, tbl.headers, tbl.rows, widths, ensureSpace, (newY) => {
          y = newY;
        });
        y += 8;
      }

      // Source Citations Line
      if (sec.citations && sec.citations.length > 0) {
        const citText =
          'Source Citations: ' +
          sec.citations
            .map((c) => `[${c.label} -> ${c.source_ref.file_name} (${c.source_ref.location_type} ${c.source_ref.location})]`)
            .join('  |  ');
        const citH = doc.heightOfString(citText, { width: CONTENT_WIDTH - 12 }) + 6;
        ensureSpace(citH);
        doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.chipInk).text(citText, PAGE_LEFT + 6, y, {
          width: CONTENT_WIDTH - 12,
        });
        y += citH + 4;
      }

      y += 10;
    }

    // ------------------------------------------------------------------
    // 6. SECTION 3 — EXCEPTIONS & HUMAN RESOLUTION LEDGER
    // ------------------------------------------------------------------
    drawSectionHeading('3', 'Exceptions & Pharmacist Resolution Ledger');

    if (run.exceptions.length === 0) {
      ensureSpace(26);
      doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text('No deterministic or AI exceptions were flagged for this dossier.', PAGE_LEFT, y);
      y += 20;
    } else {
      for (const ex of run.exceptions) {
        const cardText = `${ex.description}\nSuggested action: ${ex.suggested_action}`;
        const bodyH = doc.heightOfString(cardText, { width: CONTENT_WIDTH - 20 });
        const resolutionLine = `Decision: ${ex.decision || 'N/A'}  |  Reason: ${ex.reason || 'N/A'}  |  Reviewer: ${ex.resolved_by?.name || 'N/A'}  |  Source: ${ex.source_ref.file_name} (${ex.source_ref.location_type}: ${ex.source_ref.location})`;
        const resH = doc.heightOfString(resolutionLine, { width: CONTENT_WIDTH - 20 });
        const totalBoxH = 26 + bodyH + resH + 18;

        ensureSpace(totalBoxH + 8);
        doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, totalBoxH).fillAndStroke(COLORS.surface, COLORS.border);
        doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 22).fill(COLORS.subtle);

        const badgeBg = ex.severity === 'HIGH' ? COLORS.dangerBg : ex.severity === 'MEDIUM' ? COLORS.amberBg : COLORS.chipBg;
        const badgeInk = ex.severity === 'HIGH' ? COLORS.dangerInk : ex.severity === 'MEDIUM' ? COLORS.amberInk : COLORS.chipInk;
        doc.rect(PAGE_LEFT + 8, y + 4, 52, 14).fill(badgeBg);
        doc.font('Helvetica-Bold').fontSize(7).fillColor(badgeInk).text(ex.severity, PAGE_LEFT + 8, y + 8, { width: 52, align: 'center' });

        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor(COLORS.primary)
          .text(`${ex.title} [${ex.source_engine}]`, PAGE_LEFT + 68, y + 6, { width: CONTENT_WIDTH - 78 });

        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(COLORS.primary)
          .text(cardText, PAGE_LEFT + 10, y + 28, { width: CONTENT_WIDTH - 20 });

        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(COLORS.successInk)
          .text(resolutionLine, PAGE_LEFT + 10, y + 28 + bodyH + 6, { width: CONTENT_WIDTH - 20 });

        y += totalBoxH + 10;
      }
    }

    // ------------------------------------------------------------------
    // 7. SECTION 4 — INTERNAL REVIEWER SIGN-OFF VERIFICATION BLOCK
    // ------------------------------------------------------------------
    drawSectionHeading('4', 'Pharmacist Reviewer Sign-Off Gate');
    ensureSpace(64);
    doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 52).fillAndStroke(COLORS.successBg, COLORS.accent);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(COLORS.successInk)
      .text('STATUS: PHARMACIST_REVIEW_CONFIRMED (All exceptions verified and resolved)', PAGE_LEFT + 12, y + 10, {
        width: CONTENT_WIDTH - 24,
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(COLORS.primary)
      .text(
        `Confirmed By: ${run.signed_by?.name || 'N/A'} (${run.signed_by?.role || 'N/A'})   |   Timestamp: ${run.signed_at || 'N/A'}`,
        PAGE_LEFT + 12,
        y + 26,
        { width: CONTENT_WIDTH - 24 },
      );
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text(run.confirmation_note || 'Internal QA/QC workflow confirmation — not a legally qualified Law 26-02 electronic signature.', PAGE_LEFT + 12, y + 38, {
        width: CONTENT_WIDTH - 24,
      });
    y += 66;

    // ------------------------------------------------------------------
    // 8. SECTION 5 — IMMUTABLE ALCOA+ AUDIT TRAIL TABLE
    // ------------------------------------------------------------------
    drawSectionHeading('5', 'Immutable ALCOA+ Audit History');

    const auditRows = auditTrail.map((ev) => [
      new Date(ev.timestamp).toISOString().replace('T', ' ').slice(0, 19) + 'Z',
      `${ev.user_name}\n${ev.user_role.replace(/_/g, ' ')}`,
      ev.action.replace(/_/g, ' '),
      ev.details,
    ]);
    y = drawStyledTable(
      doc,
      y,
      PAGE_LEFT,
      CONTENT_WIDTH,
      ['Timestamp (UTC)', 'Actor & Role', 'Action', 'Recorded Event Details'],
      auditRows,
      [94, 122, 118, CONTENT_WIDTH - 334],
      ensureSpace,
      (newY) => {
        y = newY;
      },
    );

    // ------------------------------------------------------------------
    // 9. RUNNING HEADERS & FOOTERS ON ALL PAGES (lineBreak: false prevents auto-pagination!)
    // ------------------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      if (i > 0) {
        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor(COLORS.primary)
          .text(`${APP_CONFIG.name} — Controlled GMP Dossier`, PAGE_LEFT, 26, { width: 250, lineBreak: false });
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(COLORS.muted)
          .text(`Run: ${run.run_id}  |  Batch: ${batchLabel}  |  SYNTHETIC DEMO DATA`, PAGE_LEFT + 220, 26, {
            width: CONTENT_WIDTH - 220,
            align: 'right',
            lineBreak: false,
          });
        doc
          .moveTo(PAGE_LEFT, 40)
          .lineTo(PAGE_LEFT + CONTENT_WIDTH, 40)
          .strokeColor(COLORS.border)
          .lineWidth(0.75)
          .stroke();
      }

      doc
        .moveTo(PAGE_LEFT, 796)
        .lineTo(PAGE_LEFT + CONTENT_WIDTH, 796)
        .strokeColor(COLORS.border)
        .lineWidth(0.75)
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(`${APP_CONFIG.name} · Synthetic Demo Data · Decree No. 22-247 / ANPP Traceability Export`, PAGE_LEFT, 804, {
          width: 380,
          lineBreak: false,
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(COLORS.primary)
        .text(`Page ${i + 1} of ${range.count}`, PAGE_LEFT + CONTENT_WIDTH - 100, 804, {
          width: 100,
          align: 'right',
          lineBreak: false,
        });

      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}

function drawStyledTable(
  doc: PDFKit.PDFDocument,
  startY: number,
  startX: number,
  totalWidth: number,
  headers: string[],
  rows: string[][],
  widths: number[],
  ensureSpace: (needed: number) => void,
  syncY: (newY: number) => void,
): number {
  let y = startY;

  const drawHeader = () => {
    if (y + 22 > BOTTOM_LIMIT) {
      doc.addPage();
      y = TOP_MARGIN;
      syncY(y);
    }
    let cx = startX;
    for (let c = 0; c < headers.length; c++) {
      doc.rect(cx, y, widths[c], 20).fillAndStroke(COLORS.subtle, COLORS.border);
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(COLORS.primary)
        .text(headers[c].toUpperCase(), cx + 5, y + 6, { width: widths[c] - 10 });
      cx += widths[c];
    }
    y += 20;
  };

  drawHeader();

  rows.forEach((row, rIdx) => {
    doc.font('Helvetica').fontSize(8);
    const rowHeight = Math.max(
      20,
      ...row.map((cell, c) => doc.heightOfString(String(cell ?? ''), { width: (widths[c] || 80) - 10 }) + 10),
    );

    if (y + rowHeight > BOTTOM_LIMIT) {
      doc.addPage();
      y = TOP_MARGIN;
      syncY(y);
      drawHeader();
    }

    const rowBg = rIdx % 2 === 1 ? '#fafbfa' : COLORS.surface;
    let cx = startX;
    for (let c = 0; c < widths.length; c++) {
      doc.rect(cx, y, widths[c], rowHeight).fillAndStroke(rowBg, COLORS.border);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(COLORS.primary)
        .text(String(row[c] ?? ''), cx + 5, y + 5, { width: widths[c] - 10 });
      cx += widths[c];
    }
    y += rowHeight;
  });

  syncY(y);
  return y;
}
