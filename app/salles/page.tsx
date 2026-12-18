'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Select } from '@/src/ui/components/Select';
import { Checkbox } from '@/src/ui/components/Checkbox';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import { Pagination } from '@/src/ui/components/Pagination';
import { apiClient } from '@/src/frontend/services/api-client';
import { useCommuneConfig } from '@/src/ui/commune/CommuneConfigProvider';
import {
  Search,
  SlidersHorizontal,
  LayoutGrid,
  List,
  ArrowRight,
  AlertCircle,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

interface RoomData {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  adresse: string;
  codePostal: string;
  ville: string;
  capaciteDebout: number;
  capaciteAssise: number;
  surfaceM2: number;
  accesPmr: boolean;
  cuisineEquipee: boolean;
  climatisation: boolean;
  parking: boolean;
  sonoVideo: boolean;
  actif: boolean;
  photos?: Array<{
    id?: string;
    room_id?: string;
    document_id?: string;
    storage_uri?: string;
    legende?: string | null;
    is_principale?: boolean;
    ordre?: number;
  }>;
}

function normalizeRoom(r: any): RoomData {
  return {
    id: r.id,
    code: r.code,
    nom: r.nom,
    description: r.description,
    adresse: r.adresse,
    codePostal: r.code_postal ?? r.codePostal ?? '',
    ville: r.ville ?? '',
    capaciteDebout: Number(r.capacite_debout ?? r.capaciteDebout ?? 0),
    capaciteAssise: Number(r.capacite_assise ?? r.capaciteAssise ?? 0),
    surfaceM2: Number(r.surface_m2 ?? r.surfaceM2 ?? 0),
    accesPmr: Boolean(r.acces_pmr ?? r.accesPmr),
    cuisineEquipee: Boolean(r.cuisine_equipee ?? r.cuisineEquipee),
    climatisation: Boolean(r.climatisation),
    parking: Boolean(r.parking),
    sonoVideo: Boolean(r.sono_video ?? r.sonoVideo),
    actif: Boolean(r.actif),
    photos: r.photos || [],
  };
}

function getRoomPhotoUri(room: RoomData): string {
  if (room.photos && room.photos.length > 0) {
    const main = room.photos.find(p => p.is_principale);
    if (main?.storage_uri) return main.storage_uri;
    if (room.photos[0]?.storage_uri) return room.photos[0].storage_uri;
  }
  return 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80';
}

interface RoomTariffState {
  residentPrice: number | null;
  extPrice: number | null;
  loading: boolean;
  error: boolean;
}

export default function SallesListPage() {
  const { commune } = useCommuneConfig();
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [tariffsByRoom, setTariffsByRoom] = useState<Record<string, RoomTariffState>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [onlyPmr, setOnlyPmr] = useState(false);
  const [onlyKitchen, setOnlyKitchen] = useState(false);
  const [onlySono, setOnlySono] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const loadTariffsForRooms = (roomList: RoomData[]) => {
    if (roomList.length === 0) {
      setTariffsByRoom({});
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const initialTariffs: Record<string, RoomTariffState> = {};
    roomList.forEach(r => {
      initialTariffs[r.id] = { residentPrice: null, extPrice: null, loading: true, error: false };
    });
    setTariffsByRoom(initialTariffs);

    const roomIdsParam = roomList.map(r => r.id).join(',');
    apiClient
      .get<any[]>(
        `/api/tariffs/rooms/batch?roomIds=${roomIdsParam}&userProfileTypes=PARTICULIER_RESIDENT,PARTICULIER_EXTERIEUR&uniteTarification=JOURNEE&date=${today}`,
      )
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const map: Record<string, { residentPrice: number | null; extPrice: number | null }> = {};
          res.data.forEach(t => {
            if (t.room_id) {
              if (!map[t.room_id]) {
                map[t.room_id] = { residentPrice: null, extPrice: null };
              }
              const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
              const price = centimes / 100;
              if (t.user_profile_type === 'PARTICULIER_RESIDENT') {
                map[t.room_id].residentPrice = price;
              } else if (t.user_profile_type === 'PARTICULIER_EXTERIEUR') {
                map[t.room_id].extPrice = price;
              }
            }
          });

          setTariffsByRoom(prev => {
            const next = { ...prev };
            roomList.forEach(r => {
              const rTariff = map[r.id];
              next[r.id] = {
                residentPrice: rTariff ? rTariff.residentPrice : null,
                extPrice: rTariff ? rTariff.extPrice : null,
                loading: false,
                error: false,
              };
            });
            return next;
          });
        } else {
          setTariffsByRoom(prev => {
            const next = { ...prev };
            roomList.forEach(r => {
              next[r.id] = { residentPrice: null, extPrice: null, loading: false, error: false };
            });
            return next;
          });
        }
      })
      .catch(() => {
        setTariffsByRoom(prev => {
          const next = { ...prev };
          roomList.forEach(r => {
            next[r.id] = { residentPrice: null, extPrice: null, loading: false, error: true };
          });
          return next;
        });
      });
  };

  const loadRooms = () => {
    setIsLoading(true);
    setError(null);
    apiClient
      .get<any[]>('/api/rooms')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const normalized = res.data.map(normalizeRoom);
          setRooms(normalized);
          loadTariffsForRooms(normalized);
        } else {
          setError(res.error?.message || 'Impossible de charger la liste des salles municipales');
        }
      })
      .catch(() => {
        setError('Erreur de communication avec le serveur');
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any[]>('/api/rooms')
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          const normalized = res.data.map(normalizeRoom);
          setRooms(normalized);
          loadTariffsForRooms(normalized);
        } else {
          setError(res.error?.message || 'Impossible de charger la liste des salles municipales');
        }
      })
      .catch(() => {
        if (isMounted) setError('Erreur de communication avec le serveur');
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Tri et pagination
  type RoomSortField = 'nom' | 'equipements' | 'capacite' | 'surface' | 'tarif' | 'statut';
  type SortDirection = 'asc' | 'desc';
  const [sortField, setSortField] = useState<RoomSortField>('nom');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 9;

  const handleSort = (field: RoomSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setCurrentPage(1);
  };

  const filteredRooms = useMemo(() => {
    return rooms.filter(room => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const match =
          room.nom.toLowerCase().includes(q) ||
          room.adresse.toLowerCase().includes(q) ||
          room.ville.toLowerCase().includes(q) ||
          (room.description && room.description.toLowerCase().includes(q));
        if (!match) return false;
      }
      if (minCapacity && room.capaciteAssise < parseInt(minCapacity, 10)) return false;
      if (onlyPmr && !room.accesPmr) return false;
      if (onlyKitchen && !room.cuisineEquipee) return false;
      if (onlySono && !room.sonoVideo) return false;
      return true;
    });
  }, [rooms, searchQuery, minCapacity, onlyPmr, onlyKitchen, onlySono]);

  const sortedRooms = useMemo(() => {
    return [...filteredRooms].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'nom': {
          comparison = a.nom.localeCompare(b.nom, 'fr');
          if (comparison === 0) comparison = (a.ville || '').localeCompare(b.ville || '', 'fr');
          break;
        }
        case 'equipements': {
          const scoreA = (a.accesPmr ? 4 : 0) + (a.cuisineEquipee ? 2 : 0) + (a.sonoVideo ? 1 : 0);
          const scoreB = (b.accesPmr ? 4 : 0) + (b.cuisineEquipee ? 2 : 0) + (b.sonoVideo ? 1 : 0);
          comparison = scoreA - scoreB;
          break;
        }
        case 'capacite': {
          comparison = (a.capaciteAssise || 0) - (b.capaciteAssise || 0);
          if (comparison === 0) comparison = (a.capaciteDebout || 0) - (b.capaciteDebout || 0);
          break;
        }
        case 'surface': {
          comparison = (a.surfaceM2 || 0) - (b.surfaceM2 || 0);
          break;
        }
        case 'tarif': {
          const priceA = tariffsByRoom[a.id]?.residentPrice ?? -1;
          const priceB = tariffsByRoom[b.id]?.residentPrice ?? -1;
          comparison = priceA - priceB;
          break;
        }
        case 'statut': {
          comparison = a.actif === b.actif ? 0 : a.actif ? -1 : 1;
          break;
        }
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredRooms, sortField, sortDirection, tariffsByRoom]);

  const totalPages = Math.ceil(sortedRooms.length / pageSize);
  const safeCurrentPage = totalPages > 0 ? Math.min(Math.max(1, currentPage), totalPages) : 1;

  const paginatedRooms = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return sortedRooms.slice(start, start + pageSize);
  }, [sortedRooms, safeCurrentPage, pageSize]);

  return (
    <PublicLayout
      breadcrumbs={[{ label: 'Salles & Espaces municipaux', href: '/salles', isCurrent: true }]}
    >
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Catalogue des Salles &amp; Espaces Municipaux
            </h1>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Consultez l&apos;ensemble du parc communal ({commune.nomCommune}). Chaque équipement
              est soumis aux délibérations tarifaires du Conseil Municipal.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">
              <strong className="text-slate-800">{filteredRooms.length}</strong> salle(s) trouvée(s)
            </span>
            <div className="border-l border-slate-300 pl-2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Affichage en grille de cartes"
                aria-pressed={viewMode === 'grid'}
                className={`p-1.5 rounded-lg border text-xs cursor-pointer transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                  viewMode === 'grid'
                    ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Affichage en liste tabulaire"
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-lg border text-xs cursor-pointer transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                  viewMode === 'table'
                    ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Filters Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <SlidersHorizontal className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
            <span>Critères de recherche et caractéristiques techniques</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Input
              aria-label="Rechercher une salle communale par nom ou adresse"
              placeholder="Rechercher par nom, adresse..."
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              leftIcon={<Search className="w-4 h-4" aria-hidden="true" />}
            />

            <Select
              aria-label="Filtrer par capacité assise minimale"
              value={minCapacity}
              onChange={e => {
                setMinCapacity(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Capacité assise minimale"
              options={[
                { value: '', label: 'Toute capacité' },
                { value: '50', label: 'Au moins 50 personnes' },
                { value: '100', label: 'Au moins 100 personnes' },
                { value: '200', label: 'Au moins 200 personnes' },
              ]}
            />

            <div className="flex flex-col justify-center gap-2 pt-1 sm:pt-0">
              <Checkbox
                id="filter-pmr"
                label="Accès PMR garanti"
                checked={onlyPmr}
                onChange={e => {
                  setOnlyPmr(e.target.checked);
                  setCurrentPage(1);
                }}
              />
              <Checkbox
                id="filter-kitchen"
                label="Cuisine équipée"
                checked={onlyKitchen}
                onChange={e => {
                  setOnlyKitchen(e.target.checked);
                  setCurrentPage(1);
                }}
              />
            </div>

            <div className="flex flex-col justify-center gap-2 pt-1 sm:pt-0">
              <Checkbox
                id="filter-sono"
                label="Sonorisation &amp; Vidéo"
                checked={onlySono}
                onChange={e => {
                  setOnlySono(e.target.checked);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>
        </div>

        {/* Content: Loading, Error, Grid or Table */}
        {isLoading ? (
          viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <Card key={i} className="flex flex-col animate-pulse overflow-hidden">
                  <div className="h-48 bg-slate-200" />
                  <CardContent className="p-5 space-y-4">
                    <div className="space-y-2">
                      <div className="h-4 bg-slate-200 rounded w-1/3" />
                      <div className="h-5 bg-slate-200 rounded w-3/4" />
                      <div className="h-3 bg-slate-100 rounded w-full" />
                    </div>
                    <div className="h-12 bg-slate-100 rounded" />
                    <div className="flex justify-between items-center pt-2">
                      <div className="h-3 bg-slate-100 rounded w-1/4" />
                      <div className="h-8 bg-slate-200 rounded w-24" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-pulse">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="h-12 bg-slate-100 rounded-lg" />
              ))}
            </div>
          )
        ) : error ? (
          <div className="p-6 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-semibold text-sm">Chargement des salles impossible</p>
                <p className="text-xs text-amber-700">{error}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={loadRooms}>
              Réessayer
            </Button>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
            <p className="font-medium text-slate-800">
              Aucune salle municipale ne correspond à vos critères
            </p>
            <p className="text-xs text-slate-400">
              Modifiez vos filtres de recherche ou réinitialisez les critères.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setMinCapacity('');
                setOnlyPmr(false);
                setOnlyKitchen(false);
                setOnlySono(false);
                setCurrentPage(1);
              }}
            >
              Réinitialiser les critères
            </Button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {paginatedRooms.map(room => {
                const photoUri = getRoomPhotoUri(room);
                const tariffState = tariffsByRoom[room.id];

                return (
                  <Card
                    key={room.id}
                    className="group hover:shadow-md transition-shadow flex flex-col"
                  >
                    <Link
                      href={`/salles/${room.id}`}
                      prefetch={true}
                      className="block relative h-48 w-full overflow-hidden bg-slate-100 cursor-pointer"
                      title={`Voir le détail de la salle ${room.nom}`}
                      aria-label={`Voir le détail de la salle ${room.nom}`}
                    >
                      <Image
                        src={photoUri}
                        alt={`Photographie de la salle municipale ${room.nom}`}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        referrerPolicy="no-referrer"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-3 left-3 z-10 pointer-events-none">
                        <StatusBadge status={room.actif ? 'disponible' : 'maintenance'} />
                      </div>
                      <div className="absolute bottom-3 right-3 z-10 bg-slate-900/80 backdrop-blur-xs text-white text-xxs font-bold px-2 py-0.5 rounded pointer-events-none">
                        {room.codePostal} {room.ville}
                      </div>
                    </Link>

                    <CardContent className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          {room.accesPmr && (
                            <span className="text-xxs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                              PMR
                            </span>
                          )}
                          {room.cuisineEquipee && (
                            <span className="text-xxs px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                              Cuisine
                            </span>
                          )}
                          {room.sonoVideo && (
                            <span className="text-xxs px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold border border-purple-200">
                              Sono / Vidéo
                            </span>
                          )}
                          {room.climatisation && (
                            <span className="text-xxs px-2 py-0.5 rounded bg-cyan-50 text-cyan-700 font-semibold border border-cyan-200">
                              Clim
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-slate-900 tracking-tight group-hover:text-[var(--theme-primary)] transition-colors mt-0.5">
                          <Link
                            href={`/salles/${room.id}`}
                            prefetch={true}
                            className="hover:underline"
                          >
                            {room.nom}
                          </Link>
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                          {room.description || `Espace communal géré par ${commune.nomCommune}.`}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 text-center text-xs">
                        <div>
                          <span className="text-slate-600 text-xxs block">Assis</span>
                          <strong className="text-slate-800">{room.capaciteAssise}</strong>
                        </div>
                        <div>
                          <span className="text-slate-600 text-xxs block">Surface</span>
                          <strong className="text-slate-800">{room.surfaceM2} m²</strong>
                        </div>
                        <div>
                          <span className="text-slate-600 text-xxs block">Jour (Résident)</span>
                          {tariffState?.loading ? (
                            <span className="inline-flex items-center justify-center text-slate-500">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              <span className="sr-only">Chargement du tarif</span>
                            </span>
                          ) : tariffState?.residentPrice !== null &&
                            tariffState?.residentPrice !== undefined ? (
                            <strong className="text-[var(--theme-primary)] font-bold">
                              {tariffState.residentPrice} €
                            </strong>
                          ) : (
                            <span className="text-[10px] text-slate-600 font-normal leading-tight block">
                              tarif non disponible pour ce profil
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-xxs text-slate-600">
                          {tariffState?.loading ? (
                            <span className="text-slate-500">Extérieurs : chargement...</span>
                          ) : tariffState?.extPrice !== null &&
                            tariffState?.extPrice !== undefined ? (
                            `Extérieurs : ${tariffState.extPrice} €`
                          ) : (
                            'Extérieurs : tarif non disponible pour ce profil'
                          )}
                        </span>
                        <Link href={`/salles/${room.id}`} prefetch={true}>
                          <Button
                            variant="outline"
                            size="sm"
                            rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                          >
                            Détails &amp; Réservation
                          </Button>
                        </Link>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <Pagination
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={sortedRooms.length}
              pageSize={pageSize}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <Table caption="Liste synthétique des salles municipales">
              <TableHeader>
                <TableRow>
                  <TableHead
                    aria-sort={
                      sortField === 'nom'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('nom')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par salle et adresse"
                    >
                      <span>Salle &amp; Adresse</span>
                      {sortField === 'nom' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'equipements'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('equipements')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par équipements"
                    >
                      <span>Équipements</span>
                      {sortField === 'equipements' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'capacite'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('capacite')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par capacité"
                    >
                      <span>Capacité</span>
                      {sortField === 'capacite' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'surface'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('surface')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par surface"
                    >
                      <span>Surface</span>
                      {sortField === 'surface' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'tarif'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('tarif')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par tarif jour résident"
                    >
                      <span>Tarif Jour Résident</span>
                      {sortField === 'tarif' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'statut'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('statut')}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden focus-visible:underline"
                      title="Trier par statut"
                    >
                      <span>Statut</span>
                      {sortField === 'statut' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowDown
                            className="w-3.5 h-3.5 text-[var(--theme-primary)]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRooms.map(room => {
                  const tariffState = tariffsByRoom[room.id];

                  return (
                    <TableRow key={room.id}>
                      <TableCell>
                        <p className="font-bold text-slate-900 text-xs">{room.nom}</p>
                        <p className="text-xxs text-slate-400">
                          {room.adresse}, {room.codePostal} {room.ville}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1">
                          {room.accesPmr && (
                            <span className="text-emerald-700 font-medium text-xxs">PMR</span>
                          )}
                          {room.cuisineEquipee && (
                            <span className="text-blue-700 font-medium text-xxs">
                              &bull; Cuisine
                            </span>
                          )}
                          {room.sonoVideo && (
                            <span className="text-purple-700 font-medium text-xxs">
                              &bull; Sono
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-medium text-slate-800">
                          {room.capaciteAssise} assises
                        </span>
                        <span className="text-slate-400 text-xxs block">
                          ({room.capaciteDebout} debout)
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-medium">{room.surfaceM2} m²</TableCell>
                      <TableCell className="text-xs">
                        {tariffState?.loading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                        ) : tariffState?.residentPrice !== null &&
                          tariffState?.residentPrice !== undefined ? (
                          <span className="font-bold text-[var(--theme-primary)]">
                            {tariffState.residentPrice} €
                          </span>
                        ) : (
                          <span className="text-xxs text-slate-500 font-normal italic">
                            tarif non disponible pour ce profil
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={room.actif ? 'disponible' : 'maintenance'} size="sm" />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href={`/salles/${room.id}`} prefetch={true}>
                          <Button size="sm" variant="outline">
                            Voir la fiche
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={sortedRooms.length}
              pageSize={pageSize}
            />
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
