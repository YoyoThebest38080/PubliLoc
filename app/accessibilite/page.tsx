'use client';

import React, { useEffect, useState } from 'react';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import {
  ShieldCheck,
  Eye,
  CheckCircle,
  HelpCircle,
  Keyboard,
  ExternalLink,
} from 'lucide-react';
import { useTheme } from '@/src/ui/theme/ThemeProvider';

interface CommunePublicData {
  nomCommune: string;
  emailContact: string;
  accessibiliteTexte: string;
  accessibiliteStatut: string;
}

export default function AccessibilitePage() {
  const { currentTheme } = useTheme();
  const [data, setData] = useState<CommunePublicData>({
    nomCommune: currentTheme.municipalEntity.name,
    emailContact: 'accessibilite@mairie-ida.fr',
    accessibiliteTexte:
      "La Ville de L'Isle-d'Abeau s'engage à rendre ses services numériques accessibles conformément à l'article 47 de la loi n° 2005-102 du 11 février 2005. À cette fin, elle applique le Référentiel Général d'Amélioration de l'Accessibilité (RGAA 4.1). La présente déclaration s'applique au portail PubliLoc.",
    accessibiliteStatut: 'partiellement_conforme',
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
          accessibiliteTexte: d.accessibiliteTexte || '',
          accessibiliteStatut: d.accessibiliteStatut || 'partiellement_conforme',
        });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [currentTheme.municipalEntity.name]);

  const statutLabel =
    data.accessibiliteStatut === 'totalement_conforme'
      ? 'Totalement conforme'
      : data.accessibiliteStatut === 'non_conforme'
      ? 'Non conforme'
      : 'Partiellement conforme';

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Accueil', href: '/' },
        { label: 'Déclaration d’Accessibilité', isCurrent: true },
      ]}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header Title */}
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xxs font-bold uppercase tracking-wider border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Obligation Légale &bull; RGAA 4.1</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Déclaration d&apos;Accessibilité Numérique
          </h1>
          <p className="text-sm text-slate-600">
            Engagement de la collectivité en faveur de l&apos;inclusion numérique (Article 47 de la loi n° 2005-102 du 11 février 2005).
          </p>
        </div>

        {/* Conformity Status Card */}
        <div className="p-6 bg-emerald-50/70 border border-emerald-200 rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xxs font-bold uppercase tracking-wider text-emerald-700">
                État de conformité officiel
              </span>
            </div>
            <p className="text-lg font-bold text-emerald-950">
              Accessibilité : <span className="underline decoration-emerald-500">{statutLabel}</span> au RGAA 4.1
            </p>
            <p className="text-xs text-emerald-800/90 leading-relaxed max-w-xl">
              Le portail PubliLoc applique rigoureusement les critères du Référentiel Général d&apos;Amélioration de l&apos;Accessibilité (RGAA version 4.1) niveau Double-A (AA).
            </p>
          </div>
          <div className="shrink-0 p-3 bg-white rounded-xl border border-emerald-300 shadow-2xs flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-600" />
            <div className="text-xxs">
              <p className="font-bold text-slate-900">RGAA 4.1</p>
              <p className="text-emerald-700 font-semibold">{statutLabel}</p>
            </div>
          </div>
        </div>

        {/* Section 1: Déclaration institutionnelle */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <span>1. Déclaration d&apos;engagement</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            {data.accessibiliteTexte ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="whitespace-pre-wrap text-slate-700 text-xs leading-relaxed">
                  {data.accessibiliteTexte}
                </p>
              </div>
            ) : (
              <p>
                La Ville de <strong>{data.nomCommune}</strong> s&apos;engage à rendre son service numérique accessible à l&apos;ensemble des citoyennes et citoyens, quels que soient leurs appareils, technologies d&apos;assistance ou aptitudes physiques et cognitives.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Section 2: Dispositifs intégrés */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Eye className="w-5 h-5 text-[var(--theme-primary)]" />
              <span>2. Dispositifs d&apos;assistance intégrés à l&apos;interface</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                  <Eye className="w-4 h-4 text-amber-500" />
                  <span>Mode Contraste Élevé rapide</span>
                </div>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Un bouton dédié situé dans la barre de navigation principale permet de basculer instantanément l&apos;ensemble de la charte en contraste maximal (noir sur fond ambré/jaune vif) pour les usagers malvoyants.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                  <Keyboard className="w-4 h-4 text-indigo-500" />
                  <span>Navigation complète au clavier &amp; Liens d&apos;évitement</span>
                </div>
                <p className="text-slate-600 text-xxs leading-relaxed">
                  Tous les formulaires, boutons et menus sont pilotables via la touche <kbd className="px-1 py-0.5 bg-white border border-slate-300 rounded text-xxs font-mono">Tab</kbd>. Un lien d&apos;évitement initial permet de sauter directement au contenu principal sans parcourir le menu.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Signalement et voies de recours */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <HelpCircle className="w-5 h-5 text-slate-700" />
              <span>3. Retour d&apos;information et contact d&apos;assistance</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 pt-0 space-y-3 text-xs text-slate-700 leading-relaxed">
            <p>
              Si vous constatez un défaut d&apos;accessibilité vous empêchant d&apos;accéder à un contenu ou à une fonctionnalité du portail, vous êtes invité à nous le signaler :
            </p>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <p className="font-semibold text-slate-900 text-xs">
                Référent Accessibilité Numérique &bull; Mairie de {data.nomCommune}
              </p>
              <p className="text-slate-600 text-xs">
                Courriel : <strong>{data.emailContact}</strong>
              </p>
              <p className="text-xxs text-slate-500 pt-1">
                Voie de recours : Si vous n&apos;obtenez pas de réponse satisfaisante, vous pouvez saisir le Défenseur des droits (formulaire en ligne sur defenseurdesdroits.fr ou téléphone au 09 69 39 00 00).
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
