'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APP_CONFIG, Locale, Persona, SYNTHETIC_PERSONAS } from '@/config/app.config';
import { AuditEventRecord, GmpModuleDefinition, RunRecord } from '@/types/gmp';
import { HeaderBar } from '@/components/HeaderBar';
import { ModuleSidebar } from '@/components/ModuleSidebar';
import { DynamicForm } from '@/components/DynamicForm';
import { TwoPaneViewer } from '@/components/TwoPaneViewer';
import { AuditDrawer } from '@/components/AuditDrawer';
import { SaveFolderModal } from '@/components/SaveFolderModal';
import { AiConnectionModal } from '@/components/AiConnectionModal';

interface BrowserDirectoryHandle {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{
    createWritable(): Promise<{
      write(data: string): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

export default function HomePage() {
  const [locale, setLocale] = useState<Locale>('fr');
  const [aiMode, setAiMode] = useState<string>('mock');
  const [aiBaseUrl, setAiBaseUrl] = useState<string>('https://kodikos-kukm.onrender.com');
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [personas, setPersonas] = useState<Persona[]>(SYNTHETIC_PERSONAS);
  const [activePersona, setActivePersona] = useState<Persona>(SYNTHETIC_PERSONAS[0]);
  const [modules, setModules] = useState<GmpModuleDefinition[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('module_1');
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [activeRun, setActiveRun] = useState<RunRecord | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [saveFolderOpen, setSaveFolderOpen] = useState(false);
  const [linkedDirName, setLinkedDirName] = useState<string | null>(null);
  const dirHandleRef = useRef<BrowserDirectoryHandle | null>(null);
  const [hasBootError, setHasBootError] = useState(false);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const refreshRuns = useCallback(async (withArchived = includeArchived) => {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs?includeArchived=${withArchived ? 'true' : 'false'}`);
    if (res.ok) {
      setRuns(await res.json());
    }
  }, [includeArchived]);

  useEffect(() => {
    Promise.all([
      fetch(`${APP_CONFIG.apiBaseUrl}/api/config`).then((r) => r.json()),
      fetch(`${APP_CONFIG.apiBaseUrl}/api/modules`).then((r) => r.json()),
      fetch(`${APP_CONFIG.apiBaseUrl}/api/runs`).then((r) => r.json()),
    ])
      .then(([cfg, mods, existingRuns]) => {
        if (cfg?.ai_mode) setAiMode(cfg.ai_mode);
        if (cfg?.ai_base_url) setAiBaseUrl(cfg.ai_base_url);
        if (Array.isArray(cfg?.personas) && cfg.personas.length > 0) {
          setPersonas(cfg.personas);
          setActivePersona(cfg.personas[0]);
        }
        if (Array.isArray(mods) && mods.length > 0) {
          setModules(mods);
          setSelectedModuleId(mods[0].module_id);
        }
        if (Array.isArray(existingRuns)) {
          setRuns(existingRuns);
        }
        setHasBootError(false);
      })
      .catch(() => {
        setHasBootError(true);
      });
  }, []);

  const openAuditDrawer = async () => {
    if (!activeRun) return;
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${activeRun.run_id}/audit`);
    if (res.ok) {
      setAuditEvents(await res.json());
    }
    setAuditOpen(true);
  };

  const handleLinkBrowserFolder = async () => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<BrowserDirectoryHandle> }).showDirectoryPicker;
    if (!picker) return;
    const handle = await picker();
    dirHandleRef.current = handle;
    setLinkedDirName(handle.name);
  };

  const handleSaveJsonToPcFolder = async (runId: string): Promise<{ savedPath: string; fileName: string; run: RunRecord }> => {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${runId}/save`, {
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
    const payload = (await res.json()) as { savedPath: string; fileName: string; run: RunRecord };

    if (dirHandleRef.current) {
      try {
        const auditRes = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${runId}/audit`);
        const auditList = auditRes.ok ? await auditRes.json() : [];
        const fileHandle = await dirHandleRef.current.getFileHandle(payload.fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(
          JSON.stringify(
            {
              saved_at: new Date().toISOString(),
              app: APP_CONFIG.name,
              is_synthetic_data: payload.run.is_synthetic_data,
              run: payload.run,
              audit_trail: auditList,
            },
            null,
            2,
          ),
        );
        await writable.close();
      } catch {
        // Backend PC folder copy already succeeded cleanly
      }
    }

