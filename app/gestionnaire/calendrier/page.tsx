'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { Button } from '@/src/ui/components/Button';
import { Select } from '@/src/ui/components/Select';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { Modal } from '@/src/ui/components/Modal';
import { apiClient } from '@/src/frontend/services/api-client';
import {
  formatProfileType,
  formatEventNature,
  formatCentimesToEuros,
} from '@/src/frontend/utils/format';
import {
  getPreviousMonthPaddedDays,
  isWeekendDay,
  navigateMonth,
  canNavigatePrev,
  canNavigateNext,
  formatMonthHeader,
  getMonthApiDateRange,
} from '@/src/frontend/utils/calendar';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Filter,
  Building2,
  Package,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Mail,
  Phone,
  Layers,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';

interface NormalizedReservationRoom {
  id: string;
  reservationId: string;
  roomId: string;
  roomNom?: string;
  dateDebut: string;
  dateFin: string;
  statutCreneau: string;
}

interface NormalizedReservationEquipment {
  id?: string;
  equipmentId: string;
  equipmentNom: string;
  quantite: number;
}

interface NormalizedReservation {
  id: string;
  reference: string;
  serieId?: string | null;
  occurrenceIndex?: number | null;
  titreEvenement: string;
  natureEvenement: any;
  nombrePersonnesAttendu: number | null;
  statut: string;
  statutPaiement: string;
  montantTotalTtcCentimes: number;
  cautionTotaleCentimes: number;
  rooms: NormalizedReservationRoom[];
  equipments: NormalizedReservationEquipment[];
  demandeur?: {
    displayName: string;
    email?: string;
    telephone?: string;
    profileType?: any;
    organisationNom?: string;
  };
}

interface RoomItem {
  id: string;
  nom: string;
  code: string;
}

