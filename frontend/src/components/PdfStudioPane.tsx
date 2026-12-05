'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG, I18N, Locale, Persona } from '@/config/app.config';
import { AuditEventRecord, GmpModuleDefinition, PdfFontFamily, PdfStyleConfig, RunRecord } from '@/types/gmp';
import { PharmaLogo } from './PharmaLogo';

const DEFAULT_STYLE: PdfStyleConfig = {
  presetId: 'pharma_teal',
  primaryColor: '#17363b',
  accentColor: '#17675d',
  textColor: '#17363b',
  fontFamily: 'Helvetica',
  fontSize: 9,
  headerTitle: 'Controlled GMP Quality Dossier · Decree No. 22-247',
  footerText: 'Synthetic Demo Data · Decree No. 22-247 / ANPP Traceability Export',
  tableDensity: 'comfortable',
  showSyntheticWatermark: true,
  includeAuditTrail: true,
};

const PRESETS: Record<
  'pharma_teal' | 'clinical_navy' | 'audit_slate',
  { labelFr: string; labelEn: string; primaryColor: string; accentColor: string; textColor: string }
> = {
  pharma_teal: {
    labelFr: 'Pharma Sarcelle (Défaut)',
    labelEn: 'Pharma Teal (Default)',
    primaryColor: '#17363b',
    accentColor: '#17675d',
    textColor: '#17363b',
  },
  clinical_navy: {
    labelFr: 'Bleu Clinique (ANPP)',
    labelEn: 'Clinical Navy (ANPP)',
    primaryColor: '#1e3a5f',
    accentColor: '#2563eb',
    textColor: '#111827',
  },
  audit_slate: {
    labelFr: 'Ardoise Audit Sobre',
    labelEn: 'Audit Slate Monochrome',
    primaryColor: '#1f2937',
    accentColor: '#4b5563',
    textColor: '#111827',
  },
};

function mapCssFont(family: PdfFontFamily): string {
  if (family === 'Times-Roman') return 'Georgia, "Times New Roman", Times, serif';
  if (family === 'Courier') return 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace';
  return 'var(--font-sans), ui-sans-serif, system-ui, -apple-system, sans-serif';
}

function estimateRows(text: string): number {
  const lines = text.split('\n');
  let total = 0;
  for (const line of lines) {
    total += Math.max(1, Math.ceil(line.length / 66));
  }
  return Math.max(2, total);
}

interface PdfStudioPaneProps {
  locale: Locale;
  run: RunRecord;
  moduleDef?: GmpModuleDefinition;
  activePersona: Persona;
  refreshTick: number;
  onRunUpdated: (updated: RunRecord) => void;
}

