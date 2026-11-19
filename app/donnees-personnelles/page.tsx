'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import {
  Shield,
  Lock,
  Download,
  UserCheck,
  Clock,
  Mail,
  FileText,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useTheme } from '@/src/ui/theme/ThemeProvider';

interface CommunePublicData {
  nomCommune: string;
  emailContact: string;
  donneesPersonnellesTexte: string;
}

export default function DonneesPersonnellesPage() {
  const { currentTheme } = useTheme();
  const [data, setData] = useState<CommunePublicData>({
    nomCommune: currentTheme.municipalEntity.name,
    emailContact: 'dpo@mairie-ida.fr',
    donneesPersonnellesTexte:
      "La Ville de L'Isle-d'Abeau accorde la plus haute importance à la protection et à la confidentialité de vos données à caractère personnel. En application du Règlement Général sur la Protection des Données (RGPD 2016/679) et de la loi Informatique et Libertés du 6 janvier 1978 modifiée, les informations recueillies sur le portail PubliLoc sont strictement réservées aux services municipaux pour l'instruction de vos demandes de location et la facturation.",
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
          emailContact: d.emailContact || 'gestion.salles@mairie-ida.fr',
          donneesPersonnellesTexte: d.donneesPersonnellesTexte || '',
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
        { label: 'Données Personnelles & RGPD', isCurrent: true },
      ]}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header Title */}
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xxs font-bold uppercase tracking-wider border border-indigo-200">
            <Shield className="w-3.5 h-3.5 text-indigo-600" />
            <span>Protection des Données &bull; RGPD</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Politique de Confidentialité &amp; Protection des Données
          </h1>
          <p className="text-sm text-slate-600">
            Information des usagers sur le traitement de leurs données personnelles et l&apos;exercice de leurs droits (Règlement UE 2016/679 et Loi Informatique &amp; Libertés).
          </p>
        </div>

        {/* Action Card: Portabilité & Export des données */}
        <div className="p-6 bg-linear-to-br from-indigo-50 to-sky-50 border border-indigo-200 rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
              <Download className="w-4 h-4 text-indigo-600" />
              <span>Droit à la portabilité &amp; Export RGPD citoyen</span>
            </h2>
            <p className="text-xs text-indigo-800/90 leading-relaxed max-w-xl">
              Vous pouvez à tout moment télécharger l&apos;intégralité de vos données personnelles (profil, pièces justificatives, historique des réservations et factures) au format ouvert JSON depuis votre espace personnel.
            </p>
          </div>
          <Link href="/mon-compte">
            <Button size="sm" variant="primary" className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white">
              Accéder à mon espace &amp; exporter
            </Button>
          </Link>
        </div>

        {/* Section 1: Engagement communal */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Lock className="w-5 h-5 text-indigo-600" />
              <span>1. Responsable de Traitement &amp; Engagement Communal</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <p>
              Le responsable du traitement des données est la collectivité <strong>{data.nomCommune}</strong>, représentée par son Maire en exercice.
            </p>
            {data.donneesPersonnellesTexte && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="whitespace-pre-wrap text-slate-700 text-xs leading-relaxed">
                  {data.donneesPersonnellesTexte}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 2: Finalités et Données traitées */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <FileText className="w-5 h-5 text-slate-700" />
              <span>2. Finalités et Catégories de Données</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Données d&apos;identité et coordonnées</span>
                </h3>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Nom, prénom, adresse postale, courriel, numéro de téléphone, justificatif de domicile (pour le tarif résident), SIRET et dénomination pour les associations ou entreprises.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h3 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Gestion des réservations &amp; Facturation</span>
                </h3>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Dates et horaires des occupations, motifs de réservation, factures émises, attestations d&apos;assurance responsabilité civile, procès-verbaux d&apos;états des lieux et signatures électroniques (code OTP ou trace manuscrite).
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Durée de conservation et purge */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Clock className="w-5 h-5 text-slate-700" />
              <span>3. Conservation des données &amp; Anonymisation automatique</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-3 text-xs text-slate-700 leading-relaxed">
            <p>
              En application du principe de limitation de la conservation (Art. 5.1.e du RGPD), les données des comptes usagers inactifs font l&apos;objet d&apos;une <strong>anonymisation irréversible automatique</strong> après expiration de la période de conservation fixée par la collectivité.
            </p>
            <p className="text-slate-600">
              Les pièces comptables et factures sont conservées conformément aux délais de prescription légaux applicables aux finances publiques (10 ans).
            </p>
          </CardContent>
        </Card>

        {/* Section 4: Droits des usagers & DPO */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <UserCheck className="w-5 h-5 text-slate-700" />
              <span>4. Exercice de vos droits (Articles 15 à 22)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-3 text-xs text-slate-700 leading-relaxed">
            <p>
              Vous disposez des droits d&apos;accès, de rectification, d&apos;effacement, de limitation du traitement et de portabilité de vos données.
            </p>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="font-semibold text-slate-900 text-xs">
                Contacter le Délégué à la Protection des Données (DPO) :
              </p>
              <div className="flex items-center gap-2 text-slate-600 text-xs">
                <Mail className="w-4 h-4 text-indigo-600" />
                <span>Courriel officiel : <strong>{data.emailContact}</strong></span>
              </div>
              <p className="text-xxs text-slate-500 pt-1">
                Si vous estimez, après nous avoir contactés, que vos droits ne sont pas respectés, vous pouvez adresser une réclamation en ligne auprès de la CNIL (www.cnil.fr).
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
