'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Select } from '@/src/ui/components/Select';
import { Button } from '@/src/ui/components/Button';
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
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Users,
  Check,
  Calendar,
  Building2,
  Filter,
  ArrowRight,
  Info,
} from 'lucide-react';
import { apiClient } from '@/src/frontend/services/api-client';

interface RoomInfo {
  id: string;
  nom: string;
  code: string;
  capaciteAssise: number | null;
  capaciteDebout: number | null;
  surfaceM2: number | null;
  actif: boolean;
}

interface RoomAvailabilityData {
  roomId: string;
  roomNom: string;
  actif: boolean;
  occupiedSlots: {
    id: string;
    dateDebut: string;
    dateFin: string;
    statutCreneau: string;
  }[];
  unavailableDates: string[];
}

export default function CalendarPage() {
  const [roomsList, setRoomsList] = useState<RoomInfo[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('all');
  const [capaciteMin, setCapaciteMin] = useState<string>('');
  const [capaciteMax, setCapaciteMax] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date(2026, 8, 1)); // Septembre 2026

  const [availabilitiesByRoom, setAvailabilitiesByRoom] = useState<
    Record<string, RoomAvailabilityData>
  >({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayDetails, setSelectedDayDetails] = useState<{
    dateStr: string;
    dayNumber: number;
    roomStates: Array<{
      roomId: string;
      roomNom: string;
      capaciteAssise: number | null;
      capaciteDebout: number | null;
      statut: 'DISPONIBLE' | 'PARTIEL' | 'OCCUPE';
      slots: Array<{ dateDebut: string; dateFin: string; statutCreneau: string }>;
    }>;
  } | null>(null);

  // 1. Chargement de la liste exhaustive des salles communales
  const loadRooms = useCallback(() => {
    apiClient
      .get<any[]>('/api/rooms?activesUniquement=true')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const list: RoomInfo[] = res.data.map((r: any) => ({
            id: r.id,
            nom: r.nom,
            code: r.code,
            capaciteAssise: r.capacite_assise != null ? Number(r.capacite_assise) : null,
            capaciteDebout: r.capacite_debout != null ? Number(r.capacite_debout) : null,
            surfaceM2: r.surface_m2 != null ? Number(r.surface_m2) : null,
            actif: Boolean(r.actif ?? true),
          }));
          setRoomsList(list);
        } else {
          setError(res.error?.message || 'Impossible de charger la liste des salles communales.');
        }
      })
      .catch(() => {
        setError('Erreur réseau lors du chargement des salles communales.');
      });
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Filtrage des salles selon les jauges de capacité min et max
  const filteredRooms = useMemo(() => {
    return roomsList.filter(room => {
      const maxCap = Math.max(room.capaciteAssise || 0, room.capaciteDebout || 0);

      if (capaciteMin.trim() !== '') {
        const minVal = parseInt(capaciteMin, 10);
        if (!isNaN(minVal) && maxCap < minVal) {
          return false;
        }
      }

      if (capaciteMax.trim() !== '') {
        const maxVal = parseInt(capaciteMax, 10);
        if (!isNaN(maxVal) && maxCap > maxVal) {
          return false;
        }
      }

      return true;
    });
  }, [roomsList, capaciteMin, capaciteMax]);

  // Si la salle sélectionnée n'est plus dans la liste filtrée, on réinitialise à 'all'
  const effectiveSelectedRoomId =
    selectedRoomId !== 'all' && !filteredRooms.some(r => r.id === selectedRoomId)
      ? 'all'
      : selectedRoomId;

  // 2. Chargement des disponibilités publiques pour les salles (sans données nominatives ni privées)
  useEffect(() => {
    if (roomsList.length === 0) {
      return;
    }

    let isCancelled = false;
    const { dateDebut, dateFin } = getMonthApiDateRange(currentDate);

    const promises = roomsList.map(r =>
      apiClient
        .get<RoomAvailabilityData>(
          `/api/rooms/${r.id}/disponibilites?dateDebut=${encodeURIComponent(dateDebut)}&dateFin=${encodeURIComponent(dateFin)}`,
        )
        .then(res => (res.success && res.data ? res.data : null))
        .catch(() => null),
    );

    Promise.all(promises)
      .then(results => {
        if (isCancelled) return;
        const map: Record<string, RoomAvailabilityData> = {};
        results.forEach(item => {
          if (item) {
            map[item.roomId] = item;
          }
        });
        setAvailabilitiesByRoom(map);
      })
      .catch(() => {
        if (!isCancelled) {
          setError('Impossible de récupérer les disponibilités des salles pour ce mois.');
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
  }, [currentDate, roomsList]);

  const { year, monthIndex, monthPrefix, daysInMonth } = getMonthApiDateRange(currentDate);
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const previousMonthPaddedDays = getPreviousMonthPaddedDays(year, monthIndex);
  const today = new Date();

  // Évaluation de l'état d'une salle à une date donnée
  function getRoomStateForDate(roomId: string, dateStr: string) {
    const avail = availabilitiesByRoom[roomId];
    if (!avail) {
      return { statut: 'DISPONIBLE' as const, slots: [] };
    }

    // Recherche des créneaux qui intersectent dateStr
    const daySlots = avail.occupiedSlots.filter(s => {
      if (s.statutCreneau === 'ANNULE') return false;
      const sStart = (s.dateDebut || '').substring(0, 10);
      const sEnd = (s.dateFin || '').substring(0, 10);
      return sStart <= dateStr && sEnd >= dateStr;
    });

    if (daySlots.length === 0) {
      return { statut: 'DISPONIBLE' as const, slots: [] };
    }

    const hasConfirmed = daySlots.some(s => s.statutCreneau === 'CONFIRME');
    if (hasConfirmed) {
      return { statut: 'OCCUPE' as const, slots: daySlots };
    }

    return { statut: 'PARTIEL' as const, slots: daySlots };
  }

  // Évaluation globale du jour pour les salles considérées (filtrées par capacité et sélection)
  function getDayAvailabilityState(day: number) {
    const dayStr = day < 10 ? `0${day}` : `${day}`;
    const dateStr = `${monthPrefix}-${dayStr}`;

    const activeRoomsToCheck =
      effectiveSelectedRoomId !== 'all'
        ? filteredRooms.filter(r => r.id === effectiveSelectedRoomId)
        : filteredRooms;

    if (activeRoomsToCheck.length === 0) {
      return {
        statutGlobal: 'AUCUNE_SALLE' as const,
        disponiblesCount: 0,
        partielCount: 0,
        occupesCount: 0,
        total: 0,
      };
    }

    let disponiblesCount = 0;
    let partielCount = 0;
    let occupesCount = 0;

    activeRoomsToCheck.forEach(r => {
      const state = getRoomStateForDate(r.id, dateStr);
      if (state.statut === 'DISPONIBLE') disponiblesCount++;
      else if (state.statut === 'PARTIEL') partielCount++;
      else occupesCount++;
    });

    const total = activeRoomsToCheck.length;

    let statutGlobal: 'DISPONIBLE' | 'PARTIEL' | 'OCCUPE';
    if (occupesCount === total) {
      statutGlobal = 'OCCUPE';
    } else if (disponiblesCount === total) {
      statutGlobal = 'DISPONIBLE';
    } else {
      statutGlobal = 'PARTIEL';
    }

    return {
      statutGlobal,
      disponiblesCount,
      partielCount,
      occupesCount,
      total,
    };
  }

  const handleDayClick = (day: number) => {
    const dayStr = day < 10 ? `0${day}` : `${day}`;
    const dateStr = `${monthPrefix}-${dayStr}`;

    const activeRoomsToCheck =
      effectiveSelectedRoomId !== 'all'
        ? filteredRooms.filter(r => r.id === effectiveSelectedRoomId)
        : filteredRooms;

    const roomStates = activeRoomsToCheck.map(r => {
      const state = getRoomStateForDate(r.id, dateStr);
      return {
        roomId: r.id,
        roomNom: r.nom,
        capaciteAssise: r.capaciteAssise,
        capaciteDebout: r.capaciteDebout,
        statut: state.statut,
        slots: state.slots,
      };
    });

    setSelectedDayDetails({
      dateStr,
      dayNumber: day,
      roomStates,
    });
  };

  const roomOptions = [
    {
      value: 'all',
      label: `Toutes les salles (${filteredRooms.length} ${filteredRooms.length > 1 ? 'salles' : 'salle'})`,
    },
    ...filteredRooms.map(r => ({
      value: r.id,
      label: `${r.nom} (cap. max: ${Math.max(r.capaciteAssise || 0, r.capaciteDebout || 0)} pers.)`,
    })),
  ];

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Accueil', href: '/' },
        { label: 'Disponibilités des salles', href: '/calendrier', isCurrent: true },
      ]}
    >
      <div className="space-y-6">
        {/* En-tête de la page */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Calendrier des disponibilités des salles communales
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Consultez en un coup d&apos;œil l&apos;état des espaces municipaux en temps réel sans
              données nominatives.
            </p>
          </div>

          {/* Sélecteur de mois */}
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs self-start md:self-auto">
            <button
              type="button"
              disabled={!canNavigatePrev(currentDate)}
              onClick={() => {
                setIsLoading(true);
                setCurrentDate(prev => navigateMonth(prev, 'prev'));
              }}
              aria-label="Mois précédent"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="text-xs font-bold px-3 py-1 text-slate-800 uppercase tracking-wider min-w-[140px] text-center">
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
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Barre de filtres : Salle & Capacité min/max */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Filter className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
            <span>Filtrer les espaces municipaux</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Sélection de la salle */}
            <div className="lg:col-span-2">
              <label
                htmlFor="filter-room-select"
                className="block text-xxs font-semibold text-slate-600 mb-1"
              >
                Salle communale
              </label>
              <Select
                id="filter-room-select"
                aria-label="Filtrer par salle communale"
                value={selectedRoomId}
                onChange={e => setSelectedRoomId(e.target.value)}
                options={roomOptions}
              />
            </div>

            {/* Capacité minimale */}
            <div>
              <label
                htmlFor="filter-cap-min"
                className="block text-xxs font-semibold text-slate-600 mb-1"
              >
                Capacité minimale (personnes)
              </label>
              <div className="relative">
                <input
                  id="filter-cap-min"
                  type="number"
                  min="0"
                  placeholder="Ex: 50"
                  value={capaciteMin}
                  onChange={e => setCapaciteMin(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                />
                <Users
                  className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Capacité maximale */}
            <div>
              <label
                htmlFor="filter-cap-max"
                className="block text-xxs font-semibold text-slate-600 mb-1"
              >
                Capacité maximale (personnes)
              </label>
              <div className="relative">
                <input
                  id="filter-cap-max"
                  type="number"
                  min="0"
                  placeholder="Ex: 300"
                  value={capaciteMax}
                  onChange={e => setCapaciteMax(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                />
                <Users
                  className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {/* Ligne d'information sur le filtre et Légende des couleurs */}
          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xxs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-700">
                {filteredRooms.length} salle(s) correspondant à vos critères
              </span>
              {(capaciteMin || capaciteMax) && (
                <button
                  type="button"
                  onClick={() => {
                    setCapaciteMin('');
                    setCapaciteMax('');
                  }}
                  className="text-[var(--theme-primary)] underline hover:no-underline ml-1 cursor-pointer font-medium"
                >
                  Réinitialiser la capacité
                </button>
              )}
            </div>

            {/* Légende colorimétrique sans texte intrusif */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-md bg-emerald-100 border border-emerald-400"
                  aria-hidden="true"
                />
                <span className="text-slate-700 font-medium">Disponible</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-md bg-amber-100 border border-amber-400"
                  aria-hidden="true"
                />
                <span className="text-slate-700 font-medium">Partiellement réservé / En cours</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-md bg-rose-100 border border-rose-400"
                  aria-hidden="true"
                />
                <span className="text-slate-700 font-medium">Occupé / Non disponible</span>
              </div>
            </div>
          </div>
        </div>

        {/* Message d'erreur le cas échéant */}
        {error && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <p className="text-xs">{error}</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => loadRooms()}>
              Réessayer
            </Button>
          </div>
        )}

        {/* Grille du Calendrier */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {/* En-tête des jours de la semaine */}
          <div className="grid grid-cols-7 text-center py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Lun</span>
            <span>Mar</span>
            <span>Mer</span>
            <span>Jeu</span>
            <span>Ven</span>
            <span className="text-slate-600">Sam</span>
            <span className="text-slate-600">Dim</span>
          </div>

          {/* État de chargement */}
          {isLoading ? (
            <div className="p-16 flex flex-col items-center justify-center space-y-3 min-h-[420px]">
              <Loader2
                className="w-7 h-7 animate-spin text-[var(--theme-primary)]"
                aria-hidden="true"
              />
              <p className="text-xs text-slate-500 font-medium">
                Vérification des disponibilités municipales en cours...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-slate-100 min-h-[480px]">
              {/* Cases de remplissage du mois précédent */}
              {previousMonthPaddedDays.map(paddedDay => (
                <div
                  key={`padded-${paddedDay}`}
                  className="p-2 bg-slate-50/40 text-slate-300 text-xs select-none"
                  aria-hidden="true"
                >
                  {paddedDay}
                </div>
              ))}

              {/* Jours du mois courant */}
              {monthDays.map(day => {
                const dayState = getDayAvailabilityState(day);
                const isWeekend = isWeekendDay(year, monthIndex, day);
                const isToday =
                  today.getFullYear() === year &&
                  today.getMonth() === monthIndex &&
                  today.getDate() === day;

                // Coloration de la case selon l'état de la salle sans texte
                let cellColorClass = 'bg-white hover:bg-slate-50';
                let indicatorColorClass = 'bg-slate-300';

                if (dayState.statutGlobal === 'DISPONIBLE') {
                  cellColorClass = 'bg-emerald-50/40 hover:bg-emerald-50/80 border-emerald-100';
                  indicatorColorClass = 'bg-emerald-500 ring-2 ring-emerald-200';
                } else if (dayState.statutGlobal === 'PARTIEL') {
                  cellColorClass = 'bg-amber-50/40 hover:bg-amber-50/80 border-amber-100';
                  indicatorColorClass = 'bg-amber-500 ring-2 ring-amber-200';
                } else if (dayState.statutGlobal === 'OCCUPE') {
                  cellColorClass = 'bg-rose-50/40 hover:bg-rose-50/80 border-rose-100';
                  indicatorColorClass = 'bg-rose-500 ring-2 ring-rose-200';
                }

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleDayClick(day)}
                    className={`p-2.5 text-left transition-all flex flex-col justify-between min-h-[85px] cursor-pointer group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-primary)] ${cellColorClass}`}
                    aria-label={`Jour ${day} : ${
                      dayState.statutGlobal === 'DISPONIBLE'
                        ? 'Disponible'
                        : dayState.statutGlobal === 'PARTIEL'
                          ? 'Partiellement réservé'
                          : 'Occupé'
                    }. Cliquez pour afficher le récapitulatif des créneaux.`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full transition-colors ${
                          isToday
                            ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                            : isWeekend
                              ? 'text-slate-800'
                              : 'text-slate-700'
                        }`}
                      >
                        {day}
                      </span>

                      {/* Indicateur coloré discret sans aucun texte "Libre" */}
                      <span
                        className={`w-2.5 h-2.5 rounded-full transition-transform group-hover:scale-125 shrink-0 ${indicatorColorClass}`}
                        title={
                          dayState.statutGlobal === 'DISPONIBLE'
                            ? 'Salle disponible'
                            : dayState.statutGlobal === 'PARTIEL'
                              ? 'Créneau partiellement occupé'
                              : 'Créneau occupé'
                        }
                      />
                    </div>

                    {/* Barre de synthèse visuelle des salles pour ce jour */}
                    <div className="mt-2 space-y-1">
                      {selectedRoomId === 'all' && dayState.total > 0 && (
                        <div className="flex items-center justify-between text-xxs text-slate-500">
                          <span className="text-xxs font-medium text-slate-600">
                            {dayState.disponiblesCount}/{dayState.total} disp.
                          </span>
                          <span className="text-xxs opacity-0 group-hover:opacity-100 text-[var(--theme-primary)] font-semibold transition-opacity">
                            Voir
                          </span>
                        </div>
                      )}

                      {selectedRoomId !== 'all' && (
                        <div className="text-xxs font-medium">
                          {dayState.statutGlobal === 'DISPONIBLE' && (
                            <span className="inline-block w-full h-1.5 rounded-full bg-emerald-400" />
                          )}
                          {dayState.statutGlobal === 'PARTIEL' && (
                            <span className="inline-block w-full h-1.5 rounded-full bg-amber-400" />
                          )}
                          {dayState.statutGlobal === 'OCCUPE' && (
                            <span className="inline-block w-full h-1.5 rounded-full bg-rose-400" />
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Panneau contextuel de détail par jour cliqué (sans données nominatives) */}
        {selectedDayDetails && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider">
                  Disponibilité des espaces
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Journée du {selectedDayDetails.dayNumber} {formatMonthHeader(currentDate)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayDetails(null)}
                className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
              >
                Fermer
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {selectedDayDetails.roomStates.map(room => {
                let badgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                let label = 'Disponible toute la journée';

                if (room.statut === 'PARTIEL') {
                  badgeClass = 'bg-amber-50 text-amber-800 border-amber-200';
                  label = 'Option temporaire / Créneau partiel';
                } else if (room.statut === 'OCCUPE') {
                  badgeClass = 'bg-rose-50 text-rose-800 border-rose-200';
                  label = 'Occupé / Non disponible';
                }

                return (
                  <div
                    key={room.roomId}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <h4 className="text-xs font-bold text-slate-900 truncate">
                          {room.roomNom}
                        </h4>
                        <span
                          className={`text-xxs px-2 py-0.5 rounded-full font-semibold border shrink-0 ${badgeClass}`}
                        >
                          {label}
                        </span>
                      </div>
                      <p className="text-xxs text-slate-500">
                        Capacité : {room.capaciteAssise || 'Non renseignée'} assises &bull;{' '}
                        {room.capaciteDebout || 'Non renseignée'} debout
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
                      {room.statut === 'DISPONIBLE' ? (
                        <Link href={`/salles/${room.roomId}`}>
                          <Button size="sm" variant="primary" className="text-xxs py-1 h-7">
                            Demander cette salle <ArrowRight className="w-3 h-3 ml-1" />
                          </Button>
                        </Link>
                      ) : (
                        <span className="text-xxs text-slate-400 italic">
                          Créneau non réservable
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
