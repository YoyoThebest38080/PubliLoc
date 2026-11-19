'use client';

import React, { useEffect, useState } from 'react';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import {
  FileText,
  Download,
  AlertTriangle,
  Clock,
  Key,
  Shield,
  Volume2,
  Flame,
} from 'lucide-react';
import { useTheme } from '@/src/ui/theme/ThemeProvider';

interface CommunePublicData {
  nomCommune: string;
  telephone: string;
  emailContact: string;
  conditionsGeneralesTexte: string;
  reglementGeneralDocId: string | null;
}

export default function ReglementInterieurPage() {
  const { currentTheme } = useTheme();
  const [data, setData] = useState<CommunePublicData>({
    nomCommune: currentTheme.municipalEntity.name,
    telephone: '04 74 18 20 00',
    emailContact: 'gestion.salles@mairie-ida.fr',
    conditionsGeneralesTexte:
      "Les présentes conditions générales régissent l'occupation temporaire des salles et équipements municipaux de la Ville de L'Isle-d'Abeau conformément aux délibérations du Conseil Municipal.",
    reglementGeneralDocId: null,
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
          telephone: d.telephone || '04 74 18 20 00',
          emailContact: d.emailContact || 'gestion.salles@mairie-ida.fr',
          conditionsGeneralesTexte: d.conditionsGeneralesTexte || '',
          reglementGeneralDocId: d.reglementGeneralDocId || null,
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
        { label: 'Règlement Intérieur', isCurrent: true },
      ]}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header Title */}
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xxs font-bold uppercase tracking-wider border border-amber-200">
            <FileText className="w-3.5 h-3.5 text-amber-600" />
            <span>Conditions d&apos;Occupation &bull; Espaces Publics</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Règlement Intérieur d&apos;Occupation des Salles Communales
          </h1>
          <p className="text-sm text-slate-600">
            Conditions générales d&apos;utilisation, règles de sécurité, modalités d&apos;états des lieux et restitution des clés à {data.nomCommune}.
          </p>
        </div>

        {/* Download PDF Card if document configured */}
        {data.reglementGeneralDocId && (
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-primary)] text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <p className="font-bold text-slate-900 text-xs">
                  Document officiel complet (Format PDF signé)
                </p>
                <p className="text-xxs text-slate-500">
                  Arrêté municipal et charte d&apos;engagement téléchargeable
                </p>
              </div>
            </div>
            <a
              href={`/api/documents/${data.reglementGeneralDocId}/download`}
              download
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button size="sm" variant="outline" leftIcon={<Download className="w-3.5 h-3.5" />}>
                Télécharger le PDF
              </Button>
            </a>
          </div>
        )}

        {/* Section 1: Principes généraux */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Shield className="w-5 h-5 text-[var(--theme-primary)]" />
              <span>1. Objet et champ d&apos;application</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <p>
              Le présent règlement fixe les règles applicables aux locations et mises à disposition des salles, espaces polyvalents et matériels communaux de <strong>{data.nomCommune}</strong> au bénéfice des particuliers, associations et entreprises.
            </p>
            {data.conditionsGeneralesTexte && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="whitespace-pre-wrap text-slate-700 text-xs leading-relaxed">
                  {data.conditionsGeneralesTexte}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 2: Modalités pratiques */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Clock className="w-5 h-5 text-slate-700" />
              <span>2. Procédure de réservation, Caution &amp; Paiement</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-sky-600" />
                  <span>Délais d&apos;instruction &amp; Arrhes</span>
                </h3>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Toute demande de réservation doit être formulée au moins 15 jours à l&apos;avance. La réservation n&apos;est définitive qu&apos;après validation par le service gestionnaire et versement des arrhes ou règlement intégral.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Key className="w-4 h-4 text-amber-600" />
                  <span>Cautionnement &amp; Responsabilité</span>
                </h3>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Un chèque ou pré-autorisation de caution et une attestation d&apos;assurance responsabilité civile au nom du signataire sont obligatoires avant toute remise des clés.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Règles de bon voisinage & Sécurité */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              <span>3. Règles d&apos;ordre public, Nuisances sonores et Sécurité Incendie</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-3 text-xs text-slate-700 leading-relaxed">
            <ul className="space-y-2 text-slate-600 list-disc list-inside">
              <li>
                <strong className="text-slate-800">Tranquillité publique :</strong> Les portes et fenêtres des salles doivent rester fermées lors de la diffusion de musique amplifiée. La musique doit cesser impérativement à 2h00 du matin.
              </li>
              <li>
                <strong className="text-slate-800">Interdiction de fumer &amp; vapoter :</strong> Conformément à la législation en vigueur, il est strictement interdit de fumer ou de vapoter à l&apos;intérieur des bâtiments communaux.
              </li>
              <li>
                <strong className="text-slate-800">Sécurité incendie :</strong> L&apos;utilisation d&apos;appareils de cuisson au gaz ou d&apos;effets pyrotechniques est formellement prohibée dans les locaux.
              </li>
              <li>
                <strong className="text-slate-800">Propreté et tri des déchets :</strong> La salle doit être restituée balayée et nettoyée. Les déchets doivent être déposés dans les conteneurs de tri sélectif dédiés.
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
