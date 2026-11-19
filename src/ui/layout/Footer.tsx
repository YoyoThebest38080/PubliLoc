/**
 * =============================================================================
 * PubliLoc — Pied de page institutionnel et public (Footer)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Harmonisation visuelle avec le Header (palette claire bg-slate-50 / border-slate-200)
 * - Relocalisation du badge d'accessibilité RGAA 4.1 dans le bloc principal
 * - Contact et horaires d'accueil dynamiques alimentés par commune_config
 * =============================================================================
 */

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTheme } from '../theme/ThemeProvider';
import { Landmark, Phone, Mail, Clock, MapPin, ShieldCheck } from 'lucide-react';

interface OpeningSlot {
  jours: string;
  heures: string;
}

interface PublicCommuneData {
  nomCommune: string;
  codePostal: string;
  adresse: string;
  telephone: string;
  emailContact: string;
  horairesAccueil: OpeningSlot[];
  horairesRemarques: string;
}

const DEFAULT_OPENING_HOURS: OpeningSlot[] = [
  { jours: 'Lundi au Jeudi', heures: '8h30 - 12h00 & 13h30 - 17h30' },
  { jours: 'Vendredi', heures: '8h30 - 12h00 & 13h30 - 16h30' },
  { jours: 'Samedi matin', heures: 'Permanence état civil (sur RDV)' },
];

export function Footer() {
  const { currentTheme } = useTheme();

  const [communeData, setCommuneData] = useState<PublicCommuneData>({
    nomCommune: currentTheme.municipalEntity.name,
    codePostal: '38080',
    adresse: "12 Rue de l'Hôtel de Ville",
    telephone: '04 74 18 20 00',
    emailContact: 'gestion.salles@mairie-ida.fr',
    horairesAccueil: DEFAULT_OPENING_HOURS,
    horairesRemarques:
      'Remise des clés des salles le vendredi entre 14h00 et 16h00 au service Festivités.',
  });

  useEffect(() => {
    let isMounted = true;
    fetch('/api/commune/config', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
      .then(res => res.json())
      .then(body => {
        if (!isMounted || !body?.success || !body?.data) return;
        const d = body.data;
        setCommuneData({
          nomCommune: d.nomCommune || currentTheme.municipalEntity.name,
          codePostal: d.codePostal || '38080',
          adresse: d.adresse || "12 Rue de l'Hôtel de Ville",
          telephone: d.telephone || '04 74 18 20 00',
          emailContact: d.emailContact || 'gestion.salles@mairie-ida.fr',
          horairesAccueil:
            Array.isArray(d.horairesAccueil) && d.horairesAccueil.length > 0
              ? d.horairesAccueil
              : DEFAULT_OPENING_HOURS,
          horairesRemarques:
            d.horairesRemarques !== undefined && d.horairesRemarques !== null
              ? d.horairesRemarques
              : 'Remise des clés des salles le vendredi entre 14h00 et 16h00 au service Festivités.',
        });
      })
      .catch(() => {
        // En cas de non-disponibilité temporaire, les valeurs par défaut restent en place
      });

    return () => {
      isMounted = false;
    };
  }, [currentTheme.municipalEntity.name]);

  return (
    <footer className="bg-slate-50 text-slate-600 text-xs border-t border-slate-200">
      {/* Main Footer Links & Info */}
      <div className="max-w-7xl mx-auto py-10 px-4 sm:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
        {/* Column 1: Municipality Contact */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[var(--theme-primary)] text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Landmark className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">{communeData.nomCommune}</h3>
              <p className="text-xxs text-slate-500 font-medium">{currentTheme.municipalEntity.department}</p>
            </div>
          </div>
          <p className="text-xxs text-slate-500 leading-relaxed">
            {currentTheme.municipalEntity.tagline}
          </p>
          <div className="space-y-1.5 pt-2 text-xxs text-slate-600">
            <div className="flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>
                {communeData.adresse}, {communeData.codePostal} {communeData.nomCommune}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{communeData.telephone} (Standard Mairie)</span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{communeData.emailContact}</span>
            </div>
          </div>
        </div>

        {/* Column 2: Opening Hours (Dynamique depuis commune_config) */}
        <div className="space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[var(--theme-accent,#d97706)]" />
            <span>Accueil &amp; Permanences</span>
          </h4>
          <ul className="space-y-1.5 text-xxs text-slate-600">
            {communeData.horairesAccueil.map((slot, idx) => (
              <li key={idx}>
                <strong className="text-slate-900 font-semibold">{slot.jours} :</strong> {slot.heures}
              </li>
            ))}
            {communeData.horairesRemarques && (
              <li className="pt-2 text-slate-500 border-t border-slate-200/80 italic">
                {communeData.horairesRemarques}
              </li>
            )}
          </ul>
        </div>

        {/* Column 3: Demarches & Guide */}
        <div className="space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900">
            Démarches Réservation
          </h4>
          <ul className="space-y-2 text-xxs">
            <li>
              <Link href="/salles" className="text-slate-600 hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Catalogue complet des salles
              </Link>
            </li>
            <li>
              <Link href="/calendrier" className="text-slate-600 hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Calendrier prévisionnel des disponibilités
              </Link>
            </li>
            <li>
              <Link href="/inscription" className="text-slate-600 hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Créer un compte particulier ou association
              </Link>
            </li>
            <li>
              <Link href="/gestionnaire/materiel" className="text-slate-600 hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Matériel et sonorisation prêtés
              </Link>
            </li>
            <li>
              <Link href="/reglement-interieur" className="text-slate-600 hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Tarifs, cautions et modalités
              </Link>
            </li>
          </ul>
        </div>

        {/* Column 4: Institutional & Legal */}
        <div className="space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900">
            Informations Légales
          </h4>
          <ul className="space-y-2 text-xxs text-slate-600">
            <li>
              <Link href="/mentions-legales" className="hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Mentions Légales &amp; Éditeur
              </Link>
            </li>
            <li>
              <Link href="/donnees-personnelles" className="hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Données Personnelles &amp; RGPD
              </Link>
            </li>
            <li>
              <Link href="/accessibilite" className="hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Déclaration d&apos;Accessibilité (RGAA 4.1)
              </Link>
            </li>
            <li>
              <Link href="/reglement-interieur" className="hover:text-[var(--theme-primary)] hover:underline transition-colors">
                Règlement intérieur des salles municipales
              </Link>
            </li>
            <li>
              <Link href="/admin" className="text-[var(--theme-primary)] font-medium hover:underline">
                Administration PubliLoc (8 Thèmes)
              </Link>
            </li>
          </ul>

          {/* Badge d'obligation légale d'affichage RGAA 4.1 (Relocalisé dans le bloc principal) */}
          <div className="mt-4 flex items-center gap-2.5 bg-white border border-emerald-300/80 p-2.5 rounded-lg shadow-2xs text-slate-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span className="text-xxs leading-tight">
              Accessibilité : <strong className="font-semibold text-slate-900">partiellement conforme</strong> (RGAA 4.1)
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Copyright & Signature LTechnologie & Conseil (CDC Section 9) */}
      <div className="border-t border-slate-200/80 bg-slate-100/90 py-4 px-4 sm:px-8 text-xxs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-center sm:text-left">
            &copy; 2026 PubliLoc &mdash; Système d&apos;Information et de Réservation Communale de {communeData.nomCommune}. Tous droits réservés.
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            <span>Conception &amp; Réalisation :</span>
            <span className="font-semibold text-slate-800 hover:text-[var(--theme-primary)] transition-colors inline-flex items-center gap-1">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]" aria-hidden="true" />
              LTechnologie &amp; Conseil
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
