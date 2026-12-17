'use client';

import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { ThemeDefinition, ThemeId } from './theme.types';
import { THEMES, DEFAULT_THEME_ID, getThemeById } from './themes.config';
import { CommuneConfigProvider } from '../commune/CommuneConfigProvider';

interface ThemeContextType {
  currentTheme: ThemeDefinition;
  setThemeId: (id: ThemeId | string) => void;
  persistTheme: (id: ThemeId | string) => Promise<boolean>;
  availableThemes: ThemeDefinition[];
  isHighContrast: boolean;
  refreshThemes: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Le thème n°1 ('lisledabeau') est strictement utilisé par défaut (en mémoire)
  const [themeId, setThemeState] = useState<string>(DEFAULT_THEME_ID);
  const [availableThemes, setAvailableThemes] = useState<ThemeDefinition[]>(THEMES);
  const [customActiveTheme, setCustomActiveTheme] = useState<ThemeDefinition | null>(null);

  const refreshThemes = useCallback(async () => {
    try {
      const res = await fetch('/api/theme', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const body = await res.json();
      if (body?.success && body?.data) {
        if (body.data.themeId) {
          setThemeState(body.data.themeId);
        }
        if (Array.isArray(body.data.availableThemes) && body.data.availableThemes.length > 0) {
          setAvailableThemes(body.data.availableThemes);
        }
        if (body.data.activeTheme) {
          setCustomActiveTheme(body.data.activeTheme);
        }
      }
    } catch {
      // En cas d'indisponibilité du réseau ou de la base, le thème par défaut reste actif
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    const fetchTheme = async () => {
      try {
        const res = await fetch('/api/theme', {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const body = await res.json();
        if (!ignore && body?.success && body?.data) {
          if (body.data.themeId) {
            setThemeState(body.data.themeId);
          }
          if (Array.isArray(body.data.availableThemes) && body.data.availableThemes.length > 0) {
            setAvailableThemes(body.data.availableThemes);
          }
          if (body.data.activeTheme) {
            setCustomActiveTheme(body.data.activeTheme);
          }
        }
      } catch {
        // En cas d'indisponibilité du réseau ou de la base, le thème par défaut reste actif
      }
    };

    void fetchTheme();

    return () => {
      ignore = true;
    };
  }, []);

  const currentTheme = useMemo(() => {
    const found = availableThemes.find((t) => t.id === themeId);
    if (found) return found;
    if (customActiveTheme && customActiveTheme.id === themeId) return customActiveTheme;
    return getThemeById(themeId);
  }, [themeId, availableThemes, customActiveTheme]);

  // Application dynamique des variables CSS et des styles de composants sur la racine du document
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    root.setAttribute('data-theme', currentTheme.id);

    // 1. Variables de couleurs
    Object.entries(currentTheme.variables).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    // 2. Variables typographiques
    if (currentTheme.typography) {
      root.style.setProperty('--theme-font-heading', currentTheme.typography.headingFont);
      root.style.setProperty('--theme-font-body', currentTheme.typography.bodyFont);
      root.style.setProperty('--theme-heading-weight', currentTheme.typography.headingWeight);
    }

    // 3. Variables de composants (arrondis, styles)
    if (currentTheme.components) {
      root.style.setProperty('--theme-radius', currentTheme.components.borderRadius);
      if (currentTheme.components.buttonRadius) {
        root.style.setProperty('--theme-button-radius', currentTheme.components.buttonRadius);
      }
    }
  }, [currentTheme]);

  // Modification en mémoire
  const setThemeId = (newId: ThemeId | string) => {
    setThemeState(newId);
  };

  // Persistance vers l'API backend (/api/theme)
  const persistTheme = async (newId: ThemeId | string): Promise<boolean> => {
    setThemeState(newId);
    try {
      const res = await fetch('/api/theme', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ themeId: newId }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.data?.availableThemes) {
          setAvailableThemes(data.data.availableThemes);
        }
        if (data.data?.activeTheme) {
          setCustomActiveTheme(data.data.activeTheme);
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const isHighContrast = currentTheme.id === 'contraste';

  const contextValue = useMemo(
    () => ({
      currentTheme,
      setThemeId,
      persistTheme,
      availableThemes,
      isHighContrast,
      refreshThemes,
    }),
    [currentTheme, availableThemes, isHighContrast, refreshThemes]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      <CommuneConfigProvider>
        <div className="min-h-screen w-full transition-colors duration-200">
          {children}
        </div>
      </CommuneConfigProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