export function PdfStudioPane({
  locale,
  run,
  moduleDef,
  activePersona,
  refreshTick,
  onRunUpdated,
}: PdfStudioPaneProps) {
  const t = I18N[locale];
  const [style, setStyle] = useState<PdfStyleConfig>(() => ({
    ...DEFAULT_STYLE,
    ...(run.pdf_style || {}),
  }));
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { title: string; content: string; tables: Array<{ headers: string[]; rows: string[][] }> }>
  >({});
  const [commitReason, setCommitReason] = useState('');
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [addingInlineSec, setAddingInlineSec] = useState(false);
  const [inlineNewTitle, setInlineNewTitle] = useState('');
  const [inlineNewContent, setInlineNewContent] = useState('');
  const [inlineRmId, setInlineRmId] = useState<string | null>(null);
  const [inlineRmReason, setInlineRmReason] = useState('');

  const [manualTick, setManualTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const savedStyle = useMemo<PdfStyleConfig>(
    () => ({
      ...DEFAULT_STYLE,
      ...(run.pdf_style || {}),
    }),
    [run.pdf_style],
  );

  useEffect(() => {
    setStyle(savedStyle);
    setDraftEdits({});
    setCommitReason('');
    setAddingInlineSec(false);
    setInlineRmId(null);
  }, [run.run_id, savedStyle]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/audit`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setAuditEvents(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [run.run_id, refreshTick, manualTick, run.draft_sections.length, run.review_confirmed]);

  const changedSections = useMemo(() => {
    return run.draft_sections
      .filter((s) => !s.removed)
      .filter((s) => {
        const draft = draftEdits[s.section_id];
        if (!draft) return false;
        return (
          draft.title !== s.title ||
          draft.content !== s.content ||
          JSON.stringify(draft.tables) !== JSON.stringify(s.tables)
        );
      })
      .map((s) => ({
        section_id: s.section_id,
        title: draftEdits[s.section_id].title,
        content: draftEdits[s.section_id].content,
        tables: draftEdits[s.section_id].tables,
      }));
  }, [run.draft_sections, draftEdits]);

  const styleChanged = useMemo(() => {
    return (
      style.primaryColor !== savedStyle.primaryColor ||
      style.accentColor !== savedStyle.accentColor ||
      style.textColor !== savedStyle.textColor ||
      style.fontFamily !== savedStyle.fontFamily ||
      style.fontSize !== savedStyle.fontSize ||
      style.headerTitle !== savedStyle.headerTitle ||
      style.footerText !== savedStyle.footerText ||
      style.tableDensity !== savedStyle.tableDensity ||
      style.showSyntheticWatermark !== savedStyle.showSyntheticWatermark ||
      style.includeAuditTrail !== savedStyle.includeAuditTrail
    );
  }, [style, savedStyle]);

  const pendingCount = changedSections.length + (styleChanged ? 1 : 0);
  const isLocked = Boolean(run.review_confirmed);
  const cssFont = mapCssFont(style.fontFamily);
  const bodyPx = style.fontSize === 11 ? 14 : style.fontSize === 10 ? 13 : 12;
  const cellPadClass = style.tableDensity === 'compact' ? 'px-2 py-1' : 'px-2.5 py-1.5';

  const modTitle = moduleDef
    ? `Module ${moduleDef.code} — ${moduleDef.titleEn} / ${moduleDef.titleFr}`
    : run.module_id;
  const batchLabel =
    run.inputs?.batch_id ||
    run.inputs?.batch_ids ||
    run.inputs?.affected_batch_ids ||
    run.inputs?.product_code ||
    run.inputs?.sop_title ||
    run.run_id;

  const updateSectionDraft = (
    secId: string,
    baseTitle: string,
    baseContent: string,
    baseTables: Array<{ headers: string[]; rows: string[][] }>,
    patch: { title?: string; content?: string; tables?: Array<{ headers: string[]; rows: string[][] }> },
  ) => {
    setStatusMsg(null);
    setErrMsg(null);
    setDraftEdits((prev) => {
      const current = prev[secId] || {
        title: baseTitle,
        content: baseContent,
        tables: JSON.parse(JSON.stringify(baseTables || [])),
      };
      return {
        ...prev,
        [secId]: {
          title: patch.title !== undefined ? patch.title : current.title,
          content: patch.content !== undefined ? patch.content : current.content,
          tables: patch.tables !== undefined ? patch.tables : current.tables,
        },
      };
    });
  };

  const handlePresetChange = (presetKey: string) => {
    if (presetKey === 'pharma_teal' || presetKey === 'clinical_navy' || presetKey === 'audit_slate') {
      const p = PRESETS[presetKey];
      setStatusMsg(null);
      setStyle((prev) => ({
        ...prev,
        presetId: presetKey,
        primaryColor: p.primaryColor,
        accentColor: p.accentColor,
        textColor: p.textColor,
      }));
    }
  };

  const handleCommitAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isLocked || pendingCount === 0) return;

    if (changedSections.length > 0 && !commitReason.trim()) {
      setErrMsg(
        locale === 'fr'
          ? 'Un motif ALCOA+ écrit est obligatoire pour enregistrer des modifications de texte.'
          : 'A written ALCOA+ justification is required to commit section text edits.',
      );
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    setErrMsg(null);
    const actor = { id: activePersona.id, name: activePersona.name, role: activePersona.role };

    try {
      let latestRun = run;

      for (const secEdit of changedSections) {
        if (!secEdit.title.trim() || !secEdit.content.trim()) {
          throw new Error(
            locale === 'fr'
              ? 'Les titres et contenus de sections ne peuvent pas être vides.'
              : 'Section titles and content cannot be empty.',
          );
        }
        const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/sections/${secEdit.section_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: secEdit.title,
            content: secEdit.content,
            tables: secEdit.tables,
            reason: commitReason.trim(),
            user: actor,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `HTTP ${res.status}`);
        }
        latestRun = (await res.json()) as RunRecord;
      }

      if (styleChanged || changedSections.length === 0) {
        const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/pdf-style`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ style, user: actor }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `HTTP ${res.status}`);
        }
        latestRun = (await res.json()) as RunRecord;
      }

      setDraftEdits({});
      setCommitReason('');
      onRunUpdated(latestRun);
      setManualTick((v) => v + 1);
      setStatusMsg(t.pdfStyleSavedMsg);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.runSubmitError);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardDraft = () => {
    setDraftEdits({});
    setStyle(savedStyle);
    setCommitReason('');
    setErrMsg(null);
    setStatusMsg(null);
  };

  const handleInlineAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineNewTitle.trim() || !inlineNewContent.trim()) {
      setErrMsg(locale === 'fr' ? 'Titre et contenu requis.' : 'Title and content are required.');
      return;
    }
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: inlineNewTitle,
          content: inlineNewContent,
          user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const updated = (await res.json()) as RunRecord;
      onRunUpdated(updated);
      setAddingInlineSec(false);
      setInlineNewTitle('');
      setInlineNewContent('');
      setManualTick((v) => v + 1);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.runSubmitError);
    } finally {
      setSaving(false);
    }
  };

  const handleInlineRemoveSection = async (sectionId: string) => {
    if (!inlineRmReason.trim()) {
      setErrMsg(locale === 'fr' ? 'Motif ALCOA+ obligatoire.' : 'ALCOA+ reason is required.');
      return;
    }
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/sections/${sectionId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: inlineRmReason,
          user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const updated = (await res.json()) as RunRecord;
      onRunUpdated(updated);
      setInlineRmId(null);
      setInlineRmReason('');
      setManualTick((v) => v + 1);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.runSubmitError);
    } finally {
      setSaving(false);
    }
  };

  const visibleSections = run.draft_sections.filter((s) => !s.removed);
  const removedSections = run.draft_sections.filter((s) => s.removed);

  return (
    <div className="space-y-3">
      {/* Live A4 Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--brand-primary)]">
          ✏️ {t.pdfSubTabCanvas}
        </p>

        <button
          type="button"
          onClick={() => setManualTick((v) => v + 1)}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
        >
          ↻ {t.pdfRefreshBtn}
        </button>
      </div>

      {isLocked && (
        <p className="rounded border border-[var(--border-success-soft)] bg-[var(--bg-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ink-success)]">
          {t.pdfLockedNotice}
        </p>
      )}

      {/* Compact Real-Time Typography & Palette Controls */}
      <form
        onSubmit={handleCommitAll}
        className="space-y-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
      >
        <fieldset disabled={isLocked} className="space-y-2.5">
          <legend className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            {t.pdfPresetLabel} & {t.pdfFontLabel}
          </legend>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <label htmlFor={`pdf-preset-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                {t.pdfPresetLabel}
              </label>
              <select
                id={`pdf-preset-${run.run_id}`}
                value={style.presetId || 'custom'}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
              >
                {Object.entries(PRESETS).map(([k, val]) => (
                  <option key={k} value={k}>
                    {locale === 'fr' ? val.labelFr : val.labelEn}
                  </option>
                ))}
                <option value="custom">{locale === 'fr' ? 'Personnalisé' : 'Custom'}</option>
              </select>
            </div>

            <div>
              <label htmlFor={`pdf-font-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                {t.pdfFontLabel}
              </label>
              <select
                id={`pdf-font-${run.run_id}`}
                value={style.fontFamily}
                onChange={(e) => setStyle((prev) => ({ ...prev, fontFamily: e.target.value as PdfFontFamily }))}
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
              >
                <option value="Helvetica">Helvetica (Sans-serif)</option>
                <option value="Times-Roman">Times-Roman (Serif)</option>
                <option value="Courier">Courier (Monospace)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label htmlFor={`pdf-size-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                  {t.pdfFontSizeLabel}
                </label>
                <select
                  id={`pdf-size-${run.run_id}`}
                  value={String(style.fontSize)}
                  onChange={(e) =>
                    setStyle((prev) => ({
                      ...prev,
                      fontSize: (Number(e.target.value) as 9 | 10 | 11) || 9,
                    }))
                  }
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                >
                  <option value="9">9 pt</option>
                  <option value="10">10 pt</option>
                  <option value="11">11 pt</option>
                </select>
              </div>
              <div>
                <label htmlFor={`pdf-density-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                  {t.pdfDensityLabel}
                </label>
                <select
                  id={`pdf-density-${run.run_id}`}
                  value={style.tableDensity}
                  onChange={(e) =>
                    setStyle((prev) => ({
                      ...prev,
                      tableDensity: e.target.value === 'compact' ? 'compact' : 'comfortable',
                    }))
                  }
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                >
                  <option value="comfortable">{locale === 'fr' ? 'Aéré' : 'Comfortable'}</option>
                  <option value="compact">{locale === 'fr' ? 'Compact' : 'Compact'}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor={`pdf-c1-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                {t.pdfPrimaryColorLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id={`pdf-c1-${run.run_id}`}
                  type="color"
                  value={style.primaryColor}
                  onChange={(e) =>
                    setStyle((prev) => ({ ...prev, presetId: 'custom', primaryColor: e.target.value }))
                  }
                  className="h-7 w-10 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                />
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">{style.primaryColor}</span>
              </div>
            </div>

            <div>
              <label htmlFor={`pdf-c2-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                {t.pdfAccentColorLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id={`pdf-c2-${run.run_id}`}
                  type="color"
                  value={style.accentColor}
                  onChange={(e) =>
                    setStyle((prev) => ({ ...prev, presetId: 'custom', accentColor: e.target.value }))
                  }
                  className="h-7 w-10 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                />
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">{style.accentColor}</span>
              </div>
            </div>

            <div>
              <label htmlFor={`pdf-c3-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]">
                {t.pdfTextColorLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id={`pdf-c3-${run.run_id}`}
                  type="color"
                  value={style.textColor}
                  onChange={(e) =>
                    setStyle((prev) => ({ ...prev, presetId: 'custom', textColor: e.target.value }))
                  }
                  className="h-7 w-10 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                />
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">{style.textColor}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-0.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={style.showSyntheticWatermark}
                onChange={(e) => setStyle((prev) => ({ ...prev, showSyntheticWatermark: e.target.checked }))}
              />
              <span>{t.pdfShowWatermarkLabel}</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={style.includeAuditTrail}
                onChange={(e) => setStyle((prev) => ({ ...prev, includeAuditTrail: e.target.checked }))}
              />
              <span>{t.pdfIncludeAuditLabel}</span>
            </label>
          </div>
        </fieldset>

        {/* Staging / ALCOA+ Commit Bar */}
        {!isLocked && (pendingCount > 0 || statusMsg || errMsg) && (
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
            {changedSections.length > 0 && (
              <div>
                <label htmlFor={`pdf-commit-reason-${run.run_id}`} className="mb-1 block text-[11px] font-semibold text-[var(--ink-amber)]">
                  {t.pdfCommitReasonLabel} ({changedSections.length}) *
                </label>
                <input
                  id={`pdf-commit-reason-${run.run_id}`}
                  type="text"
                  value={commitReason}
                  placeholder={t.pdfCommitReasonPlaceholder}
                  onChange={(e) => setCommitReason(e.target.value)}
                  className="w-full rounded border border-[var(--border-amber-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px]" role="status" aria-live="polite">
                {errMsg ? (
                  <span className="font-semibold text-[var(--ink-danger)]">{errMsg}</span>
                ) : statusMsg ? (
                  <span className="font-semibold text-[var(--ink-success)]">✓ {statusMsg}</span>
                ) : (
                  <span className="font-semibold text-[var(--ink-amber)]">
                    ● {pendingCount} {t.pdfPendingChangesLabel}
                  </span>
                )}
              </div>

              {pendingCount > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
                    className="inline-flex h-8 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]"
                  >
                    {t.pdfDiscardBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-8 items-center justify-center rounded bg-[var(--brand-accent)] px-3 text-xs font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-60"
                  >
                    {saving ? '…' : changedSections.length > 0 ? t.pdfCommitAllBtn : t.pdfSaveStyleBtn}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      <div className="space-y-2">
        {!isLocked && (
            <p className="text-[11px] text-[var(--ink-muted)]">
              <span aria-hidden="true">💡 </span>
              {t.pdfDirectEditHint}
            </p>
          )}

          {/* Live A4 Paper Sheet Canvas (0ms instant update) */}
          <div
            className="max-h-[72dvh] overflow-y-auto rounded border border-[var(--border-subtle)] bg-[#e9ece9] p-3 sm:p-4"
          >
            <div
              className="mx-auto max-w-[680px] rounded border border-[#cfd8d3] bg-white p-5 shadow-md sm:p-6"
              style={{ fontFamily: cssFont, color: style.textColor, fontSize: `${bodyPx}px` }}
            >
              {/* Top Brand Banner (Directly Editable Header Subtitle) */}
              <div
                className="flex flex-wrap items-start justify-between gap-3 rounded-sm p-3.5 text-white transition-colors"
                style={{ backgroundColor: style.primaryColor }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <PharmaLogo variant="banner" className="mt-0.5 h-8 w-8 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-bold leading-tight text-white">{APP_CONFIG.name}</div>
                    <input
                      type="text"
                      aria-label={t.pdfHeaderTitleLabel}
                      readOnly={isLocked}
                      value={style.headerTitle}
                      onChange={(e) => setStyle((prev) => ({ ...prev, headerTitle: e.target.value }))}
                      className={`mt-1 w-full rounded px-1 py-0.5 text-[11px] text-[#d5ece3] outline-none ${
                        isLocked
                          ? 'cursor-default bg-transparent'
                          : 'bg-white/10 hover:bg-white/15 focus:bg-white/20 focus:ring-1 focus:ring-white/60'
                      }`}
                    />
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  {style.showSyntheticWatermark && (
                    <span className="inline-block rounded bg-[#fff4db] px-2 py-0.5 text-[9px] font-bold text-[#805b16]">
                      {run.review_confirmed ? 'SYNTHETIC / DEMO DATA' : 'SYNTHETIC · DRAFT PREVIEW'}
                    </span>
                  )}
                  <div className="mt-1.5 font-mono text-[10px] text-[#c5d7d5]">Run ID: {run.run_id}</div>
                </div>
              </div>

              {/* Module Title */}
              <h3 className="mt-4 text-sm font-bold" style={{ color: style.primaryColor }}>
                {modTitle}
              </h3>

              {/* 2x3 Document Control Metadata Grid */}
              <div className="mt-2 overflow-hidden rounded-sm border border-[#dce4e0] text-[11px]">
                <div className="grid grid-cols-4 border-b border-[#dce4e0]">
                  <div className={`bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Batch / Ref</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>{String(batchLabel)}</div>
                  <div className={`border-l border-[#dce4e0] bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Template</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>{run.template_version}</div>
                </div>
                <div className="grid grid-cols-4 border-b border-[#dce4e0]">
                  <div className={`bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Status</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>{run.status}</div>
                  <div className={`border-l border-[#dce4e0] bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Sign-Off</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>
                    {run.review_confirmed ? 'Confirmed (Internal QA)' : 'Draft Preview'}
                  </div>
                </div>
                <div className="grid grid-cols-4">
                  <div className={`bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Confirmed By</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>
                    {run.review_confirmed ? run.signed_by?.name || 'N/A' : `Pending (${run.created_by.name})`}
                  </div>
                  <div className={`border-l border-[#dce4e0] bg-[#f3f5f3] font-bold text-[#5c7074] ${cellPadClass}`}>Timestamp</div>
                  <div className={`border-l border-[#dce4e0] ${cellPadClass}`}>
                    {run.signed_at ? new Date(run.signed_at).toISOString().slice(0, 16).replace('T', ' ') + 'Z' : 'Pending'}
                  </div>
                </div>
              </div>

              {/* Regulatory Notice Box */}
              <div className="mt-3 border-l-4 border-[#b78a2d] bg-[#fff4db] px-3 py-2 text-[10px] text-[#805b16]">
                {run.review_confirmed
                  ? 'Compliance Notice: Calculations and rule checks are deterministic. Internal QA Reviewer Sign-Off Gate only — NOT a qualified e-signature under Algerian Law No. 26-02.'
                  : 'UNCONFIRMED DRAFT PREVIEW — DO NOT DISTRIBUTE AS FINAL RECORD. Resolve all exceptions and confirm Reviewer Sign-Off Gate before export.'}
              </div>

              {/* 4 KPI Strip */}
              <div className="mt-3 grid grid-cols-4 gap-2">
                {[
                  { label: 'TOTAL CHECKS', val: run.summary.total_checks },
                  { label: 'DETERMINISTIC', val: run.summary.deterministic_flags },
                  { label: 'AI FLAGS', val: run.summary.ai_flags },
                  { label: 'RESOLVED', val: `${run.exceptions.filter((e) => e.verified).length}/${run.exceptions.length}` },
                ].map((k) => (
                  <div key={k.label} className="rounded-sm border border-[#dce4e0] p-2">
                    <div className="text-[9px] font-bold text-[#5c7074]">{k.label}</div>
                    <div className="mt-0.5 text-sm font-bold" style={{ color: style.primaryColor }}>
                      {k.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Section 1: Sources & Parameters */}
              <div className="mt-4">
                <div className="flex items-center gap-2 border-b border-[#dce4e0] pb-1">
                  <span className="inline-block h-3.5 w-1" style={{ backgroundColor: style.accentColor }} />
                  <h4 className="text-xs font-bold" style={{ color: style.primaryColor }}>
                    1. Immutable Source Evidence & Input Parameters
                  </h4>
                </div>
                <table className="mt-2 w-full border-collapse border border-[#dce4e0] text-[10px]">
                  <thead className="bg-[#edf4f0]" style={{ color: style.primaryColor }}>
                    <tr>
                      <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>FILE ID</th>
                      <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>FILENAME</th>
                      <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>SHA-256</th>
                    </tr>
                  </thead>
                  <tbody>
                    {run.files.map((f) => (
                      <tr key={f.file_id}>
                        <td className={`border border-[#dce4e0] font-mono ${cellPadClass}`}>{f.file_id}</td>
                        <td className={`border border-[#dce4e0] ${cellPadClass}`}>{f.file_name}</td>
                        <td className={`border border-[#dce4e0] font-mono ${cellPadClass}`}>sha256:{f.sha256.slice(0, 14)}...</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Section 2: Real-Time Direct-Editable Draft Sections */}
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dce4e0] pb-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-3.5 w-1" style={{ backgroundColor: style.accentColor }} />
                    <h4 className="text-xs font-bold" style={{ color: style.primaryColor }}>
                      2. Draft Sections & Calculations ({visibleSections.length})
                    </h4>
                  </div>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => setAddingInlineSec((v) => !v)}
                      className="rounded border border-[#dce4e0] bg-[#edf4f0] px-2 py-0.5 text-[10px] font-bold hover:opacity-85"
                      style={{ color: style.accentColor }}
                    >
                      {t.addSectionBtn}
                    </button>
                  )}
                </div>

                {addingInlineSec && !isLocked && (
                  <div className="mt-2 space-y-2 rounded border border-[#dce4e0] bg-[#f3f5f3] p-2.5 text-xs">
                    <input
                      type="text"
                      aria-label={t.newSectionTitleLabel}
                      placeholder={t.newSectionTitleLabel}
                      value={inlineNewTitle}
                      onChange={(e) => setInlineNewTitle(e.target.value)}
                      className="w-full rounded border border-[#dce4e0] bg-white px-2 py-1 text-xs"
                    />
                    <textarea
                      rows={2}
                      aria-label={t.newSectionContentLabel}
                      placeholder={t.newSectionContentLabel}
                      value={inlineNewContent}
                      onChange={(e) => setInlineNewContent(e.target.value)}
                      className="w-full rounded border border-[#dce4e0] bg-white px-2 py-1 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleInlineAddSection}
                        className="rounded px-2.5 py-1 text-[11px] font-semibold text-white"
                        style={{ backgroundColor: style.accentColor }}
                      >
                        {t.saveNewSectionBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingInlineSec(false)}
                        className="rounded border border-[#dce4e0] bg-white px-2.5 py-1 text-[11px]"
                      >
                        {t.cancelBtn}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-2.5 space-y-3">
                  {visibleSections.map((sec) => {
                    const isAi = sec.generated_by === 'AI';
                    const draft = draftEdits[sec.section_id];
                    const curTitle = draft ? draft.title : sec.title;
                    const curContent = draft ? draft.content : sec.content;
                    const curTables = draft ? draft.tables : sec.tables;
                    const isModifiedLive =
                      curTitle !== sec.title ||
                      curContent !== sec.content ||
                      JSON.stringify(curTables) !== JSON.stringify(sec.tables);

                    return (
                      <div key={sec.section_id} className="rounded-sm border border-[#e6ece8]">
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 bg-[#f3f5f3] px-2.5 py-1.5"
                          style={{ borderLeft: `3px solid ${isAi ? '#b78a2d' : style.accentColor}` }}
                        >
                          <input
                            type="text"
                            aria-label={`${t.editSectionTitleLabel}: ${sec.title}`}
                            readOnly={isLocked}
                            value={curTitle}
                            onChange={(e) =>
                              updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { title: e.target.value })
                            }
                            className={`min-w-[180px] flex-1 rounded px-1 py-0.5 text-xs font-bold outline-none ${
                              isLocked
                                ? 'cursor-default bg-transparent'
                                : 'bg-transparent hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-[var(--brand-accent)]'
                            }`}
                            style={{ color: style.primaryColor }}
                          />

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isModifiedLive && (
                              <span className="rounded bg-[#fff4db] px-1.5 py-0.5 text-[9px] font-bold text-[#805b16]">
                                ● EDITED
                              </span>
                            )}
                            <span
                              className="rounded px-1.5 py-0.5 text-[9px] font-bold"
                              style={{
                                backgroundColor: isAi ? '#fff4db' : '#edf4f0',
                                color: isAi ? '#805b16' : style.accentColor,
                              }}
                            >
                              {sec.custom ? 'PHARMACIST NOTE' : isAi ? 'AI SUGGESTION' : 'DETERMINISTIC'}
                            </span>
                            {!isLocked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineRmId(inlineRmId === sec.section_id ? null : sec.section_id);
                                  setInlineRmReason('');
                                }}
                                title={t.removeSectionBtn}
                                className="rounded border border-[#e6b3b3] bg-white px-1.5 py-0.5 text-[9px] font-bold text-[#9f2c2c] hover:bg-[#fdf2f2]"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>

                        {inlineRmId === sec.section_id && !isLocked && (
                          <div className="flex flex-wrap items-center gap-2 border-b border-[#e6b3b3] bg-[#fdf2f2] px-2.5 py-1.5 text-[11px]">
                            <input
                              type="text"
                              aria-label={t.removeReasonLabel}
                              placeholder={t.removeReasonPlaceholder}
                              value={inlineRmReason}
                              onChange={(e) => setInlineRmReason(e.target.value)}
                              className="min-w-[160px] flex-1 rounded border border-[#e6b3b3] bg-white px-2 py-0.5 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleInlineRemoveSection(sec.section_id)}
                              className="rounded bg-[#9f2c2c] px-2 py-0.5 text-[10px] font-semibold text-white"
                            >
                              {t.confirmRemoveSectionBtn}
                            </button>
                          </div>
                        )}

                        <div className="p-2.5 space-y-2">
                          <textarea
                            aria-label={`${t.editSectionTextLabel}: ${curTitle}`}
                            readOnly={isLocked}
                            rows={estimateRows(curContent)}
                            value={curContent}
                            onChange={(e) =>
                              updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { content: e.target.value })
                            }
                            className={`w-full resize-y rounded px-1.5 py-1 leading-relaxed outline-none ${
                              isLocked
                                ? 'cursor-default bg-transparent'
                                : 'bg-transparent hover:bg-[#fafbfa] focus:bg-[#fffefa] focus:ring-1 focus:ring-[var(--brand-accent)]'
                            }`}
                            style={{ color: style.textColor, fontSize: `${bodyPx}px` }}
                          />

                          {curTables.map((tbl, tIdx) => (
                            <div key={tIdx} className="space-y-1">
                              <table className="w-full border-collapse border border-[#dce4e0] text-[10px]">
                                <thead className="bg-[#edf4f0]" style={{ color: style.primaryColor }}>
                                  <tr>
                                    {tbl.headers.map((h, hIdx) => (
                                      <th key={hIdx} className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>
                                        <input
                                          type="text"
                                          readOnly={isLocked}
                                          aria-label={`Table header ${hIdx + 1}`}
                                          value={h}
                                          onChange={(e) => {
                                            const nextTables = curTables.map((tb, ti) =>
                                              ti === tIdx
                                                ? { ...tb, headers: tb.headers.map((hv, hi) => (hi === hIdx ? e.target.value : hv)) }
                                                : tb,
                                            );
                                            updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { tables: nextTables });
                                          }}
                                          className="w-full bg-transparent font-bold outline-none focus:bg-white focus:ring-1 focus:ring-[var(--brand-accent)]"
                                        />
                                      </th>
                                    ))}
                                    {!isLocked && <th className="w-7 border border-[#dce4e0]" aria-label="Row actions" />}
                                  </tr>
                                </thead>
                                <tbody>
                                  {tbl.rows.map((r, rIdx) => (
                                    <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#fafbfa]' : 'bg-white'}>
                                      {r.map((cell, cIdx) => (
                                        <td key={cIdx} className={`border border-[#dce4e0] ${cellPadClass}`}>
                                          <input
                                            type="text"
                                            readOnly={isLocked}
                                            aria-label={`Row ${rIdx + 1} Col ${cIdx + 1}`}
                                            value={cell}
                                            onChange={(e) => {
                                              const nextTables = curTables.map((tb, ti) =>
                                                ti === tIdx
                                                  ? {
                                                      ...tb,
                                                      rows: tb.rows.map((rv, ri) =>
                                                        ri === rIdx ? rv.map((cv, ci) => (ci === cIdx ? e.target.value : cv)) : rv,
                                                      ),
                                                    }
                                                  : tb,
                                              );
                                              updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { tables: nextTables });
                                            }}
                                            className="w-full bg-transparent outline-none focus:bg-[#fffefa] focus:ring-1 focus:ring-[var(--brand-accent)]"
                                          />
                                        </td>
                                      ))}
                                      {!isLocked && (
                                        <td className="border border-[#dce4e0] text-center">
                                          <button
                                            type="button"
                                            title={locale === 'fr' ? 'Supprimer la ligne' : 'Delete row'}
                                            onClick={() => {
                                              const nextTables = curTables.map((tb, ti) =>
                                                ti === tIdx ? { ...tb, rows: tb.rows.filter((_, ri) => ri !== rIdx) } : tb,
                                              );
                                              updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { tables: nextTables });
                                            }}
                                            className="px-1 text-[10px] font-bold text-[#9f2c2c] hover:bg-[#fdf2f2]"
                                          >
                                            ×
                                          </button>
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const blankRow = tbl.headers.map(() => '');
                                    const nextTables = curTables.map((tb, ti) =>
                                      ti === tIdx ? { ...tb, rows: [...tb.rows, blankRow] } : tb,
                                    );
                                    updateSectionDraft(sec.section_id, sec.title, sec.content, sec.tables, { tables: nextTables });
                                  }}
                                  className="rounded border border-[#dce4e0] bg-[#f3f5f3] px-2 py-0.5 text-[10px] font-semibold text-[#17675d] hover:bg-[#edf4f0]"
                                >
                                  + {locale === 'fr' ? 'Ajouter une ligne' : 'Add Row'}
                                </button>
                              )}
                            </div>
                          ))}

                          {sec.citations.length > 0 && (
                            <p className="text-[10px] text-[#305d78]">
                              Citations:{' '}
                              {sec.citations
                                .map((c) => `[${c.label} -> ${c.source_ref.file_name} (${c.source_ref.location})]`)
                                .join(' | ')}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {removedSections.length > 0 && (
                  <p className="mt-2 rounded border border-[#dce4e0] bg-[#f3f5f3] px-2.5 py-1.5 text-[10px] italic text-[#5c7074]">
                    {removedSections.length} section(s) excluded from print view:{' '}
                    {removedSections.map((s) => s.title).join(', ')}
                  </p>
                )}
              </div>

              {/* Section 3: Exceptions Summary */}
              <div className="mt-4">
                <div className="flex items-center gap-2 border-b border-[#dce4e0] pb-1">
                  <span className="inline-block h-3.5 w-1" style={{ backgroundColor: style.accentColor }} />
                  <h4 className="text-xs font-bold" style={{ color: style.primaryColor }}>
                    3. Exceptions & Pharmacist Resolution Ledger ({run.exceptions.length})
                  </h4>
                </div>
                {run.exceptions.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#5c7074]">No deterministic or AI exceptions flagged.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {run.exceptions.map((ex) => (
                      <div key={ex.exception_id} className="rounded-sm border border-[#dce4e0] text-[10px]">
                        <div className="flex items-center gap-2 bg-[#edf4f0] px-2.5 py-1 font-bold" style={{ color: style.primaryColor }}>
                          <span className="rounded bg-[#fde2e2] px-1.5 py-0.5 text-[9px] text-[#9f2c2c]">{ex.severity}</span>
                          <span>
                            {ex.title} [{ex.source_engine}]
                          </span>
                        </div>
                        <div className="p-2">
                          <p>{ex.description}</p>
                          <p className="mt-1 font-semibold" style={{ color: ex.verified ? '#146342' : '#805b16' }}>
                            {ex.verified ? `✓ ${ex.decision}: ${ex.reason}` : '● Pending Pharmacist Resolution'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 5: Live Toggleable ALCOA+ Appendix */}
              {style.includeAuditTrail && (
                <div className="mt-4">
                  <div className="flex items-center gap-2 border-b border-[#dce4e0] pb-1">
                    <span className="inline-block h-3.5 w-1" style={{ backgroundColor: style.accentColor }} />
                    <h4 className="text-xs font-bold" style={{ color: style.primaryColor }}>
                      5. Immutable ALCOA+ Audit History ({auditEvents.length})
                    </h4>
                  </div>
                  <table className="mt-2 w-full border-collapse border border-[#dce4e0] text-[9.5px]">
                    <thead className="bg-[#edf4f0]" style={{ color: style.primaryColor }}>
                      <tr>
                        <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>UTC</th>
                        <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>ACTOR</th>
                        <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>ACTION</th>
                        <th className={`border border-[#dce4e0] text-left font-bold ${cellPadClass}`}>DETAILS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditEvents.slice(0, 12).map((ev) => (
                        <tr key={ev.event_id}>
                          <td className={`border border-[#dce4e0] font-mono ${cellPadClass}`}>
                            {new Date(ev.timestamp).toISOString().slice(11, 19)}Z
                          </td>
                          <td className={`border border-[#dce4e0] ${cellPadClass}`}>{ev.user_name}</td>
                          <td className={`border border-[#dce4e0] font-semibold ${cellPadClass}`}>{ev.action}</td>
                          <td className={`border border-[#dce4e0] ${cellPadClass}`}>{ev.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Running Footer (Directly Editable Footer Text) */}
              <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#dce4e0] pt-2 text-[10px] text-[#5c7074]">
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <span className="shrink-0 font-semibold">{APP_CONFIG.name} ·</span>
                  <input
                    type="text"
                    aria-label={t.pdfFooterTextLabel}
                    readOnly={isLocked}
                    value={style.footerText}
                    onChange={(e) => setStyle((prev) => ({ ...prev, footerText: e.target.value }))}
                    className={`min-w-0 flex-1 rounded px-1 py-0.5 text-[10px] text-[#5c7074] outline-none ${
                      isLocked
                        ? 'cursor-default bg-transparent'
                        : 'bg-transparent hover:bg-[#f3f5f3] focus:bg-[#fffefa] focus:ring-1 focus:ring-[var(--brand-accent)]'
                    }`}
                  />
                </div>
                <span className="shrink-0 font-bold" style={{ color: style.primaryColor }}>
                  Page 1 · Live Sheet
                </span>
              </div>
            </div>
          </div>
      </div>
    </div>
  );
}
