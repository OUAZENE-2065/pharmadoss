import PDFDocument from 'pdfkit';
import * as fs from 'fs';
import * as path from 'path';
import { APP_CONFIG } from '../config/app.config';
import { GMP_MODULES } from '../config/modules.config';
import { AuditEventRecord } from '../audit/audit.service';
import { DEFAULT_PDF_STYLE, PdfFontFamily, PdfStyleConfig, StoredRun } from '../storage/storage.service';

const STATIC_COLORS = {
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

export interface PdfRenderOptions {
  preview?: boolean;
  styleOverride?: Partial<PdfStyleConfig>;
}

interface FontPair {
  regular: string;
  bold: string;
  italic: string;
}

function safeHex(val: string | undefined, fallback: string): string {
  if (val && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function resolveFonts(family?: PdfFontFamily): FontPair {
  if (family === 'Times-Roman') {
    return { regular: 'Times-Roman', bold: 'Times-Bold', italic: 'Times-Italic' };
  }
  if (family === 'Courier') {
    return { regular: 'Courier', bold: 'Courier-Bold', italic: 'Courier-Oblique' };
  }
  return { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique' };
}

export function resolvePdfStyle(runStyle?: Partial<PdfStyleConfig>, override?: Partial<PdfStyleConfig>): PdfStyleConfig {
  const merged = {
    ...DEFAULT_PDF_STYLE,
    ...(runStyle || {}),
    ...(override || {}),
  };
  const allowedFont: PdfFontFamily =
    merged.fontFamily === 'Times-Roman' || merged.fontFamily === 'Courier' ? merged.fontFamily : 'Helvetica';
  const fontSize: 9 | 10 | 11 = merged.fontSize === 10 || merged.fontSize === 11 ? merged.fontSize : 9;

  return {
    presetId: merged.presetId || 'pharma_teal',
    primaryColor: safeHex(merged.primaryColor, DEFAULT_PDF_STYLE.primaryColor),
    accentColor: safeHex(merged.accentColor, DEFAULT_PDF_STYLE.accentColor),
    textColor: safeHex(merged.textColor, DEFAULT_PDF_STYLE.textColor),
    fontFamily: allowedFont,
    fontSize,
    headerTitle: (merged.headerTitle || DEFAULT_PDF_STYLE.headerTitle).slice(0, 110),
    footerText: (merged.footerText || DEFAULT_PDF_STYLE.footerText).slice(0, 120),
    tableDensity: merged.tableDensity === 'compact' ? 'compact' : 'comfortable',
    showSyntheticWatermark: merged.showSyntheticWatermark !== false,
    includeAuditTrail: merged.includeAuditTrail !== false,
  };
}

export function buildGmpDossierPdf(
  run: StoredRun,
  auditTrail: AuditEventRecord[],
  options?: PdfRenderOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const style = resolvePdfStyle(run.pdf_style, options?.styleOverride);
    const fonts = resolveFonts(style.fontFamily);
    const colors = {
      ...STATIC_COLORS,
      primary: style.primaryColor,
      accent: style.accentColor,
      bodyText: style.textColor,
    };
    const isPreviewDraft = Boolean(options?.preview && !run.review_confirmed);
    const bodyFontSize = style.fontSize;
    const cellPadY = style.tableDensity === 'compact' ? 6 : 10;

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
      doc.rect(PAGE_LEFT, y, 4, 16).fill(colors.accent);
      doc
        .font(fonts.bold)
        .fontSize(12)
        .fillColor(colors.primary)
        .text(`${num}. ${title}`, PAGE_LEFT + 12, y + 1, { width: CONTENT_WIDTH - 12 });
      y += 22;
      doc
        .moveTo(PAGE_LEFT, y)
        .lineTo(PAGE_LEFT + CONTENT_WIDTH, y)
        .strokeColor(colors.border)
        .lineWidth(1)
        .stroke();
      y += 10;
    };

    // ------------------------------------------------------------------
    // 1. TOP BRAND & REGULATORY HEADER BANNER (Page 1)
    // ------------------------------------------------------------------
    doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 66).fill(colors.primary);

    // Dual-capsule circular PharmaDoss mark (PNG if packaged, clean vector fallback)
    const logoCandidates = [
      path.resolve(process.cwd(), 'assets', 'pharmadoss-logo.png'),
      path.resolve(__dirname, '..', '..', 'assets', 'pharmadoss-logo.png'),
    ];
    const resolvedLogo = logoCandidates.find((p) => fs.existsSync(p));
    if (resolvedLogo) {
      doc.image(resolvedLogo, PAGE_LEFT + 12, y + 14, { width: 38, height: 38 });
    } else {
      doc.save();
      doc.circle(PAGE_LEFT + 30, y + 33, 18).fill('#0d6861');
      doc.roundedRect(PAGE_LEFT + 20, y + 24, 8, 17, 4).strokeColor('#ffffff').lineWidth(1.6).stroke();
      doc.translate(PAGE_LEFT + 35, y + 33);
      doc.rotate(30);
      doc.roundedRect(-4, -8.5, 8, 17, 4).strokeColor('#ffffff').lineWidth(1.6).stroke();
      doc.restore();
    }

    doc
      .font(fonts.bold)
      .fontSize(17)
      .fillColor('#ffffff')
      .text(APP_CONFIG.name, PAGE_LEFT + 58, y + 14, { width: 240 });

    doc
      .font(fonts.regular)
      .fontSize(8.5)
      .fillColor('#b9ded1')
      .text(style.headerTitle, PAGE_LEFT + 58, y + 36, { width: 290 });

    if (style.showSyntheticWatermark) {
      doc.rect(PAGE_LEFT + CONTENT_WIDTH - 166, y + 12, 152, 18).fill(colors.amberBg);
      doc
        .font(fonts.bold)
        .fontSize(7)
        .fillColor(colors.amberInk)
        .text(isPreviewDraft ? 'SYNTHETIC · DRAFT PREVIEW' : 'SYNTHETIC / DEMO DATA', PAGE_LEFT + CONTENT_WIDTH - 166, y + 17, {
          width: 152,
          align: 'center',
        });
    }

    doc
      .font(fonts.regular)
      .fontSize(8)
      .fillColor('#c5d7d5')
      .text(`Run ID: ${run.run_id}`, PAGE_LEFT + CONTENT_WIDTH - 180, y + 40, {
        width: 166,
        align: 'right',
      });

    y += 76;

    doc
      .font(fonts.bold)
      .fontSize(12.5)
      .fillColor(colors.primary)
      .text(modTitle, PAGE_LEFT, y, { width: CONTENT_WIDTH });
    y += doc.heightOfString(modTitle, { width: CONTENT_WIDTH }) + 8;

    // ------------------------------------------------------------------
    // 2. DOCUMENT CONTROL METADATA GRID (2x3 Table)
    // ------------------------------------------------------------------
    const metaRows: Array<[string, string, string, string]> = [
      ['Batch / Reference', String(batchLabel), 'Template Version', run.template_version],
      [
        'Dossier Status',
        run.status,
        'Reviewer Sign-Off',
        run.review_confirmed ? 'Confirmed (Internal QA)' : 'Pending Review (Draft Preview)',
      ],
      [
        'Confirmed By',
        run.review_confirmed
          ? `${run.signed_by?.name || 'N/A'} (${(run.signed_by?.role || 'N/A').replace(/_/g, ' ')})`
          : `Unconfirmed (Creator: ${run.created_by.name})`,
        'Sign-Off Timestamp',
        run.signed_at ? new Date(run.signed_at).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : 'Pending',
      ],
      ...(run.snapshot_id
        ? [
            [
              'AI RAG Snapshot ID',
              run.snapshot_id,
              'AI Pipeline Mode',
              `RAG v2 (${Boolean((run.ai_raw as Record<string, unknown> | undefined)?.verification_passed) ? 'Verified' : 'Flagged'})`,
            ] as [string, string, string, string],
          ]
        : []),
    ];

    const colW = [96, 159.6, 102, 153.6];
    for (const row of metaRows) {
      const h = Math.max(
        22,
        doc.heightOfString(row[1], { width: colW[1] - 10 }) + cellPadY,
        doc.heightOfString(row[3], { width: colW[3] - 10 }) + cellPadY,
      );
      ensureSpace(h);
      let cx = PAGE_LEFT;
      for (let i = 0; i < 4; i++) {
        const isLabel = i % 2 === 0;
        doc.rect(cx, y, colW[i], h).fillAndStroke(isLabel ? colors.canvas : colors.surface, colors.border);
        doc
          .font(isLabel ? fonts.bold : fonts.regular)
          .fontSize(8)
          .fillColor(isLabel ? colors.muted : colors.bodyText)
          .text(row[i], cx + 5, y + 6, { width: colW[i] - 10 });
        cx += colW[i];
      }
      y += h;
    }
    y += 10;

    // Regulatory Boundary Callout Box
    const disclaimerText = isPreviewDraft
      ? 'UNCONFIRMED DRAFT PREVIEW — DO NOT DISTRIBUTE AS FINAL RECORD. Human confirmation requires resolving all flagged exceptions and clicking Reviewer Sign-Off Gate (not a qualified Law No. 26-02 e-signature).'
      : 'Compliance Notice: Calculations and rule checks are deterministic. Human confirmation above is an internal QA Reviewer Sign-Off Gate only and does NOT constitute a qualified electronic signature under Algerian Law No. 26-02.';
    const discH = doc.heightOfString(disclaimerText, { width: CONTENT_WIDTH - 24 }) + 14;
    ensureSpace(discH);
    doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, discH).fill(colors.amberBg);
    doc.rect(PAGE_LEFT, y, 3.5, discH).fill(colors.amberBorder);
    doc
      .font(fonts.regular)
      .fontSize(8)
      .fillColor(colors.amberInk)
      .text(disclaimerText, PAGE_LEFT + 12, y + 7, { width: CONTENT_WIDTH - 24 });
    y += discH + 14;

    // ------------------------------------------------------------------
    // 3. KPI SUMMARY STRIP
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
      doc.rect(kx, y, cardW, 44).fillAndStroke(colors.surface, colors.border);
      doc.font(fonts.bold).fontSize(7).fillColor(colors.muted).text(k.label, kx + 8, y + 8, { width: cardW - 16 });
      doc.font(fonts.bold).fontSize(14).fillColor(colors.primary).text(k.value, kx + 8, y + 20, { width: cardW - 16 });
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
    y = drawStyledTable(
      doc,
      y,
      PAGE_LEFT,
      CONTENT_WIDTH,
      ['File ID', 'Source Filename', 'SHA-256 Digest', 'Size'],
      fileRows,
      [60, 201.28, 190, 60],
      colors,
      fonts,
      cellPadY,
      ensureSpace,
      (newY) => {
        y = newY;
      },
    );

    const inputEntries = Object.entries(run.inputs || {});
    if (inputEntries.length > 0) {
      y += 6;
      const inputRows = inputEntries.map(([k, v]) => [k, String(v)]);
      y = drawStyledTable(
        doc,
        y,
        PAGE_LEFT,
        CONTENT_WIDTH,
        ['Input Parameter', 'Recorded Value'],
        inputRows,
        [170, CONTENT_WIDTH - 170],
        colors,
        fonts,
        cellPadY,
        ensureSpace,
        (newY) => {
          y = newY;
        },
      );
    }
    y += 14;

    // ------------------------------------------------------------------
    // 5. SECTION 2 — DRAFT SECTIONS & DETERMINISTIC CALCULATIONS
    // ------------------------------------------------------------------
    drawSectionHeading('2', 'Verified Draft Sections & Deterministic Calculations');

    const visibleSections = run.draft_sections.filter((s) => !s.removed);
    const removedSections = run.draft_sections.filter((s) => s.removed);

    for (const sec of visibleSections) {
      const contentH = doc.heightOfString(sec.content, { width: CONTENT_WIDTH - 20 });
      ensureSpace(Math.min(140, contentH + 46));

      const isAi = sec.generated_by === 'AI';
      doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 22).fill(colors.canvas);
      doc.rect(PAGE_LEFT, y, 3, 22).fill(isAi ? colors.amberBorder : colors.accent);
      doc
        .font(fonts.bold)
        .fontSize(Math.min(12, bodyFontSize + 1))
        .fillColor(colors.primary)
        .text(sec.title, PAGE_LEFT + 10, y + 6, { width: CONTENT_WIDTH - 115 });

      const pillText = sec.custom ? 'PHARMACIST NOTE' : isAi ? 'AI SUGGESTION' : 'DETERMINISTIC';
      doc.rect(PAGE_LEFT + CONTENT_WIDTH - 96, y + 4, 88, 14).fill(isAi ? colors.amberBg : colors.subtle);
      doc
        .font(fonts.bold)
        .fontSize(6.5)
        .fillColor(isAi ? colors.amberInk : colors.accent)
        .text(pillText, PAGE_LEFT + CONTENT_WIDTH - 96, y + 8, { width: 88, align: 'center' });
      y += 28;

      const cleanBodyText = sec.content
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1');
      doc.font(fonts.regular).fontSize(bodyFontSize).fillColor(colors.bodyText).text(cleanBodyText, PAGE_LEFT + 6, y, {
        width: CONTENT_WIDTH - 12,
        lineGap: 2,
      });
      y += doc.heightOfString(cleanBodyText, { width: CONTENT_WIDTH - 12, lineGap: 2 }) + 8;

      if (sec.content !== sec.original_content || (sec.original_title && sec.title !== sec.original_title)) {
        const origTitleNote = sec.original_title && sec.title !== sec.original_title ? `Title: "${sec.original_title}" | ` : '';
        const origText = `Original draft preserved (ALCOA+): ${origTitleNote}${sec.original_content}`;
        const origH = doc.heightOfString(origText, { width: CONTENT_WIDTH - 24 }) + 12;
        ensureSpace(origH + 6);
        doc.rect(PAGE_LEFT + 6, y, CONTENT_WIDTH - 12, origH).fill(colors.amberBg);
        doc.font(fonts.italic).fontSize(8).fillColor(colors.amberInk).text(origText, PAGE_LEFT + 14, y + 6, {
          width: CONTENT_WIDTH - 28,
        });
        y += origH + 8;
      }

      for (const ch of sec.charts || []) {
        if (ch.type === 'spc_summary' && Array.isArray(ch.points)) {
          const spcSummary = `Shewhart SPC Control Limits — UCL: ${ch.ucl}%  |  CL: ${ch.cl}%  |  LCL: ${ch.lcl}%  |  Points (B1–B${ch.points.length}): ${ch.points.join('%, ')}%`;
          const spcH = doc.heightOfString(spcSummary, { width: CONTENT_WIDTH - 24 }) + 12;
          ensureSpace(spcH + 6);
          doc.rect(PAGE_LEFT + 6, y, CONTENT_WIDTH - 12, spcH).fillAndStroke(colors.subtle, colors.border);
          doc.font(fonts.bold).fontSize(8).fillColor(colors.primary).text(spcSummary, PAGE_LEFT + 14, y + 6, {
            width: CONTENT_WIDTH - 28,
          });
          y += spcH + 8;
        }
      }

      for (const tbl of sec.tables || []) {
        const colCount = Math.max(1, tbl.headers.length);
        const equalW = (CONTENT_WIDTH - 12) / colCount;
        const widths = Array.from({ length: colCount }, () => equalW);
        y = drawStyledTable(
          doc,
          y,
          PAGE_LEFT + 6,
          CONTENT_WIDTH - 12,
          tbl.headers,
          tbl.rows,
          widths,
          colors,
          fonts,
          cellPadY,
          ensureSpace,
          (newY) => {
            y = newY;
          },
        );
        y += 8;
      }

      if (sec.citations && sec.citations.length > 0) {
        const citText =
          'Source Citations: ' +
          sec.citations
            .map((c) => `[${c.label} -> ${c.source_ref.file_name} (${c.source_ref.location_type} ${c.source_ref.location})]`)
            .join('  |  ');
        const citH = doc.heightOfString(citText, { width: CONTENT_WIDTH - 12 }) + 6;
        ensureSpace(citH);
        doc.font(fonts.regular).fontSize(7.5).fillColor(colors.chipInk).text(citText, PAGE_LEFT + 6, y, {
          width: CONTENT_WIDTH - 12,
        });
        y += citH + 4;
      }

      y += 10;
    }

    if (removedSections.length > 0) {
      const remNote = `${removedSections.length} draft section(s) excluded from print view by pharmacist reviewer (retained in ALCOA+ store): ` +
        removedSections.map((s) => `${s.title} (${s.removed_reason || 'No reason'})`).join('; ');
      const remH = doc.heightOfString(remNote, { width: CONTENT_WIDTH - 20 }) + 12;
      ensureSpace(remH + 8);
      doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, remH).fillAndStroke(colors.canvas, colors.border);
      doc.font(fonts.italic).fontSize(7.5).fillColor(colors.muted).text(remNote, PAGE_LEFT + 10, y + 6, {
        width: CONTENT_WIDTH - 20,
      });
      y += remH + 10;
    }

    // ------------------------------------------------------------------
    // 6. SECTION 3 — EXCEPTIONS & HUMAN RESOLUTION LEDGER
    // ------------------------------------------------------------------
    drawSectionHeading('3', 'Exceptions & Pharmacist Resolution Ledger');

    if (run.exceptions.length === 0) {
      ensureSpace(26);
      doc.font(fonts.regular).fontSize(bodyFontSize).fillColor(colors.muted).text('No deterministic or AI exceptions were flagged for this dossier.', PAGE_LEFT, y);
      y += 20;
    } else {
      for (const ex of run.exceptions) {
        const cardText = `${ex.description}\nSuggested action: ${ex.suggested_action}`;
        const bodyH = doc.heightOfString(cardText, { width: CONTENT_WIDTH - 20 });
        const resolutionLine = ex.verified
          ? `Decision: ${ex.decision || 'N/A'}  |  Reason: ${ex.reason || 'N/A'}  |  Reviewer: ${ex.resolved_by?.name || 'N/A'}  |  Source: ${ex.source_ref.file_name} (${ex.source_ref.location_type}: ${ex.source_ref.location})`
          : `Status: UNRESOLVED EXCEPTION  |  Source: ${ex.source_ref.file_name} (${ex.source_ref.location_type}: ${ex.source_ref.location})`;
        const resH = doc.heightOfString(resolutionLine, { width: CONTENT_WIDTH - 20 });
        const totalBoxH = 26 + bodyH + resH + 18;

        ensureSpace(totalBoxH + 8);
        doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, totalBoxH).fillAndStroke(colors.surface, colors.border);
        doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 22).fill(colors.subtle);

        const badgeBg = ex.severity === 'HIGH' ? colors.dangerBg : ex.severity === 'MEDIUM' ? colors.amberBg : colors.chipBg;
        const badgeInk = ex.severity === 'HIGH' ? colors.dangerInk : ex.severity === 'MEDIUM' ? colors.amberInk : colors.chipInk;
        doc.rect(PAGE_LEFT + 8, y + 4, 52, 14).fill(badgeBg);
        doc.font(fonts.bold).fontSize(7).fillColor(badgeInk).text(ex.severity, PAGE_LEFT + 8, y + 8, { width: 52, align: 'center' });

        doc
          .font(fonts.bold)
          .fontSize(9)
          .fillColor(colors.primary)
          .text(`${ex.title} [${ex.source_engine}]`, PAGE_LEFT + 68, y + 6, { width: CONTENT_WIDTH - 78 });

        doc
          .font(fonts.regular)
          .fontSize(Math.max(8, bodyFontSize - 0.5))
          .fillColor(colors.bodyText)
          .text(cardText, PAGE_LEFT + 10, y + 28, { width: CONTENT_WIDTH - 20 });

        doc
          .font(fonts.bold)
          .fontSize(8)
          .fillColor(ex.verified ? colors.successInk : colors.amberInk)
          .text(resolutionLine, PAGE_LEFT + 10, y + 28 + bodyH + 6, { width: CONTENT_WIDTH - 20 });

        y += totalBoxH + 10;
      }
    }

    // ------------------------------------------------------------------
    // 7. SECTION 4 — INTERNAL REVIEWER SIGN-OFF VERIFICATION BLOCK
    // ------------------------------------------------------------------
    drawSectionHeading('4', 'Pharmacist Reviewer Sign-Off Gate');
    ensureSpace(64);
    if (run.review_confirmed) {
      doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 52).fillAndStroke(colors.successBg, colors.accent);
      doc
        .font(fonts.bold)
        .fontSize(9.5)
        .fillColor(colors.successInk)
        .text('STATUS: PHARMACIST_REVIEW_CONFIRMED (All exceptions verified and resolved)', PAGE_LEFT + 12, y + 10, {
          width: CONTENT_WIDTH - 24,
        });
      doc
        .font(fonts.regular)
        .fontSize(8.5)
        .fillColor(colors.primary)
        .text(
          `Confirmed By: ${run.signed_by?.name || 'N/A'} (${run.signed_by?.role || 'N/A'})   |   Timestamp: ${run.signed_at || 'N/A'}`,
          PAGE_LEFT + 12,
          y + 26,
          { width: CONTENT_WIDTH - 24 },
        );
      doc
        .font(fonts.regular)
        .fontSize(7.5)
        .fillColor(colors.muted)
        .text(run.confirmation_note || 'Internal QA/QC workflow confirmation — not a legally qualified Law 26-02 electronic signature.', PAGE_LEFT + 12, y + 38, {
          width: CONTENT_WIDTH - 24,
        });
    } else {
      doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 52).fillAndStroke(colors.amberBg, colors.amberBorder);
      doc
        .font(fonts.bold)
        .fontSize(9.5)
        .fillColor(colors.amberInk)
        .text('STATUS: UNCONFIRMED DRAFT PREVIEW — REVIEWER SIGN-OFF GATE PENDING', PAGE_LEFT + 12, y + 10, {
          width: CONTENT_WIDTH - 24,
        });
      doc
        .font(fonts.regular)
        .fontSize(8)
        .fillColor(colors.amberInk)
        .text(
          `Created by ${run.created_by.name} (${run.created_by.role}). Resolve remaining exceptions and confirm review before final export.`,
          PAGE_LEFT + 12,
          y + 28,
          { width: CONTENT_WIDTH - 24 },
        );
    }
    y += 66;

    // ------------------------------------------------------------------
    // 8. SECTION 5 — IMMUTABLE ALCOA+ AUDIT TRAIL TABLE
    // ------------------------------------------------------------------
    if (style.includeAuditTrail || !options?.preview) {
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
        colors,
        fonts,
        cellPadY,
        ensureSpace,
        (newY) => {
          y = newY;
        },
      );
    }

    // ------------------------------------------------------------------
    // 9. RUNNING HEADERS & FOOTERS ON ALL PAGES
    // ------------------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      if (i > 0) {
        doc
          .font(fonts.bold)
          .fontSize(7.5)
          .fillColor(colors.primary)
          .text(`${APP_CONFIG.name} — Controlled GMP Dossier`, PAGE_LEFT, 26, { width: 250, lineBreak: false });
        doc
          .font(fonts.regular)
          .fontSize(7.5)
          .fillColor(colors.muted)
          .text(`Run: ${run.run_id}  |  Batch: ${batchLabel}${isPreviewDraft ? '  |  DRAFT PREVIEW' : ''}`, PAGE_LEFT + 220, 26, {
            width: CONTENT_WIDTH - 220,
            align: 'right',
            lineBreak: false,
          });
        doc
          .moveTo(PAGE_LEFT, 40)
          .lineTo(PAGE_LEFT + CONTENT_WIDTH, 40)
          .strokeColor(colors.border)
          .lineWidth(0.75)
          .stroke();
      }

      doc
        .moveTo(PAGE_LEFT, 796)
        .lineTo(PAGE_LEFT + CONTENT_WIDTH, 796)
        .strokeColor(colors.border)
        .lineWidth(0.75)
        .stroke();
      doc
        .font(fonts.regular)
        .fontSize(7.5)
        .fillColor(colors.muted)
        .text(`${APP_CONFIG.name} · ${style.footerText}`, PAGE_LEFT, 804, {
          width: 390,
          lineBreak: false,
        });
      doc
        .font(fonts.bold)
        .fontSize(7.5)
        .fillColor(colors.primary)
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
  colors: typeof STATIC_COLORS & { primary: string; accent: string; bodyText: string },
  fonts: FontPair,
  cellPadY: number,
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
      doc.rect(cx, y, widths[c], 20).fillAndStroke(colors.subtle, colors.border);
      doc
        .font(fonts.bold)
        .fontSize(7.5)
        .fillColor(colors.primary)
        .text(headers[c].toUpperCase(), cx + 5, y + 6, { width: widths[c] - 10 });
      cx += widths[c];
    }
    y += 20;
  };

  drawHeader();

  rows.forEach((row, rIdx) => {
    doc.font(fonts.regular).fontSize(8);
    const rowHeight = Math.max(
      cellPadY + 12,
      ...row.map((cell, c) => doc.heightOfString(String(cell ?? ''), { width: (widths[c] || 80) - 10 }) + cellPadY),
    );

    if (y + rowHeight > BOTTOM_LIMIT) {
      doc.addPage();
      y = TOP_MARGIN;
      syncY(y);
      drawHeader();
    }

    const rowBg = rIdx % 2 === 1 ? '#fafbfa' : colors.surface;
    let cx = startX;
    for (let c = 0; c < widths.length; c++) {
      doc.rect(cx, y, widths[c], rowHeight).fillAndStroke(rowBg, colors.border);
      doc
        .font(fonts.regular)
        .fontSize(8)
        .fillColor(colors.bodyText)
        .text(String(row[c] ?? ''), cx + 5, y + Math.max(4, Math.floor(cellPadY / 2)), { width: widths[c] - 10 });
      cx += widths[c];
    }
    y += rowHeight;
  });

  syncY(y);
  return y;
}
