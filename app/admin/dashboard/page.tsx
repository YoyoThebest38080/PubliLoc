'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import {
  BarChart3,
  Calendar,
  Clock,
  TrendingUp,
  TrendingDown,
  Building2,
  Receipt,
  Users,
  Award,
  RefreshCw,
  Loader2,
  ShieldAlert,
  ArrowRight,
  ChevronRight,
  Layers,
  Sparkles,
  Info,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { DropdownMenu } from '@/src/ui/components/DropdownMenu';
import {
  generateOccupationCsv,
  generateRevenusCsv,
  generateTopRoomsCsv,
  generateCombinedDashboardCsv,
  triggerCsvDownload,
  buildExportFileName,
} from '@/src/frontend/utils/dashboard-csv-export';
import {
  RoomsOccupationResponse,
  TopReservedRoomsResponse,
  TopReservedRoomItem,
} from '@/src/backend/modules/rooms/rooms.types';
import { ReservationsRevenusResponse } from '@/src/backend/modules/reservations/reservations.types';

type PeriodMode = 'mois' | 'trimestre' | 'annee' | 'personnalise';

export default function AdminDashboardPage() {
  const toast = useToast();

  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  // Période sélectionnée
  const [periodMode, setPeriodMode] = useState<PeriodMode>('mois');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Données statistiques
  const [occupationData, setOccupationData] = useState<RoomsOccupationResponse | null>(null);
  const [revenusData, setRevenusData] = useState<ReservationsRevenusResponse | null>(null);
  const [topRoomsData, setTopRoomsData] = useState<TopReservedRoomsResponse | null>(null);

  const [isLoadingStats, setIsLoadingStats] = useState<boolean>(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Calcule les dates de début et fin selon le mode de période
  const periodRange = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth(); // 0-11

    if (periodMode === 'mois') {
      const start = new Date(year, month, 1, 0, 0, 0, 0);
      const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
      return {
        label: `Mois en cours (${now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })})`,
        dateDebut: start.toISOString(),
        dateFin: end.toISOString(),
        readablePeriod: `Du ${start.toLocaleDateString('fr-FR')} au ${end.toLocaleDateString('fr-FR')}`,
      };
    }

    if (periodMode === 'trimestre') {
      const quarterIndex = Math.floor(month / 3); // 0, 1, 2, 3
      const start = new Date(year, quarterIndex * 3, 1, 0, 0, 0, 0);
      const end = new Date(year, (quarterIndex + 1) * 3, 0, 23, 59, 59, 999);
      return {
        label: `T${quarterIndex + 1} ${year} (Trimestre en cours)`,
        dateDebut: start.toISOString(),
        dateFin: end.toISOString(),
        readablePeriod: `Du ${start.toLocaleDateString('fr-FR')} au ${end.toLocaleDateString('fr-FR')}`,
      };
    }

    if (periodMode === 'annee') {
      const start = new Date(year, 0, 1, 0, 0, 0, 0);
      const end = new Date(year, 11, 31, 23, 59, 59, 999);
      return {
        label: `Année civile ${year}`,
        dateDebut: start.toISOString(),
        dateFin: end.toISOString(),
        readablePeriod: `Du 01/01/${year} au 31/12/${year}`,
      };
    }

    // Personnalisé
    if (customStartDate && customEndDate) {
      const s = new Date(customStartDate);
      const e = new Date(customEndDate);
      e.setHours(23, 59, 59, 999);
      return {
        label: 'Période personnalisée',
        dateDebut: s.toISOString(),
        dateFin: e.toISOString(),
        readablePeriod: `Du ${s.toLocaleDateString('fr-FR')} au ${e.toLocaleDateString('fr-FR')}`,
      };
    }

    // Défaut
    const start = new Date(year, month, 1, 0, 0, 0, 0);
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
    return {
      label: `Mois en cours (${now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })})`,
      dateDebut: start.toISOString(),
      dateFin: end.toISOString(),
      readablePeriod: `Du ${start.toLocaleDateString('fr-FR')} au ${end.toLocaleDateString('fr-FR')}`,
    };
  }, [periodMode, customStartDate, customEndDate]);

  // Chargement de l'ensemble des données de synthèse
  const fetchDashboardStats = useCallback(async () => {
    setIsLoadingStats(true);
    setStatsError(null);

    const queryParams = `?dateDebut=${encodeURIComponent(periodRange.dateDebut)}&dateFin=${encodeURIComponent(periodRange.dateFin)}`;

    try {
      const [occRes, revRes, topRes] = await Promise.all([
        apiClient.get<RoomsOccupationResponse>(`/api/rooms/occupation${queryParams}`),
        apiClient.get<ReservationsRevenusResponse>(`/api/reservations/revenus${queryParams}`),
        apiClient.get<TopReservedRoomsResponse>(`/api/rooms/top-reserved${queryParams}&limit=5`),
      ]);

      if (occRes.success && occRes.data) {
        setOccupationData(occRes.data);
      }
      if (revRes.success && revRes.data) {
        setRevenusData(revRes.data);
      }
      if (topRes.success && topRes.data) {
        setTopRoomsData(topRes.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement des statistiques';
      setStatsError(msg);
      toast.error('Erreur de chargement', msg);
    } finally {
      setIsLoadingStats(false);
    }
  }, [periodRange.dateDebut, periodRange.dateFin, toast]);

  // Contrôle d'accès RBAC au chargement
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
            fetchDashboardStats();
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
  }, [fetchDashboardStats]);

  // Formatage devises
  const formatCentimes = (centimes: number) => {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 2,
    }).format(centimes / 100);
  };

  // Handlers d'export CSV (Étape 15, complément)
  const handleExportOccupation = useCallback(() => {
    if (!occupationData) {
      toast.error(
        'Données indisponibles',
        "Veuillez attendre la fin du chargement des taux d'occupation.",
      );
      return;
    }
    try {
      const csv = generateOccupationCsv(occupationData, { periodLabel: periodRange.label });
      const filename = buildExportFileName('occupation', periodRange.label);
      triggerCsvDownload(csv, filename);
      toast.success('Export CSV généré', `Fichier "${filename}" téléchargé avec succès.`);
    } catch {
      toast.error("Erreur d'export", "Impossible de générer le fichier CSV d'occupation.");
    }
  }, [occupationData, periodRange.label, toast]);

  const handleExportRevenus = useCallback(() => {
    if (!revenusData) {
      toast.error(
        'Données indisponibles',
        'Veuillez attendre la fin du chargement des recettes financières.',
      );
      return;
    }
    try {
      const csv = generateRevenusCsv(revenusData, { periodLabel: periodRange.label });
      const filename = buildExportFileName('recettes', periodRange.label);
      triggerCsvDownload(csv, filename);
      toast.success('Export CSV généré', `Fichier "${filename}" téléchargé avec succès.`);
    } catch {
      toast.error("Erreur d'export", 'Impossible de générer le fichier CSV des recettes.');
    }
  }, [revenusData, periodRange.label, toast]);

  const handleExportTopRooms = useCallback(() => {
    if (!topRoomsData) {
      toast.error('Données indisponibles', 'Veuillez attendre la fin du chargement du classement.');
      return;
    }
    try {
      const csv = generateTopRoomsCsv(topRoomsData, { periodLabel: periodRange.label });
      const filename = buildExportFileName('top-salles', periodRange.label);
      triggerCsvDownload(csv, filename);
      toast.success('Export CSV généré', `Fichier "${filename}" téléchargé avec succès.`);
    } catch {
      toast.error("Erreur d'export", 'Impossible de générer le fichier CSV du palmarès.');
    }
  }, [topRoomsData, periodRange.label, toast]);

  const handleExportCombined = useCallback(() => {
    if (!occupationData || !revenusData || !topRoomsData) {
      toast.error(
        'Données incomplètes',
        "L'ensemble des indicateurs doivent être chargés pour générer la synthèse consolidée.",
      );
      return;
    }
    try {
      const csv = generateCombinedDashboardCsv(occupationData, revenusData, topRoomsData, {
        periodLabel: periodRange.label,
      });
      const filename = buildExportFileName('synthese-consolidee', periodRange.label);
      triggerCsvDownload(csv, filename);
      toast.success(
        'Synthèse consolidée générée',
        `Rapport consolidé "${filename}" téléchargé avec succès.`,
      );
    } catch {
      toast.error("Erreur d'export", 'Impossible de générer la synthèse consolidée en CSV.');
    }
  }, [occupationData, revenusData, topRoomsData, periodRange.label, toast]);

  // 1. Écran de chargement d'authentification
  if (isAuthLoading) {
    return (
      <AdminLayout title="Tableau de bord exécutif">
        <div className="p-16 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-xs text-slate-500 font-medium">
            Vérification des droits administrateur...
          </p>
        </div>
      </AdminLayout>
    );
  }

  // 2. Écran d'accès refusé (réservé exclusivement à ADMINISTRATEUR)
  if (userRole !== 'ADMINISTRATEUR') {
    return (
      <AdminLayout title="Accès Restreint">
        <div className="max-w-xl mx-auto my-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Accès réservé aux administrateurs
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Ce tableau de bord de synthèse consolidé est strictement réservé au rôle{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span> pour le pilotage
            exécutif de la collectivité.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/gestionnaire">
              <Button variant="outline" size="sm">
                Accéder à l&apos;espace gestionnaire
              </Button>
            </Link>
            <Link href="/connexion">
              <Button variant="primary" size="sm">
                Se connecter avec un compte administrateur
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  // Calculs synthétiques pour les cartes KPI
  const top1Room =
    topRoomsData?.topSalles && topRoomsData.topSalles.length > 0 ? topRoomsData.topSalles[0] : null;
  const maxReservationsCount = top1Room ? Math.max(1, top1Room.reservationsCount) : 1;

  const totalHeuresOccupees =
    occupationData?.salles.reduce((acc, s) => acc + s.heuresOccupees, 0) ?? 0;
  const totalHeuresDisponibles =
    occupationData?.salles.reduce((acc, s) => acc + s.heuresDisponibles, 0) ?? 0;

  return (
    <AdminLayout
      title="Tableau de bord de synthèse"
      subtitle="Pilotage exécutif communal : taux d'occupation, recettes financières et palmarès des réservations"
      breadcrumbs={[
        { label: 'Accueil', href: '/' },
        { label: 'Administration', href: '/admin' },
        { label: 'Tableau de bord exécutif' },
      ]}
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDashboardStats}
            disabled={isLoadingStats}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStats ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </Button>

          {/* Menu d'export CSV global & sectoriel (Point 3) */}
          <DropdownMenu
            align="right"
            trigger={
              <Button
                id="btn-export-csv-dropdown"
                variant="outline"
                size="sm"
                disabled={isLoadingStats || (!occupationData && !revenusData && !topRoomsData)}
                className="flex items-center gap-1.5 border-slate-300 text-slate-700 hover:text-slate-900 shadow-2xs cursor-pointer"
                title="Exporter les données du tableau de bord au format CSV"
              >
                <Download className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                <span>Exporter (CSV)</span>
              </Button>
            }
            items={[
              {
                id: 'export-combined',
                label: 'Synthèse consolidée (Complet)',
                icon: <FileSpreadsheet className="w-4 h-4 text-indigo-600" />,
                onClick: handleExportCombined,
              },
              {
                id: 'export-occupation',
                label: "Taux d'occupation des salles",
                icon: <BarChart3 className="w-4 h-4 text-blue-600" />,
                onClick: handleExportOccupation,
              },
              {
                id: 'export-revenus',
                label: 'Recettes financières des réservations',
                icon: <Receipt className="w-4 h-4 text-emerald-600" />,
                onClick: handleExportRevenus,
              },
              {
                id: 'export-top',
                label: 'Palmarès des réservations (Top)',
                icon: <Award className="w-4 h-4 text-amber-500" />,
                onClick: handleExportTopRooms,
              },
            ]}
          />

          <Link href="/admin">
            <Button variant="ghost" size="sm" className="text-slate-600 hover:text-slate-900">
              Configuration
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Barre de filtrage par période */}
        <Card className="border border-slate-200 bg-white shadow-2xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--theme-primary)]" />
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Période d&apos;analyse :
                  </span>
                  <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                    {periodRange.readablePeriod}
                  </span>
                </div>
                <p className="text-xxs text-slate-500 mt-0.5">
                  Les indicateurs d&apos;occupation, de chiffre d&apos;affaires et de fréquence sont
                  recalculés en temps réel.
                </p>
              </div>

              {/* Boutons de sélection rapide de la période */}
              <div
                role="group"
                aria-label="Sélection de la période d'analyse"
                className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl"
              >
                <button
                  type="button"
                  onClick={() => setPeriodMode('mois')}
                  aria-pressed={periodMode === 'mois'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    periodMode === 'mois'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mois courant
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('trimestre')}
                  aria-pressed={periodMode === 'trimestre'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    periodMode === 'trimestre'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Trimestre
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('annee')}
                  aria-pressed={periodMode === 'annee'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    periodMode === 'annee'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Année civile
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('personnalise')}
                  aria-pressed={periodMode === 'personnalise'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    periodMode === 'personnalise'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Personnalisé
                </button>
              </div>
            </div>

            {/* Sélecteur de date personnalisé si actif */}
            {periodMode === 'personnalise' && (
              <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="custom-start-date" className="text-xs text-slate-600 font-medium">
                    Du :
                  </label>
                  <input
                    id="custom-start-date"
                    type="date"
                    value={customStartDate}
                    onChange={e => setCustomStartDate(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="custom-end-date" className="text-xs text-slate-600 font-medium">
                    Au :
                  </label>
                  <input
                    id="custom-end-date"
                    type="date"
                    value={customEndDate}
                    onChange={e => setCustomEndDate(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                  />
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={fetchDashboardStats}
                  disabled={!customStartDate || !customEndDate}
                >
                  Appliquer
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bannière d'état en cas d'erreur */}
        {statsError && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
            <span>{statsError}</span>
            <Button size="sm" variant="outline" onClick={fetchDashboardStats}>
              Réessayer
            </Button>
          </div>
        )}

        {/* 4 Indicateurs Clés (KPI Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* KPI 1 : Taux d'occupation moyen */}
          <Card className="border border-slate-200 bg-white shadow-2xs hover:border-slate-300 transition-colors">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">
                  Taux d&apos;occupation moyen
                </span>
                <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Clock className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tracking-tight">
                  {occupationData ? `${occupationData.tauxOccupationMoyen}%` : '--'}
                </span>
                <span className="text-xxs text-slate-500">
                  {occupationData ? `sur ${occupationData.sallesCount} salles` : ''}
                </span>
              </div>
              <p className="text-xxs text-slate-500 pt-1 border-t border-slate-100 flex items-center justify-between">
                <span>Heures occupées :</span>
                <strong className="text-slate-700">
                  {totalHeuresOccupees}h / {totalHeuresDisponibles}h
                </strong>
              </p>
            </CardContent>
          </Card>

          {/* KPI 2 : Total des recettes encaissées */}
          <Card className="border border-slate-200 bg-white shadow-2xs hover:border-slate-300 transition-colors">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">
                  Recettes totales TTC
                </span>
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <Receipt className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tracking-tight">
                  {revenusData ? formatCentimes(revenusData.totalEncaisseTtcCentimes) : '--'}
                </span>
              </div>
              <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-xxs">
                <span className="text-slate-500">Tendance période préc. :</span>
                {revenusData && revenusData.tendancePourcentage !== null ? (
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      revenusData.tendancePourcentage >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {revenusData.tendancePourcentage >= 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {revenusData.tendancePourcentage >= 0 ? '+' : ''}
                    {revenusData.tendancePourcentage}%
                  </span>
                ) : (
                  <span className="text-slate-400">Stable</span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* KPI 3 : Réservations payées */}
          <Card className="border border-slate-200 bg-white shadow-2xs hover:border-slate-300 transition-colors">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">
                  Réservations réglées
                </span>
                <span className="p-2 rounded-xl bg-purple-50 text-purple-600">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tracking-tight">
                  {revenusData ? revenusData.reservationsPayeesCount : '--'}
                </span>
                <span className="text-xxs text-slate-500">dossiers confirmés</span>
              </div>
              <p className="text-xxs text-slate-500 pt-1 border-t border-slate-100 flex items-center justify-between">
                <span>Statut :</span>
                <span className="text-slate-700 font-medium">Acomptes &amp; Soldes réglés</span>
              </p>
            </CardContent>
          </Card>

          {/* KPI 4 : Salle la plus demandée */}
          <Card className="border border-slate-200 bg-white shadow-2xs hover:border-slate-300 transition-colors">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">
                  Salle la plus sollicitée
                </span>
                <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <Award className="w-4 h-4" />
                </span>
              </div>
              <div className="min-w-0">
                <p
                  className="text-sm font-bold text-slate-900 truncate"
                  title={top1Room?.roomNom || 'Aucune'}
                >
                  {top1Room ? top1Room.roomNom : 'Aucune réservation'}
                </p>
                <span className="text-xxs text-slate-400 font-mono">
                  {top1Room ? top1Room.roomCode : '--'}
                </span>
              </div>
              <p className="text-xxs text-slate-500 pt-1 border-t border-slate-100 flex items-center justify-between">
                <span>Volume de réservations :</span>
                <strong className="text-amber-700 font-extrabold">
                  {top1Room ? `${top1Room.reservationsCount} résa.` : '0 résa.'}
                </strong>
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Section 1 : Top 5 des salles les plus réservées (Point 3) */}
        <Card className="border border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                Palmarès : Top 5 des salles les plus réservées
              </CardTitle>
              <CardDescription className="text-xxs text-slate-500">
                Classement calculé sur la base des réservations confirmées durant la période
                sélectionnée
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xxs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full shrink-0">
                Top 5 Communal
              </span>
              <Button
                id="btn-export-top-csv"
                variant="outline"
                size="sm"
                onClick={handleExportTopRooms}
                disabled={!topRoomsData || isLoadingStats}
                className="h-7 text-xxs px-2 text-slate-600 hover:text-slate-900 flex items-center gap-1 border-slate-200 cursor-pointer"
                title="Exporter le classement en CSV"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">Export CSV</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            {isLoadingStats ? (
              <div className="p-8 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--theme-primary)] mr-2" />
                <span className="text-xs text-slate-500">Chargement du classement...</span>
              </div>
            ) : !topRoomsData || topRoomsData.topSalles.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                Aucune salle disponible ou réservée sur cette période.
              </div>
            ) : (
              <div className="space-y-4">
                {topRoomsData.topSalles.map((salle: TopReservedRoomItem, index: number) => {
                  const rank = index + 1;
                  const ratio =
                    maxReservationsCount > 0
                      ? (salle.reservationsCount / maxReservationsCount) * 100
                      : 0;

                  // Badges de distinction podium
                  const medalBadge =
                    rank === 1
                      ? 'bg-amber-100 text-amber-800 border-amber-300 font-extrabold ring-2 ring-amber-300/40'
                      : rank === 2
                        ? 'bg-slate-200 text-slate-800 border-slate-300 font-bold'
                        : rank === 3
                          ? 'bg-orange-100 text-orange-800 border-orange-300 font-bold'
                          : 'bg-slate-100 text-slate-600 border-slate-200 font-medium';

                  return (
                    <div
                      key={salle.roomId}
                      className="p-3.5 sm:p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs border shrink-0 ${medalBadge}`}
                          >
                            #{rank}
                          </span>
                          <div className="min-w-0">
                            <h4
                              className="text-xs font-bold text-slate-900 truncate"
                              title={salle.roomNom}
                            >
                              {salle.roomNom}
                            </h4>
                            <div className="flex items-center gap-2 text-xxs text-slate-400">
                              <span className="font-mono">{salle.roomCode}</span>
                              <span>•</span>
                              <span>{salle.surfaceM2} m²</span>
                              <span>•</span>
                              <span>
                                {salle.capaciteAssise} assis / {salle.capaciteDebout} debout
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-slate-200/60">
                          <div className="text-left sm:text-right">
                            <span className="text-xs font-extrabold text-slate-900">
                              {salle.reservationsCount} réservation
                              {salle.reservationsCount > 1 ? 's' : ''}
                            </span>
                            <div className="text-xxs text-slate-500">
                              {salle.creneauxCount} créneau{salle.creneauxCount > 1 ? 'x' : ''}{' '}
                              d&apos;occupation
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Barre relative de popularité */}
                      <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            rank === 1
                              ? 'bg-amber-500'
                              : rank === 2
                                ? 'bg-blue-500'
                                : rank === 3
                                  ? 'bg-indigo-500'
                                  : 'bg-slate-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(ratio, 4))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 2 : Graphiques Comparatifs (Occupation & Recettes) (Point 2) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Graphique 1 : Taux d'occupation par salle (Histogramme interactif) */}
          <Card className="border border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  Taux d&apos;occupation par salle
                </CardTitle>
                <CardDescription className="text-xxs text-slate-500">
                  Ratio des heures effectivement occupées vs heures totales de la période
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {occupationData && (
                  <span className="text-xxs font-extrabold px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 shrink-0">
                    Moy. : {occupationData.tauxOccupationMoyen}%
                  </span>
                )}
                <Button
                  id="btn-export-occupation-csv"
                  variant="outline"
                  size="sm"
                  onClick={handleExportOccupation}
                  disabled={!occupationData || isLoadingStats}
                  className="h-7 text-xxs px-2 text-slate-600 hover:text-slate-900 flex items-center gap-1 border-slate-200 cursor-pointer"
                  title="Exporter l'occupation en CSV"
                >
                  <Download className="w-3 h-3" />
                  <span className="hidden sm:inline">Export CSV</span>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              {isLoadingStats ? (
                <div className="p-8 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--theme-primary)] mr-2" />
                  <span className="text-xs text-slate-500">
                    Calcul des taux d&apos;occupation...
                  </span>
                </div>
              ) : !occupationData || occupationData.salles.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Aucune donnée d&apos;occupation disponible pour cette période.
                </div>
              ) : (
                <div className="space-y-4">
                  {occupationData.salles.map(salle => {
                    const rateColor =
                      salle.tauxOccupation >= 70
                        ? 'bg-rose-500'
                        : salle.tauxOccupation >= 30
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';

                    const badgeColor =
                      salle.tauxOccupation >= 70
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : salle.tauxOccupation >= 30
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                    return (
                      <div key={salle.roomId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="font-semibold text-slate-900 truncate"
                              title={salle.roomNom}
                            >
                              {salle.roomNom}
                            </span>
                            <span className="text-xxs text-slate-400 font-mono shrink-0">
                              {salle.roomCode}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xxs text-slate-500">
                              {salle.heuresOccupees}h / {salle.heuresDisponibles}h
                            </span>
                            <span
                              className={`text-xxs font-extrabold px-2 py-0.5 rounded-full border ${badgeColor}`}
                            >
                              {salle.tauxOccupation}%
                            </span>
                          </div>
                        </div>

                        {/* Barre graphique SVG / CSS */}
                        <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden relative">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${rateColor}`}
                            style={{
                              width: `${Math.min(100, Math.max(salle.tauxOccupation, 2))}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* Légende du graphique d'occupation */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xxs text-slate-500 gap-2">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Libre &lt; 30%
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Fréquentée 30-70%
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        Forte demande &gt; 70%
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Graphique 2 : Répartition et Évolution des Recettes par Salle */}
          <Card className="border border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-600" />
                  Ventilation des recettes par salle
                </CardTitle>
                <CardDescription className="text-xxs text-slate-500">
                  Répartition du chiffre d&apos;affaires communal généré par équipement
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {revenusData && (
                  <span className="text-xxs font-extrabold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                    Total : {formatCentimes(revenusData.totalEncaisseTtcCentimes)}
                  </span>
                )}
                <Button
                  id="btn-export-revenus-csv"
                  variant="outline"
                  size="sm"
                  onClick={handleExportRevenus}
                  disabled={!revenusData || isLoadingStats}
                  className="h-7 text-xxs px-2 text-slate-600 hover:text-slate-900 flex items-center gap-1 border-slate-200 cursor-pointer"
                  title="Exporter les recettes en CSV"
                >
                  <Download className="w-3 h-3" />
                  <span className="hidden sm:inline">Export CSV</span>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              {isLoadingStats ? (
                <div className="p-8 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--theme-primary)] mr-2" />
                  <span className="text-xs text-slate-500">Calcul des revenus financiers...</span>
                </div>
              ) : !revenusData || revenusData.repartitionParSalle.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Aucun encaissement enregistré sur la période d&apos;analyse.
                </div>
              ) : (
                <div className="space-y-4">
                  {revenusData.repartitionParSalle.map(salle => {
                    return (
                      <div key={salle.roomId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="font-semibold text-slate-900 truncate"
                              title={salle.roomNom}
                            >
                              {salle.roomNom}
                            </span>
                            <span className="text-xxs text-slate-400 font-mono shrink-0">
                              {salle.roomCode}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-emerald-700">
                              {formatCentimes(salle.montantTotalTtcCentimes)}
                            </span>
                            <span className="text-xxs text-slate-400 font-medium">
                              ({salle.partPourcentage}%)
                            </span>
                          </div>
                        </div>

                        {/* Barre de répartition */}
                        <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                            style={{
                              width: `${Math.min(100, Math.max(salle.partPourcentage, 2))}%`,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-xxs text-slate-400">
                          <span>
                            {salle.reservationsPayeesCount} dossier
                            {salle.reservationsPayeesCount > 1 ? 's' : ''} payé
                            {salle.reservationsPayeesCount > 1 ? 's' : ''}
                          </span>
                          <span>Part dans les recettes globales</span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Comparatif avec la période passée */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xxs text-slate-500">
                    <span>Recettes période précédente :</span>
                    <strong className="text-slate-700">
                      {formatCentimes(revenusData.totalEncaissePrecedentTtcCentimes)}
                    </strong>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Section 3 : Synthèse Tabulaire Détaillée */}
        <Card className="border border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-700" />
              Récapitulatif consolidé des salles municipales
            </CardTitle>
            <CardDescription className="text-xxs text-slate-500">
              Vue synthétique combinant la demande, la disponibilité horaire et le rendement
              financier
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table caption="Récapitulatif consolidé des salles municipales">
              <TableHeader>
                <TableRow className="bg-slate-50/70 border-b border-slate-200 text-xxs uppercase tracking-wider text-slate-500 font-bold">
                  <TableHead>Salle communale</TableHead>
                  <TableHead className="text-center">Capacité</TableHead>
                  <TableHead className="text-center">Taux d&apos;occupation</TableHead>
                  <TableHead className="text-center">Heures occupées</TableHead>
                  <TableHead className="text-center">Réservations</TableHead>
                  <TableHead className="text-right">Recettes encaissées</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoadingStats ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--theme-primary)]" />
                      Chargement de la synthèse...
                    </TableCell>
                  </TableRow>
                ) : !occupationData || occupationData.salles.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-6 text-center text-slate-500">
                      Aucune salle disponible sur cette période.
                    </TableCell>
                  </TableRow>
                ) : (
                  occupationData.salles.map(occ => {
                    const rev = revenusData?.repartitionParSalle.find(r => r.roomId === occ.roomId);
                    const top = topRoomsData?.allSalles.find(t => t.roomId === occ.roomId);

                    return (
                      <TableRow key={occ.roomId}>
                        <TableCell>
                          <div className="font-bold text-slate-900">{occ.roomNom}</div>
                          <span className="text-xxs text-slate-400 font-mono">{occ.roomCode}</span>
                        </TableCell>
                        <TableCell className="text-center text-xxs text-slate-600">
                          {occ.capaciteAssise} assis / {occ.capaciteDebout} debout
                        </TableCell>
                        <TableCell className="text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xxs font-extrabold ${
                              occ.tauxOccupation >= 70
                                ? 'bg-rose-100 text-rose-800'
                                : occ.tauxOccupation >= 30
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {occ.tauxOccupation}%
                          </span>
                        </TableCell>
                        <TableCell className="text-center text-slate-700 font-medium">
                          {occ.heuresOccupees}h{' '}
                          <span className="text-slate-400 text-xxs">
                            / {occ.heuresDisponibles}h
                          </span>
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-800">
                          {top ? top.reservationsCount : 0}
                        </TableCell>
                        <TableCell className="text-right font-extrabold text-emerald-700">
                          {rev ? formatCentimes(rev.montantTotalTtcCentimes) : '0,00 €'}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
