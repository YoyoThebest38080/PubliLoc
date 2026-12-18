'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Textarea } from '@/src/ui/components/Textarea';
import { Select } from '@/src/ui/components/Select';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import { useTheme } from '@/src/ui/theme/ThemeProvider';
import {
  useCommuneConfig,
  notifyCommuneConfigUpdated,
} from '@/src/ui/commune/CommuneConfigProvider';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import {
  Palette,
  Settings,
  Shield,
  Save,
  ShieldAlert,
  Loader2,
  CreditCard,
  Bell,
  MapPin,
  Trash2,
  RefreshCw,
  Database,
  UserCheck,
  UserX,
  AlertTriangle,
  FileText,
  Building,
  Clock,
  Plus,
  Phone,
  Mail,
  ShieldCheck,
  BarChart3,
  Users,
  LogOut,
  KeyRound,
} from 'lucide-react';
import { ConfirmDialog } from '@/src/ui/components/ConfirmDialog';

interface AdminUserItem {
  id: string;
  email: string;
  roleId: string;
  statut: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  nom: string;
  prenom: string;
  organisationNom: string | null;
}

interface TileStatsData {
  totalTiles: number;
  totalSizeBytes: number;
  oldestCachedAt: string | null;
  newestCachedAt: string | null;
}

interface RgpdStatsData {
  dureeConservationAnnees: number;
  comptesActifs: number;
  comptesEligibles: number;
  comptesAnonymises: number;
  dateLimiteInactivite: string;
  derniereExecution: string | null;
}

interface OpeningSlot {
  jours: string;
  heures: string;
}

interface AdminCommuneData {
  nomCommune: string;
  codePostal: string;
  siret: string;
  adresse: string;
  telephone: string;
  emailContact: string;
  horairesAccueil: OpeningSlot[];
  horairesRemarques: string;
  mentionsLegalesTexte: string;
  donneesPersonnellesTexte: string;
  accessibiliteTexte: string;
  accessibiliteStatut: string;
  conditionsGeneralesTexte: string;
}

