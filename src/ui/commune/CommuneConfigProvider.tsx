/**
 * =============================================================================
 * PubliLoc — Contexte Global de Configuration Communale (commune_config)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Centralise la récupération des informations administratives de la collectivité
 * (nom, code postal, SIRET, adresse, téléphone, courriel, horaires, textes légaux)
 * depuis GET /api/commune/config afin qu'aucune page ne code ces valeurs en dur.
 * =============================================================================
 */

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface OpeningHoursSlot {
  jours: string;
  heures: string;
}

export interface PublicCommuneConfig {
  nomCommune: string;
  codePostal: string;
  siret: string;
  adresse: string;
  telephone: string;
  emailContact: string;
  logoDocId: string | null;
  activeThemeId: string;
  horairesAccueil: OpeningHoursSlot[];
  horairesRemarques: string;
  mentionsLegalesTexte: string;
  donneesPersonnellesTexte: string;
  accessibiliteTexte: string;
  accessibiliteStatut: string;
  conditionsGeneralesTexte: string;
  reglementGeneralDocId: string | null;
}

export const DEFAULT_COMMUNE_CONFIG: PublicCommuneConfig = {
  nomCommune: 'Ma Collectivité',
  codePostal: '',
  siret: '',
  adresse: '',
  telephone: '',
  emailContact: '',
  logoDocId: null,
  activeThemeId: 'lisledabeau',
  horairesAccueil: [],
  horairesRemarques: '',
  mentionsLegalesTexte: '',
  donneesPersonnellesTexte: '',
  accessibiliteTexte: '',
  accessibiliteStatut: 'partiellement_conforme',
  conditionsGeneralesTexte: '',
  reglementGeneralDocId: null,
};

export const COMMUNE_CONFIG_UPDATED_EVENT = 'publiloc-commune-config-updated';

/**
 * Notifie tous les composants montés que la configuration communale a été modifiée
 * depuis le back-office d'administration.
 */
export function notifyCommuneConfigUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMMUNE_CONFIG_UPDATED_EVENT));
  }
}

/**
 * Extrait un nom court de commune (ex. « Ma Commune » depuis « Ville de Ma Commune »)
 * pour l'affichage dans les adresses ou les libellés de résidence.
 */
export function formatShortCommuneName(nomCommune: string | null | undefined): string {
  const raw = (nomCommune || '').trim();
  if (!raw) return 'la collectivité';
  return raw.replace(/^(Ville|Mairie|Commune)\s+(de\s+|d['’])/i, '').trim() || raw;
}

interface CommuneConfigContextType {
  commune: PublicCommuneConfig;
  isLoaded: boolean;
  isLoading: boolean;
  refreshCommuneConfig: () => Promise<void>;
}

const CommuneConfigContext = createContext<CommuneConfigContextType | undefined>(undefined);

export function CommuneConfigProvider({ children }: { children: React.ReactNode }) {
  const [commune, setCommune] = useState<PublicCommuneConfig>(DEFAULT_COMMUNE_CONFIG);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/commune/config', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const body = await res.json();
      if (body?.success && body?.data) {
        const d = body.data;
        setCommune({
          nomCommune: d.nomCommune || DEFAULT_COMMUNE_CONFIG.nomCommune,
          codePostal: d.codePostal || '',
          siret: d.siret || '',
          adresse: d.adresse || '',
          telephone: d.telephone || '',
          emailContact: d.emailContact || '',
          logoDocId: d.logoDocId ?? null,
          activeThemeId: d.activeThemeId || DEFAULT_COMMUNE_CONFIG.activeThemeId,
          horairesAccueil: Array.isArray(d.horairesAccueil) ? d.horairesAccueil : [],
          horairesRemarques: d.horairesRemarques || '',
          mentionsLegalesTexte: d.mentionsLegalesTexte || '',
          donneesPersonnellesTexte: d.donneesPersonnellesTexte || '',
          accessibiliteTexte: d.accessibiliteTexte || '',
          accessibiliteStatut: d.accessibiliteStatut || 'partiellement_conforme',
          conditionsGeneralesTexte: d.conditionsGeneralesTexte || '',
          reglementGeneralDocId: d.reglementGeneralDocId ?? null,
        });
        setIsLoaded(true);
      }
    } catch {
      // En cas d'indisponibilité réseau temporaire, conserve l'état courant
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/commune/config', {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const body = await res.json();
        if (active && body?.success && body?.data) {
          const d = body.data;
          setCommune({
            nomCommune: d.nomCommune || DEFAULT_COMMUNE_CONFIG.nomCommune,
            codePostal: d.codePostal || '',
            siret: d.siret || '',
            adresse: d.adresse || '',
            telephone: d.telephone || '',
            emailContact: d.emailContact || '',
            logoDocId: d.logoDocId ?? null,
            activeThemeId: d.activeThemeId || DEFAULT_COMMUNE_CONFIG.activeThemeId,
            horairesAccueil: Array.isArray(d.horairesAccueil) ? d.horairesAccueil : [],
            horairesRemarques: d.horairesRemarques || '',
            mentionsLegalesTexte: d.mentionsLegalesTexte || '',
            donneesPersonnellesTexte: d.donneesPersonnellesTexte || '',
            accessibiliteTexte: d.accessibiliteTexte || '',
            accessibiliteStatut: d.accessibiliteStatut || 'partiellement_conforme',
            conditionsGeneralesTexte: d.conditionsGeneralesTexte || '',
            reglementGeneralDocId: d.reglementGeneralDocId ?? null,
          });
          setIsLoaded(true);
        }
      } catch {
        // En cas d'indisponibilité réseau temporaire, conserve l'état courant
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadInitial();

    const handleUpdated = () => {
      void fetchConfig();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(COMMUNE_CONFIG_UPDATED_EVENT, handleUpdated);
      return () => {
        active = false;
        window.removeEventListener(COMMUNE_CONFIG_UPDATED_EVENT, handleUpdated);
      };
    }
    return () => {
      active = false;
    };
  }, [fetchConfig]);

  // Synchronise dynamiquement le titre de l'onglet navigateur avec le nom de la collectivité
  useEffect(() => {
    if (typeof document === 'undefined' || !isLoaded || !commune.nomCommune) return;
    document.title = `PubliLoc - Réservation & Gestion de Salles Municipales | ${commune.nomCommune}`;
  }, [commune.nomCommune, isLoaded]);

  const value = useMemo(
    () => ({
      commune,
      isLoaded,
      isLoading,
      refreshCommuneConfig: fetchConfig,
    }),
    [commune, isLoaded, isLoading, fetchConfig]
  );

  return (
    <CommuneConfigContext.Provider value={value}>
      {children}
    </CommuneConfigContext.Provider>
  );
}

export function useCommuneConfig(): CommuneConfigContextType {
  const context = useContext(CommuneConfigContext);
  if (!context) {
    return {
      commune: DEFAULT_COMMUNE_CONFIG,
      isLoaded: false,
      isLoading: false,
      refreshCommuneConfig: async () => {},
    };
  }
  return context;
}
