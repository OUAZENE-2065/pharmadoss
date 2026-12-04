'use client';

import React, { useEffect, useState } from 'react';
import { APP_CONFIG, Locale, Persona, SYNTHETIC_PERSONAS } from '@/config/app.config';
import { AuditEventRecord, GmpModuleDefinition, RunRecord } from '@/types/gmp';
import { HeaderBar } from '@/components/HeaderBar';
import { ModuleSidebar } from '@/components/ModuleSidebar';
import { DynamicForm } from '@/components/DynamicForm';
import { TwoPaneViewer } from '@/components/TwoPaneViewer';
import { AuditDrawer } from '@/components/AuditDrawer';

export default function HomePage() {
  const [locale, setLocale] = useState<Locale>('fr');
  const [aiMode, setAiMode] = useState<string>('mock');
  const [personas, setPersonas] = useState<Persona[]>(SYNTHETIC_PERSONAS);
  const [activePersona, setActivePersona] = useState<Persona>(SYNTHETIC_PERSONAS[0]);
  const [modules, setModules] = useState<GmpModuleDefinition[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('module_1');
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [activeRun, setActiveRun] = useState<RunRecord | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hasBootError, setHasBootError] = useState(false);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    Promise.all([
      fetch(`${APP_CONFIG.apiBaseUrl}/api/config`).then((r) => r.json()),
      fetch(`${APP_CONFIG.apiBaseUrl}/api/modules`).then((r) => r.json()),
      fetch(`${APP_CONFIG.apiBaseUrl}/api/runs`).then((r) => r.json()),
    ])
      .then(([cfg, mods, existingRuns]) => {
        if (cfg?.ai_mode) setAiMode(cfg.ai_mode);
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

  const refreshRuns = async () => {
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs`);
    if (res.ok) {
      setRuns(await res.json());
    }
  };

  const openAuditDrawer = async () => {
    if (!activeRun) return;
    const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/runs/${activeRun.run_id}/audit`);
    if (res.ok) {
      setAuditEvents(await res.json());
    }
    setAuditOpen(true);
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
                refreshRuns();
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
    </div>
  );
}
