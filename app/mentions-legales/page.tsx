'use client';

import React, { useEffect, useState } from 'react';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Landmark, Shield, FileText, Phone, Mail, MapPin, Building, Server } from 'lucide-react';
import { useTheme } from '@/src/ui/theme/ThemeProvider';

interface CommunePublicData {
  nomCommune: string;
  codePostal: string;
  siret: string;
  adresse: string;
  telephone: string;
  emailContact: string;
  mentionsLegalesTexte: string;
}

export default function MentionsLegalesPage() {
  const { currentTheme } = useTheme();
  const [data, setData] = useState<CommunePublicData>({
    nomCommune: currentTheme.municipalEntity.name,
    codePostal: '38080',
    siret: '21380193400010',
    adresse: "12 Rue de l'Hôtel de Ville",
    telephone: '04 74 18 20 00',
    emailContact: 'gestion.salles@mairie-ida.fr',
    mentionsLegalesTexte:
      "Éditeur de la plateforme : Mairie de L'Isle-d'Abeau, 12 Rue de l'Hôtel de Ville, 38080 L'Isle-d'Abeau. SIRET : 21380193400010. Directeur de la publication : Le Maire de L'Isle-d'Abeau. Hébergement : Infrastructure sécurisée Cloud PubliLoc certifiée ISO 27001 / HDS.",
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
        setData({
          nomCommune: d.nomCommune || currentTheme.municipalEntity.name,
          codePostal: d.codePostal || '38080',
          siret: d.siret || '21380193400010',
          adresse: d.adresse || "12 Rue de l'Hôtel de Ville",
          telephone: d.telephone || '04 74 18 20 00',
          emailContact: d.emailContact || 'gestion.salles@mairie-ida.fr',
          mentionsLegalesTexte: d.mentionsLegalesTexte || '',
        });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [currentTheme.municipalEntity.name]);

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
            Informations relatives à l&apos;éditeur et à l&apos;hébergeur du service public numérique PubliLoc.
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
              Le portail de réservation des espaces et équipements communaux est édité et administré par :
            </p>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Landmark className="w-4 h-4 text-[var(--theme-primary)]" />
                {data.nomCommune}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{data.adresse}, {data.codePostal} {data.nomCommune}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Numéro SIRET : {data.siret}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Téléphone : {data.telephone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Courriel : {data.emailContact}</span>
                </div>
              </div>
            </div>

            {data.mentionsLegalesTexte && (
              <div className="p-4 bg-slate-50/50 border border-slate-200 rounded-xl space-y-2">
                <p className="font-semibold text-slate-800 text-xs">Texte réglementaire communal :</p>
                <p className="whitespace-pre-wrap text-slate-600 text-xs leading-relaxed">
                  {data.mentionsLegalesTexte}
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
              Le directeur de la publication est le représentant légal de la collectivité, en sa qualité de Maire de <strong>{data.nomCommune}</strong>.
            </p>
            <p className="text-slate-500">
              Responsable de la rédaction et de la validation des contenus éditoriaux : Service Fêtes, Cérémonies et Logistique Événementielle.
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
              La plateforme logicielle PubliLoc et ses bases de données relationnelles sont hébergées sur une infrastructure cloud souveraine et sécurisée, localisée en Union Européenne, répondant aux exigences strictes du RGPD et certifiée ISO 27001 et Hébergement de Données de Santé (HDS).
            </p>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xxs text-slate-600">
              <span className="font-bold text-slate-800">Conception &amp; Architecture :</span> LTechnologie &amp; Conseil &mdash; Système d&apos;Information Communale conforme aux standards étatiques d&apos;interopérabilité et d&apos;accessibilité numérique (RGAA 4.1).
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