export default function GestionnaireCalendarPage() {
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date(2026, 8, 1));
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('all');

  // Filtres des statuts de réservation
  const [filterValidees, setFilterValidees] = useState<boolean>(true);
  const [filterEnAttente, setFilterEnAttente] = useState<boolean>(true);
  const [filterOptions, setFilterOptions] = useState<boolean>(true);

  const [roomsList, setRoomsList] = useState<RoomItem[]>([]);
  const [reservations, setReservations] = useState<NormalizedReservation[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal de détail complet des réservations d'une date
  const [selectedDayModal, setSelectedDayModal] = useState<{
    dateStr: string;
    dayNumber: number;
    reservations: NormalizedReservation[];
  } | null>(null);

  // 1. Charger la liste des salles communales
  const loadRooms = useCallback(() => {
    apiClient
      .get<any[]>('/api/rooms?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setRoomsList(
            res.data.map((r: any) => ({
              id: r.id,
              nom: r.nom,
              code: r.code,
            })),
          );
        }
      })
      .catch(() => {
        setError('Impossible de charger les salles communales.');
      });
  }, []);

  // 2. Charger les réservations pour le mois affiché
  useEffect(() => {
    let isCancelled = false;
    const { dateDebut, dateFin } = getMonthApiDateRange(currentDate);

    apiClient
      .get<any[]>(
        `/api/reservations?dateDebut=${encodeURIComponent(dateDebut)}&dateFin=${encodeURIComponent(dateFin)}&limit=100`,
      )
      .then(res => {
        if (isCancelled) return;
        if (res.success && Array.isArray(res.data)) {
          const list: NormalizedReservation[] = res.data.map((r: any) => {
            const rawRooms = r.rooms ?? r.reservationRooms ?? [];
            const rooms: NormalizedReservationRoom[] = rawRooms.map((slot: any) => ({
              id: slot.id,
              reservationId: slot.reservation_id ?? slot.reservationId ?? r.id,
              roomId: slot.room_id ?? slot.roomId,
              roomNom: slot.room_nom ?? slot.roomNom,
              dateDebut:
                typeof slot.date_debut === 'string'
                  ? slot.date_debut
                  : (slot.date_debut?.toISOString?.() ?? slot.dateDebut),
              dateFin:
                typeof slot.date_fin === 'string'
                  ? slot.date_fin
                  : (slot.date_fin?.toISOString?.() ?? slot.dateFin),
              statutCreneau: slot.statut_creneau ?? slot.statutCreneau ?? 'EN_ATTENTE',
            }));

            const rawEq = r.equipments ?? r.reservationEquipments ?? [];
            const equipments: NormalizedReservationEquipment[] = rawEq.map((eq: any) => ({
              id: eq.id,
              equipmentId: eq.equipment_id ?? eq.equipmentId,
              equipmentNom: eq.equipment_nom ?? eq.equipmentNom ?? 'Matériel communal',
              quantite: Number(eq.quantite ?? 1),
            }));

            let demandeur = undefined;
            if (r.demandeur) {
              const d = r.demandeur;
              demandeur = {
                displayName:
                  d.organisation_nom ||
                  (d.prenom && d.nom ? `${d.prenom} ${d.nom}` : d.email || 'Usager'),
                email: d.email,
                telephone: d.telephone,
                profileType: d.profile_type ?? d.profileType,
                organisationNom: d.organisation_nom,
              };
            }

            return {
              id: r.id,
              reference: r.reference,
              serieId: r.serie_id ?? r.serieId,
              occurrenceIndex: r.occurrence_index ?? r.occurrenceIndex,
              titreEvenement: r.titre_evenement ?? r.titreEvenement ?? 'Événement',
              natureEvenement: r.nature_evenement ?? r.natureEvenement ?? 'AUTRE',
              nombrePersonnesAttendu:
                r.nombre_personnes_attendu ?? r.nombrePersonnesAttendu ?? null,
              statut: r.statut,
              statutPaiement: r.statut_paiement ?? r.statutPaiement ?? 'EN_ATTENTE',
              montantTotalTtcCentimes: Number(
                r.montant_total_ttc_centimes ?? r.montantTotalTtcCentimes ?? 0,
              ),
              cautionTotaleCentimes: Number(
                r.caution_totale_centimes ?? r.cautionTotaleCentimes ?? 0,
              ),
              rooms,
              equipments,
              demandeur,
            };
          });

          setReservations(list);
          setError(null);
        } else {
          setError(res.error?.message || 'Erreur lors du chargement des réservations.');
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setError('Erreur réseau lors du chargement des créneaux.');
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [currentDate, reloadKey]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Filtrage selon les options sélectionnées (Salle & Statuts)
  const filteredReservations = useMemo(() => {
    return reservations.filter(res => {
      // Ignorer les réservations refusées ou annulées dans l'affichage calendrier
      if (
        res.statut === 'REFUSEE' ||
        res.statut === 'ANNULEE_ADMIN' ||
        res.statut === 'ANNULEE_USAGER'
      ) {
        return false;
      }

      // 1. Filtrage par salle
      if (selectedRoomId !== 'all') {
        const matchesRoom = res.rooms.some(rm => rm.roomId === selectedRoomId);
        if (!matchesRoom) return false;
      }

      // 2. Filtrage par statut de réservation
      const isValidated = res.statut === 'CONFIRMEE' || res.statut === 'VALIDEE';
      const isPending = res.statut === 'EN_ATTENTE_INSTRUCTION';
      const isOption =
        res.statut === 'OPTION_TEMPORAIRE' ||
        res.rooms.some(rm => rm.statutCreneau === 'OPTION_TEMPORAIRE');

      if (isValidated && !filterValidees) return false;
      if (isPending && !filterEnAttente) return false;
      if (isOption && !filterOptions) return false;

      return true;
    });
  }, [reservations, selectedRoomId, filterValidees, filterEnAttente, filterOptions]);

  const { year, monthIndex, monthPrefix, daysInMonth } = getMonthApiDateRange(currentDate);
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const previousMonthPaddedDays = getPreviousMonthPaddedDays(year, monthIndex);
  const today = new Date();

  // Récupérer les réservations d'un jour donné
  function getReservationsForDay(day: number): NormalizedReservation[] {
    const dayStr = day < 10 ? `0${day}` : `${day}`;
    const dateStr = `${monthPrefix}-${dayStr}`;

    return filteredReservations.filter(res => {
      return res.rooms.some(rm => {
        if (rm.statutCreneau === 'ANNULE') return false;
        if (selectedRoomId !== 'all' && rm.roomId !== selectedRoomId) return false;
        const sStart = (rm.dateDebut || '').substring(0, 10);
        const sEnd = (rm.dateFin || '').substring(0, 10);
        return sStart <= dateStr && sEnd >= dateStr;
      });
    });
  }

  const handleDateClick = (day: number) => {
    const dayStr = day < 10 ? `0${day}` : `${day}`;
    const dateStr = `${monthPrefix}-${dayStr}`;
    const dayReservations = getReservationsForDay(day);

    setSelectedDayModal({
      dateStr,
      dayNumber: day,
      reservations: dayReservations,
    });
  };

  const roomOptions = [
    { value: 'all', label: 'Toutes les salles communales' },
    ...roomsList.map(r => ({ value: r.id, label: r.nom })),
  ];

  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Espace Gestionnaire', href: '/gestionnaire' },
        { label: 'Calendrier des réservations', href: '/gestionnaire/calendrier', isCurrent: true },
      ]}
    >
      <div className="space-y-6">
        {/* En-tête */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)]">
                <CalendarIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Calendrier &amp; Planning des Réservations
                </h1>
                <p className="text-xs text-slate-500">
                  Vue d&apos;ensemble de l&apos;occupation des espaces communaux et instruction
                  directe des créneaux.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link href="/gestionnaire/reservations">
              <Button variant="outline" size="sm">
                Vue Liste &amp; Dossiers
              </Button>
            </Link>

            {/* Navigation de mois */}
            <div
              aria-live="polite"
              className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs"
            >
              <button
                type="button"
                disabled={!canNavigatePrev(currentDate)}
                onClick={() => {
                  setIsLoading(true);
                  setCurrentDate(prev => navigateMonth(prev, 'prev'));
                }}
                aria-label="Mois précédent"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold px-3 py-1 text-slate-800 uppercase tracking-wider min-w-[130px] text-center">
                {formatMonthHeader(currentDate)}
              </span>
              <button
                type="button"
                disabled={!canNavigateNext(currentDate)}
                onClick={() => {
                  setIsLoading(true);
                  setCurrentDate(prev => navigateMonth(prev, 'next'));
                }}
                aria-label="Mois suivant"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Barre de filtrage avancée : Salle & Statuts */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Filtrage par salle */}
            <div className="w-full lg:w-80">
              <label
                htmlFor="filter-admin-room"
                className="block text-xxs font-semibold text-slate-600 mb-1"
              >
                Filtrer par salle communale
              </label>
              <Select
                id="filter-admin-room"
                aria-label="Sélection de la salle"
                value={selectedRoomId}
                onChange={e => setSelectedRoomId(e.target.value)}
                options={roomOptions}
              />
            </div>

            {/* Filtrage des statuts de réservation */}
            <div className="space-y-1">
              <span className="block text-xxs font-semibold text-slate-600">
                Statuts affichés sur le calendrier
              </span>
              <div
                role="group"
                aria-label="Filtrer les réservations par statut"
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setFilterValidees(!filterValidees)}
                  aria-pressed={filterValidees}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterValidees
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300 ring-2 ring-emerald-400/20'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      filterValidees ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  <span>Validées / Confirmées</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterEnAttente(!filterEnAttente)}
                  aria-pressed={filterEnAttente}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterEnAttente
                      ? 'bg-amber-50 text-amber-900 border-amber-300 ring-2 ring-amber-400/20'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      filterEnAttente ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                  />
                  <span>En attente d&apos;instruction</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterOptions(!filterOptions)}
                  aria-pressed={filterOptions}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterOptions
                      ? 'bg-indigo-50 text-indigo-900 border-indigo-300 ring-2 ring-indigo-400/20'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      filterOptions ? 'bg-indigo-500' : 'bg-slate-300'
                    }`}
                  />
                  <span>Options temporaires</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Message d'erreur */}
        {error && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <p className="text-xs">{error}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setIsLoading(true);
                setError(null);
                setReloadKey(k => k + 1);
              }}
            >
              Réessayer
            </Button>
          </div>
        )}

        {/* Grille Calendrier */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {/* Jours de semaine */}
          <div className="grid grid-cols-7 text-center py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
            <span>Lun</span>
            <span>Mar</span>
            <span>Mer</span>
            <span>Jeu</span>
            <span>Ven</span>
            <span className="text-[var(--theme-primary)]">Sam</span>
            <span className="text-[var(--theme-primary)]">Dim</span>
          </div>

          {isLoading ? (
            <div className="p-16 flex flex-col items-center justify-center space-y-3 min-h-[440px]">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
              <p className="text-xs text-slate-500 font-medium">
                Chargement du calendrier des réservations...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-slate-100 min-h-[500px]">
              {previousMonthPaddedDays.map(paddedDay => (
                <div
                  key={`padded-${paddedDay}`}
                  className="p-2 bg-slate-50/50 text-slate-300 text-xs select-none"
                  aria-hidden="true"
                >
                  {paddedDay}
                </div>
              ))}

              {monthDays.map(day => {
                const dayReservations = getReservationsForDay(day);
                const isWeekend = isWeekendDay(year, monthIndex, day);
                const isToday =
                  today.getFullYear() === year &&
                  today.getMonth() === monthIndex &&
                  today.getDate() === day;

                return (
                  <div
                    key={day}
                    onClick={() => handleDateClick(day)}
                    className={`p-2 transition-all flex flex-col justify-between min-h-[110px] cursor-pointer group hover:bg-slate-50/90 ${
                      isWeekend ? 'bg-slate-50/30' : 'bg-white'
                    }`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleDateClick(day);
                      }
                    }}
                    aria-label={`Jour ${day} : ${dayReservations.length} réservation(s). Cliquez pour voir le détail complet.`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full transition-transform group-hover:scale-110 ${
                          isToday
                            ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                            : 'text-slate-700'
                        }`}
                      >
                        {day}
                      </span>

                      {dayReservations.length > 0 && (
                        <span className="text-xxs px-1.5 py-0.5 rounded-full font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {dayReservations.length}
                        </span>
                      )}
                    </div>

                    {/* Liste des créneaux affichés sur ce jour */}
                    <div className="space-y-1 overflow-hidden">
                      {dayReservations.slice(0, 3).map(res => {
                        const isValidated = res.statut === 'CONFIRMEE' || res.statut === 'VALIDEE';
                        const isPending = res.statut === 'EN_ATTENTE_INSTRUCTION';

                        let badgeColor = 'bg-indigo-50 text-indigo-900 border-indigo-200';
                        if (isValidated) {
                          badgeColor = 'bg-emerald-50 text-emerald-900 border-emerald-200';
                        } else if (isPending) {
                          badgeColor = 'bg-amber-50 text-amber-900 border-amber-200';
                        }

                        const firstRoom = res.rooms[0];
                        const roomLabel = firstRoom?.roomNom || 'Salle';

                        return (
                          <div
                            key={res.id}
                            className={`p-1 rounded-md text-xxs font-medium truncate border shadow-2xs ${badgeColor}`}
                            title={`${res.titreEvenement} (${roomLabel})`}
                          >
                            <span className="font-bold">{roomLabel.split(' ')[0]}</span> :{' '}
                            {res.titreEvenement}
                            {res.serieId && (
                              <span className="ml-1 opacity-70" title="Série récurrente">
                                🔁
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {dayReservations.length > 3 && (
                        <div className="text-xxs font-bold text-slate-500 pt-0.5 pl-1">
                          + {dayReservations.length - 3} autre(s)...
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal de détail complet des réservations par date */}
      {selectedDayModal && (
        <Modal
          isOpen={Boolean(selectedDayModal)}
          onClose={() => setSelectedDayModal(null)}
          title={`Réservations du ${selectedDayModal.dayNumber} ${formatMonthHeader(currentDate)}`}
          size="lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-slate-500" />
                <span className="font-semibold text-slate-800">
                  {selectedDayModal.reservations.length} réservation(s) programmée(s) pour cette
                  journée
                </span>
              </div>
              <span className="text-xxs text-slate-500">
                Filtre salle : {selectedRoomId === 'all' ? 'Toutes' : 'Salle sélectionnée'}
              </span>
            </div>

            {selectedDayModal.reservations.length === 0 ? (
              <div className="py-8 text-center text-slate-500 text-xs">
                Aucune réservation correspondant aux critères pour ce jour.
              </div>
            ) : (
              <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
                {selectedDayModal.reservations.map(res => {
                  return (
                    <div
                      key={res.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[var(--theme-primary)]">
                            {res.reference}
                          </span>
                          {res.serieId && (
                            <span className="px-2 py-0.5 rounded-full text-xxs font-semibold bg-purple-50 text-purple-800 border border-purple-200 flex items-center gap-1">
                              <Layers className="w-3 h-3" /> Série récurrente (n°
                              {res.occurrenceIndex})
                            </span>
                          )}
                        </div>
                        <StatusBadge status={res.statut.toLowerCase() as any} size="sm" />
                      </div>

                      {/* Titre & Nature */}
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{res.titreEvenement}</h4>
                        <p className="text-xxs text-slate-500">
                          Nature : {formatEventNature(res.natureEvenement)}
                          {res.nombrePersonnesAttendu && (
                            <> &bull; {res.nombrePersonnesAttendu} personnes attendues</>
                          )}
                        </p>
                      </div>

                      {/* Demandeur */}
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-semibold text-slate-800">
                            {res.demandeur?.displayName || 'Demandeur anonyme'}
                          </span>
                        </div>
                        {res.demandeur?.email && (
                          <div className="flex items-center gap-2 text-slate-600">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{res.demandeur.email}</span>
                          </div>
                        )}
                        {res.demandeur?.telephone && (
                          <div className="flex items-center gap-2 text-slate-600">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{res.demandeur.telephone}</span>
                          </div>
                        )}
                        {res.demandeur?.profileType && (
                          <div className="text-xxs text-slate-500 font-medium">
                            Profil : {formatProfileType(res.demandeur.profileType)}
                          </div>
                        )}
                      </div>

                      {/* Créneaux & Matériel */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block mb-1">
                            Salles &amp; Horaires
                          </span>
                          <ul className="space-y-1 list-none p-0 m-0">
                            {res.rooms.map(rm => (
                              <li
                                key={rm.id}
                                className="text-xs text-slate-700 flex items-start gap-1.5"
                              >
                                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <div>
                                  <strong className="text-slate-900">
                                    {rm.roomNom || 'Salle'}
                                  </strong>
                                  <div className="text-xxs text-slate-500">
                                    Du{' '}
                                    {new Date(rm.dateDebut).toLocaleTimeString('fr-FR', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}{' '}
                                    au{' '}
                                    {new Date(rm.dateFin).toLocaleTimeString('fr-FR', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block mb-1">
                            Matériel associé
                          </span>
                          {res.equipments.length > 0 ? (
                            <ul className="space-y-1 list-none p-0 m-0 text-xs">
                              {res.equipments.map(eq => (
                                <li
                                  key={eq.id || eq.equipmentId}
                                  className="flex items-center justify-between"
                                >
                                  <span className="flex items-center gap-1.5 text-slate-700">
                                    <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>{eq.equipmentNom}</span>
                                  </span>
                                  <span className="text-xxs font-bold px-1.5 py-0.5 bg-slate-100 rounded text-slate-600">
                                    Qté : {eq.quantite}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xxs text-slate-400 italic">Aucun matériel réservé</p>
                          )}
                        </div>
                      </div>

                      {/* Éléments financiers & Lien vers instruction */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div>
                          <span className="text-slate-500 text-xxs block">Montant total</span>
                          <span className="font-bold text-slate-900">
                            {formatCentimesToEuros(res.montantTotalTtcCentimes)}
                          </span>
                        </div>

                        <Link href={`/gestionnaire/reservations?id=${res.id}`}>
                          <Button size="sm" variant="outline" className="text-xs">
                            Accéder au dossier d&apos;instruction{' '}
                            <ExternalLink className="w-3 h-3 ml-1.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Modal>
      )}
    </AdminLayout>
  );
}
