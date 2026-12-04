'use client';

import React, { useEffect, useRef, useState } from 'react';
import { APP_CONFIG, I18N, Locale, Persona } from '@/config/app.config';
import { GmpModuleDefinition, RunRecord } from '@/types/gmp';

interface DynamicFormProps {
  locale: Locale;
  moduleDef: GmpModuleDefinition;
  activePersona: Persona;
  onRunCreated: (run: RunRecord) => void;
}

export function DynamicForm({
  locale,
  moduleDef,
  activePersona,
  onRunCreated,
}: DynamicFormProps) {
  const t = I18N[locale];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveMsg, setLiveMsg] = useState('');

  useEffect(() => {
    setInputs({ ...(moduleDef.defaultInputs || {}) });
    setFiles([]);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [moduleDef]);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/samples/${moduleDef.module_id}`);
      if (!res.ok) throw new Error(t.sampleFetchError);
      const data = (await res.json()) as { fileName: string; content: string };
      const sampleFile = new File([data.content], data.fileName, { type: 'text/csv' });
      setFiles([sampleFile]);
      setInputs({ ...(moduleDef.defaultInputs || {}) });
      setLiveMsg(`${data.fileName} ${t.filesSelected}`);
    } catch {
      setErrorMsg(t.sampleFetchError);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleFileChange = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const list = Array.from(incoming);
    setFiles(list);
    setErrorMsg(null);
    setLiveMsg(`${list.length} ${t.filesSelected}`);
  };

  const removeFileAt = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const clearFiles = () => {
    setFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      setErrorMsg(t.uploadRequiredError);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setLiveMsg(t.runningModule);
    try {
      const formData = new FormData();
      formData.append('inputs', JSON.stringify(inputs));
      formData.append(
        'user',
        JSON.stringify({ id: activePersona.id, name: activePersona.name, role: activePersona.role }),
      );
      for (const file of files) {
        formData.append('files[]', file, file.name);
      }

      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${moduleDef.module_id}`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }
      const createdRun = (await res.json()) as RunRecord;
      onRunCreated(createdRun);
    } catch {
      setErrorMsg(t.runSubmitError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:p-5">
      <div aria-live="polite" className="visually-hidden">
        {liveMsg}
      </div>

      <div className="mb-4 flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-accent)]">
            Module {moduleDef.code} · {t.stepSetupTitle}
          </p>
          <h1 className="mt-0.5 text-xl font-semibold text-[var(--brand-primary)]">
            {locale === 'fr' ? moduleDef.titleFr : moduleDef.titleEn}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm">
            {locale === 'fr' ? moduleDef.descriptionFr : moduleDef.descriptionEn}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          disabled={loadingSample}
          className="shrink-0 self-start rounded border border-[var(--brand-accent)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-60"
        >
          <span aria-hidden="true" className="mr-1">⚡</span>
          {loadingSample ? t.loadingSample : t.loadSampleBtn}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-[11px] text-[var(--ink-muted)]">{t.requiredLegend}</p>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {moduleDef.fields.map((field) => {
            const label = locale === 'fr' ? field.labelFr : field.labelEn;
            const fieldId = `field-${moduleDef.module_id}-${field.name}`;
            const val = inputs[field.name] ?? '';
            const isLocked = Boolean(field.lockedWhen && inputs[field.lockedWhen.field] === field.lockedWhen.value);

            return (
              <div key={field.name} className={field.type === 'textarea' ? 'md:col-span-2' : ''}>
                <label htmlFor={fieldId} className="mb-1 block text-xs font-semibold text-[var(--ink-primary)]">
                  {label} {field.required && <span aria-hidden="true">*</span>}
                </label>
                {field.type === 'select' ? (
                  <select
                    id={fieldId}
                    name={field.name}
                    required={field.required}
                    value={val}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [field.name]: e.target.value }))}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink-primary)]"
                  >
                    {(field.options || []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {locale === 'fr' ? opt.labelFr : opt.labelEn}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    id={fieldId}
                    name={field.name}
                    required={field.required}
                    readOnly={isLocked}
                    rows={2}
                    value={val}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [field.name]: e.target.value }))}
                    className={`w-full rounded border border-[var(--border-subtle)] px-3 py-1.5 text-sm text-[var(--ink-primary)] ${
                      isLocked ? 'cursor-not-allowed bg-[var(--bg-canvas)] text-[var(--ink-muted)]' : 'bg-[var(--bg-surface)]'
                    }`}
                  />
                ) : (
                  <input
                    id={fieldId}
                    type={field.type === 'date' ? 'date' : 'text'}
                    name={field.name}
                    required={field.required}
                    readOnly={isLocked}
                    value={val}
                    placeholder={locale === 'fr' ? field.placeholderFr : field.placeholderEn}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [field.name]: e.target.value }))}
                    className={`w-full rounded border border-[var(--border-subtle)] px-3 py-1.5 text-sm text-[var(--ink-primary)] ${
                      isLocked ? 'cursor-not-allowed bg-[var(--bg-canvas)] text-[var(--ink-muted)]' : 'bg-[var(--bg-surface)]'
                    }`}
                  />
                )}
                {isLocked && (
                  <p className="mt-1 text-[11px] font-medium text-[var(--ink-muted)]">{t.lockedCriteriaHint}</p>
                )}
              </div>
            );
          })}
        </div>

        {/* Custom Styled Accessible File Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileChange(e.dataTransfer.files);
          }}
          className={`rounded border-2 border-dashed p-4 transition ${
            dragOver
              ? 'border-[var(--brand-accent)] bg-[var(--bg-subtle)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
          }`}
        >
          <input
            ref={fileInputRef}
            id="file-drop-input"
            type="file"
            multiple
            accept={moduleDef.acceptedFileTypes.join(',')}
            onChange={(e) => handleFileChange(e.target.files)}
            className="visually-hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--ink-primary)]">{t.dropzoneLabel}</p>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {files.length > 0 ? `${files.length} ${t.filesSelected}` : t.noFilesAttached}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="file-drop-input"
                className="cursor-pointer rounded border border-[var(--brand-accent)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-accent)] hover:bg-[var(--bg-subtle)]"
              >
                {t.chooseFilesBtn}
              </label>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={clearFiles}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]"
                >
                  {t.clearFilesBtn}
                </button>
              )}
            </div>
          </div>

          {files.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {files.map((f, idx) => (
                <li
                  key={`${f.name}-${idx}`}
                  className="inline-flex items-center gap-2 rounded border border-[var(--border-success-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]"
                >
                  <span>{f.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFileAt(idx)}
                    aria-label={`${t.removeFileLabel} ${f.name}`}
                    className="text-[var(--ink-muted)] hover:text-[var(--ink-danger)]"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded border border-[var(--border-danger-soft)] bg-[var(--bg-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--ink-danger)]"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[var(--ink-muted)]">{t.signOffDisclaimer}</p>
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-[var(--brand-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-on-primary)] hover:bg-[var(--brand-accent-hover)] disabled:opacity-60"
          >
            {submitting ? t.runningModule : t.runModuleBtn}
          </button>
        </div>
      </form>
    </section>
  );
}
