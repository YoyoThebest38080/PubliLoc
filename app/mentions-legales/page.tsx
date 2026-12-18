'use client';

/**
 * Mentions légales — alimentées dynamiquement depuis /api/commune/config (commune_config)
 */

import React from 'react';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Landmark, Shield, FileText, Phone, Mail, MapPin, Building, Server } from 'lucide-react';
import { useCommuneConfig } from '@/src/ui/commune/CommuneConfigProvider';

export default function MentionsLegalesPage() {
  const { commune } = useCommuneConfig();

  const fullAddress = [
    commune.adresse,
    [commune.codePostal, commune.nomCommune].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Accueil', href: '/' },
        { label: 'Mentions Légales', isCurrent: true },
      ]}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header Title */}
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xxs font-bold uppercase tracking-wider">
            <FileText className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
            <span>Transparence &amp; Cadre Légal</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Mentions Légales &amp; Informations Réglementaires
          </h1>
          <p className="text-sm text-slate-600">
            Informations relatives à l&apos;éditeur et à l&apos;hébergeur du service public
            numérique PubliLoc.
          </p>
        </div>

        {/* Section 1: Éditeur officiel */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Building className="w-5 h-5 text-[var(--theme-primary)]" />
              <span>1. Éditeur de la plateforme PubliLoc</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <p>
              Le portail de réservation des espaces et équipements communaux est édité et administré
              par :
            </p>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Landmark className="w-4 h-4 text-[var(--theme-primary)]" />
                {commune.nomCommune}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{fullAddress || 'Non renseignée'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Numéro SIRET : {commune.siret || 'Non renseigné'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Téléphone : {commune.telephone || 'Non renseigné'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Courriel : {commune.emailContact || 'Non renseigné'}</span>
                </div>
              </div>
            </div>

            {commune.mentionsLegalesTexte && (
              <div className="p-4 bg-slate-50/50 border border-slate-200 rounded-xl space-y-2">
                <p className="font-semibold text-slate-800 text-xs">
                  Texte réglementaire communal :
                </p>
                <p className="whitespace-pre-wrap text-slate-600 text-xs leading-relaxed">
                  {commune.mentionsLegalesTexte}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 2: Directeur de la publication */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Shield className="w-5 h-5 text-slate-700" />
              <span>2. Directeur de la publication</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 text-xs text-slate-700 leading-relaxed space-y-2">
            <p>
              Le directeur de la publication est le représentant légal de la collectivité, en sa
              qualité de Maire / Président de <strong>{commune.nomCommune}</strong>.
            </p>
            <p className="text-slate-500">
              Responsable de la rédaction et de la validation des contenus éditoriaux : Service
              Fêtes, Cérémonies et Logistique Événementielle.
            </p>
          </CardContent>
        </Card>

        {/* Section 3: Hébergement & Données */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Server className="w-5 h-5 text-slate-700" />
              <span>3. Hébergement &amp; Infrastructure Technique</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 text-xs text-slate-700 leading-relaxed space-y-3">
            <p>
              La plateforme logicielle PubliLoc et ses bases de données relationnelles sont
              hébergées sur une infrastructure cloud souveraine et sécurisée, localisée en Union
              Européenne, répondant aux exigences strictes du RGPD et certifiée ISO 27001 et
              Hébergement de Données de Santé (HDS).
            </p>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xxs text-slate-600">
              <span className="font-bold text-slate-800">Conception &amp; Architecture :</span>{' '}
              LTechnologie &amp; Conseil &mdash; Système d&apos;Information Communale conforme aux
              standards étatiques d&apos;interopérabilité et d&apos;accessibilité numérique (RGAA
              4.1).
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
