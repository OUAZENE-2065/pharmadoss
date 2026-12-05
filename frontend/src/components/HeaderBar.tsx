'use client';

import React from 'react';
import { APP_CONFIG, I18N, Locale, Persona } from '@/config/app.config';
import { PharmaLogo } from './PharmaLogo';

interface HeaderBarProps {
  locale: Locale;
  onToggleLocale: (loc: Locale) => void;
  personas: Persona[];
  activePersona: Persona;
  onSelectPersona: (p: Persona) => void;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  aiMode: string;
  onOpenSaveFolder: () => void;
  onOpenAiConfig: () => void;
  linkedDirName?: string | null;
}

export function HeaderBar({
  locale,
  onToggleLocale,
  personas,
  activePersona,
  onSelectPersona,
  mobileMenuOpen,
  onToggleMobileMenu,
  aiMode,
  onOpenSaveFolder,
  onOpenAiConfig,
  linkedDirName,
}: HeaderBarProps) {
  const t = I18N[locale];
  const modeLabel = aiMode === 'live' ? t.demoModeLive : t.demoModeMock;

  return (
    <header className="z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] md:sticky md:top-0">
      {/* Top Status Banner (Updates Dynamically When Live AI RAG Service Is Connected) */}
      <div
        role="region"
        aria-label={
          aiMode === 'live'
            ? locale === 'fr'
              ? 'Statut service IA connecté'
              : 'Live AI service status notice'
            : locale === 'fr'
            ? 'Avertissement données synthétiques'
            : 'Synthetic data notice'
        }
        className={`flex items-center justify-between gap-2 border-b px-3 py-1 text-[11px] font-medium lg:px-6 ${
          aiMode === 'live'
            ? 'border-[var(--border-success-soft)] bg-[var(--bg-subtle)] text-[var(--brand-primary)]'
            : 'border-[var(--border-amber-soft)] bg-[var(--bg-amber-soft)] text-[var(--ink-amber)]'
        }`}
      >
        <p className="m-0 min-w-0">
          <span aria-hidden="true" className="mr-1">{aiMode === 'live' ? '⚡' : '⚠'}</span>
          <span className="sm:hidden">{aiMode === 'live' ? t.liveAiBannerShort : t.syntheticBannerShort}</span>
          <span className="hidden sm:inline">{aiMode === 'live' ? t.liveAiBanner : t.syntheticBanner}</span>
        </p>
        <button
          type="button"
          onClick={onOpenAiConfig}
          title={locale === 'fr' ? 'Configurer l’URL du service IA (/health, /run)' : 'Configure AI Service URL (/health, /run)'}
          className={`shrink-0 rounded border bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--bg-canvas)] ${
            aiMode === 'live'
              ? 'border-[var(--border-success-soft)] text-[var(--ink-success)]'
              : 'border-[var(--border-amber-soft)] text-[var(--ink-amber)]'
          }`}
        >
          ⚙ {modeLabel}
        </button>
      </div>

      {/* Main Header Row */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 lg:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-module-drawer"
            aria-label={t.openMenuLabel}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm font-semibold text-[var(--ink-primary)] lg:hidden"
          >
            <span aria-hidden="true">☰</span>
          </button>
          <PharmaLogo className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <span className="block truncate text-base font-semibold tracking-tight text-[var(--brand-primary)] sm:text-lg">
              {APP_CONFIG.name}
            </span>
            <p className="hidden truncate text-[11px] text-[var(--ink-muted)] sm:block">
              {t.regulatorySubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Mobile Compact Role Select */}
          <div className="md:hidden">
            <label htmlFor="mobile-role-select" className="sr-only">
              {t.roleLabel}
            </label>
            <select
              id="mobile-role-select"
              value={activePersona.id}
              onChange={(e) => {
                const found = personas.find((p) => p.id === e.target.value);
                if (found) onSelectPersona(found);
              }}
              className="h-9 max-w-[140px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--ink-primary)]"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop 1-Click Role Switcher (Unified Equal-Width & Equal-Height Grid) */}
          <div className="hidden items-center gap-1.5 md:flex" role="group" aria-label={t.roleLabel}>
            <span className="mr-1 hidden text-xs font-medium text-[var(--ink-muted)] xl:inline">
              {t.roleLabel}:
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {personas.map((persona) => {
                const isSelected = persona.id === activePersona.id;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => onSelectPersona(persona)}
                    aria-pressed={isSelected}
                    className={`flex min-h-12 w-[176px] flex-col justify-center rounded border px-2.5 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? 'border-[var(--brand-accent)] bg-[var(--bg-subtle)] font-semibold text-[var(--brand-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <span className="block truncate leading-tight">{persona.name}</span>
                    <span className="line-clamp-2 text-[10px] leading-tight opacity-85">
                      {locale === 'fr' ? persona.titleFr : persona.titleEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PC Save Folder Button */}
          <button
            type="button"
            onClick={onOpenSaveFolder}
            title={linkedDirName ? `${t.browserFolderLinked} ${linkedDirName}` : t.saveFolderTitle}
            className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
          >
            <span aria-hidden="true">📁</span>
            <span className="hidden sm:inline">{t.pcFolderBtn}</span>
          </button>

          {/* FR / EN Toggle */}
          <div
            className="inline-flex h-12 shrink-0 overflow-hidden rounded border border-[var(--border-subtle)]"
            role="group"
            aria-label={locale === 'fr' ? 'Langue' : 'Language'}
          >
            <button
              type="button"
              onClick={() => onToggleLocale('fr')}
              aria-pressed={locale === 'fr'}
              className={`inline-flex w-10 items-center justify-center text-xs font-semibold ${
                locale === 'fr'
                  ? 'bg-[var(--brand-accent)] text-[var(--ink-on-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-muted)]'
              }`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => onToggleLocale('en')}
              aria-pressed={locale === 'en'}
              className={`inline-flex w-10 items-center justify-center text-xs font-semibold ${
                locale === 'en'
                  ? 'bg-[var(--brand-accent)] text-[var(--ink-on-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-muted)]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
