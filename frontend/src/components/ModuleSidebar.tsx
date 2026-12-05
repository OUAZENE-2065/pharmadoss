'use client';

import React, { useEffect, useRef } from 'react';
import { I18N, Locale, STATUS_LABELS } from '@/config/app.config';
import { GmpModuleDefinition, RunRecord } from '@/types/gmp';

interface ModuleSidebarProps {
  locale: Locale;
  modules: GmpModuleDefinition[];
  selectedModuleId: string;
  onSelectModule: (moduleId: string) => void;
  runs: RunRecord[];
  activeRunId: string | null;
  onSelectRun: (runId: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  includeArchived: boolean;
  onToggleArchived: (next: boolean) => void;
  onRestoreRun: (runId: string) => void;
}

export function ModuleSidebar({
  locale,
  modules,
  selectedModuleId,
  onSelectModule,
  runs,
  activeRunId,
  onSelectRun,
  mobileOpen,
  onCloseMobile,
  includeArchived,
  onToggleArchived,
  onRestoreRun,
}: ModuleSidebarProps) {
  const t = I18N[locale];
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (mobileOpen && !dlg.open) {
      dlg.showModal();
    } else if (!mobileOpen && dlg.open) {
      dlg.close();
    }
  }, [mobileOpen]);

  const renderNavBody = (isMobileDialog: boolean) => (
    <nav
      aria-label={t.modulesHeader}
      className="sidebar-theme flex h-full flex-col gap-5 overflow-y-auto bg-[var(--brand-primary)] p-4 text-[var(--ink-on-primary)]"
    >
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p
            id={isMobileDialog ? 'mobile-drawer-title' : undefined}
            className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-on-primary-accent)]"
          >
            {t.modulesHeader}
          </p>
          {isMobileDialog && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t.closeBtn}
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-on-primary)] bg-[var(--surface-on-primary)] text-sm font-semibold text-[var(--ink-on-primary)]"
            >
              ×
            </button>
          )}
        </div>
        <ul className="space-y-1">
          {modules.map((mod) => {
            const isSelected = mod.module_id === selectedModuleId && !activeRunId;
            return (
              <li key={mod.module_id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectModule(mod.module_id);
                    onCloseMobile();
                  }}
                  aria-current={isSelected ? 'page' : undefined}
                  className={`flex w-full items-start gap-2.5 rounded px-2.5 py-2 text-left text-xs transition ${
                    mod.module_id === selectedModuleId
                      ? 'bg-[var(--brand-primary-active)] font-semibold text-[var(--ink-on-primary)]'
                      : 'text-[var(--ink-on-primary)]/90 hover:bg-[var(--brand-primary-hover)]'
                  }`}
                >
                  <span className="font-mono text-[11px] text-[var(--ink-on-primary-accent)]">
                    {mod.code}
                  </span>
                  <span>{locale === 'fr' ? mod.titleFr : mod.titleEn}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-[var(--border-on-primary)] pt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-on-primary-muted)]">
            {t.recentRunsHeader}
          </p>
          <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-[var(--ink-on-primary-muted)]">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => onToggleArchived(e.target.checked)}
              className="h-3 w-3"
            />
            <span>{t.showArchivedToggle}</span>
          </label>
        </div>
        {runs.length === 0 ? (
          <p className="text-xs text-[var(--ink-on-primary-muted)]">{t.noRunsYet}</p>
        ) : (
          <ul className="space-y-1.5">
            {runs.slice(0, 10).map((r) => {
              const isActive = r.run_id === activeRunId;
              const unresolved = r.exceptions.filter((e) => !e.verified).length;
              const localizedStatus = r.review_confirmed
                ? t.reviewConfirmedBadge
                : STATUS_LABELS[r.status]?.[locale] || r.status;
              return (
                <li key={r.run_id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRun(r.run_id);
                      onCloseMobile();
                    }}
                    className={`w-full rounded border px-2.5 py-1.5 text-left text-xs transition ${
                      isActive
                        ? 'border-[var(--ink-on-primary-accent)] bg-[var(--brand-primary-active)] text-[var(--ink-on-primary)]'
                        : 'border-[var(--border-on-primary)] bg-[var(--surface-on-primary)] text-[var(--ink-on-primary)] hover:bg-[var(--brand-primary-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-medium">
                      <span className="truncate">{r.inputs?.batch_id || r.inputs?.batch_ids || r.module_id}</span>
                      <span className="shrink-0 text-[10px] text-[var(--ink-on-primary-accent)]">
                        {r.review_confirmed ? (
                          <span aria-hidden="true">✓</span>
                        ) : (
                          `${unresolved} ${t.excShort}`
                        )}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-[var(--ink-on-primary-muted)]">
                      {r.archived ? `[Archived] ${localizedStatus}` : localizedStatus}
                    </div>
                  </button>
                  {r.archived && (
                    <button
                      type="button"
                      onClick={() => onRestoreRun(r.run_id)}
                      className="w-full rounded border border-[var(--border-on-primary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-on-primary-accent)] hover:bg-[var(--brand-primary-hover)]"
                    >
                      ↺ {t.restoreRunBtn}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </nav>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="lg:sticky lg:top-[84px] lg:h-[calc(100dvh-84px)]">
          {renderNavBody(false)}
        </div>
      </aside>

      <dialog
        ref={dialogRef}
        id="mobile-module-drawer"
        aria-labelledby="mobile-drawer-title"
        onClose={onCloseMobile}
        onClick={(e) => {
          if (e.target === dialogRef.current) onCloseMobile();
        }}
        className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-0 bg-[var(--brand-primary)] p-0 shadow-2xl lg:hidden"
      >
        {renderNavBody(true)}
      </dialog>
    </>
  );
}
