'use client';

import React, { useState } from 'react';
import { useTheme } from './ThemeProvider';
import { Palette, Check, Loader2 } from 'lucide-react';
import { useToast } from '../components/Toast';

export function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { currentTheme, persistTheme, availableThemes } = useTheme();
  const toast = useToast();
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleSelectTheme = async (themeId: string, themeName: string) => {
    if (themeId === currentTheme.id || loadingId) return;

    setLoadingId(themeId);
    try {
      const success = await persistTheme(themeId);
      if (success) {
        toast.success(
          'Thème municipal mis à jour',
          `Le thème « ${themeName} » a été activé et enregistré en base de données.`
        );
      } else {
        toast.info(
          'Aperçu temporaire activé',
          `Le thème « ${themeName} » est affiché en prévisualisation.`
        );
      }
    } catch {
      toast.error('Erreur', 'Impossible de sauvegarder la configuration.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
          <span>Sélection rapide de l&apos;identité visuelle ({availableThemes.length} thèmes)</span>
        </div>
        <span className="text-xxs text-slate-400 font-normal">
          Cliquez pour activer et enregistrer
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {availableThemes.map((theme) => {
          const isSelected = theme.id === currentTheme.id;
          const isLoading = loadingId === theme.id;

          return (
            <button
              key={theme.id}
              id={`theme-btn-${theme.id}`}
              type="button"
              onClick={() => handleSelectTheme(theme.id, theme.name)}
              disabled={isLoading}
              aria-pressed={isSelected}
              className={`p-3.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer group hover:shadow-sm ${
                isSelected
                  ? 'border-[var(--theme-primary)] bg-white ring-2 ring-[var(--theme-primary)] ring-offset-1 shadow-2xs'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded-full border border-black/10 shadow-2xs"
                      style={{ backgroundColor: theme.variables['--theme-primary'] }}
                      aria-hidden="true"
                      title={`Primaire: ${theme.variables['--theme-primary']}`}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-black/10 shadow-2xs"
                      style={{ backgroundColor: theme.variables['--theme-secondary'] }}
                      aria-hidden="true"
                      title={`Secondaire: ${theme.variables['--theme-secondary']}`}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/10 shadow-2xs"
                      style={{ backgroundColor: theme.variables['--theme-accent'] }}
                      aria-hidden="true"
                      title={`Accent: ${theme.variables['--theme-accent']}`}
                    />
                  </div>

                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-primary)]" />
                  ) : isSelected ? (
                    <span className="w-5 h-5 rounded-full bg-[var(--theme-primary)] text-white flex items-center justify-center text-xxs">
                      <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>

                <h4 className="text-xs font-bold text-slate-900 tracking-tight">
                  {theme.name}
                </h4>
                <p className="text-xxs text-slate-500 line-clamp-1 mt-0.5">
                  {theme.subtitle}
                </p>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xxs text-slate-400">
                <span className="font-mono">{theme.id}</span>
                <span>{theme.typography.headingFont}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
