'use client';

import React, { useEffect, useRef, useState } from 'react';
import { APP_CONFIG, I18N, Locale } from '@/config/app.config';

interface AiConnectionModalProps {
  locale: Locale;
  open: boolean;
  onClose: () => void;
  aiMode: string;
  aiBaseUrl: string;
  onUpdated: (mode: string, baseUrl: string) => void;
}

export function AiConnectionModal({
  locale,
  open,
  onClose,
  aiMode,
  aiBaseUrl,
  onUpdated,
}: AiConnectionModalProps) {
  const t = I18N[locale];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'mock' | 'live'>(aiMode === 'live' ? 'live' : 'mock');
  const [url, setUrl] = useState(aiBaseUrl || 'https://kodikos-kukm.onrender.com');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [healthResult, setHealthResult] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(aiMode === 'live' ? 'live' : 'mock');
    if (aiBaseUrl) setUrl(aiBaseUrl);
  }, [aiMode, aiBaseUrl]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
      setHealthResult(null);
      setErrMsg(null);
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const handleTestHealth = async () => {
    setTesting(true);
    setHealthResult(null);
    setErrMsg(null);
    try {
      const res = await fetch(
        `${APP_CONFIG.apiBaseUrl}/api/ai/health?baseUrl=${encodeURIComponent(url.trim())}`,
      );
      const data = await res.json();
      if (data.ok) {
        setHealthResult(
          `✓ HTTP ${data.statusCode}: ${JSON.stringify(data.payload || {})}`,
        );
      } else {
        setErrMsg(
          `✗ ${data.error || `HTTP ${data.statusCode}`} (${data.url}/health)`,
        );
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Network error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/ai/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, baseUrl: url.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { mode: string; baseUrl: string };
      onUpdated(data.mode, data.baseUrl);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.runSubmitError);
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
      aria-labelledby="ai-conn-modal-title"
      className="m-auto w-full max-w-lg rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--ink-primary)] shadow-2xl"
    >
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h1 id="ai-conn-modal-title" className="text-base font-semibold text-[var(--brand-primary)]">
            {locale === 'fr' ? 'Connexion Service IA (Ibrahimomh/kodikos)' : 'Live AI Service Connection (RAG API)'}
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]"
          >
            {t.closeBtn}
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5 text-xs">
          <fieldset className="space-y-2">
            <legend className="font-semibold text-[var(--ink-primary)]">
              {locale === 'fr' ? 'Mode d’exécution IA' : 'AI Execution Mode'}
            </legend>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="ai-mode"
                  checked={mode === 'mock'}
                  onChange={() => setMode('mock')}
                />
                <span>{t.demoModeMock} (Standalone)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="ai-mode"
                  checked={mode === 'live'}
                  onChange={() => setMode('live')}
                />
                <span>{t.demoModeLive} (POST /run & /sign-off)</span>
              </label>
            </div>
          </fieldset>

          <div>
            <label htmlFor="ai-base-url-input" className="mb-1 block font-semibold text-[var(--ink-primary)]">
              {locale === 'fr' ? 'URL du service IA (Render ou local :8000)' : 'AI Service Base URL (Render or localhost:8000)'}
            </label>
            <input
              id="ai-base-url-input"
              type="url"
              autoFocus
              required={mode === 'live'}
              placeholder="https://kodikos-kukm.onrender.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs"
            />
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Endpoints: <code>GET /health</code> · <code>POST /run</code> · <code>POST /sign-off</code>
            </p>
          </div>

          {healthResult && (
            <p role="status" className="rounded border border-[var(--border-success-soft)] bg-[var(--bg-success-soft)] px-3 py-2 font-mono text-[11px] text-[var(--ink-success)]">
              {healthResult}
            </p>
          )}
          {errMsg && (
            <p role="alert" className="rounded border border-[var(--border-danger-soft)] bg-[var(--bg-danger-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-danger)]">
              {errMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={handleTestHealth}
              disabled={testing}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-60"
            >
              {testing ? '…' : 'Test GET /health'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded bg-[var(--brand-accent)] px-4 py-1.5 font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-60"
            >
              {saving ? '…' : locale === 'fr' ? 'Enregistrer la config IA' : 'Save AI Config'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
