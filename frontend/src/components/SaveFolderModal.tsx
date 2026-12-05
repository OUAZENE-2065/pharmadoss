'use client';

import React, { useEffect, useRef, useState } from 'react';
import { APP_CONFIG, I18N, Locale } from '@/config/app.config';
import { StorageConfigResponse } from '@/types/gmp';

interface SaveFolderModalProps {
  locale: Locale;
  open: boolean;
  onClose: () => void;
  linkedDirName: string | null;
  onLinkBrowserFolder: () => Promise<void>;
}

export function SaveFolderModal({
  locale,
  open,
  onClose,
  linkedDirName,
  onLinkBrowserFolder,
}: SaveFolderModalProps) {
  const t = I18N[locale];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [config, setConfig] = useState<StorageConfigResponse | null>(null);
  const [dirInput, setDirInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [supportsPicker, setSupportsPicker] = useState(false);

  useEffect(() => {
    setSupportsPicker(typeof window !== 'undefined' && 'showDirectoryPicker' in window);
  }, []);

  const loadConfig = async () => {
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/storage/config`);
      if (res.ok) {
        const data = (await res.json()) as StorageConfigResponse;
        setConfig(data);
        setDirInput(data.saveDir);
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
      setErrorMsg(null);
      setSuccessMsg(null);
      loadConfig();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const handleApplyDir = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/storage/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saveDir: dirInput }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as StorageConfigResponse;
      setConfig(data);
      setDirInput(data.saveDir);
      setSuccessMsg(`${t.savedToToastPrefix} ${data.saveDir}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.runSubmitError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="save-folder-modal-title"
      className="m-auto w-full max-w-xl rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--ink-primary)] shadow-2xl"
    >
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h1 id="save-folder-modal-title" className="text-base font-semibold text-[var(--brand-primary)]">
            {t.saveFolderTitle}
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]"
          >
            {t.closeBtn}
          </button>
        </div>

        <div className="space-y-4 p-5">
          <form onSubmit={handleApplyDir} className="space-y-2.5">
            <label htmlFor="pc-save-dir-input" className="block text-xs font-semibold text-[var(--ink-primary)]">
              {t.saveDirLabel}
            </label>
            <input
              id="pc-save-dir-input"
              type="text"
              autoFocus
              required
              value={dirInput}
              onChange={(e) => setDirInput(e.target.value)}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--ink-primary)]"
            />
            <p className="text-[11px] text-[var(--ink-muted)]">{t.saveDirHint}</p>

            {errorMsg && (
              <p role="alert" className="rounded border border-[var(--border-danger-soft)] bg-[var(--bg-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--ink-danger)]">
                {errorMsg}
              </p>
            )}
            {successMsg && (
              <p role="status" className="rounded border border-[var(--border-success-soft)] bg-[var(--bg-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ink-success)]">
                ✓ {successMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-[var(--brand-accent)] px-4 py-2 text-xs font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-60"
              >
                {saving ? '…' : t.applySaveDirBtn}
              </button>

              {supportsPicker && (
                <button
                  type="button"
                  onClick={() => {
                    onLinkBrowserFolder().catch(() => {});
                  }}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                >
                  📁 {t.linkBrowserFolderBtn}
                </button>
              )}
            </div>

            {linkedDirName && (
              <p className="text-[11px] font-semibold text-[var(--ink-success)]">
                {t.browserFolderLinked} <span className="font-mono">{linkedDirName}</span>
              </p>
            )}
          </form>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-2 text-xs font-semibold text-[var(--brand-primary)]">
              {t.savedFilesHeader} ({config?.files.length || 0})
            </p>
            {!config || config.files.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">{t.noSavedFiles}</p>
            ) : (
              <ul className="max-h-52 space-y-1.5 overflow-y-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
                {config.files.map((f) => (
                  <li key={f.fileName} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-mono font-medium text-[var(--ink-primary)]">{f.fileName}</span>
                    <span className="shrink-0 text-[var(--ink-muted)]">
                      {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