export default function AdminSettingsPage() {
  const { currentTheme } = useTheme();
  const { commune } = useCommuneConfig();
  const toast = useToast();

  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  // Configuration Communale (Coordonnées, Horaires & Textes Légaux)
  const [communeForm, setCommuneForm] = useState<AdminCommuneData>({
    nomCommune: '',
    codePostal: '',
    siret: '',
    adresse: '',
    telephone: '',
    emailContact: '',
    horairesAccueil: [],
    horairesRemarques: '',
    mentionsLegalesTexte: '',
    donneesPersonnellesTexte: '',
    accessibiliteTexte: '',
    accessibiliteStatut: 'partiellement_conforme',
    conditionsGeneralesTexte: '',
  });
  const [isCommuneLoading, setIsCommuneLoading] = useState<boolean>(false);
  const [isCommuneSaving, setIsCommuneSaving] = useState<boolean>(false);

  // Statistiques du cache des tuiles OpenStreetMap
  const [tileStats, setTileStats] = useState<TileStatsData | null>(null);
  const [isTileStatsLoading, setIsTileStatsLoading] = useState<boolean>(false);
  const [isPurgingTiles, setIsPurgingTiles] = useState<boolean>(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState<boolean>(false);

  // Statistiques & Configuration RGPD (Rétention & Anonymisation)
  const [rgpdStats, setRgpdStats] = useState<RgpdStatsData | null>(null);
  const [isRgpdStatsLoading, setIsRgpdStatsLoading] = useState<boolean>(false);
  const [retentionYearsInput, setRetentionYearsInput] = useState<string>('5');
  const [isSavingRgpdConfig, setIsSavingRgpdConfig] = useState<boolean>(false);
  const [isAnonymizing, setIsAnonymizing] = useState<boolean>(false);
  const [showAnonymizeConfirm, setShowAnonymizeConfirm] = useState<boolean>(false);

  // Gestion des Utilisateurs & Sécurité des Sessions (Révocation administrative)
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [isUsersLoading, setIsUsersLoading] = useState<boolean>(false);
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);
  const [selectedUserToRevoke, setSelectedUserToRevoke] = useState<AdminUserItem | null>(null);

  const fetchUsers = async () => {
    setIsUsersLoading(true);
    try {
      const res = await apiClient.get<AdminUserItem[]>('/api/admin/users');
      if (res.success && Array.isArray(res.data)) {
        setUsersList(res.data);
      }
    } catch {
      // Ignoré si indisponible
    } finally {
      setIsUsersLoading(false);
    }
  };

  const handleConfirmForceLogout = async () => {
    if (!selectedUserToRevoke) return;
    const target = selectedUserToRevoke;
    setRevokingUserId(target.id);
    try {
      const res = await apiClient.post<{ success: boolean; message: string }>(
        `/api/admin/users/${target.id}/revoke-sessions`,
        {},
      );
      if (res.success) {
        toast.success(
          'Déconnexion forcée effectuée',
          res.data?.message || `Toutes les sessions actives de ${target.email} ont été invalidées.`,
        );
        setSelectedUserToRevoke(null);
        await fetchUsers();
      } else {
        toast.error('Erreur', res.error?.message || 'Échec de la révocation des sessions.');
      }
    } catch (err: unknown) {
      toast.error(
        'Erreur',
        err instanceof Error ? err.message : 'Échec lors de la déconnexion forcée.',
      );
    } finally {
      setRevokingUserId(null);
    }
  };

  const fetchTileStats = async () => {
    setIsTileStatsLoading(true);
    try {
      const res = await apiClient.get<TileStatsData>('/api/tiles/purge');
      if (res.success && res.data) {
        setTileStats(res.data);
      }
    } catch {
      // Ignoré si indisponible
    } finally {
      setIsTileStatsLoading(false);
    }
  };

  const fetchRgpdStats = async () => {
    setIsRgpdStatsLoading(true);
    try {
      const res = await apiClient.get<RgpdStatsData>('/api/admin/rgpd');
      if (res.success && res.data) {
        setRgpdStats(res.data);
        setRetentionYearsInput(String(res.data.dureeConservationAnnees));
      }
    } catch {
      // Ignoré si indisponible
    } finally {
      setIsRgpdStatsLoading(false);
    }
  };

  const handleSaveRgpdConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const years = parseInt(retentionYearsInput, 10);
    if (isNaN(years) || years < 1 || years > 20) {
      toast.error('Erreur', 'La durée de conservation doit être comprise entre 1 et 20 ans.');
      return;
    }
    setIsSavingRgpdConfig(true);
    try {
      const res = await apiClient.patch<{ dureeConservationAnnees: number }>('/api/admin/rgpd', {
        dureeConservationAnnees: years,
      });
      if (res.success) {
        toast.success(
          'Politique RGPD mise à jour',
          `Durée de conservation fixée à ${years} an(s).`,
        );
        await fetchRgpdStats();
      } else {
        toast.error(
          'Erreur',
          res.error?.message || 'Impossible de mettre à jour la politique RGPD.',
        );
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Échec de la sauvegarde.');
    } finally {
      setIsSavingRgpdConfig(false);
    }
  };

  const handleRunAnonymisation = async () => {
    setIsAnonymizing(true);
    try {
      const res = await apiClient.post<{
        totalEligibles: number;
        totalAnonymises: number;
        totalErreurs: number;
      }>('/api/admin/rgpd/anonymisation', {});
      if (res.success) {
        const data = res.data;
        toast.success(
          'Anonymisation RGPD exécutée',
          `${data?.totalAnonymises ?? 0} compte(s) anonymisé(s) avec succès sur ${data?.totalEligibles ?? 0} éligible(s).`,
        );
        setShowAnonymizeConfirm(false);
        await fetchRgpdStats();
      } else {
        toast.error('Erreur', res.error?.message || 'Échec lors de l’anonymisation des comptes.');
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Échec lors de l’anonymisation.');
    } finally {
      setIsAnonymizing(false);
    }
  };

  const handlePurgeTileCache = async () => {
    setIsPurgingTiles(true);
    try {
      const res = await apiClient.post<{ purgedCount: number; freedBytes: number }>(
        '/api/tiles/purge',
        {},
      );
      if (res.success) {
        const count = res.data?.purgedCount ?? 0;
        const freedKb = Math.round((res.data?.freedBytes ?? 0) / 1024);
        toast.success(
          'Cache des tuiles purgé',
          `${count} tuile(s) supprimée(s), ${freedKb} Ko d'espace disque libéré.`,
        );
        setShowPurgeConfirm(false);
        await fetchTileStats();
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible de purger le cache de tuiles.');
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Échec de la purge.');
    } finally {
      setIsPurgingTiles(false);
    }
  };

  const fetchCommuneConfig = async () => {
    setIsCommuneLoading(true);
    try {
      const res = await apiClient.get<AdminCommuneData>('/api/admin/commune-config');
      if (res.success && res.data) {
        setCommuneForm({
          nomCommune: res.data.nomCommune || '',
          codePostal: res.data.codePostal || '',
          siret: res.data.siret || '',
          adresse: res.data.adresse || '',
          telephone: res.data.telephone || '',
          emailContact: res.data.emailContact || '',
          horairesAccueil: Array.isArray(res.data.horairesAccueil) ? res.data.horairesAccueil : [],
          horairesRemarques: res.data.horairesRemarques || '',
          mentionsLegalesTexte: res.data.mentionsLegalesTexte || '',
          donneesPersonnellesTexte: res.data.donneesPersonnellesTexte || '',
          accessibiliteTexte: res.data.accessibiliteTexte || '',
          accessibiliteStatut: res.data.accessibiliteStatut || 'partiellement_conforme',
          conditionsGeneralesTexte: res.data.conditionsGeneralesTexte || '',
        });
      }
    } catch {
      // Ignoré si indisponible
    } finally {
      setIsCommuneLoading(false);
    }
  };

  const handleSaveCommuneConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCommuneSaving(true);
    try {
      const res = await apiClient.patch<AdminCommuneData>('/api/admin/commune-config', communeForm);
      if (res.success) {
        toast.success(
          'Configuration communale enregistrée',
          'Les coordonnées, horaires et textes légaux ont été mis à jour dans le système.',
        );
        notifyCommuneConfigUpdated();
        await fetchCommuneConfig();
      } else {
        toast.error('Erreur', res.error?.message || 'Échec de la sauvegarde communale.');
      }
    } catch (err: unknown) {
      toast.error('Erreur', err instanceof Error ? err.message : 'Échec lors de la mise à jour.');
    } finally {
      setIsCommuneSaving(false);
    }
  };

  const handleAddHourSlot = () => {
    setCommuneForm(prev => ({
      ...prev,
      horairesAccueil: [
        ...prev.horairesAccueil,
        { jours: 'Nouveau créneau', heures: '9h00 - 12h00' },
      ],
    }));
  };

  const handleRemoveHourSlot = (index: number) => {
    setCommuneForm(prev => ({
      ...prev,
      horairesAccueil: prev.horairesAccueil.filter((_, i) => i !== index),
    }));
  };

  const handleUpdateHourSlot = (index: number, field: 'jours' | 'heures', value: string) => {
    setCommuneForm(prev => {
      const updated = [...prev.horairesAccueil];
      if (updated[index]) {
        updated[index] = { ...updated[index], [field]: value };
      }
      return { ...prev, horairesAccueil: updated };
    });
  };

  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (!isMounted) return;
        const u = res.data?.user || (res.data?.id ? res.data : null);
        const role = u?.roleId || u?.role || null;
        if (res.success && role) {
          setUserRole(role);
          if (role === 'ADMINISTRATEUR') {
            fetchTileStats();
            fetchRgpdStats();
            fetchCommuneConfig();
            fetchUsers();
          }
        } else {
          setUserRole(null);
        }
      })
      .catch(() => {
        if (isMounted) setUserRole(null);
      })
      .finally(() => {
        if (isMounted) setIsAuthLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const [municipalityName, setMunicipalityName] = useState(commune.nomCommune);
  const [department, setDepartment] = useState(currentTheme.municipalEntity.department);
  const [serviceEmail, setServiceEmail] = useState(
    commune.emailContact || 'contact@collectivite.fr',
  );
  const [instructionDelayDays, setInstructionDelayDays] = useState('3');

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success(
      'Paramètres collectivité sauvegardés',
      'Les paramètres généraux du portail communal ont été enregistrés.',
    );
  };

  const auditLogs = [
    {
      date: '09/09/2026 14:12',
      actor: 'Administrateur DSI',
      action: 'Modification du thème graphique actif',
      ip: '192.168.10.42',
    },
    {
      date: '09/09/2026 11:30',
      actor: 'Agent Gestionnaire Salles',
      action: 'Validation de la réservation RES-2026-0042',
      ip: '192.168.10.15',
    },
    {
      date: '08/09/2026 16:45',
      actor: 'Système PubliLoc',
      action: 'Sauvegarde automatique des réservations',
      ip: '127.0.0.1',
    },
  ];

  if (isAuthLoading) {
    return (
      <AdminLayout title="Administration Système">
        <div className="p-16 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-xs text-slate-500 font-medium">
            Vérification des droits administrateur...
          </p>
        </div>
      </AdminLayout>
    );
  }

  const isAuthorized = userRole === 'ADMINISTRATEUR';
  if (!isAuthorized) {
    return (
      <AdminLayout title="Accès Restreint">
        <div className="max-w-xl mx-auto my-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Accès réservé aux administrateurs système
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            La configuration du système, des thèmes graphiques et l&apos;accès aux journaux
            d&apos;audit sont strictement réservés au profil{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span>.
          </p>
          <div className="pt-2">
            <Link href="/connexion">
              <Button variant="outline" size="sm">
                Se connecter avec un compte administrateur
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Administration', href: '/admin' },
        { label: 'Paramètres généraux', isCurrent: true },
      ]}
      title="Administration Système &amp; Paramètres Généraux"
      subtitle="Gestion de l'identité visuelle active, paramètres communaux, sécurité RGPD et journal de traçabilité."
      actions={
        <div className="flex items-center gap-2">
          <Link href="/admin/dashboard">
            <Button id="btn-goto-dashboard" variant="primary" size="sm">
              <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
              Tableau de bord
            </Button>
          </Link>
          <Link href="/admin/themes">
            <Button id="btn-goto-themes" variant="outline" size="sm">
              <Palette className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              16 Thèmes &amp; Charte
            </Button>
          </Link>
          <Link href="/admin/facturation">
            <Button id="btn-goto-facturation" variant="outline" size="sm">
              <CreditCard className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              Facturation &amp; Prestataires
            </Button>
          </Link>
          <Link href="/admin/notifications">
            <Button id="btn-goto-notifications" variant="outline" size="sm">
              <Bell className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
              Notifications &amp; Courriels
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-8">
        {/* Accès rapide au Tableau de bord exécutif (Étape 15) */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-2xl p-5 text-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-xxs font-bold uppercase tracking-wider text-blue-200">
              <BarChart3 className="w-3 h-3" />
              Nouveau • Synthèse chiffrée
            </div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Tableau de bord de synthèse &amp; Palmarès des réservations
            </h3>
            <p className="text-xs text-blue-100/90 max-w-xl">
              Consultez l&apos;occupation globale de vos salles, la ventilation des recettes
              locatives et le classement des salles les plus réservées.
            </p>
          </div>
          <Link href="/admin/dashboard" className="shrink-0">
            <Button
              size="sm"
              className="bg-white text-blue-900 hover:bg-blue-50 font-bold shadow-2xs"
            >
              Consulter le tableau de bord
            </Button>
          </Link>
        </div>

        {/* Résumé du Thème Actif en Lecture Seule (Déduplication - Gestion complète sur /admin/themes) */}
        <Card id="card-admin-active-theme-summary" className="border-slate-200 shadow-2xs">
          <CardHeader className="bg-slate-50/70 border-b border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-slate-900">
                  <Palette className="w-5 h-5 text-[var(--theme-primary)]" />
                  <span>Identité Visuelle &amp; Thème Actif</span>
                </CardTitle>
                <CardDescription>
                  Charte graphique appliquée à l&apos;ensemble du portail citoyen et du back-office
                  gestionnaire.
                </CardDescription>
              </div>

              <Link href="/admin/themes">
                <Button
                  id="btn-manage-themes-redirect"
                  variant="outline"
                  size="sm"
                  className="font-semibold text-xs"
                >
                  <Palette className="w-3.5 h-3.5 mr-1.5 text-[var(--theme-primary)]" />
                  <span>Gérer &amp; changer de thème (16 disponibles)</span>
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 p-4 rounded-xl bg-white border border-slate-200">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-xxs font-bold uppercase tracking-wider bg-[var(--theme-primary-light)] text-[var(--theme-primary)] border border-[var(--theme-primary-border)]">
                    Thème actif
                  </span>
                  <span className="text-xxs font-mono text-slate-400">
                    Identifiant : {currentTheme.id}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  {currentTheme.name}
                </h3>
                <p className="text-xs text-slate-600 max-w-xl">
                  {currentTheme.subtitle || currentTheme.description}
                </p>
                <div className="text-xxs text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                  <span>
                    Collectivité :{' '}
                    <strong className="text-slate-700">
                      {communeForm.nomCommune || commune.nomCommune}
                    </strong>
                  </span>
                  <span>
                    Typographie :{' '}
                    <strong className="text-slate-700">
                      {currentTheme.typography.headingFont}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Nuancier des couleurs du thème en lecture seule */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                <div className="space-y-1.5">
                  <span className="text-xxs font-bold uppercase tracking-wider text-slate-400 block">
                    Palette active :
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200 text-xxs font-mono">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-2xs shrink-0"
                        style={{ backgroundColor: currentTheme.variables['--theme-primary'] }}
                        aria-hidden="true"
                        title={`Primaire: ${currentTheme.variables['--theme-primary']}`}
                      />
                      <span>Primaire</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200 text-xxs font-mono">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-2xs shrink-0"
                        style={{ backgroundColor: currentTheme.variables['--theme-secondary'] }}
                        aria-hidden="true"
                        title={`Secondaire: ${currentTheme.variables['--theme-secondary']}`}
                      />
                      <span>Secondaire</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200 text-xxs font-mono">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-2xs shrink-0"
                        style={{ backgroundColor: currentTheme.variables['--theme-accent'] }}
                        aria-hidden="true"
                        title={`Accent: ${currentTheme.variables['--theme-accent']}`}
                      />
                      <span>Accent</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Configuration Institutionnelle, Horaires et Pages Légales */}
        <Card id="card-commune-config">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-slate-900">
                  <Building className="w-5 h-5 text-[var(--theme-primary)]" />
                  <span>
                    Configuration Institutionnelle, Horaires d&apos;Accueil &amp; Contenus Légaux
                  </span>
                </CardTitle>
                <CardDescription>
                  Ces informations alimentent en temps réel le pied de page (Footer), les
                  coordonnées publiques et les 4 pages légales (/mentions-legales,
                  /donnees-personnelles, /accessibilite, /reglement-interieur).
                </CardDescription>
              </div>
              {isCommuneLoading && (
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Chargement...</span>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handleSaveCommuneConfig} className="space-y-6">
              {/* Sous-section 1 : Coordonnées officielles de la collectivité */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-500" />
                  <span>1. Coordonnées Officielles &amp; Identité de la Collectivité</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Input
                    label="Nom de la commune / collectivité"
                    value={communeForm.nomCommune}
                    onChange={e =>
                      setCommuneForm(prev => ({ ...prev, nomCommune: e.target.value }))
                    }
                    isRequired
                  />
                  <Input
                    label="Code Postal"
                    value={communeForm.codePostal}
                    onChange={e =>
                      setCommuneForm(prev => ({ ...prev, codePostal: e.target.value }))
                    }
                    isRequired
                  />
                  <Input
                    label="Numéro SIRET"
                    value={communeForm.siret}
                    onChange={e => setCommuneForm(prev => ({ ...prev, siret: e.target.value }))}
                    isRequired
                  />
                  <Input
                    label="Adresse postale de la mairie / siège"
                    value={communeForm.adresse}
                    onChange={e => setCommuneForm(prev => ({ ...prev, adresse: e.target.value }))}
                    isRequired
                  />
                  <Input
                    label="Téléphone du standard"
                    value={communeForm.telephone}
                    onChange={e => setCommuneForm(prev => ({ ...prev, telephone: e.target.value }))}
                    isRequired
                  />
                  <Input
                    label="Courriel officiel de contact"
                    type="email"
                    value={communeForm.emailContact}
                    onChange={e =>
                      setCommuneForm(prev => ({ ...prev, emailContact: e.target.value }))
                    }
                    isRequired
                  />
                </div>
              </div>

              {/* Sous-section 2 : Horaires d'accueil et permanences */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[var(--theme-accent,#d97706)]" />
                    <span>
                      2. Horaires d&apos;Accueil du Public &amp; Permanences (Affichés au Footer)
                    </span>
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddHourSlot}
                    leftIcon={<Plus className="w-3.5 h-3.5" />}
                  >
                    Ajouter un créneau
                  </Button>
                </div>

                <div className="space-y-2">
                  {communeForm.horairesAccueil.map((slot, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200"
                    >
                      <div className="w-full sm:w-1/3">
                        <Input
                          placeholder="Jours (ex: Lundi au Jeudi)"
                          aria-label={`Jours d'accueil du créneau ${idx + 1}`}
                          value={slot.jours}
                          onChange={e => handleUpdateHourSlot(idx, 'jours', e.target.value)}
                        />
                      </div>
                      <div className="w-full sm:flex-1">
                        <Input
                          placeholder="Horaires (ex: 8h30 - 12h00 & 13h30 - 17h30)"
                          aria-label={`Horaires d'accueil du créneau ${idx + 1}`}
                          value={slot.heures}
                          onChange={e => handleUpdateHourSlot(idx, 'heures', e.target.value)}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveHourSlot(idx)}
                        className="text-rose-600 hover:bg-rose-50 self-end sm:self-auto shrink-0"
                        title="Supprimer ce créneau"
                        aria-label={`Supprimer le créneau d'accueil ${idx + 1}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                  {communeForm.horairesAccueil.length === 0 && (
                    <p className="text-xxs text-slate-400 italic">
                      Aucun créneau configuré. Cliquez sur &laquo; Ajouter un créneau &raquo;.
                    </p>
                  )}
                </div>

                <Input
                  label="Remarques complémentaires relatives à l'accueil"
                  placeholder="Ex : Remise des clés des salles le vendredi entre 14h00 et 16h00..."
                  value={communeForm.horairesRemarques}
                  onChange={e =>
                    setCommuneForm(prev => ({ ...prev, horairesRemarques: e.target.value }))
                  }
                />
              </div>

              {/* Sous-section 3 : Textes des Pages Légales & RGPD */}
              <div className="space-y-4 pt-4 border-t border-slate-200">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>3. Contenus Éditables des Pages Légales, RGPD &amp; Accessibilité</span>
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <Select
                      label="Statut officiel d'accessibilité (Affiché au Footer & /accessibilite)"
                      value={communeForm.accessibiliteStatut}
                      onChange={e =>
                        setCommuneForm(prev => ({ ...prev, accessibiliteStatut: e.target.value }))
                      }
                      options={[
                        {
                          value: 'partiellement_conforme',
                          label: 'Partiellement conforme (RGAA 4.1)',
                        },
                        { value: 'totalement_conforme', label: 'Totalement conforme (RGAA 4.1)' },
                        { value: 'non_conforme', label: 'Non conforme (RGAA 4.1)' },
                      ]}
                    />

                    <Textarea
                      label="Texte de la Déclaration d'Accessibilité (/accessibilite)"
                      rows={3}
                      value={communeForm.accessibiliteTexte}
                      onChange={e =>
                        setCommuneForm(prev => ({ ...prev, accessibiliteTexte: e.target.value }))
                      }
                      placeholder="Engagement de la collectivité relatif à la conformité RGAA 4.1..."
                    />

                    <Textarea
                      label="Texte de la Politique Données Personnelles & RGPD (/donnees-personnelles)"
                      rows={4}
                      value={communeForm.donneesPersonnellesTexte}
                      onChange={e =>
                        setCommuneForm(prev => ({
                          ...prev,
                          donneesPersonnellesTexte: e.target.value,
                        }))
                      }
                      placeholder="Informations sur les traitements, le DPO et la conservation..."
                    />
                  </div>

                  <div className="space-y-3">
                    <Textarea
                      label="Texte des Mentions Légales (/mentions-legales)"
                      rows={4}
                      value={communeForm.mentionsLegalesTexte}
                      onChange={e =>
                        setCommuneForm(prev => ({ ...prev, mentionsLegalesTexte: e.target.value }))
                      }
                      placeholder="Informations relatives à l'éditeur officiel et à l'infrastructure..."
                    />

                    <Textarea
                      label="Conditions Générales & Règlement Intérieur (/reglement-interieur)"
                      rows={4}
                      value={communeForm.conditionsGeneralesTexte}
                      onChange={e =>
                        setCommuneForm(prev => ({
                          ...prev,
                          conditionsGeneralesTexte: e.target.value,
                        }))
                      }
                      placeholder="Principes généraux d'occupation des espaces et responsabilités..."
                    />
                  </div>
                </div>
              </div>

              {/* Bouton de sauvegarde */}
              <div className="pt-4 flex justify-end border-t border-slate-200">
                <Button
                  id="btn-save-commune-config"
                  type="submit"
                  size="sm"
                  disabled={isCommuneSaving || isCommuneLoading}
                  leftIcon={
                    isCommuneSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )
                  }
                >
                  {isCommuneSaving ? 'Enregistrement...' : 'Enregistrer la configuration communale'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* OpenStreetMap Tile Cache Card */}
        <Card id="card-osm-tile-cache">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-sky-600" />
                  <span>Cache Cartographique OpenStreetMap</span>
                </CardTitle>
                <CardDescription>
                  Persistance locale et gestion du cache des tuiles cartographiques via{' '}
                  <code className="text-xs bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-700">
                    IDocumentStorage
                  </code>
                  . Respect strict de la politique d&apos;utilisation OpenStreetMap (User-Agent
                  officiel, conservation 1 an, aucune sollicitation intempestive).
                </CardDescription>
              </div>
              <Button
                id="btn-refresh-tile-stats"
                variant="outline"
                size="sm"
                onClick={fetchTileStats}
                disabled={isTileStatsLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isTileStatsLoading ? 'animate-spin' : ''}`}
                  />
                }
              >
                Actualiser
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Tuiles en cache
                </span>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {tileStats ? tileStats.totalTiles : isTileStatsLoading ? '...' : '0'}
                </p>
                <span className="text-xxs text-slate-500">Persistées en stockage</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Volume de stockage
                </span>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {tileStats
                    ? `${(tileStats.totalSizeBytes / 1024).toFixed(1)} Ko`
                    : isTileStatsLoading
                      ? '...'
                      : '0 Ko'}
                </p>
                <span className="text-xxs text-slate-500">Espace disque utilisé</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Cycle de rétention
                </span>
                <p className="text-2xl font-bold text-emerald-700 mt-1">1 an</p>
                <span className="text-xxs text-slate-500">Renouvellement automatique</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Dernier ajout
                </span>
                <p className="text-sm font-semibold text-slate-800 mt-2 truncate">
                  {tileStats?.newestCachedAt
                    ? new Date(tileStats.newestCachedAt).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Aucune tuile en cache'}
                </p>
                <span className="text-xxs text-slate-500">Horodatage de la plus récente</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="text-xs text-slate-600 space-y-1">
                <p className="flex items-center gap-1.5 font-medium text-slate-800">
                  <Database className="w-3.5 h-3.5 text-slate-500" />
                  <span>Purge manuelle d&apos;urgence du cache cartographique</span>
                </p>
                <p className="text-xxs text-slate-500">
                  Cette action supprime immédiatement l&apos;ensemble des tuiles du stockage et de
                  la base de données. Les tuiles seront re-téléchargées à la demande lors des
                  prochaines consultations des cartes de salles.
                </p>
              </div>

              <div>
                {!showPurgeConfirm ? (
                  <Button
                    id="btn-open-purge-modal"
                    variant="outline"
                    size="sm"
                    className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:border-rose-300"
                    onClick={() => setShowPurgeConfirm(true)}
                    leftIcon={<Trash2 className="w-3.5 h-3.5 text-rose-500" />}
                  >
                    Purger le cache des tuiles
                  </Button>
                ) : (
                  <div className="flex items-center gap-2 bg-rose-50 p-2 rounded-lg border border-rose-200">
                    <span className="text-xs text-rose-800 font-medium">
                      Confirmer la suppression ?
                    </span>
                    <Button
                      id="btn-confirm-purge-tiles"
                      variant="primary"
                      size="sm"
                      className="bg-rose-600 hover:bg-rose-700 text-white"
                      disabled={isPurgingTiles}
                      onClick={handlePurgeTileCache}
                      leftIcon={
                        isPurgingTiles ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : undefined
                      }
                    >
                      {isPurgingTiles ? 'Purge en cours...' : 'Oui, purger'}
                    </Button>
                    <Button
                      id="btn-cancel-purge-tiles"
                      variant="ghost"
                      size="sm"
                      disabled={isPurgingTiles}
                      onClick={() => setShowPurgeConfirm(false)}
                    >
                      Annuler
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* RGPD Retention & Anonymization Card */}
        <Card id="card-rgpd-anonymisation">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="w-5 h-5 text-indigo-600" />
                  <span>Politique de Rétention &amp; Anonymisation RGPD</span>
                </CardTitle>
                <CardDescription>
                  Application du principe de limitation de conservation et du droit à
                  l&apos;effacement (Articles 5.1.e et 17 du RGPD). Purge irréversible des données
                  nominatives des usagers inactifs tout en préservant l&apos;intégrité comptable et
                  statistique des réservations.
                </CardDescription>
              </div>
              <Button
                id="btn-refresh-rgpd-stats"
                variant="outline"
                size="sm"
                onClick={fetchRgpdStats}
                disabled={isRgpdStatsLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isRgpdStatsLoading ? 'animate-spin' : ''}`}
                  />
                }
              >
                Actualiser
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Durée de conservation
                </span>
                <p className="text-2xl font-bold text-indigo-700 mt-1">
                  {rgpdStats
                    ? `${rgpdStats.dureeConservationAnnees} ans`
                    : isRgpdStatsLoading
                      ? '...'
                      : '5 ans'}
                </p>
                <span className="text-xxs text-slate-500">Délai d&apos;inactivité paramétré</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Comptes usagers actifs
                </span>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {rgpdStats ? rgpdStats.comptesActifs : isRgpdStatsLoading ? '...' : '0'}
                </p>
                <span className="text-xxs text-slate-500">Statut ACTIF en base</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Comptes éligibles à la purge
                </span>
                <p
                  className={`text-2xl font-bold mt-1 ${rgpdStats && rgpdStats.comptesEligibles > 0 ? 'text-amber-600' : 'text-slate-900'}`}
                >
                  {rgpdStats ? rgpdStats.comptesEligibles : isRgpdStatsLoading ? '...' : '0'}
                </p>
                <span className="text-xxs text-slate-500">Inactifs au-delà du seuil</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xxs font-semibold uppercase text-slate-500 tracking-wider">
                  Comptes déjà anonymisés
                </span>
                <p className="text-2xl font-bold text-emerald-700 mt-1">
                  {rgpdStats ? rgpdStats.comptesAnonymises : isRgpdStatsLoading ? '...' : '0'}
                </p>
                <span className="text-xxs text-slate-500">Statut ANONYMISE</span>
              </div>
            </div>

            {/* Configuration Form */}
            <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-100 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-indigo-950 flex items-center gap-1.5">
                  <Settings className="w-4 h-4 text-indigo-600" />
                  <span>Délai d&apos;inactivité pour éligibilité à l&apos;anonymisation</span>
                </p>
                <p className="text-xxs text-indigo-700/90 max-w-2xl">
                  <strong>Décision politique de la collectivité :</strong> La valeur par défaut (5
                  ans) est une référence indicative. Cette durée relève d&apos;une décision expresse
                  de la collectivité et de son Délégué à la Protection des Données (DPO), à valider
                  avant toute mise en production.
                </p>
              </div>

              <form onSubmit={handleSaveRgpdConfig} className="flex items-center gap-2 shrink-0">
                <div className="w-24">
                  <Input
                    id="input-rgpd-duree-annees"
                    type="number"
                    min="1"
                    max="20"
                    value={retentionYearsInput}
                    onChange={e => setRetentionYearsInput(e.target.value)}
                    required
                    aria-label="Durée de conservation en années"
                  />
                </div>
                <span className="text-xs font-medium text-slate-600">an(s)</span>
                <Button
                  id="btn-save-rgpd-config"
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={isSavingRgpdConfig}
                  leftIcon={
                    isSavingRgpdConfig ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )
                  }
                >
                  {isSavingRgpdConfig ? 'Enregistrement...' : 'Enregistrer'}
                </Button>
              </form>
            </div>

            {/* Manual Trigger Section */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="text-xs text-slate-600 space-y-1">
                <p className="flex items-center gap-1.5 font-medium text-slate-800">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span>Déclenchement manuel forcé de la purge RGPD</span>
                </p>
                <p className="text-xxs text-slate-500">
                  Exécute immédiatement l&apos;anonymisation des comptes inactifs éligibles sans
                  attendre la tâche planifiée périodique. Chaque anonymisation est tracée au journal
                  d&apos;audit sans stocker de données personnelles.
                  {rgpdStats?.derniereExecution && (
                    <span className="block text-slate-400 mt-0.5">
                      Dernière exécution :{' '}
                      {new Date(rgpdStats.derniereExecution).toLocaleString('fr-FR')}
                    </span>
                  )}
                </p>
              </div>

              <div>
                {!showAnonymizeConfirm ? (
                  <Button
                    id="btn-open-anonymize-modal"
                    variant="outline"
                    size="sm"
                    className="text-amber-700 border-amber-300 hover:bg-amber-50 hover:border-amber-400"
                    onClick={() => setShowAnonymizeConfirm(true)}
                    disabled={
                      isAnonymizing || (rgpdStats !== null && rgpdStats.comptesEligibles === 0)
                    }
                    leftIcon={<UserX className="w-3.5 h-3.5 text-amber-600" />}
                  >
                    Déclencher l&apos;anonymisation maintenant
                  </Button>
                ) : (
                  <div className="flex items-center gap-2 bg-amber-50 p-2 rounded-lg border border-amber-200">
                    <span className="text-xs text-amber-900 font-medium">
                      Confirmer l&apos;anonymisation irréversible ?
                    </span>
                    <Button
                      id="btn-confirm-anonymize"
                      variant="primary"
                      size="sm"
                      className="bg-amber-600 hover:bg-amber-700 text-white"
                      disabled={isAnonymizing}
                      onClick={handleRunAnonymisation}
                      leftIcon={
                        isAnonymizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : undefined
                      }
                    >
                      {isAnonymizing ? 'Traitement en cours...' : 'Oui, exécuter la purge'}
                    </Button>
                    <Button
                      id="btn-cancel-anonymize"
                      variant="ghost"
                      size="sm"
                      disabled={isAnonymizing}
                      onClick={() => setShowAnonymizeConfirm(false)}
                    >
                      Annuler
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* User Accounts & Session Revocation Management Card */}
        <Card id="card-users-session-management">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-600" />
                  <span>Comptes Utilisateurs &amp; Sécurité des Sessions</span>
                </CardTitle>
                <CardDescription>
                  Surveillance des comptes enregistrés et action de déconnexion administrative
                  d&apos;urgence (invalidation immédiate de toutes les sessions actives).
                </CardDescription>
              </div>
              <Button
                id="btn-refresh-users-list"
                variant="outline"
                size="sm"
                onClick={fetchUsers}
                disabled={isUsersLoading}
                leftIcon={
                  <RefreshCw className={`w-3.5 h-3.5 ${isUsersLoading ? 'animate-spin' : ''}`} />
                }
              >
                Actualiser
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {isUsersLoading ? (
              <div className="p-8 flex items-center justify-center gap-2 text-slate-500 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-primary)]" />
                <span>Chargement des utilisateurs...</span>
              </div>
            ) : usersList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucun compte utilisateur trouvé.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table caption="Comptes utilisateurs et actions de révocation de session">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Utilisateur</TableHead>
                      <TableHead>Rôle</TableHead>
                      <TableHead>Statut</TableHead>
                      <TableHead>Dernière connexion</TableHead>
                      <TableHead className="text-right">Action sécurité</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {usersList.map(u => {
                      const isRevokingThis = revokingUserId === u.id;
                      const displayName =
                        u.prenom || u.nom ? `${u.prenom} ${u.nom}`.trim() : 'Usager';

                      const roleBadgeColors: Record<string, string> = {
                        ADMINISTRATEUR: 'bg-purple-100 text-purple-800 border-purple-200',
                        GESTIONNAIRE: 'bg-blue-100 text-blue-800 border-blue-200',
                        CITOYEN: 'bg-slate-100 text-slate-700 border-slate-200',
                      };

                      const statusBadgeColors: Record<string, string> = {
                        ACTIF: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                        INACTIF: 'bg-slate-100 text-slate-600 border-slate-200',
                        SUSPENDU: 'bg-rose-100 text-rose-800 border-rose-200',
                        ANONYMISE: 'bg-amber-100 text-amber-800 border-amber-200',
                      };

                      return (
                        <TableRow key={u.id}>
                          <TableCell>
                            <div className="space-y-0.5">
                              <p className="text-xs font-semibold text-slate-900">{displayName}</p>
                              <p className="text-xxs font-mono text-slate-500">{u.email}</p>
                              {u.organisationNom && (
                                <p className="text-xxs text-slate-400">Org : {u.organisationNom}</p>
                              )}
                            </div>
                          </TableCell>

                          <TableCell>
                            <span
                              className={`text-xxs px-2 py-0.5 rounded-full font-bold border ${
                                roleBadgeColors[u.roleId] ||
                                'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {u.roleId}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span
                              className={`text-xxs px-2 py-0.5 rounded-full font-medium border ${
                                statusBadgeColors[u.statut] ||
                                'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {u.statut}
                            </span>
                          </TableCell>

                          <TableCell className="text-xs text-slate-600">
                            {u.lastLoginAt
                              ? new Date(u.lastLoginAt).toLocaleDateString('fr-FR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Jamais connecté'}
                          </TableCell>

                          <TableCell className="text-right">
                            <Button
                              id={`btn-revoke-sessions-${u.id}`}
                              variant="outline"
                              size="sm"
                              className="text-rose-700 border-rose-200 hover:bg-rose-50 hover:border-rose-300 text-xxs font-semibold"
                              disabled={isRevokingThis || u.statut === 'ANONYMISE'}
                              onClick={() => setSelectedUserToRevoke(u)}
                              aria-label={`Déconnexion forcée des sessions de ${displayName}`}
                              leftIcon={
                                isRevokingThis ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-rose-600" />
                                ) : (
                                  <LogOut className="w-3 h-3 text-rose-600" />
                                )
                              }
                            >
                              {isRevokingThis ? 'Révocation...' : 'Déconnexion forcée'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Audit Trail & Logs */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-slate-600" />
              <span>Journal d&apos;Audit &amp; Sécurité Système</span>
            </CardTitle>
            <CardDescription>
              Traçabilité des opérations de gestion et de paramétrage de la plateforme.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table caption="Journal des opérations administratives">
              <TableHeader>
                <TableRow>
                  <TableHead>Horodatage</TableHead>
                  <TableHead>Opérateur</TableHead>
                  <TableHead>Action effectuée</TableHead>
                  <TableHead>Adresse IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLogs.map((log, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs font-mono text-slate-600">{log.date}</TableCell>
                    <TableCell className="text-xs font-semibold text-slate-800">
                      {log.actor}
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">{log.action}</TableCell>
                    <TableCell className="text-xs font-mono text-slate-400">{log.ip}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Boîte de dialogue de confirmation pour la déconnexion forcée d'un usager */}
      <ConfirmDialog
        isOpen={selectedUserToRevoke !== null}
        onClose={() => setSelectedUserToRevoke(null)}
        onConfirm={handleConfirmForceLogout}
        title="Confirmer la déconnexion administrative forcée"
        message={
          selectedUserToRevoke
            ? `Êtes-vous sûr de vouloir forcer la déconnexion de l’usager « ${selectedUserToRevoke.email} » ? Cette action invalidera immédiatement l'ensemble de ses sessions et jetons actifs sur tous ses appareils.`
            : ''
        }
        confirmLabel="Oui, forcer la déconnexion"
        cancelLabel="Annuler"
        variant="danger"
        isLoading={revokingUserId !== null}
      />
    </AdminLayout>
  );
}
