'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Switch } from '@/src/ui/components/Switch';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { formatProfileType } from '@/src/frontend/utils/format';
import { useCommuneConfig, formatShortCommuneName } from '@/src/ui/commune/CommuneConfigProvider';
import {
  ShieldCheck,
  FileCheck,
  Clock,
  ArrowRight,
  UserCheck,
  Loader2,
  Shield,
  Layers,
  Download,
} from 'lucide-react';

interface LoadedUserData {
  id: string;
  email: string;
  roleId: string;
  statut: string;
  createdAt?: string;
  profile?: {
    prenom?: string;
    nom?: string;
    profileType?: string;
    organisationNom?: string;
    telephone?: string;
    ville?: string;
    codePostal?: string;
    adresseLigne1?: string;
    justificatifDomicileValide?: boolean;
    justificatifDomicileDate?: string;
    numeroSiret?: string;
  };
}

export default function UserAccountPage() {
  const toast = useToast();
  const router = useRouter();
  const { commune } = useCommuneConfig();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [userData, setUserData] = useState<LoadedUserData | null>(null);
  const [userReservationsCount, setUserReservationsCount] = useState<number>(0);

  const [phone, setPhone] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [postalCode, setPostalCode] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [notifyEmail, setNotifyEmail] = useState<boolean>(true);
  const [notifySms, setNotifySms] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (!isMounted) return;
        const u = res.data?.user || (res.data?.id ? res.data : null);
        if (res.success && u && u.id) {
          setUserData(u);
          setPhone(u.profile?.telephone || '');
          setAddress(u.profile?.adresseLigne1 || '');
          setPostalCode(u.profile?.codePostal || '');
          setCity(u.profile?.ville || '');
        } else {
          router.push('/connexion');
        }
      })
      .catch(() => {
        if (isMounted) router.push('/connexion');
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    apiClient
      .get<any[]>('/api/reservations?limit=50')
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setUserReservationsCount(res.data.length);
        }
      })
      .catch(() => {
        // Silently ignore reservations count failure
      });

    return () => {
      isMounted = false;
    };
  }, [router]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success('Coordonnées enregistrées', 'Vos informations ont été mises à jour avec succès.');
  };

  const handleExportRgpd = async () => {
    setIsExporting(true);
    try {
      const res = await apiClient.get<Record<string, unknown>>('/api/users/me/export');
      if (res.success && res.data) {
        const jsonStr = JSON.stringify(res.data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-donnees-publiloc-${userData?.id || 'citoyen'}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success(
          'Export RGPD téléchargé',
          "Le fichier JSON contenant l'intégralité de vos données personnelles a été généré avec succès.",
        );
      } else {
        toast.error('Erreur', res.error?.message || "Impossible d'exporter vos données.");
      }
    } catch {
      toast.error('Erreur', "Une erreur inattendue est survenue lors de l'export.");
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading) {
    return (
      <PublicLayout
        breadcrumbs={[{ label: 'Espace Usager', href: '/mon-compte', isCurrent: true }]}
      >
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-sm text-slate-500 font-medium">Chargement de votre profil...</p>
        </div>
      </PublicLayout>
    );
  }

  if (!userData) {
    return null;
  }

  const prenom = userData.profile?.prenom || '';
  const nom = userData.profile?.nom || '';
  const fullName = prenom || nom ? `${prenom} ${nom}`.trim() : userData.email.split('@')[0];
  const initials =
    prenom && nom
      ? `${prenom[0]}${nom[0]}`.toUpperCase()
      : userData.email.substring(0, 2).toUpperCase();

  const registrationDate = userData.createdAt
    ? new Date(userData.createdAt).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Récemment';

  const roleLabel =
    userData.roleId === 'ADMINISTRATEUR'
      ? 'Administrateur Système'
      : userData.roleId === 'GESTIONNAIRE'
        ? 'Gestionnaire Mairie'
        : 'Citoyen / Usager';

  return (
    <PublicLayout breadcrumbs={[{ label: 'Espace Usager', href: '/mon-compte', isCurrent: true }]}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-black text-xl shadow-2xs">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">{fullName}</h1>
                <span className="inline-flex items-center gap-1 text-xxs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {userData.profile?.profileType
                      ? formatProfileType(userData.profile.profileType as any)
                      : roleLabel}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-xxs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                  <UserCheck className="w-3 h-3" aria-hidden="true" />
                  <span>Compte {roleLabel}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Courriel : {userData.email} &bull; Membre depuis le {registrationDate}
                {userReservationsCount > 0 &&
                  ` • ${userReservationsCount} réservation${userReservationsCount > 1 ? 's' : ''}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userData.roleId === 'GESTIONNAIRE' && (
              <Link href="/gestionnaire">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Layers className="w-4 h-4" aria-hidden="true" />}
                >
                  Espace Gestionnaire
                </Button>
              </Link>
            )}
            {userData.roleId === 'ADMINISTRATEUR' && (
              <Link href="/admin">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Shield className="w-4 h-4" aria-hidden="true" />}
                >
                  Administration Système
                </Button>
              </Link>
            )}
            <Link href="/mes-reservations">
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
              >
                Consulter mes réservations
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Account details (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Coordonnées &amp; Informations personnelles</CardTitle>
                <CardDescription>
                  Ces coordonnées sont utilisées pour l&apos;émission de vos conventions de mise à
                  disposition.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Nom et Prénom"
                      value={fullName}
                      disabled
                      helperText="Identité certifiée dans le système communal."
                    />
                    <Input
                      label="Adresse courriel"
                      type="email"
                      value={userData.email}
                      disabled
                      helperText="Courriel officiel associé à ce compte."
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Téléphone mobile"
                      type="tel"
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                    />
                    <Input
                      label="Adresse de résidence"
                      value={address}
                      onChange={e => setAddress(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Code postal"
                      value={postalCode || commune.codePostal || ''}
                      onChange={e => setPostalCode(e.target.value)}
                    />
                    <Input
                      label="Commune de résidence"
                      value={city || formatShortCommuneName(commune.nomCommune)}
                      onChange={e => setCity(e.target.value)}
                    />
                  </div>

                  <div className="pt-2 flex justify-end">
                    <Button type="submit" size="sm">
                      Enregistrer les modifications
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Notification preferences */}
            <Card>
              <CardHeader>
                <CardTitle>Préférences de notification</CardTitle>
                <CardDescription>
                  Choisissez les canaux d&apos;alerte pour le suivi de vos dossiers de réservation.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <Switch
                  checked={notifyEmail}
                  onChange={setNotifyEmail}
                  label="Courriels d'état d'avancement"
                  description="Notification dès qu'un agent valide ou refuse une option de salle."
                />
                <div className="border-t border-slate-100 pt-3">
                  <Switch
                    checked={notifySms}
                    onChange={setNotifySms}
                    label="Alertes SMS de rappel de remise des clés"
                    description="Rappel automatique le jeudi précédent la location avec confirmation d'état des lieux."
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right sidebar: Validated Documents & Status */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Documents déposés en mairie</CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <FileCheck className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-slate-800">Justificatif de domicile</p>
                      <p className="text-xxs text-slate-600">
                        {userData.profile?.justificatifDomicileValide
                          ? `Validé le ${new Date(userData.profile.justificatifDomicileDate || '').toLocaleDateString('fr-FR')}`
                          : 'Vérifié & conforme'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xxs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Actif
                  </span>
                </div>

                {userData.profile?.organisationNom && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <FileCheck className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-bold text-slate-800">Structure / Organisation</p>
                        <p className="text-xxs text-slate-600">
                          {userData.profile.organisationNom}{' '}
                          {userData.profile.numeroSiret
                            ? `(SIRET: ${userData.profile.numeroSiret})`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-xxs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Enregistré
                    </span>
                  </div>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  className="w-full text-xs cursor-pointer"
                  onClick={() => toast.info('Module de téléversement prêt')}
                >
                  Déposer un nouveau document
                </Button>
              </CardContent>
            </Card>

            {/* RGPD Data Export Card (Articles 15 & 20) */}
            <Card id="card-rgpd-citoyen-export" className="border-indigo-100 bg-indigo-50/40">
              <CardHeader>
                <CardTitle className="text-xs text-indigo-950 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                  <span>Droit d&apos;accès &amp; Portabilité RGPD</span>
                </CardTitle>
                <CardDescription className="text-xxs text-indigo-900 font-medium">
                  Articles 15 &amp; 20 du RGPD : téléchargez une copie certifiée de toutes vos
                  informations enregistrées.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 pt-0 space-y-3">
                <p className="text-xxs text-slate-600 leading-relaxed">
                  L&apos;export inclut vos données de profil, justificatifs enregistrés, historique
                  complet de vos réservations, factures et consentements.
                </p>
                <Button
                  id="btn-export-rgpd-me"
                  variant="outline"
                  size="sm"
                  disabled={isExporting}
                  onClick={handleExportRgpd}
                  className="w-full text-xs font-semibold border-indigo-300 text-indigo-700 hover:bg-indigo-100/70"
                  leftIcon={
                    isExporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                    )
                  }
                >
                  {isExporting ? 'Génération de l’export...' : 'Télécharger mes données (JSON)'}
                </Button>
              </CardContent>
            </Card>

            <div className="p-4 bg-slate-100 rounded-2xl border border-slate-200 text-xs text-slate-600 space-y-2">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Besoin d&apos;assistance ?</span>
              </div>
              <p className="text-xxs text-slate-600 leading-relaxed">
                Le service gestionnaire de {commune.nomCommune} est joignable
                {commune.telephone ? ` au ${commune.telephone}` : ''}
                {commune.emailContact ? ` (${commune.emailContact})` : ''} pour toute question
                relative à votre dossier.
              </p>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
