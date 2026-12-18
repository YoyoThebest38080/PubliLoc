'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import {
  formatProfileType,
  formatEventNature,
  formatCentimesToEuros,
} from '@/src/frontend/utils/format';
import {
  CalendarCheck,
  Clock,
  AlertTriangle,
  Key,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Package,
  AlertCircle,
  Loader2,
  ShieldAlert,
  BarChart3,
  Percent,
  Coins,
} from 'lucide-react';
import { apiClient } from '@/src/frontend/services/api-client';

interface NormalizedReservationRoom {
  id: string;
  reservationId: string;
  roomId: string;
  roomNom?: string;
  dateDebut: string;
  dateFin: string;
  prixTtcCentimes: number;
  statutCreneau: string;
}

interface NormalizedReservationEquipment {
  id: string;
  reservationId: string;
  equipmentId: string;
  equipmentNom?: string;
  quantite: number;
  prixTotalTtcCentimes: number;
}

interface NormalizedReservation {
  id: string;
  reference: string;
  userId: string;
  titreEvenement: string;
  natureEvenement: any;
  nombrePersonnesAttendu: number | null;
  statut: string;
  montantTotalTtcCentimes: number;
  cautionTotaleCentimes: number;
  statutPaiement: string;
  statutCaution: string;
  dateDemande: string;
  dateDecision: string | null;
  reservationRooms: NormalizedReservationRoom[];
  reservationEquipments: NormalizedReservationEquipment[];
  demandeur?: {
    displayName: string;
    profileType?: any;
    email?: string;
  };
}

interface RoomOccupationStatItem {
  roomId: string;
  roomNom: string;
  roomCode: string;
  capaciteDebout: number;
  capaciteAssise: number;
  heuresDisponibles: number;
  heuresOccupees: number;
  tauxOccupation: number;
  creneauxOccupesCount: number;
}

interface RoomsOccupationData {
  dateDebut: string;
  dateFin: string;
  totalHeuresPeriode: number;
  sallesCount: number;
  tauxOccupationMoyen: number;
  salles: RoomOccupationStatItem[];
}

interface RoomRevenueItem {
  roomId: string;
  roomNom: string;
  roomCode: string;
  montantTotalTtcCentimes: number;
  montantTotalTtcEuros: number;
  reservationsPayeesCount: number;
  partPourcentage: number;
}

interface ReservationsRevenusData {
  dateDebut: string;
  dateFin: string;
  dateDebutPrecedente: string;
  dateFinPrecedente: string;
  dureeJours: number;
  totalEncaisseTtcCentimes: number;
  totalEncaisseTtcEuros: number;
  totalEncaissePrecedentTtcCentimes: number;
  totalEncaissePrecedentTtcEuros: number;
  tendancePourcentage: number | null;
  reservationsPayeesCount: number;
  repartitionParSalle: RoomRevenueItem[];
}

