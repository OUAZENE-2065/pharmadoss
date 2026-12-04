'use client';

import React, { useEffect, useRef } from 'react';
import { AUDIT_ACTION_LABELS, I18N, Locale, ROLE_LABELS } from '@/config/app.config';
import { AuditEventRecord } from '@/types/gmp';

interface AuditDrawerProps {
  locale: Locale;
  open: boolean;
  onClose: () => void;
  events: AuditEventRecord[];
}

export function AuditDrawer({ locale, open, onClose, events }: AuditDrawerProps) {
  const t = I18N[locale];
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="audit-drawer-title"
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-lg border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--ink-primary)] shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 id="audit-drawer-title" className="text-base font-semibold text-[var(--brand-primary)]">
            {t.auditDrawerTitle} ({events.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]"
          >
            {t.closeBtn}
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {events.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">{t.auditEmpty}</p>
          ) : (
            events.map((ev) => {
              const actionLabel = AUDIT_ACTION_LABELS[ev.action]?.[locale] || ev.action;
              const roleLabel = ROLE_LABELS[ev.user_role]?.[locale] || ev.user_role;
              return (
                <article
                  key={ev.event_id}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-accent)]">
                      {actionLabel}
                    </span>
                    <time className="font-mono text-[11px] text-[var(--ink-primary)] opacity-80">
                      {new Date(ev.timestamp).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB')}
                    </time>
                  </div>
                  <p className="mt-1.5 break-words font-medium text-[var(--ink-primary)]">{ev.details}</p>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    {ev.user_name} · {roleLabel}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