    return payload;
  };

  const handleRestoreRun = async (runId: string) => {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${runId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: { id: activePersona.id, name: activePersona.name, role: activePersona.role },
      }),
    });
    if (res.ok) {
      const restored = (await res.json()) as RunRecord;
      await refreshRuns(includeArchived);
      setActiveRun(restored);
    }
  };

  const selectedModule = modules.find((m) => m.module_id === selectedModuleId) || modules[0];
  const activeRunModule = activeRun
    ? modules.find((m) => m.module_id === activeRun.module_id) || selectedModule
    : selectedModule;

  return (
    <div className="flex min-h-dvh flex-col">
      <HeaderBar
        locale={locale}
        onToggleLocale={setLocale}
        personas={personas}
        activePersona={activePersona}
        onSelectPersona={setActivePersona}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
        aiMode={aiMode}
        onOpenSaveFolder={() => setSaveFolderOpen(true)}
        onOpenAiConfig={() => setAiModalOpen(true)}
        linkedDirName={linkedDirName}
      />

      <div className="flex flex-1">
        <ModuleSidebar
          locale={locale}
          modules={modules}
          selectedModuleId={selectedModuleId}
          onSelectModule={(id) => {
            setSelectedModuleId(id);
            setActiveRun(null);
          }}
          runs={runs}
          activeRunId={activeRun?.run_id || null}
          onSelectRun={async (runId) => {
            const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${runId}`);
            if (res.ok) {
              const found = (await res.json()) as RunRecord;
              setSelectedModuleId(found.module_id);
              setActiveRun(found);
            }
          }}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          includeArchived={includeArchived}
          onToggleArchived={async (next) => {
            setIncludeArchived(next);
            await refreshRuns(next);
          }}
          onRestoreRun={handleRestoreRun}
        />

        <main className="min-w-0 flex-1 px-3 py-4 sm:px-4 lg:px-6 lg:py-5">
          {hasBootError && (
            <div
              role="alert"
              className="mb-4 rounded border border-[var(--border-danger-soft)] bg-[var(--bg-danger-soft)] p-4 text-sm font-medium text-[var(--ink-danger)]"
            >
              {locale === 'fr'
                ? `Impossible de contacter le backend NestJS sur ${APP_CONFIG.apiBaseUrl}.`
                : `Unable to reach NestJS backend at ${APP_CONFIG.apiBaseUrl}.`}
            </div>
          )}

          {activeRun ? (
            <TwoPaneViewer
              locale={locale}
              run={activeRun}
              moduleDef={activeRunModule}
              activePersona={activePersona}
              onRunUpdated={(updated) => {
                setActiveRun(updated);
                setRuns((prev) => prev.map((r) => (r.run_id === updated.run_id ? updated : r)));
              }}
              onRunRemoved={async () => {
                setActiveRun(null);
                await refreshRuns(includeArchived);
              }}
              onSaveJson={() => handleSaveJsonToPcFolder(activeRun.run_id)}
              onOpenAudit={openAuditDrawer}
              onStartNewRun={() => setActiveRun(null)}
            />
          ) : selectedModule ? (
            <DynamicForm
              locale={locale}
              moduleDef={selectedModule}
              activePersona={activePersona}
              onRunCreated={(created) => {
                setActiveRun(created);
                refreshRuns(includeArchived);
              }}
            />
          ) : (
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--ink-muted)]">
              {locale === 'fr' ? 'Chargement des modules BPF…' : 'Loading GMP modules…'}
            </div>
          )}
        </main>
      </div>

      <AuditDrawer
        locale={locale}
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        events={auditEvents}
      />

      <SaveFolderModal
        locale={locale}
        open={saveFolderOpen}
        onClose={() => setSaveFolderOpen(false)}
        linkedDirName={linkedDirName}
        onLinkBrowserFolder={handleLinkBrowserFolder}
      />

      <AiConnectionModal
        locale={locale}
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        aiMode={aiMode}
        aiBaseUrl={aiBaseUrl}
        onUpdated={(nextMode, nextUrl) => {
          setAiMode(nextMode);
          setAiBaseUrl(nextUrl);
        }}
      />
    </div>
  );
}