function normalizeReservation(r: any): NormalizedReservation {
  const roomsRaw = r.rooms ?? r.reservationRooms ?? [];
  const equipmentsRaw = r.equipments ?? r.reservationEquipments ?? [];

  const reservationRooms: NormalizedReservationRoom[] = roomsRaw.map((slot: any) => ({
    id: slot.id,
    reservationId: slot.reservation_id ?? slot.reservationId ?? r.id,
    roomId: slot.room_id ?? slot.roomId,
    roomNom: slot.room_nom ?? slot.roomNom ?? 'Salle non renseignée',
    dateDebut:
      typeof slot.date_debut === 'string'
        ? slot.date_debut
        : (slot.date_debut?.toISOString?.() ?? slot.dateDebut),
    dateFin:
      typeof slot.date_fin === 'string'
        ? slot.date_fin
        : (slot.date_fin?.toISOString?.() ?? slot.dateFin),
    prixTtcCentimes: Number(slot.prix_ttc_centimes ?? slot.prixTtcCentimes ?? 0),
    statutCreneau: slot.statut_creneau ?? slot.statutCreneau ?? 'EN_ATTENTE',
  }));

  const reservationEquipments: NormalizedReservationEquipment[] = equipmentsRaw.map((eq: any) => ({
    id: eq.id,
    reservationId: eq.reservation_id ?? eq.reservationId ?? r.id,
    equipmentId: eq.equipment_id ?? eq.equipmentId,
    equipmentNom: eq.equipment_nom ?? eq.equipmentNom ?? 'Matériel non renseigné',
    quantite: Number(eq.quantite ?? 1),
    prixTotalTtcCentimes: Number(eq.prix_total_ttc_centimes ?? eq.prixTotalTtcCentimes ?? 0),
  }));

  let demandeur = undefined;
  if (r.demandeur) {
    const d = r.demandeur;
    demandeur = {
      displayName: d.organisation_nom || (d.prenom && d.nom ? `${d.prenom} ${d.nom}` : d.email),
      profileType: d.profile_type ?? d.profileType ?? 'PARTICULIER_RESIDENT',
      email: d.email,
    };
  }

  return {
    id: r.id,
    reference: r.reference,
    userId: r.user_id ?? r.userId,
    titreEvenement: r.titre_evenement ?? r.titreEvenement ?? 'Événement',
    natureEvenement: r.nature_evenement ?? r.natureEvenement ?? 'AUTRE',
    nombrePersonnesAttendu: r.nombre_personnes_attendu ?? r.nombrePersonnesAttendu ?? null,
    statut: r.statut,
    montantTotalTtcCentimes: Number(r.montant_total_ttc_centimes ?? r.montantTotalTtcCentimes ?? 0),
    cautionTotaleCentimes: Number(r.caution_totale_centimes ?? r.cautionTotaleCentimes ?? 0),
    statutPaiement: r.statut_paiement ?? r.statutPaiement ?? 'EN_ATTENTE',
    statutCaution: r.statut_caution ?? r.statutCaution ?? 'NON_DEPOSEE',
    dateDemande:
      typeof r.date_demande === 'string'
        ? r.date_demande
        : (r.date_demande?.toISOString?.() ?? r.dateDemande),
    dateDecision:
      typeof r.date_decision === 'string'
        ? r.date_decision
        : (r.date_decision?.toISOString?.() ?? r.dateDecision ?? null),
    reservationRooms,
    reservationEquipments,
    demandeur,
  };
}

