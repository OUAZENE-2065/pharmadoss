'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  APP_CONFIG,
  DECISION_LABELS,
  I18N,
  Locale,
  LOCATION_LABELS,
  Persona,
  SEVERITY_LABELS,
  STATUS_LABELS,
} from '@/config/app.config';
import { FilePreviewResponse, GmpModuleDefinition, RunRecord, SourceRef } from '@/types/gmp';

interface TwoPaneViewerProps {
  locale: Locale;
  run: RunRecord;
  moduleDef?: GmpModuleDefinition;
  activePersona: Persona;
  onRunUpdated: (updated: RunRecord) => void;
  onOpenAudit: () => void;
  onStartNewRun: () => void;
}

export function TwoPaneViewer({
  locale,
  run,
  moduleDef,
  activePersona,
  onRunUpdated,
  onOpenAudit,
  onStartNewRun,
}: TwoPaneViewerProps) {
  const t = I18N[locale];
  const [mobilePane, setMobilePane] = useState<'draft' | 'source'>('draft');
  const [sourceExpanded, setSourceExpanded] = useState(false);
  const [activeFileId, setActiveFileId] = useState<string>(run.files[0]?.file_id || '');
  const [highlightRef, setHighlightRef] = useState<SourceRef | null>(null);
  const [scrollTick, setScrollTick] = useState(0);
  const [filePreview, setFilePreview] = useState<FilePreviewResponse | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Exception dismissal state per exception_id
  const [dismissTargetId, setDismissTargetId] = useState<string | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [dismissError, setDismissError] = useState<string | null>(null);

  // Section human edit state
  const [editingSecId, setEditingSecId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [showOriginalMap, setShowOriginalMap] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const sourceScrollerRef = useRef<HTMLDivElement>(null);
  const tabDraftRef = useRef<HTMLButtonElement>(null);
  const tabSourceRef = useRef<HTMLButtonElement>(null);

  const unresolvedCount = run.exceptions.filter((e) => !e.verified).length;
  const activeFileMeta = run.files.find((f) => f.file_id === activeFileId) || run.files[0];
  const isPdfFile = activeFileMeta?.file_name.toLowerCase().endsWith('.pdf');

  useEffect(() => {
    if (run.files[0] && !run.files.some((f) => f.file_id === activeFileId)) {
      setActiveFileId(run.files[0].file_id);
    }
  }, [run, activeFileId]);

  useEffect(() => {
    if (!activeFileMeta || isPdfFile) {
      setFilePreview(null);
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/files/${activeFileMeta.file_id}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setFilePreview(data as FilePreviewResponse);
      })
      .catch(() => {
        if (!cancelled) setFilePreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [run.run_id, activeFileMeta, isPdfFile]);

  // Synchronize vertical AND horizontal scroll strictly after filePreview mounts
  useEffect(() => {
    if (!highlightRef || highlightRef.file_id !== activeFileId) return;
    if (loadingFile || !filePreview || filePreview.kind !== 'spreadsheet') return;

    const targetRow = parseHighlightRow(highlightRef);
    if (!targetRow) return;

    const rafId = requestAnimationFrame(() => {
      const container = sourceScrollerRef.current;
      if (!container) return;

      const targetCol = parseHighlightCol(highlightRef);
      let cellEl: Element | null = null;
      if (targetCol) {
        cellEl = container.querySelector(`[data-src-cell="${activeFileId}-${targetRow}-${targetCol}"]`);
      }
      if (!cellEl) {
        cellEl = container.querySelector(`[data-src-focus-cell="${activeFileId}-${targetRow}"]`);
      }
      const rowEl = container.querySelector(`[data-src-row="${activeFileId}-${targetRow}"]`);
      const target = cellEl || rowEl;

      if (target instanceof HTMLElement) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const nextTop = container.scrollTop + (targetRect.top - containerRect.top) - containerRect.height / 2 + targetRect.height / 2;
        const nextLeft = container.scrollLeft + (targetRect.left - containerRect.left) - containerRect.width / 2 + targetRect.width / 2;
        container.scrollTo({
          top: Math.max(0, nextTop),
          left: cellEl ? Math.max(0, nextLeft) : container.scrollLeft,
          behavior: 'smooth',
        });
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [highlightRef, scrollTick, activeFileId, filePreview, loadingFile]);

  const jumpToSource = (ref: SourceRef) => {
    setActiveFileId(ref.file_id);
    setHighlightRef(ref);
    setScrollTick((n) => n + 1);
    setMobilePane('source');
    if (window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        document.getElementById('panel-source-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    const locType = LOCATION_LABELS[ref.location_type]?.[locale] || ref.location_type;
    setLiveAnnouncement(`${t.anchorSyncedPrefix}: ${locType} ${ref.location}`);
  };

  const handleResolveException = async (
    exceptionId: string,
    decision: 'CONFIRMED' | 'DISMISSED',
    reason?: string,
  ) => {
    if (decision === 'DISMISSED' && !reason?.trim()) {
      setDismissError(t.dismissReasonRequired);
      return;
    }
    setActionError(null);
    setDismissError(null);
    try {
      const res = await fetch(
        `${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/exceptions/${exceptionId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            reason: reason?.trim() || (decision === 'CONFIRMED' ? t.confirmDefaultReason : ''),
            user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
          }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const updated = (await res.json()) as RunRecord;
      setDismissTargetId(null);
      setDismissReason('');
      onRunUpdated(updated);
      setLiveAnnouncement(`${DECISION_LABELS[decision]?.[locale] || decision}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.runSubmitError);
    }
  };

  const handleSaveSectionEdit = async (sectionId: string) => {
    if (!editContent.trim() || !editReason.trim()) {
      setEditError(
        locale === 'fr'
          ? 'Le texte révisé et la justification sont obligatoires.'
          : 'Revised text and human justification are required.',
      );
      return;
    }
    setEditError(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/sections/${sectionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: editContent,
          reason: editReason,
          user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updated = (await res.json()) as RunRecord;
      setEditingSecId(null);
      setEditReason('');
      onRunUpdated(updated);
      setLiveAnnouncement(t.saveEditBtn);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : t.runSubmitError);
    }
  };

  const handleSignOff = async () => {
    setActionError(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/sign-off`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const updated = (await res.json()) as RunRecord;
      onRunUpdated(updated);
      setLiveAnnouncement(t.signOffDoneLabel);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.runSubmitError);
    }
  };

  const localizedRunStatus = run.review_confirmed
    ? t.reviewConfirmedBadge
    : STATUS_LABELS[run.status]?.[locale] || run.status;
  const moduleTitle = moduleDef
    ? `${moduleDef.code} · ${locale === 'fr' ? moduleDef.titleFr : moduleDef.titleEn}`
    : run.module_id;
  const batchIdentifier =
    run.inputs?.batch_id ||
    run.inputs?.batch_ids ||
    run.inputs?.affected_batch_ids ||
    run.inputs?.product_code ||
    run.inputs?.sop_title ||
    run.run_id;

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = mobilePane === 'draft' ? 'source' : 'draft';
      setMobilePane(next);
      (next === 'draft' ? tabDraftRef.current : tabSourceRef.current)?.focus();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div aria-live="polite" className="visually-hidden">
        {liveAnnouncement}
      </div>

      {/* Top Run Context & Summary Strip with Single <h1> */}
      <section className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-accent)]">
              {moduleTitle}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-[var(--brand-primary)] sm:text-xl">
                {batchIdentifier}
              </h1>
              <span
                className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                  run.status === 'Exceptions Detected'
                    ? 'bg-[var(--bg-amber-soft)] text-[var(--ink-amber)]'
                    : 'bg-[var(--bg-success-soft)] text-[var(--ink-success)]'
                }`}
              >
                {localizedRunStatus}
              </span>
              <span className="text-xs text-[var(--ink-muted)]">
                {t.templateLabel}: <strong>{run.template_version}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenAudit}
              className="inline-flex h-9 min-w-[132px] items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
            >
              {t.auditDrawerBtn}
            </button>
            <button
              type="button"
              onClick={onStartNewRun}
              className="inline-flex h-9 min-w-[132px] items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--brand-accent)] hover:bg-[var(--bg-canvas)]"
            >
              + {t.newRunBtn}
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-4">
          <div className="rounded bg-[var(--bg-canvas)] px-3 py-2">
            <p className="text-[11px] text-[var(--ink-muted)]">{t.summaryChecks}</p>
            <p className="text-base font-semibold text-[var(--brand-primary)]">{run.summary.total_checks}</p>
          </div>
          <div className="rounded bg-[var(--bg-canvas)] px-3 py-2">
            <p className="text-[11px] text-[var(--ink-muted)]">{t.summaryDet}</p>
            <p className="text-base font-semibold text-[var(--brand-primary)]">{run.summary.deterministic_flags}</p>
          </div>
          <div className="rounded bg-[var(--bg-canvas)] px-3 py-2">
            <p className="text-[11px] text-[var(--ink-muted)]">{t.summaryAi}</p>
            <p className="text-base font-semibold text-[var(--brand-primary)]">{run.summary.ai_flags}</p>
          </div>
          <div className="rounded bg-[var(--bg-canvas)] px-3 py-2">
            <p className="text-[11px] text-[var(--ink-muted)]">{t.summaryMissing}</p>
            <p className="text-base font-semibold text-[var(--ink-amber)]">{run.summary.missing_data_count}</p>
          </div>
        </div>
      </section>

      {/* Accessible Mobile Tabs (ARIA tablist pattern) */}
      <div
        className="grid grid-cols-2 gap-2 lg:hidden"
        role="tablist"
        aria-label={locale === 'fr' ? 'Panneaux de revue' : 'Review split panes'}
        onKeyDown={handleTabKeyDown}
      >
        <button
          ref={tabDraftRef}
          id="mobile-tab-draft"
          type="button"
          role="tab"
          aria-selected={mobilePane === 'draft'}
          aria-controls="panel-draft-pane"
          tabIndex={mobilePane === 'draft' ? 0 : -1}
          onClick={() => setMobilePane('draft')}
          className={`rounded border py-2 text-xs font-semibold ${
            mobilePane === 'draft'
              ? 'border-[var(--brand-accent)] bg-[var(--brand-accent)] text-[var(--ink-on-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
          }`}
        >
          {t.tabDraftPane}
        </button>
        <button
          ref={tabSourceRef}
          id="mobile-tab-source"
          type="button"
          role="tab"
          aria-selected={mobilePane === 'source'}
          aria-controls="panel-source-pane"
          tabIndex={mobilePane === 'source' ? 0 : -1}
          onClick={() => setMobilePane('source')}
          className={`rounded border py-2 text-xs font-semibold ${
            mobilePane === 'source'
              ? 'border-[var(--brand-accent)] bg-[var(--brand-accent)] text-[var(--ink-on-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
          }`}
        >
          {t.tabSourcePane}
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded border border-[var(--border-danger-soft)] bg-[var(--bg-danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--ink-danger)]"
        >
          {actionError}
        </div>
      )}

      {/* Split-Screen Workspace: Balanced 44% / 56% on Desktop, expandable Right Pane */}
      <div
        className={`grid grid-cols-1 gap-4 lg:items-start ${
          sourceExpanded ? 'lg:grid-cols-1' : 'lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]'
        }`}
      >
        {/* LEFT PANE: Draft & Exceptions */}
        <div
          id="panel-draft-pane"
          role="tabpanel"
          aria-labelledby="mobile-tab-draft"
          className={`space-y-4 ${
            sourceExpanded ? 'hidden' : mobilePane === 'source' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Exceptions Panel */}
          <section
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            aria-labelledby="exc-heading"
          >
            <h2 id="exc-heading" className="text-sm font-semibold text-[var(--brand-primary)]">
              {t.exceptionsTitle} ({unresolvedCount}/{run.exceptions.length})
            </h2>

            {run.exceptions.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--ink-muted)]">{t.noExceptions}</p>
            ) : (
              <div className="mt-3 space-y-3">
                {run.exceptions.map((ex) => {
                  const isDismissing = dismissTargetId === ex.exception_id;
                  const severityText = SEVERITY_LABELS[ex.severity]?.[locale] || ex.severity;
                  const severityStyle =
                    ex.severity === 'HIGH'
                      ? 'bg-[var(--bg-danger-badge)] text-[var(--ink-danger)]'
                      : ex.severity === 'MEDIUM'
                      ? 'bg-[var(--bg-amber-highlight)] text-[var(--ink-amber)]'
                      : 'bg-[var(--bg-chip)] text-[var(--ink-chip)]';
                  const decisionText = ex.decision ? DECISION_LABELS[ex.decision]?.[locale] || ex.decision : '';
                  const dismissErrId = `dismiss-err-${ex.exception_id}`;

                  return (
                    <article
                      key={ex.exception_id}
                      className={`rounded border p-3 ${
                        ex.verified
                          ? 'border-[var(--border-success-soft)] bg-[var(--bg-success-soft)]'
                          : 'border-[var(--border-amber-soft)] bg-[var(--bg-amber-soft)]'
                      }`}
                    >
                      <div className="flex flex-nowrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${severityStyle}`}>
                            {severityText}
                          </span>
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-primary)]">
                            {ex.source_engine === 'AI' ? t.badgeAi : t.badgeRule}
                            {ex.confidence ? ` · ${t.confidenceLabel} ${Math.round(ex.confidence * 100)}%` : ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => jumpToSource(ex.source_ref)}
                          className="shrink-0 whitespace-nowrap rounded bg-[var(--bg-chip)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-chip)] hover:bg-[var(--bg-chip-hover)]"
                        >
                          <span aria-hidden="true">↗ </span>
                          {t.viewSourceBtn} ({ex.source_ref.location})
                        </button>
                      </div>

                      <h3 className="mt-2 text-sm font-semibold text-[var(--brand-primary)]">{ex.title}</h3>
                      <p className="mt-1 text-xs text-[var(--ink-primary)]">{ex.description}</p>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">{ex.suggested_action}</p>

                      {ex.verified ? (
                        <p className="mt-2 text-xs font-semibold text-[var(--ink-success)]">
                          <span aria-hidden="true">✓ </span>
                          {decisionText} · {ex.reason} ({ex.resolved_by?.name})
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleResolveException(ex.exception_id, 'CONFIRMED')}
                              className="inline-flex h-9 min-w-[120px] items-center justify-center rounded bg-[var(--brand-accent)] px-3.5 text-xs font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)]"
                            >
                              {t.confirmBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDismissTargetId(isDismissing ? null : ex.exception_id);
                                setDismissReason('');
                                setDismissError(null);
                              }}
                              className="inline-flex h-9 min-w-[156px] items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                            >
                              {t.dismissBtn}
                            </button>
                          </div>

                          {isDismissing && (
                            <div className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                              <label
                                htmlFor={`dismiss-${ex.exception_id}`}
                                className="block text-[11px] font-semibold text-[var(--ink-primary)]"
                              >
                                {t.dismissReasonLabel}
                              </label>
                              <textarea
                                id={`dismiss-${ex.exception_id}`}
                                rows={2}
                                value={dismissReason}
                                placeholder={t.dismissReasonPlaceholder}
                                aria-invalid={Boolean(dismissError)}
                                aria-describedby={dismissError ? dismissErrId : undefined}
                                onChange={(e) => {
                                  setDismissReason(e.target.value);
                                  if (dismissError && e.target.value.trim()) setDismissError(null);
                                }}
                                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                              />
                              {dismissError && (
                                <p id={dismissErrId} role="alert" className="text-[11px] font-semibold text-[var(--ink-danger)]">
                                  {dismissError}
                                </p>
                              )}
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleResolveException(ex.exception_id, 'DISMISSED', dismissReason)}
                                  className="rounded bg-[var(--brand-primary)] px-3 py-1 text-xs font-semibold text-[var(--ink-on-primary)]"
                                >
                                  {t.confirmDismissBtn}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDismissTargetId(null)}
                                  className="rounded border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--ink-muted)]"
                                >
                                  {t.cancelBtn}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Draft Sections */}
          <section
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            aria-labelledby="sec-heading"
          >
            <h2 id="sec-heading" className="text-sm font-semibold text-[var(--brand-primary)]">
              {t.draftSectionsTitle}
            </h2>

            <div className="mt-3 space-y-4">
              {run.draft_sections.map((sec) => {
                const isEditing = editingSecId === sec.section_id;
                const hasBeenEdited = sec.content !== sec.original_content;
                const showOrig = Boolean(showOriginalMap[sec.section_id]);
                const editErrId = `edit-err-${sec.section_id}`;

                return (
                  <article key={sec.section_id} className="space-y-2.5 rounded border border-[var(--border-subtle)] p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--brand-primary)]">{sec.title}</h3>
                        <span className="rounded bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                          {sec.generated_by === 'AI' ? t.badgeAi : t.badgeRule}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {hasBeenEdited && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowOriginalMap((prev) => ({ ...prev, [sec.section_id]: !showOrig }))
                            }
                            className="text-xs font-semibold text-[var(--brand-accent)] underline"
                          >
                            {showOrig ? t.hideOriginalBtn : t.inspectOriginalBtn}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSecId(sec.section_id);
                            setEditContent(sec.content);
                            setEditReason('');
                            setEditError(null);
                          }}
                          className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                        >
                          {t.editBtn}
                        </button>
                      </div>
                    </div>

                    {showOrig && hasBeenEdited && (
                      <div className="rounded border border-[var(--border-amber-soft)] bg-[var(--bg-amber-soft)] p-2.5 text-xs text-[var(--ink-amber)]">
                        <strong>{t.originalPreservedLabel}</strong> {sec.original_content}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="space-y-2.5 rounded bg-[var(--bg-canvas)] p-3">
                        <div>
                          <label
                            htmlFor={`edit-text-${sec.section_id}`}
                            className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]"
                          >
                            {t.editSectionTextLabel}
                          </label>
                          <textarea
                            id={`edit-text-${sec.section_id}`}
                            rows={4}
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-reason-${sec.section_id}`}
                            className="mb-1 block text-[11px] font-semibold text-[var(--ink-primary)]"
                          >
                            {t.editReasonLabel}
                          </label>
                          <input
                            id={`edit-reason-${sec.section_id}`}
                            type="text"
                            value={editReason}
                            placeholder={t.editReasonPlaceholder}
                            aria-invalid={Boolean(editError)}
                            aria-describedby={editError ? editErrId : undefined}
                            onChange={(e) => setEditReason(e.target.value)}
                            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                          />
                        </div>
                        {editError && (
                          <p id={editErrId} role="alert" className="text-[11px] font-semibold text-[var(--ink-danger)]">
                            {editError}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveSectionEdit(sec.section_id)}
                            className="rounded bg-[var(--brand-accent)] px-3 py-1 text-xs font-semibold text-[var(--ink-on-primary)]"
                          >
                            {t.saveEditBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSecId(null)}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--ink-muted)]"
                          >
                            {t.cancelBtn}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <SectionContentWithCallout text={sec.content} />
                    )}

                    {/* Rendered Module 6 Shewhart SPC Chart */}
                    {sec.charts?.map((chart, cIdx) =>
                      chart.type === 'spc_summary' && Array.isArray(chart.points) ? (
                        <SpcChartCard
                          key={cIdx}
                          title={t.spcChartTitle}
                          ariaLabel={t.spcAriaLabel}
                          ucl={Number(chart.ucl || 103.2)}
                          cl={Number(chart.cl || 99.6)}
                          lcl={Number(chart.lcl || 96.0)}
                          points={(chart.points as unknown[]).map((p) => Number(p))}
                          period={typeof chart.period === 'string' ? chart.period : undefined}
                          sampleSize={typeof chart.sampleSize === 'number' ? chart.sampleSize : undefined}
                          exclusions={typeof chart.exclusions === 'string' ? chart.exclusions : undefined}
                        />
                      ) : null,
                    )}

                    {sec.tables.map((tbl, tIdx) => (
                      <div key={tIdx} className="overflow-x-auto rounded border border-[var(--border-subtle)]">
                        <table className="w-full border-collapse text-left text-xs">
                          <caption className="visually-hidden">{sec.title}</caption>
                          <thead className="bg-[var(--bg-canvas)] text-[11px] font-semibold uppercase text-[var(--ink-muted)]">
                            <tr>
                              {tbl.headers.map((h, hIdx) => (
                                <th key={hIdx} scope="col" className="border-b border-[var(--border-subtle)] px-2.5 py-2">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {tbl.rows.map((r, rIdx) => (
                              <tr key={rIdx} className="border-b border-[var(--border-subtle)] last:border-b-0">
                                {r.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-2.5 py-2 text-[var(--ink-primary)]">
                                    {cell.includes('[MISSING DATA - PHARMACIST INPUT REQUIRED]') ? (
                                      <span className="rounded bg-[var(--bg-amber-highlight)] px-1.5 py-0.5 font-semibold text-[var(--ink-amber)]">
                                        {cell}
                                      </span>
                                    ) : (
                                      cell
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}

                    {sec.edit_history && sec.edit_history.length > 0 && (
                      <details className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                        <summary className="cursor-pointer font-semibold text-[var(--ink-muted)]">
                          {t.editHistoryTitle} ({sec.edit_history.length})
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {sec.edit_history.map((h, hIdx) => (
                            <li key={hIdx} className="border-t border-[var(--border-subtle)] pt-1.5 text-[11px]">
                              <strong>{h.user_name}</strong> · {h.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}

                    {sec.citations.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {sec.citations.map((cit) => {
                          const isSynced =
                            highlightRef &&
                            highlightRef.file_id === cit.source_ref.file_id &&
                            highlightRef.location === cit.source_ref.location;
                          return (
                            <button
                              key={cit.citation_id}
                              type="button"
                              onClick={() => jumpToSource(cit.source_ref)}
                              className={`rounded px-2.5 py-1 text-xs font-medium ${
                                isSynced
                                  ? 'border border-[var(--border-amber-strong)] bg-[var(--bg-amber-highlight)] text-[var(--ink-primary)] font-semibold'
                                  : 'bg-[var(--bg-chip)] text-[var(--ink-chip)] hover:bg-[var(--bg-chip-hover)]'
                              }`}
                            >
                              <span aria-hidden="true">↗ </span>
                              {cit.label} ({cit.source_ref.file_name} · {cit.source_ref.location})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT PANE: Source Evidence Viewer */}
        <aside
          id="panel-source-pane"
          role="tabpanel"
          aria-labelledby="mobile-tab-source"
          className={`rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:sticky lg:top-[96px] ${
            mobilePane === 'draft' && !sourceExpanded ? 'hidden lg:block' : 'block'
          }`}
          aria-label={t.rightPaneTitle}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--brand-primary)]">{t.rightPaneTitle}</h2>
            <button
              type="button"
              onClick={() => setSourceExpanded((v) => !v)}
              className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] lg:inline-flex"
            >
              {sourceExpanded ? t.collapseSourceBtn : t.expandSourceBtn}
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2.5">
            {run.files.map((f) => {
              const isSelected = f.file_id === activeFileId;
              return (
                <button
                  key={f.file_id}
                  type="button"
                  onClick={() => setActiveFileId(f.file_id)}
                  className={`rounded border px-2.5 py-1 text-xs font-medium ${
                    isSelected
                      ? 'border-[var(--brand-accent)] bg-[var(--bg-subtle)] font-semibold text-[var(--brand-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]'
                  }`}
                >
                  {f.file_name}
                </button>
              );
            })}
          </div>

          {highlightRef && highlightRef.file_id === activeFileId ? (
            <p className="mt-2.5 rounded bg-[var(--bg-amber-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-amber)]">
              <span aria-hidden="true">↑ </span>
              {t.anchorSyncedPrefix}: {LOCATION_LABELS[highlightRef.location_type]?.[locale] || highlightRef.location_type}{' '}
              {highlightRef.location}
            </p>
          ) : (
            <p className="mt-2.5 text-xs text-[var(--ink-muted)]">{t.noSourceSelected}</p>
          )}

          <div
            ref={sourceScrollerRef}
            tabIndex={0}
            className="mt-3 max-h-[60dvh] overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-paper)]"
          >
            {loadingFile ? (
              <p className="p-4 text-xs text-[var(--ink-muted)]">{t.loadingPreview}</p>
            ) : isPdfFile && activeFileMeta ? (
              <iframe
                key={`${activeFileMeta.file_id}-${highlightRef?.location || '1'}`}
                title={activeFileMeta.file_name}
                src={`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/files/${activeFileMeta.file_id}#page=${
                  highlightRef?.location_type === 'pdf_page' ? highlightRef.location : '1'
                }`}
                className="h-[58dvh] w-full border-0"
              />
            ) : filePreview?.kind === 'spreadsheet' && filePreview.sheets?.[0] ? (
              <SpreadsheetSourceTable
                fileId={activeFileId}
                sheet={filePreview.sheets[0]}
                highlightRef={highlightRef && highlightRef.file_id === activeFileId ? highlightRef : null}
              />
            ) : filePreview?.kind === 'text' ? (
              <pre className="whitespace-pre-wrap p-4 font-mono text-xs text-[var(--ink-primary)]">{filePreview.text}</pre>
            ) : (
              <p className="p-4 text-xs text-[var(--ink-muted)]">
                {t.immutableStored} ({activeFileMeta?.file_name})
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Sticky Footer Scoped Cleanly Inside <main> (Never Crosses Dark Sidebar) */}
      <div className="sticky bottom-0 z-20 -mx-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 shadow-md sm:-mx-4 sm:px-4 lg:-mx-6 lg:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--brand-primary)]">
              {run.review_confirmed ? (
                <>
                  <span aria-hidden="true">✓ </span>
                  {t.signOffDoneLabel} — {run.signed_by?.name}
                </>
              ) : unresolvedCount > 0 ? (
                `${unresolvedCount}/${run.exceptions.length} ${t.unresolvedText}`
              ) : (
                t.allResolvedText
              )}
            </p>
            <p className="hidden text-[11px] text-[var(--ink-muted)] sm:block">{t.signOffDisclaimer}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!run.review_confirmed && (
              <button
                type="button"
                onClick={handleSignOff}
                disabled={unresolvedCount > 0}
                title={unresolvedCount > 0 ? t.signOffTooltipBlocked : undefined}
                className="inline-flex h-9 items-center justify-center rounded bg-[var(--brand-accent)] px-4 text-xs font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {t.confirmSignOffBtn}
              </button>
            )}

            {run.review_confirmed ? (
              <>
                <a
                  href={`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/export?format=pdf&userId=${encodeURIComponent(activePersona.id)}&userName=${encodeURIComponent(activePersona.name)}&userRole=${encodeURIComponent(activePersona.role)}`}
                  className="inline-flex h-9 min-w-[116px] items-center justify-center rounded border border-[var(--brand-accent)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--brand-accent)] hover:bg-[var(--bg-subtle)]"
                >
                  {t.exportPdfBtn}
                </a>
                <a
                  href={`${APP_CONFIG.apiBaseUrl}/api/runs/${run.run_id}/export?format=csv&userId=${encodeURIComponent(activePersona.id)}&userName=${encodeURIComponent(activePersona.name)}&userRole=${encodeURIComponent(activePersona.role)}`}
                  className="inline-flex h-9 min-w-[116px] items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                >
                  {t.exportCsvBtn}
                </a>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled
                  className="inline-flex h-9 min-w-[116px] cursor-not-allowed items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs font-medium text-[var(--ink-muted)] opacity-55"
                >
                  {t.exportPdfBtn}
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex h-9 min-w-[116px] cursor-not-allowed items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs font-medium text-[var(--ink-muted)] opacity-55"
                >
                  {t.exportCsvBtn}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SpcChartCard({
  title,
  ariaLabel,
  ucl,
  cl,
  lcl,
  points,
  period,
  sampleSize,
  exclusions,
}: {
  title: string;
  ariaLabel: string;
  ucl: number;
  cl: number;
  lcl: number;
  points: number[];
  period?: string;
  sampleSize?: number;
  exclusions?: string;
}) {
  const minVal = lcl - 0.8;
  const maxVal = ucl + 0.8;
  const toY = (val: number) => 155 - ((val - minVal) / (maxVal - minVal)) * 125;
  const stepX = points.length > 1 ? 375 / (points.length - 1) : 0;
  const coords = points.map((val, i) => ({ x: 92 + i * stepX, y: toY(val), val }));
  const polyPoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <figure className="rounded border border-[var(--border-subtle)] bg-[var(--bg-paper)] p-3">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold text-[var(--brand-primary)]">
        <span>{title}</span>
        {(period || typeof sampleSize === 'number' || exclusions) && (
          <span className="text-[11px] font-normal text-[var(--ink-muted)]">
            {[
              period,
              typeof sampleSize === 'number' ? `n=${sampleSize}` : null,
              exclusions,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
      </figcaption>
      <svg viewBox="0 0 500 185" role="img" aria-label={ariaLabel} className="block h-auto w-full">
        <line x1="80" y1={toY(ucl)} x2="480" y2={toY(ucl)} stroke="var(--ink-danger)" strokeDasharray="5 4" strokeWidth="1.5" />
        <text x="4" y={toY(ucl) + 3} fontSize="10" fill="var(--ink-danger)" fontWeight="600">
          UCL {ucl.toFixed(1)}%
        </text>
        <line x1="80" y1={toY(cl)} x2="480" y2={toY(cl)} stroke="var(--brand-accent)" strokeWidth="1.5" />
        <text x="4" y={toY(cl) + 3} fontSize="10" fill="var(--brand-accent)" fontWeight="600">
          CL {cl.toFixed(1)}%
        </text>
        <line x1="80" y1={toY(lcl)} x2="480" y2={toY(lcl)} stroke="var(--ink-danger)" strokeDasharray="5 4" strokeWidth="1.5" />
        <text x="4" y={toY(lcl) + 3} fontSize="10" fill="var(--ink-danger)" fontWeight="600">
          LCL {lcl.toFixed(1)}%
        </text>
        <polyline fill="none" stroke="var(--brand-primary)" strokeWidth="2" points={polyPoints} />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="var(--brand-accent)" />
            <text x={c.x - 6} y="176" fontSize="10" fill="var(--ink-muted)">
              B{idx + 1}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

function SectionContentWithCallout({ text }: { text: string }) {
  const token = '[MISSING DATA - PHARMACIST INPUT REQUIRED]';
  if (!text.includes(token)) {
    return <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--ink-primary)]">{text}</p>;
  }
  const parts = text.split(token);
  return (
    <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--ink-primary)]">
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {part}
          {i < parts.length - 1 && (
            <span className="mx-1 inline-block rounded border border-[var(--border-amber-strong)] bg-[var(--bg-amber-highlight)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--ink-amber)]">
              {token}
            </span>
          )}
        </React.Fragment>
      ))}
    </p>
  );
}

function parseHighlightRow(ref: SourceRef): number | null {
  if (ref.location_type === 'row') {
    const n = parseInt(ref.location.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(n) ? n : null;
  }
  if (ref.location_type === 'cell') {
    const match = ref.location.match(/([A-Z]+)(\d+)$/i);
    return match ? parseInt(match[2], 10) : null;
  }
  return null;
}

function parseHighlightCol(ref: SourceRef): string | null {
  if (ref.location_type !== 'cell') return null;
  const match = ref.location.match(/([A-Z]+)(\d+)$/i);
  return match ? match[1].toUpperCase() : null;
}

function SpreadsheetSourceTable({
  fileId,
  sheet,
  highlightRef,
}: {
  fileId: string;
  sheet: NonNullable<FilePreviewResponse['sheets']>[0];
  highlightRef: SourceRef | null;
}) {
  const targetRow = highlightRef ? parseHighlightRow(highlightRef) : null;
  const targetCol = highlightRef ? parseHighlightCol(highlightRef) : null;

  return (
    <table className="w-full border-collapse text-left font-mono text-xs">
      <caption className="visually-hidden">{sheet.name}</caption>
      <thead className="sticky top-0 z-10 bg-[var(--bg-canvas)] text-[10px] font-semibold text-[var(--ink-muted)]">
        <tr>
          <th scope="col" className="sticky left-0 z-20 border-b border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5">
            #
          </th>
          {sheet.headers.map((h, i) => (
            <th key={i} scope="col" className="whitespace-nowrap border-b border-r border-[var(--border-subtle)] px-2.5 py-1.5">
              {sheet.columns[i]} · {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sheet.rows.map((row) => {
          const isRowHighlighted = targetRow === row.rowNumber;
          // Auto-select the informative evidence cell on a highlighted row (expired calibration or note)
          const focusCellIndex = isRowHighlighted && !targetCol
            ? Math.max(
                0,
                row.cells.findIndex((v) => /expir|note|20 min|oos|retour/i.test(v)),
              )
            : -1;

          return (
            <tr
              key={row.rowNumber}
              data-src-row={`${fileId}-${row.rowNumber}`}
              className={
                isRowHighlighted
                  ? 'bg-[var(--bg-amber-highlight)] outline outline-2 outline-[var(--border-amber-strong)]'
                  : 'border-b border-[var(--border-subtle)]'
              }
            >
              <th
                scope="row"
                className={`sticky left-0 border-r border-[var(--border-subtle)] px-2 py-1.5 font-semibold ${
                  isRowHighlighted ? 'bg-[var(--bg-amber-highlight)]' : 'bg-[var(--bg-canvas)]'
                }`}
              >
                {row.rowNumber}
              </th>
              {row.cells.map((val, cIdx) => {
                const colLetter = sheet.columns[cIdx];
                const isCellTarget =
                  (isRowHighlighted && targetCol === colLetter) ||
                  (isRowHighlighted && focusCellIndex === cIdx);
                return (
                  <td
                    key={cIdx}
                    data-src-cell={`${fileId}-${row.rowNumber}-${colLetter}`}
                    data-src-focus-cell={isRowHighlighted && focusCellIndex === cIdx ? `${fileId}-${row.rowNumber}` : undefined}
                    className={`min-w-[110px] border-r border-[var(--border-subtle)] px-2.5 py-1.5 ${
                      isCellTarget ? 'bg-[var(--bg-amber-cell)] font-bold text-[var(--brand-primary)]' : ''
                    }`}
                  >
                    {val}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
