/**
 * =============================================================================
 * PubliLoc — Portail Usagers & Administrés (Accueil)
 * Point d'entrée principal de l'application
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { apiClient } from '@/src/frontend/services/api-client';
import { useCommuneConfig, formatShortCommuneName } from '@/src/ui/commune/CommuneConfigProvider';
import {
  Search,
  Building2,
  CheckCircle2,
  ArrowRight,
  Shield,
  FileText,
  KeyRound,
  Sparkles,
  Loader2,
  AlertCircle,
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
  price: number | null;
  loading: boolean;
  error: boolean;
}

export default function HomePage() {
  const { commune } = useCommuneConfig();
  const shortCommuneName = formatShortCommuneName(commune.nomCommune);
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [tariffsByRoom, setTariffsByRoom] = useState<Record<string, RoomTariffState>>({});
  const [selectedFilter, setSelectedFilter] = useState<string>('Tous');

  const filterOptions = ['Tous', 'Accès PMR', 'Cuisine équipée', 'Sono & Vidéo', 'Climatisation'];

  const loadTariffsForRooms = (roomList: RoomData[]) => {
    if (roomList.length === 0) {
      setTariffsByRoom({});
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const initialTariffs: Record<string, RoomTariffState> = {};
    roomList.forEach(r => {
      initialTariffs[r.id] = { price: null, loading: true, error: false };
    });
    setTariffsByRoom(initialTariffs);

    const roomIdsParam = roomList.map(r => r.id).join(',');
    apiClient
      .get<any[]>(
        `/api/tariffs/rooms/batch?roomIds=${roomIdsParam}&userProfileTypes=PARTICULIER_RESIDENT&uniteTarification=JOURNEE&date=${today}`,
      )
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const tariffMap: Record<string, number> = {};
          res.data.forEach(t => {
            if (t.room_id) {
              const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
              tariffMap[t.room_id] = centimes / 100;
            }
          });

          setTariffsByRoom(prev => {
            const next = { ...prev };
            roomList.forEach(r => {
              const price = tariffMap[r.id] !== undefined ? tariffMap[r.id] : null;
              next[r.id] = { price, loading: false, error: false };
            });
            return next;
          });
        } else {
          setTariffsByRoom(prev => {
            const next = { ...prev };
            roomList.forEach(r => {
              next[r.id] = { price: null, loading: false, error: false };
            });
            return next;
          });
        }
      })
      .catch(() => {
        setTariffsByRoom(prev => {
          const next = { ...prev };
          roomList.forEach(r => {
            next[r.id] = { price: null, loading: false, error: true };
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
          setError(res.error?.message || 'Impossible de charger les salles municipales');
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
          setError(res.error?.message || 'Impossible de charger les salles municipales');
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

  const filteredRooms = rooms.filter(room => {
    if (selectedFilter === 'Accès PMR' && !room.accesPmr) return false;
    if (selectedFilter === 'Cuisine équipée' && !room.cuisineEquipee) return false;
    if (selectedFilter === 'Sono & Vidéo' && !room.sonoVideo) return false;
    if (selectedFilter === 'Climatisation' && !room.climatisation) return false;
    return true;
  });

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative rounded-3xl overflow-hidden bg-slate-900 text-white mb-12 shadow-sm border border-slate-800">
        <div className="absolute inset-0 bg-linear-to-r from-slate-950 via-slate-900/90 to-slate-900/40 z-10" />
        <div
          className="absolute inset-0 bg-cover bg-center opacity-30 mix-blend-overlay"
          style={{
            backgroundImage:
              'url(https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1600&q=80)',
          }}
          aria-hidden="true"
        />

        <div className="relative z-20 px-6 py-12 sm:px-12 sm:py-16 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--theme-primary)]/20 border border-[var(--theme-primary-border)] text-emerald-300 text-xs font-semibold mb-4">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Service Public &bull; {commune.nomCommune}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Réservez vos salles et équipements communaux
          </h1>

          <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
            Particuliers, associations et entreprises : découvrez les espaces mis à disposition par
            la collectivité. Consultez les disponibilités en temps réel et transmettez votre demande
            en ligne.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/salles" prefetch={true}>
              <Button size="lg" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Découvrir les 5 salles
              </Button>
            </Link>
            <Link href="/calendrier" prefetch={true}>
              <Button
                variant="outline"
                size="lg"
                className="bg-white text-black border-slate-200 hover:bg-slate-900 hover:text-white hover:border-slate-900 focus-visible:bg-slate-900 focus-visible:text-white active:bg-slate-950 active:text-white shadow-2xs font-semibold transition-colors"
              >
                Consulter les disponibilités
              </Button>
            </Link>
          </div>
        </div>

        {/* Quick Filter Bar */}
        <div
          role="group"
          aria-label="Filtres rapides des équipements"
          className="relative z-20 bg-slate-950/80 border-t border-slate-800 p-4 sm:px-12 flex flex-wrap items-center justify-between gap-4 text-xs"
        >
          <div className="flex items-center gap-2 text-slate-300">
            <Search className="w-4 h-4 text-slate-400" aria-hidden="true" />
            <span className="font-medium">Filtrer les équipements :</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filterOptions.map(cat => (
              <button
                key={cat}
                type="button"
                aria-pressed={selectedFilter === cat}
                onClick={() => setSelectedFilter(cat)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                  selectedFilter === cat
                    ? 'bg-[var(--theme-primary)] text-white font-semibold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Rooms Section */}
      <section className="space-y-6 mb-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--theme-primary)] uppercase tracking-wider">
              <Building2 className="w-4 h-4" aria-hidden="true" />
              <span>Patrimoine Communal</span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
              Salles disponibles à la location
            </h2>
          </div>

          <Link
            href="/salles"
            prefetch={true}
            className="text-xs font-semibold text-[var(--theme-primary)] hover:underline inline-flex items-center gap-1"
          >
            <span>Voir toutes les salles</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Room Cards Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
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
        ) : error ? (
          <div className="p-6 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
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
          <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200 text-slate-500 text-sm">
            Aucune salle municipale ne correspond aux critères sélectionnés.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredRooms.slice(0, 3).map(room => {
              const photoUri = getRoomPhotoUri(room);
              const tariffState = tariffsByRoom[room.id];

              return (
                <Card
                  key={room.id}
                  className="group hover:shadow-md transition-shadow flex flex-col"
                >
                  {/* Card Image */}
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
                    <div className="absolute bottom-3 right-3 z-10 bg-slate-900/80 backdrop-blur-xs text-white text-xxs font-bold px-2.5 py-1 rounded-md pointer-events-none">
                      {room.codePostal} {room.ville}
                    </div>
                  </Link>

                  {/* Card Body */}
                  <CardContent className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1 mb-1">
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
                            Sono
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
                      <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                        {room.description || 'Espace communal géré par la ville.'}
                      </p>
                    </div>

                    {/* Key specs */}
                    <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 text-center text-xs">
                      <div>
                        <span className="text-slate-600 text-xxs block">Assis</span>
                        <strong className="text-slate-800">{room.capaciteAssise} pers.</strong>
                      </div>
                      <div>
                        <span className="text-slate-600 text-xxs block">Surface</span>
                        <strong className="text-slate-800">{room.surfaceM2} m²</strong>
                      </div>
                      <div>
                        <span className="text-slate-600 text-xxs block">Tarif jour</span>
                        {tariffState?.loading ? (
                          <span className="inline-flex items-center justify-center text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            <span className="sr-only">Chargement du tarif</span>
                          </span>
                        ) : tariffState?.price !== null && tariffState?.price !== undefined ? (
                          <strong className="text-slate-800 font-bold">
                            {tariffState.price} €*
                          </strong>
                        ) : (
                          <span className="text-[10px] text-slate-600 font-normal leading-tight block">
                            tarif non disponible pour ce profil
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xxs text-slate-600 italic">
                        *Tarif résident {shortCommuneName}
                      </span>
                      <Link href={`/salles/${room.id}`} prefetch={true}>
                        <Button
                          variant="outline"
                          size="sm"
                          rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                        >
                          Consulter
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* 3-Step Citizen Workflow */}
      <section className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200/80 mb-16 shadow-2xs">
        <div className="max-w-2xl mx-auto text-center mb-10">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--theme-primary)]">
            Démarche Citoyenne Simplifiée
          </span>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
            Comment réserver une salle municipale ?
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-2">
            {commune.nomCommune} met en œuvre un processus transparent et encadré par le règlement
            intérieur communal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
          {/* Step 1 */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-bold text-lg shadow-2xs">
              <Search className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">1. Choisissez votre espace</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Consultez les fiches techniques, les capacités maximales et le calendrier des
              disponibilités en ligne.
            </p>
          </div>

          {/* Step 2 */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-bold text-lg shadow-2xs">
              <FileText className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">2. Déposez votre demande</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Précisez l&apos;événement, le nombre de participants et les options de matériel
              (vidéoprojecteur, tables, sono).
            </p>
          </div>

          {/* Step 3 */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center font-bold text-lg shadow-2xs">
              <KeyRound className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              3. Instruction &amp; Remise des clés
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Le service des fêtes et cérémonies étudie votre dossier, valide la convention et vous
              remet les clés le vendredi.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-8 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>Tarification préférentielle pour les résidents et associations locales</span>
          </div>

          <Link href="/inscription" prefetch={true}>
            <Button size="sm">Créer un compte demandeur</Button>
          </Link>
        </div>
      </section>

      {/* Quick shortcuts for testing manager & admin */}
      <section className="bg-slate-100 rounded-2xl p-6 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900">Accès Démonstration Collectivité</h3>
            <p className="text-xxs text-slate-600">
              Accédez directement aux interfaces de gestion des réservations et au sélecteur des 8
              thèmes visuels.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link href="/gestionnaire" prefetch={true}>
            <Button variant="outline" size="sm">
              Espace Gestionnaire
            </Button>
          </Link>
          <Link href="/admin" prefetch={true}>
            <Button size="sm">Admin &amp; 8 Thèmes</Button>
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