export default function ManagerDashboardPage() {
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [reservations, setReservations] = useState<NormalizedReservation[]>([]);
  const [occupationData, setOccupationData] = useState<RoomsOccupationData | null>(null);
  const [isOccupationLoading, setIsOccupationLoading] = useState<boolean>(true);
  const [revenusData, setRevenusData] = useState<ReservationsRevenusData | null>(null);
  const [isRevenusLoading, setIsRevenusLoading] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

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

  const fetchDashboardData = useCallback(() => {
    setIsLoading(true);
    setError(null);
    apiClient
      .get<any[]>('/api/reservations?limit=100')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setReservations(res.data.map((item: any) => normalizeReservation(item)));
        } else {
          setError(res.error?.message || 'Impossible de charger les données du tableau de bord.');
        }
      })
      .catch(() => {
        setError('Erreur réseau lors de la récupération des réservations.');
      })
      .finally(() => {
        setIsLoading(false);
      });

    // Chargement des statistiques d'occupation des salles (mois courant par défaut)
    setIsOccupationLoading(true);
    apiClient
      .get<RoomsOccupationData>('/api/rooms/occupation')
      .then(res => {
        if (res.success && res.data) {
          setOccupationData(res.data);
        }
      })
      .catch(() => {
        // Silencieux pour ne pas bloquer le reste du tableau de bord
      })
      .finally(() => {
        setIsOccupationLoading(false);
      });

    // Chargement des indicateurs de revenus générés et des tendances (Phase 15)
    setIsRevenusLoading(true);
    apiClient
      .get<ReservationsRevenusData>('/api/reservations/revenus')
      .then(res => {
        if (res.success && res.data) {
          setRevenusData(res.data);
        }
      })
      .catch(() => {
        // Silencieux pour ne pas bloquer le reste du tableau de bord
      })
      .finally(() => {
        setIsRevenusLoading(false);
      });
  }, []);

  const handleRetry = () => {
    fetchDashboardData();
  };

  useEffect(() => {
    if (userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR') {
      // Découplage asynchrone pour éviter l'appel direct et synchrone de setState dans l'effet
      const timer = setTimeout(() => {
        fetchDashboardData();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [fetchDashboardData, userRole]);

  // Recalcul des indicateurs réels
  const pendingReservations = reservations.filter(r => r.statut === 'EN_ATTENTE_INSTRUCTION');

  const confirmedReservations = reservations.filter(r => r.statut === 'VALIDEE');

  // Nombre de créneaux confirmés au total
  const confirmedSlotsCount = reservations.reduce((acc, r) => {
    return (
      acc +
      r.reservationRooms.filter(slot => slot.statutCreneau === 'CONFIRME' || r.statut === 'VALIDEE')
        .length
    );
  }, 0);

  // Recettes totales TTC des réservations validées
  const totalRevenueCentimes = confirmedReservations.reduce(
    (acc, r) => acc + r.montantTotalTtcCentimes,
    0,
  );

  // Matériels déployés / réservés sur dossiers validés
  const deployedEquipmentsCount = confirmedReservations.reduce((acc, r) => {
    return acc + r.reservationEquipments.reduce((sum, eq) => sum + (eq.quantite || 1), 0);
  }, 0);

  // Demandes en attente affichées en priorité
  const displayedReservations =
    pendingReservations.length > 0 ? pendingReservations : reservations.slice(0, 5);

  if (isAuthLoading) {
    return (
      <AdminLayout title="Tableau de Bord Gestionnaire">
        <div className="p-16 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-xs text-slate-500 font-medium">
            Vérification des droits d’accès gestionnaire...
          </p>
        </div>
      </AdminLayout>
    );
  }

  const isAuthorized = userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR';
  if (!isAuthorized) {
    return (
      <AdminLayout title="Accès Restreint">
        <div className="max-w-xl mx-auto my-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Accès réservé aux gestionnaires municipaux
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Le tableau de bord et les outils d&apos;instruction sont réservés aux profils{' '}
            <span className="font-semibold text-slate-800">GESTIONNAIRE</span> et{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span>.
          </p>
          <div className="pt-2">
            <Link href="/connexion">
              <Button variant="outline" size="sm">
                Se connecter avec un compte habilité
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
        { label: 'Espace Gestionnaire', href: '/gestionnaire' },
        { label: 'Tableau de bord', isCurrent: true },
      ]}
      title="Tableau de Bord • Service Fêtes & Cérémonies"
      subtitle="Supervision du planning communal, instruction des dossiers et gestion logistique."
      actions={
        <Link
          href="/gestionnaire/reservations?statut=EN_ATTENTE_INSTRUCTION"
          id="btn-traiter-demandes-link"
        >
          <Button
            id="btn-traiter-demandes"
            size="sm"
            rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
          >
            Traiter les demandes ({pendingReservations.length})
          </Button>
        </Link>
      }
    >
      <div className="space-y-8">
        {/* Error Alert */}
        {error && (
          <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-semibold text-xs">Accès aux réservations gestionnaire</p>
                <p className="text-xxs text-amber-700">{error}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={handleRetry}>
              Réessayer
            </Button>
          </div>
        )}

        {/* KPI Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Card className="border-l-4 border-l-amber-500">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider">
                  Demandes à instruire
                </span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {isLoading ? '...' : pendingReservations.length}
                </p>
                <p className="text-xxs text-amber-700 font-semibold mt-0.5">Délai moyen : 48h</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-emerald-500">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider">
                  Créneaux confirmés
                </span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {isLoading ? '...' : confirmedSlotsCount}
                </p>
                <p className="text-xxs text-emerald-700 font-semibold mt-0.5">
                  {confirmedReservations.length} dossier(s) validé(s)
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CalendarCheck className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-blue-500">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider">
                  Recettes prévisionnelles
                </span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {isLoading ? '...' : formatCentimesToEuros(totalRevenueCentimes)}
                </p>
                <p className="text-xxs text-blue-700 font-semibold mt-0.5">Dossiers validés</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-purple-500">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider">
                  Matériels réservés
                </span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {isLoading ? '...' : deployedEquipmentsCount}
                </p>
                <p className="text-xxs text-purple-700 font-semibold mt-0.5">
                  Unités sur dossiers validés
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Phase 15 : Taux d'occupation des salles communales */}
        <div className="space-y-4" id="section-taux-occupation">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[var(--theme-primary)]" />
                Taux d&apos;occupation des salles communales
              </h2>
              <p className="text-xxs text-slate-500">
                Période courante — Ratio des heures réellement occupées sur la capacité temporelle
                totale
              </p>
            </div>
            {occupationData && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200 text-slate-700 text-xs font-semibold">
                <Percent className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                <span>Moyenne communale :</span>
                <span className="font-extrabold text-slate-900">
                  {occupationData.tauxOccupationMoyen}%
                </span>
              </div>
            )}
          </div>

          {isOccupationLoading ? (
            <div className="p-8 flex items-center justify-center bg-white rounded-2xl border border-slate-200">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--theme-primary)] mr-2" />
              <span className="text-xs text-slate-500">Calcul des taux d&apos;occupation...</span>
            </div>
          ) : !occupationData || occupationData.salles.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs">
              Aucune donnée d&apos;occupation disponible pour la période.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {occupationData.salles.map(salle => {
                const rateColor =
                  salle.tauxOccupation >= 70
                    ? 'bg-rose-500 text-white'
                    : salle.tauxOccupation >= 30
                      ? 'bg-amber-500 text-white'
                      : 'bg-emerald-500 text-white';

                const progressBg =
                  salle.tauxOccupation >= 70
                    ? 'bg-rose-500'
                    : salle.tauxOccupation >= 30
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';

                return (
                  <Card
                    key={salle.roomId}
                    className="overflow-hidden border border-slate-200/80 shadow-xs hover:border-slate-300 transition-colors"
                  >
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className="text-xs font-bold text-slate-900 truncate"
                            title={salle.roomNom}
                          >
                            {salle.roomNom}
                          </p>
                          <span className="text-xxs text-slate-400 font-mono">
                            {salle.roomCode}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-extrabold shrink-0 ${rateColor}`}
                        >
                          {salle.tauxOccupation}%
                        </span>
                      </div>

                      {/* Barre de progression visuelle */}
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${progressBg}`}
                          style={{ width: `${Math.min(100, Math.max(salle.tauxOccupation, 2))}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xxs text-slate-500 pt-1 border-t border-slate-100">
                        <span>
                          <strong className="text-slate-800">{salle.heuresOccupees}h</strong> /{' '}
                          {salle.heuresDisponibles}h
                        </span>
                        <span>
                          <strong className="text-slate-800">{salle.creneauxOccupesCount}</strong>{' '}
                          créneau{salle.creneauxOccupesCount > 1 ? 'x' : ''}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Phase 15 : Revenus générés & tendances des recettes de location */}
        <div className="space-y-4" id="section-revenus-generes">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-600" />
                Revenus générés et tendances des réservations
              </h2>
              <p className="text-xxs text-slate-500">
                Recettes réelles issues des réservations effectivement réglées (acomptes et soldes)
              </p>
            </div>
            {revenusData && (
              <div className="inline-flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">Total encaissé :</span>
                  <span className="font-extrabold text-slate-900">
                    {formatCentimesToEuros(revenusData.totalEncaisseTtcCentimes)}
                  </span>
                </div>
                {revenusData.tendancePourcentage !== null && (
                  <div
                    className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full text-xxs ${
                      revenusData.tendancePourcentage >= 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                    title={`Période précédente : ${formatCentimesToEuros(revenusData.totalEncaissePrecedentTtcCentimes)}`}
                  >
                    {revenusData.tendancePourcentage >= 0 ? (
                      <TrendingUp className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <TrendingDown className="w-3 h-3 text-rose-600" />
                    )}
                    <span>
                      {revenusData.tendancePourcentage >= 0 ? '+' : ''}
                      {revenusData.tendancePourcentage}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {isRevenusLoading ? (
            <div className="p-8 flex items-center justify-center bg-white rounded-2xl border border-slate-200">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--theme-primary)] mr-2" />
              <span className="text-xs text-slate-500">Calcul des revenus et tendances...</span>
            </div>
          ) : !revenusData || revenusData.repartitionParSalle.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs">
              Aucun encaissement enregistré pour la période sélectionnée.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {revenusData.repartitionParSalle.map(salle => (
                <Card
                  key={salle.roomId}
                  className="overflow-hidden border border-slate-200/80 shadow-xs hover:border-slate-300 transition-colors"
                >
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className="text-xs font-bold text-slate-900 truncate"
                          title={salle.roomNom}
                        >
                          {salle.roomNom}
                        </p>
                        <span className="text-xxs text-slate-400 font-mono">{salle.roomCode}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-extrabold text-emerald-700">
                          {formatCentimesToEuros(salle.montantTotalTtcCentimes)}
                        </span>
                        <div className="text-xxs text-slate-400">
                          {salle.partPourcentage}% du total
                        </div>
                      </div>
                    </div>

                    {/* Barre de répartition visuelle */}
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(salle.partPourcentage, 2))}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xxs text-slate-500 pt-1 border-t border-slate-100">
                      <span>
                        <strong className="text-slate-800">{salle.reservationsPayeesCount}</strong>{' '}
                        réservation
                        {salle.reservationsPayeesCount > 1 ? 's' : ''} réglée
                        {salle.reservationsPayeesCount > 1 ? 's' : ''}
                      </span>
                      <span className="text-slate-400">Recettes TTC</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Action needed: Pending reservations list */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              {pendingReservations.length > 0
                ? "Demandes récentes en attente d'instruction"
                : 'Réservations communales récentes'}
            </h2>
            <Link
              href="/gestionnaire/reservations"
              className="text-xs font-semibold text-[var(--theme-primary)] hover:underline"
            >
              Voir toutes les réservations ({reservations.length})
            </Link>
          </div>

          {isLoading ? (
            <div className="p-12 flex flex-col items-center justify-center bg-white rounded-2xl border border-slate-200">
              <Loader2 className="w-7 h-7 animate-spin text-[var(--theme-primary)] mb-2" />
              <p className="text-xs text-slate-500">Chargement des dossiers en attente...</p>
            </div>
          ) : displayedReservations.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-2">
              <p className="font-medium text-slate-800">Aucune demande en attente</p>
              <p className="text-xs text-slate-400">
                Toutes les demandes de réservation ont été instruites par les services municipaux.
              </p>
            </div>
          ) : (
            <Table caption="Demandes en attente d'instruction par la collectivité">
              <TableHeader>
                <TableRow>
                  <TableHead>Réf &amp; Événement</TableHead>
                  <TableHead>Salle(s) concernée(s)</TableHead>
                  <TableHead>Demandeur</TableHead>
                  <TableHead>Dates &amp; Horaires</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedReservations.map(res => {
                  const applicant = res.demandeur;
                  const roomsNames = res.reservationRooms
                    .map(rr => rr.roomNom)
                    .filter(Boolean)
                    .join(', ');
                  const firstSlot = res.reservationRooms[0];
                  const lastSlot = res.reservationRooms[res.reservationRooms.length - 1];

                  const dateDisplay = firstSlot
                    ? `Du ${new Date(firstSlot.dateDebut).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })} au ${new Date(lastSlot.dateFin).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
                    : 'Dates non renseignées';

                  const timeDisplay = firstSlot
                    ? `${new Date(firstSlot.dateDebut).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} - ${new Date(lastSlot.dateFin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                    : '';

                  return (
                    <TableRow key={res.id}>
                      <TableCell>
                        <span className="font-mono text-xxs font-bold text-slate-500 block">
                          {res.reference}
                        </span>
                        <strong className="text-xs text-slate-900 block">
                          {res.titreEvenement}
                        </strong>
                        <span className="text-xxs text-slate-400 block">
                          {formatEventNature(res.natureEvenement)}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-800">
                        {roomsNames || 'Salle communale'}
                        {res.reservationRooms.length > 1 && (
                          <span className="text-xxs text-slate-400 block">
                            ({res.reservationRooms.length} créneaux)
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-semibold text-slate-900 block">
                          {applicant?.displayName || 'Demandeur communal'}
                        </span>
                        {applicant?.profileType && (
                          <span className="text-xxs text-slate-400">
                            {formatProfileType(applicant.profileType)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="text-slate-800 block">{dateDisplay}</span>
                        <span className="text-xxs text-slate-400">{timeDisplay}</span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={res.statut.toLowerCase() as any} size="sm" />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href="/gestionnaire/reservations?statut=EN_ATTENTE_INSTRUCTION">
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Instruire le dossier ${res.reference} (${res.titreEvenement})`}
                          >
                            Instruire
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Operational Alerts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle as="h3">Remises des clés prévues cette semaine</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Key className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <strong className="text-slate-900 block">Salle Municipale des Nymphéas</strong>
                    <span className="text-xxs text-slate-500">
                      Vendredi 18/09 à 14h00 &bull; Comité des Fêtes
                    </span>
                  </div>
                </div>
                <StatusBadge status="validee" size="sm" label="Prêt" />
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Key className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <strong className="text-slate-900 block">Espace Triforium</strong>
                    <span className="text-xxs text-slate-500">
                      Vendredi 25/09 à 16h00 &bull; Mme Dubois
                    </span>
                  </div>
                </div>
                <StatusBadge status="en_attente_instruction" size="sm" label="Attente caution" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h3">Alertes maintenance &amp; inventaire</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 flex items-center gap-3 text-rose-950">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <strong className="text-rose-900 block">Espace Rural du Côteau de Chasse</strong>
                  <span className="text-xxs text-rose-800">
                    Travaux d’étanchéité toiture en cours jusqu&apos;au 30/09 &bull; Réservations
                    bloquées.
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center gap-3 text-amber-950">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <strong className="text-amber-900 block">Stock sono portable 300W</strong>
                  <span className="text-xxs text-amber-800">
                    Plus que 3 unités disponibles pour le week-end du 26 septembre.
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
