'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Textarea } from '@/src/ui/components/Textarea';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { Modal } from '@/src/ui/components/Modal';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { Pagination } from '@/src/ui/components/Pagination';
import { useCommuneConfig, formatShortCommuneName } from '@/src/ui/commune/CommuneConfigProvider';
import {
  Plus,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Edit,
  Eye,
  MapPin,
  Users,
  Maximize2,
  Tv,
  Utensils,
  Wind,
  Car,
  Power,
  ShieldAlert,
  Search,
  RotateCcw,
  Filter,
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
}

interface RoomFormData {
  code: string;
  nom: string;
  description: string;
  adresse: string;
  codePostal: string;
  ville: string;
  capaciteDebout: string;
  capaciteAssise: string;
  surfaceM2: string;
  accesPmr: boolean;
  cuisineEquipee: boolean;
  climatisation: boolean;
  parking: boolean;
  sonoVideo: boolean;
  actif: boolean;
}

const DEFAULT_ROOM_FORM: RoomFormData = {
  code: '',
  nom: '',
  description: '',
  adresse: '',
  codePostal: '',
  ville: '',
  capaciteDebout: '0',
  capaciteAssise: '50',
  surfaceM2: '100',
  accesPmr: true,
  cuisineEquipee: false,
  climatisation: false,
  parking: true,
  sonoVideo: false,
  actif: true,
};

function normalizeRoom(r: any): RoomData {
  return {
    id: r.id,
    code: r.code,
    nom: r.nom,
    description: r.description ?? null,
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
  };
}

interface RoomTariffState {
  resPrice: number | null;
  extPrice: number | null;
  loading: boolean;
  error: boolean;
}

export default function RoomsManagementPage() {
  const toast = useToast();
  const { commune } = useCommuneConfig();
  const defaultCity = formatShortCommuneName(commune.nomCommune);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [tariffsByRoom, setTariffsByRoom] = useState<Record<string, RoomTariffState>>({});

  // Filtres d'état opérationnel et recherche
  const [statusFilter, setStatusFilter] = useState<'TOUS' | 'ACTIF' | 'INACTIF'>('TOUS');
  const [searchQuery, setSearchQuery] = useState<string>('');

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

  // View & Edit Modal state
  const [selectedRoom, setSelectedRoom] = useState<RoomData | null>(null);
  const [roomModalView, setRoomModalView] = useState<'details' | 'edit'>('details');
  const [editFormData, setEditFormData] = useState<RoomFormData>(DEFAULT_ROOM_FORM);
  const [editFormErrors, setEditFormErrors] = useState<Record<string, string>>({});
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [editApiError, setEditApiError] = useState<string | null>(null);
  const [isTogglingActif, setIsTogglingActif] = useState<boolean>(false);

  // Create Room Modal state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createFormData, setCreateFormData] = useState<RoomFormData>(DEFAULT_ROOM_FORM);
  const [createFormErrors, setCreateFormErrors] = useState<Record<string, string>>({});
  const [isSavingCreate, setIsSavingCreate] = useState<boolean>(false);
  const [createApiError, setCreateApiError] = useState<string | null>(null);

  const loadTariffsForRooms = (roomList: RoomData[]) => {
    const today = new Date().toISOString().split('T')[0];
    const initialTariffs: Record<string, RoomTariffState> = {};
    roomList.forEach(r => {
      initialTariffs[r.id] = { resPrice: null, extPrice: null, loading: true, error: false };
    });
    setTariffsByRoom(initialTariffs);

    roomList.forEach(r => {
      Promise.all([
        apiClient.get<any[]>(
          `/api/tariffs/rooms/${r.id}?userProfileType=PARTICULIER_RESIDENT&uniteTarification=JOURNEE&date=${today}`,
        ),
        apiClient.get<any[]>(
          `/api/tariffs/rooms/${r.id}?userProfileType=PARTICULIER_EXTERIEUR&uniteTarification=JOURNEE&date=${today}`,
        ),
      ])
        .then(([resRes, extRes]) => {
          let resPrice: number | null = null;
          let extPrice: number | null = null;

          if (resRes.success && Array.isArray(resRes.data) && resRes.data.length > 0) {
            const t = resRes.data[0];
            const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
            resPrice = centimes / 100;
          }

          if (extRes.success && Array.isArray(extRes.data) && extRes.data.length > 0) {
            const t = extRes.data[0];
            const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
            extPrice = centimes / 100;
          }

          setTariffsByRoom(prev => ({
            ...prev,
            [r.id]: { resPrice, extPrice, loading: false, error: false },
          }));
        })
        .catch(() => {
          setTariffsByRoom(prev => ({
            ...prev,
            [r.id]: { resPrice: null, extPrice: null, loading: false, error: true },
          }));
        });
    });
  };

  const loadRooms = () => {
    setIsLoading(true);
    setError(null);
    apiClient
      .get<any[]>('/api/rooms?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const normalized = res.data.map(normalizeRoom);
          setRooms(normalized);
          loadTariffsForRooms(normalized);
          // Refresh selectedRoom if open
          if (selectedRoom) {
            const updated = normalized.find(r => r.id === selectedRoom.id);
            if (updated) setSelectedRoom(updated);
          }
        } else {
          setError(res.error?.message || 'Impossible de charger l’inventaire des salles');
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
    if (userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR') {
      apiClient
        .get<any[]>('/api/rooms?activesUniquement=false')
        .then(res => {
          if (!isMounted) return;
          if (res.success && Array.isArray(res.data)) {
            const normalized = res.data.map(normalizeRoom);
            setRooms(normalized);
            loadTariffsForRooms(normalized);
          } else {
            setError(res.error?.message || 'Impossible de charger l’inventaire des salles');
          }
        })
        .catch(() => {
          if (isMounted) setError('Erreur de communication avec le serveur');
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
    }

    return () => {
      isMounted = false;
    };
  }, [userRole]);

  // Open Room Details Modal
  const handleOpenRoomDetails = (room: RoomData) => {
    setSelectedRoom(room);
    setRoomModalView('details');
    setEditApiError(null);
    setEditFormErrors({});
  };

  // Switch to Room Edit View
  const handleSwitchToEdit = () => {
    if (!selectedRoom) return;
    setEditFormData({
      code: selectedRoom.code,
      nom: selectedRoom.nom,
      description: selectedRoom.description || '',
      adresse: selectedRoom.adresse,
      codePostal: selectedRoom.codePostal,
      ville: selectedRoom.ville,
      capaciteDebout: String(selectedRoom.capaciteDebout),
      capaciteAssise: String(selectedRoom.capaciteAssise),
      surfaceM2: String(selectedRoom.surfaceM2),
      accesPmr: selectedRoom.accesPmr,
      cuisineEquipee: selectedRoom.cuisineEquipee,
      climatisation: selectedRoom.climatisation,
      parking: selectedRoom.parking,
      sonoVideo: selectedRoom.sonoVideo,
      actif: selectedRoom.actif,
    });
    setEditFormErrors({});
    setEditApiError(null);
    setRoomModalView('edit');
  };

  // Validate Form data according to backend Zod rules
  const validateForm = (
    data: RoomFormData,
  ): { errors: Record<string, string>; isValid: boolean } => {
    const errors: Record<string, string> = {};

    if (!data.code.trim()) {
      errors.code = 'Le code de la salle est obligatoire';
    } else if (data.code.trim().length > 50) {
      errors.code = 'Le code ne peut excéder 50 caractères';
    }

    if (!data.nom.trim()) {
      errors.nom = 'Le nom de la salle est obligatoire';
    } else if (data.nom.trim().length > 150) {
      errors.nom = 'Le nom ne peut excéder 150 caractères';
    }

    if (!data.adresse.trim()) {
      errors.adresse = "L'adresse est obligatoire";
    } else if (data.adresse.trim().length > 255) {
      errors.adresse = "L'adresse ne peut excéder 255 caractères";
    }

    if (data.codePostal.trim().length > 10) {
      errors.codePostal = 'Le code postal ne peut excéder 10 caractères';
    }

    if (data.ville.trim().length > 100) {
      errors.ville = 'La ville ne peut excéder 100 caractères';
    }

    const surface = parseFloat(data.surfaceM2);
    if (isNaN(surface) || surface <= 0) {
      errors.surfaceM2 = 'La surface doit être un nombre strictement positif (> 0)';
    }

    const assise = parseInt(data.capaciteAssise, 10);
    if (isNaN(assise) || assise < 0) {
      errors.capaciteAssise = 'La capacité assise doit être positive ou nulle (>= 0)';
    }

    const debout = parseInt(data.capaciteDebout, 10);
    if (isNaN(debout) || debout < 0) {
      errors.capaciteDebout = 'La capacité debout doit être positive ou nulle (>= 0)';
    }

    if (!isNaN(assise) && !isNaN(debout) && assise <= 0 && debout <= 0) {
      errors.capacite = 'Au moins une capacité (assise ou debout) doit être supérieure à 0';
    }

    return { errors, isValid: Object.keys(errors).length === 0 };
  };

  // Submit Room Modification (PATCH /api/rooms/:id)
  const handleUpdateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;

    const { errors, isValid } = validateForm(editFormData);
    if (!isValid) {
      setEditFormErrors(errors);
      toast.error('Formulaire incomplet', 'Veuillez corriger les champs en erreur.');
      return;
    }

    setIsSavingEdit(true);
    setEditApiError(null);

    const payload = {
      code: editFormData.code.trim(),
      nom: editFormData.nom.trim(),
      description: editFormData.description.trim() ? editFormData.description.trim() : null,
      adresse: editFormData.adresse.trim(),
      codePostal: editFormData.codePostal.trim() || commune.codePostal || '',
      ville: editFormData.ville.trim() || defaultCity,
      surfaceM2: parseFloat(editFormData.surfaceM2),
      capaciteAssise: parseInt(editFormData.capaciteAssise, 10) || 0,
      capaciteDebout: parseInt(editFormData.capaciteDebout, 10) || 0,
      accesPmr: editFormData.accesPmr,
      cuisineEquipee: editFormData.cuisineEquipee,
      climatisation: editFormData.climatisation,
      parking: editFormData.parking,
      sonoVideo: editFormData.sonoVideo,
      actif: editFormData.actif,
    };

    try {
      const res = await apiClient.patch<any>(`/api/rooms/${selectedRoom.id}`, payload);
      if (res.success && res.data) {
        const updated = normalizeRoom(res.data);
        setRooms(prev => prev.map(r => (r.id === updated.id ? updated : r)));
        setSelectedRoom(updated);
        setRoomModalView('details');
        toast.success(
          'Salle mise à jour',
          `Les modifications de la salle « ${updated.nom} » ont été enregistrées avec succès.`,
        );
      } else {
        const msg = res.error?.message || 'Erreur lors de la mise à jour de la salle';
        setEditApiError(msg);
        toast.error('Échec de la modification', msg);
      }
    } catch {
      setEditApiError('Erreur de communication avec le serveur');
      toast.error('Erreur', 'Impossible de joindre le serveur.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Toggle Room Active Status via PATCH /api/rooms/:id
  const handleToggleActif = async (room: RoomData, newActif: boolean) => {
    setIsTogglingActif(true);
    try {
      const res = await apiClient.patch<any>(`/api/rooms/${room.id}`, { actif: newActif });
      if (res.success && res.data) {
        const updated = normalizeRoom(res.data);
        setRooms(prev => prev.map(r => (r.id === updated.id ? updated : r)));
        setSelectedRoom(updated);
        toast.success(
          'Statut opérationnel mis à jour',
          `La salle « ${updated.nom} » est désormais ${newActif ? 'active et ouverte' : 'désactivée (travaux / révision)'}.`,
        );
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible de modifier le statut');
      }
    } catch {
      toast.error('Erreur', 'Erreur de communication avec le serveur');
    } finally {
      setIsTogglingActif(false);
    }
  };

  // Open Create Room Modal
  const handleOpenCreateModal = () => {
    setCreateFormData({
      ...DEFAULT_ROOM_FORM,
      codePostal: commune.codePostal || '',
      ville: defaultCity,
    });
    setCreateFormErrors({});
    setCreateApiError(null);
    setIsCreateOpen(true);
  };

  // Submit Create Room (POST /api/rooms)
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();

    const { errors, isValid } = validateForm(createFormData);
    if (!isValid) {
      setCreateFormErrors(errors);
      toast.error('Formulaire incomplet', 'Veuillez corriger les champs en erreur.');
      return;
    }

    setIsSavingCreate(true);
    setCreateApiError(null);

    const payload = {
      code: createFormData.code.trim(),
      nom: createFormData.nom.trim(),
      description: createFormData.description.trim() ? createFormData.description.trim() : null,
      adresse: createFormData.adresse.trim(),
      codePostal: createFormData.codePostal.trim() || commune.codePostal || '',
      ville: createFormData.ville.trim() || defaultCity,
      surfaceM2: parseFloat(createFormData.surfaceM2),
      capaciteAssise: parseInt(createFormData.capaciteAssise, 10) || 0,
      capaciteDebout: parseInt(createFormData.capaciteDebout, 10) || 0,
      accesPmr: createFormData.accesPmr,
      cuisineEquipee: createFormData.cuisineEquipee,
      climatisation: createFormData.climatisation,
      parking: createFormData.parking,
      sonoVideo: createFormData.sonoVideo,
      actif: createFormData.actif,
    };

    try {
      const res = await apiClient.post<any>('/api/rooms', payload);
      if (res.success && res.data) {
        const created = normalizeRoom(res.data);
        setRooms(prev => [created, ...prev]);
        setIsCreateOpen(false);
        toast.success(
          'Salle communale créée',
          `La salle « ${created.nom} » (code : ${created.code}) a été ajoutée au patrimoine communal.`,
        );
        loadRooms();
      } else {
        const msg = res.error?.message || 'Erreur lors de la création de la salle';
        setCreateApiError(msg);
        toast.error('Échec de la création', msg);
      }
    } catch {
      setCreateApiError('Erreur de communication avec le serveur');
      toast.error('Erreur', 'Impossible de joindre le serveur.');
    } finally {
      setIsSavingCreate(false);
    }
  };

  const totalCount = rooms.length;
  const activeCount = rooms.filter(r => r.actif).length;
  const inactiveCount = rooms.filter(r => !r.actif).length;

  // Tri et pagination
  const [sortField, setSortField] = useState<
    'nom' | 'adresse' | 'capacite' | 'tarif' | 'equipements' | 'statut'
  >('nom');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 10;

  const handleSort = (
    field: 'nom' | 'adresse' | 'capacite' | 'tarif' | 'equipements' | 'statut',
  ) => {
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
      if (statusFilter === 'ACTIF' && !room.actif) return false;
      if (statusFilter === 'INACTIF' && room.actif) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = room.nom.toLowerCase().includes(q);
        const matchCode = room.code.toLowerCase().includes(q);
        const matchAddress = room.adresse.toLowerCase().includes(q);
        const matchCity = room.ville.toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchAddress && !matchCity) {
          return false;
        }
      }

      return true;
    });
  }, [rooms, statusFilter, searchQuery]);

  const sortedRooms = useMemo(() => {
    return [...filteredRooms].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'nom': {
          comparison = a.nom.localeCompare(b.nom, 'fr');
          if (comparison === 0) comparison = a.code.localeCompare(b.code, 'fr');
          break;
        }
        case 'adresse': {
          comparison = (a.ville || '').localeCompare(b.ville || '', 'fr');
          if (comparison === 0) comparison = (a.adresse || '').localeCompare(b.adresse || '', 'fr');
          if (comparison === 0) comparison = (a.surfaceM2 || 0) - (b.surfaceM2 || 0);
          break;
        }
        case 'capacite': {
          comparison = (a.capaciteAssise || 0) - (b.capaciteAssise || 0);
          if (comparison === 0) comparison = (a.capaciteDebout || 0) - (b.capaciteDebout || 0);
          break;
        }
        case 'tarif': {
          const priceA = tariffsByRoom[a.id]?.resPrice ?? -1;
          const priceB = tariffsByRoom[b.id]?.resPrice ?? -1;
          comparison = priceA - priceB;
          break;
        }
        case 'equipements': {
          const scoreA = (a.accesPmr ? 4 : 0) + (a.cuisineEquipee ? 2 : 0) + (a.sonoVideo ? 1 : 0);
          const scoreB = (b.accesPmr ? 4 : 0) + (b.cuisineEquipee ? 2 : 0) + (b.sonoVideo ? 1 : 0);
          comparison = scoreA - scoreB;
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

  if (isAuthLoading) {
    return (
      <AdminLayout title="Parc des Salles &amp; Équipements">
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
            La gestion du parc des salles et des équipements municipaux est réservée aux profils{' '}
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
        { label: 'Salles communales', isCurrent: true },
      ]}
      title="Parc des Salles &amp; Équipements Municipaux"
      subtitle="Gestion des fiches techniques, tarifications, capacités d'accueil et états opérationnels (schéma SQL)."
      actions={
        <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={handleOpenCreateModal}>
          Ajouter une nouvelle salle
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Barre de recherche et filtre sur l'état opérationnel */}
        {!isLoading && !error && rooms.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3 sm:space-y-0">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
              {/* Recherche textuelle */}
              <div className="w-full lg:w-80">
                <Input
                  id="search-rooms-input"
                  aria-label="Rechercher une salle par nom, code ou adresse"
                  placeholder="Rechercher par nom, code, adresse..."
                  value={searchQuery}
                  onChange={e => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  leftIcon={<Search className="w-4 h-4 text-slate-400" />}
                />
              </div>

              {/* Filtre sur l'état opérationnel */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-600 mr-1 hidden sm:inline flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  État opérationnel :
                </span>
                <div
                  className="inline-flex rounded-xl p-1 bg-slate-100 border border-slate-200 text-xs"
                  role="group"
                  aria-label="Filtrer par état opérationnel"
                >
                  <button
                    type="button"
                    id="filter-status-all"
                    aria-pressed={statusFilter === 'TOUS'}
                    onClick={() => {
                      setStatusFilter('TOUS');
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'TOUS'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Toutes</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-xxs ${
                        statusFilter === 'TOUS'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {totalCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    id="filter-status-actif"
                    aria-pressed={statusFilter === 'ACTIF'}
                    onClick={() => {
                      setStatusFilter('ACTIF');
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'ACTIF'
                        ? 'bg-white text-emerald-800 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-emerald-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span>Opérationnelles</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-xxs ${
                        statusFilter === 'ACTIF'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {activeCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    id="filter-status-inactif"
                    aria-pressed={statusFilter === 'INACTIF'}
                    onClick={() => {
                      setStatusFilter('INACTIF');
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'INACTIF'
                        ? 'bg-white text-rose-800 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-rose-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span>Hors service / Travaux</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-xxs ${
                        statusFilter === 'INACTIF'
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {inactiveCount}
                    </span>
                  </button>
                </div>

                {(searchQuery || statusFilter !== 'TOUS') && (
                  <Button
                    id="reset-filters-button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('TOUS');
                      setCurrentPage(1);
                    }}
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    Réinitialiser
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-pulse">
            <div className="h-6 bg-slate-200 rounded w-1/4 mb-4" />
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-14 bg-slate-100 rounded-xl" />
            ))}
          </div>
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
        ) : rooms.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-2">
            <p className="font-medium text-slate-800">Aucune salle municipale répertoriée</p>
            <p className="text-xs text-slate-400">
              Cliquez sur « Ajouter une nouvelle salle » pour initialiser le parc.
            </p>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
            <Filter className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-medium text-slate-800">
              Aucune salle ne correspond aux filtres sélectionnés
            </p>
            <p className="text-xs text-slate-400">
              {statusFilter !== 'TOUS' &&
                `État : ${statusFilter === 'ACTIF' ? 'Opérationnelles' : 'Hors service / Travaux'}. `}
              {searchQuery && `Recherche : « ${searchQuery} ».`}
            </p>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('TOUS');
                setCurrentPage(1);
              }}
            >
              Réinitialiser les filtres
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Table caption="Inventaire des salles municipales">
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
                      aria-label={`Trier par nom ou code, ordre ${sortField === 'nom' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par nom ou code"
                    >
                      <span>Nom &amp; Code</span>
                      {sortField === 'nom' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'adresse'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('adresse')}
                      aria-label={`Trier par adresse ou surface, ordre ${sortField === 'adresse' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par adresse ou surface"
                    >
                      <span>Adresse &amp; Surface</span>
                      {sortField === 'adresse' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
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
                      aria-label={`Trier par capacité, ordre ${sortField === 'capacite' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par capacité"
                    >
                      <span>Capacité assise / debout</span>
                      {sortField === 'capacite' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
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
                      aria-label={`Trier par tarif résident, ordre ${sortField === 'tarif' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par tarif résident"
                    >
                      <span>Tarif Jour Résident</span>
                      {sortField === 'tarif' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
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
                      aria-label={`Trier par équipements, ordre ${sortField === 'equipements' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par équipements"
                    >
                      <span>PMR / Cuisine / Sono</span>
                      {sortField === 'equipements' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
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
                      aria-label={`Trier par statut, ordre ${sortField === 'statut' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par statut"
                    >
                      <span>État opérationnel</span>
                      {sortField === 'statut' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRooms.map(room => {
                  const tariffState = tariffsByRoom[room.id];

                  return (
                    <TableRow key={room.id}>
                      <TableCell>
                        <strong className="text-xs font-bold text-slate-900 block">
                          {room.nom}
                        </strong>
                        <span className="text-xxs text-slate-400 font-mono">
                          code : {room.code}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="text-slate-700 block">{room.adresse}</span>
                        <span className="text-xxs text-slate-400">
                          {room.codePostal} {room.ville} &bull; {room.surfaceM2} m²
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-semibold text-slate-800">
                          {room.capaciteAssise} places
                        </span>
                        <span className="text-xxs text-slate-400 block">
                          ({room.capaciteDebout} debout)
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        {tariffState?.loading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                        ) : tariffState?.error ? (
                          <span className="text-xxs text-amber-700 italic block">Erreur tarif</span>
                        ) : (
                          <>
                            {tariffState?.resPrice !== null &&
                            tariffState?.resPrice !== undefined ? (
                              <span className="font-bold text-[var(--theme-primary)] block">
                                {tariffState.resPrice} €
                              </span>
                            ) : (
                              <span className="text-xxs text-slate-500 font-normal italic block">
                                tarif non disponible
                              </span>
                            )}
                            {tariffState?.extPrice !== null &&
                            tariffState?.extPrice !== undefined ? (
                              <span className="text-xxs text-slate-400 font-normal block">
                                Extérieur : {tariffState.extPrice} €
                              </span>
                            ) : (
                              <span className="text-xxs text-slate-400 font-normal italic block">
                                Extérieur : non dispo
                              </span>
                            )}
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5">
                          {room.accesPmr && (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-0.5">
                              <ShieldCheck className="w-3 h-3" /> PMR
                            </span>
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
                      <TableCell>
                        <StatusBadge status={room.actif ? 'disponible' : 'maintenance'} size="sm" />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<Eye className="w-3.5 h-3.5" />}
                          onClick={() => handleOpenRoomDetails(room)}
                        >
                          Consulter / Gérer
                        </Button>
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

      {/* Room Detail & Edit Modal */}
      {selectedRoom && (
        <Modal
          isOpen={Boolean(selectedRoom)}
          onClose={() => {
            setSelectedRoom(null);
            setRoomModalView('details');
            setEditApiError(null);
          }}
          title={
            roomModalView === 'details'
              ? `Fiche salle • ${selectedRoom.nom}`
              : `Modification • ${selectedRoom.nom}`
          }
          description={`Code registre : ${selectedRoom.code} | Identifiant : ${selectedRoom.id.substring(0, 8)}...`}
          size="lg"
        >
          {roomModalView === 'details' ? (
            /* 1. VUE DE DÉTAIL COMPLÈTE */
            <div className="space-y-5 text-xs">
              {/* Statut & Toggle d'état opérationnel unifié */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200 gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-3 h-3 rounded-full ${
                      selectedRoom.actif
                        ? 'bg-emerald-500 ring-4 ring-emerald-100'
                        : 'bg-rose-500 ring-4 ring-rose-100'
                    }`}
                  />
                  <div>
                    <p className="font-bold text-slate-800 text-sm">
                      {selectedRoom.actif
                        ? 'Salle active et ouverte'
                        : 'Salle désactivée / hors service'}
                    </p>
                    <p className="text-slate-500 text-xxs">
                      {selectedRoom.actif
                        ? 'Visible au grand public et éligible aux réservations citoyennes.'
                        : 'Masquée pour le public, réservations bloquées (maintenance / travaux).'}
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant={selectedRoom.actif ? 'outline' : 'primary'}
                  disabled={isTogglingActif}
                  leftIcon={
                    isTogglingActif ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Power className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={() => handleToggleActif(selectedRoom, !selectedRoom.actif)}
                >
                  {selectedRoom.actif ? 'Désactiver la salle' : 'Réactiver la salle'}
                </Button>
              </div>

              {/* Description */}
              {selectedRoom.description ? (
                <div className="p-3 bg-white border border-slate-200 rounded-xl">
                  <span className="font-semibold text-slate-700 block mb-1">
                    Description &amp; Vocation
                  </span>
                  <p className="text-slate-600 leading-relaxed">{selectedRoom.description}</p>
                </div>
              ) : (
                <p className="text-slate-400 italic">
                  Aucune description enregistrée pour cet équipement.
                </p>
              )}

              {/* Grille des caractéristiques réelles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Localisation & Dimensions */}
                <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-slate-900 font-bold border-b border-slate-100 pb-1.5">
                    <MapPin className="w-4 h-4 text-[var(--theme-primary)]" />
                    <span>Localisation &amp; Dimensions</span>
                  </div>
                  <div className="space-y-1 text-slate-700">
                    <p>
                      <span className="text-slate-400 font-medium">Adresse :</span>{' '}
                      {selectedRoom.adresse}
                    </p>
                    <p>
                      <span className="text-slate-400 font-medium">Commune :</span>{' '}
                      {selectedRoom.codePostal} {selectedRoom.ville}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-semibold text-slate-900">
                        {selectedRoom.surfaceM2} m²
                      </span>{' '}
                      de superficie utile
                    </p>
                  </div>
                </div>

                {/* Capacités d'accueil */}
                <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-slate-900 font-bold border-b border-slate-100 pb-1.5">
                    <Users className="w-4 h-4 text-[var(--theme-primary)]" />
                    <span>Capacités d&apos;accueil autorisées</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Configuration assise :</span>
                      <span className="font-bold text-slate-900">
                        {selectedRoom.capaciteAssise} personnes
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Configuration debout :</span>
                      <span className="font-bold text-slate-900">
                        {selectedRoom.capaciteDebout} personnes
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Équipements et commodités intégrées */}
              <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
                <span className="font-bold text-slate-900 block border-b border-slate-100 pb-1.5">
                  Équipements &amp; Aménagements techniques intégrés
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      selectedRoom.accesPmr
                        ? 'border-emerald-200 bg-emerald-50/50 text-emerald-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span className="font-medium">Accès PMR</span>
                  </div>

                  <div
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      selectedRoom.cuisineEquipee
                        ? 'border-blue-200 bg-blue-50/50 text-blue-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <Utensils className="w-4 h-4 shrink-0" />
                    <span className="font-medium">Cuisine équipée</span>
                  </div>

                  <div
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      selectedRoom.climatisation
                        ? 'border-cyan-200 bg-cyan-50/50 text-cyan-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <Wind className="w-4 h-4 shrink-0" />
                    <span className="font-medium">Climatisation</span>
                  </div>

                  <div
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      selectedRoom.parking
                        ? 'border-slate-300 bg-slate-100/70 text-slate-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <Car className="w-4 h-4 shrink-0" />
                    <span className="font-medium">Parking à proximité</span>
                  </div>

                  <div
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      selectedRoom.sonoVideo
                        ? 'border-purple-200 bg-purple-50/50 text-purple-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <Tv className="w-4 h-4 shrink-0" />
                    <span className="font-medium">Régie Sono / Vidéo</span>
                  </div>
                </div>
              </div>

              {/* Pied de modale : actions */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <Button size="sm" variant="outline" onClick={() => setSelectedRoom(null)}>
                  Fermer
                </Button>

                <Button
                  size="sm"
                  leftIcon={<Edit className="w-3.5 h-3.5" />}
                  onClick={handleSwitchToEdit}
                >
                  Modifier cette salle
                </Button>
              </div>
            </div>
          ) : (
            /* 2. FORMULAIRE DE MODIFICATION (PATCH /api/rooms/:id) */
            <form onSubmit={handleUpdateRoom} className="space-y-4 text-xs">
              {editApiError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{editApiError}</span>
                </div>
              )}

              {editFormErrors.capacite && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{editFormErrors.capacite}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Code d’inventaire (unique)"
                  isRequired
                  value={editFormData.code}
                  onChange={e => setEditFormData({ ...editFormData, code: e.target.value })}
                  error={editFormErrors.code}
                  placeholder="EX: SALLE-POLY-01"
                />

                <Input
                  label="Nom de la salle"
                  isRequired
                  value={editFormData.nom}
                  onChange={e => setEditFormData({ ...editFormData, nom: e.target.value })}
                  error={editFormErrors.nom}
                  placeholder="EX: Salle Polyvalente Émile Zola"
                />
              </div>

              <Textarea
                label="Description technique et vocation de la salle"
                value={editFormData.description}
                onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                rows={2}
                placeholder="Description sommaire, spécificités d'usage..."
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Adresse postale"
                    isRequired
                    value={editFormData.adresse}
                    onChange={e => setEditFormData({ ...editFormData, adresse: e.target.value })}
                    error={editFormErrors.adresse}
                    placeholder="12 Avenue du Bourg"
                  />
                </div>
                <Input
                  label="Surface utile (m²)"
                  isRequired
                  type="number"
                  min="1"
                  step="0.1"
                  value={editFormData.surfaceM2}
                  onChange={e => setEditFormData({ ...editFormData, surfaceM2: e.target.value })}
                  error={editFormErrors.surfaceM2}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Code postal"
                  value={editFormData.codePostal}
                  onChange={e => setEditFormData({ ...editFormData, codePostal: e.target.value })}
                  error={editFormErrors.codePostal}
                />
                <Input
                  label="Commune"
                  value={editFormData.ville}
                  onChange={e => setEditFormData({ ...editFormData, ville: e.target.value })}
                  error={editFormErrors.ville}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Capacité assise (places)"
                  type="number"
                  min="0"
                  value={editFormData.capaciteAssise}
                  onChange={e =>
                    setEditFormData({ ...editFormData, capaciteAssise: e.target.value })
                  }
                  error={editFormErrors.capaciteAssise}
                />
                <Input
                  label="Capacité debout (personnes max)"
                  type="number"
                  min="0"
                  value={editFormData.capaciteDebout}
                  onChange={e =>
                    setEditFormData({ ...editFormData, capaciteDebout: e.target.value })
                  }
                  error={editFormErrors.capaciteDebout}
                />
              </div>

              {/* Équipements inclus */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <span className="font-semibold text-slate-800 block">
                  Équipements et accessibilité
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.accesPmr}
                      onChange={e =>
                        setEditFormData({ ...editFormData, accesPmr: e.target.checked })
                      }
                      className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                    />
                    <span>Accès PMR</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.cuisineEquipee}
                      onChange={e =>
                        setEditFormData({ ...editFormData, cuisineEquipee: e.target.checked })
                      }
                      className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                    />
                    <span>Cuisine équipée</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.climatisation}
                      onChange={e =>
                        setEditFormData({ ...editFormData, climatisation: e.target.checked })
                      }
                      className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                    />
                    <span>Climatisation</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.parking}
                      onChange={e =>
                        setEditFormData({ ...editFormData, parking: e.target.checked })
                      }
                      className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                    />
                    <span>Parking</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.sonoVideo}
                      onChange={e =>
                        setEditFormData({ ...editFormData, sonoVideo: e.target.checked })
                      }
                      className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                    />
                    <span>Sono / Vidéo</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none font-bold text-slate-900">
                    <input
                      type="checkbox"
                      checked={editFormData.actif}
                      onChange={e => setEditFormData({ ...editFormData, actif: e.target.checked })}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Salle active</span>
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRoomModalView('details')}
                >
                  Retour aux détails
                </Button>

                <Button
                  type="submit"
                  size="sm"
                  disabled={isSavingEdit}
                  leftIcon={
                    isSavingEdit ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )
                  }
                >
                  {isSavingEdit ? 'Enregistrement...' : 'Enregistrer les modifications'}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* 3. FORMULAIRE DE CRÉATION DE SALLE (POST /api/rooms) */}
      {isCreateOpen && (
        <Modal
          isOpen={isCreateOpen}
          onClose={() => {
            setIsCreateOpen(false);
            setCreateApiError(null);
          }}
          title="Ajouter une nouvelle salle communale"
          description="Création d'un équipement dans le patrimoine immobilier municipal (schéma PostgreSQL)."
          size="lg"
        >
          <form onSubmit={handleCreateRoom} className="space-y-4 text-xs">
            {createApiError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{createApiError}</span>
              </div>
            )}

            {createFormErrors.capacite && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>{createFormErrors.capacite}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Code registre municipal (unique)"
                isRequired
                value={createFormData.code}
                onChange={e => setCreateFormData({ ...createFormData, code: e.target.value })}
                error={createFormErrors.code}
                placeholder="EX: SALLE-DES-FETES"
              />

              <Input
                label="Nom officiel de la salle"
                isRequired
                value={createFormData.nom}
                onChange={e => setCreateFormData({ ...createFormData, nom: e.target.value })}
                error={createFormErrors.nom}
                placeholder="EX: Salle des Fêtes Municipale"
              />
            </div>

            <Textarea
              label="Description et vocation de la salle"
              value={createFormData.description}
              onChange={e => setCreateFormData({ ...createFormData, description: e.target.value })}
              rows={2}
              placeholder="Description des aménagements, public visé..."
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Input
                  label="Adresse"
                  isRequired
                  value={createFormData.adresse}
                  onChange={e => setCreateFormData({ ...createFormData, adresse: e.target.value })}
                  error={createFormErrors.adresse}
                  placeholder="Place de l'Hôtel de Ville"
                />
              </div>
              <Input
                label="Surface (m²)"
                isRequired
                type="number"
                min="1"
                step="0.1"
                value={createFormData.surfaceM2}
                onChange={e => setCreateFormData({ ...createFormData, surfaceM2: e.target.value })}
                error={createFormErrors.surfaceM2}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Code postal"
                value={createFormData.codePostal}
                onChange={e => setCreateFormData({ ...createFormData, codePostal: e.target.value })}
                error={createFormErrors.codePostal}
              />
              <Input
                label="Commune"
                value={createFormData.ville}
                onChange={e => setCreateFormData({ ...createFormData, ville: e.target.value })}
                error={createFormErrors.ville}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Capacité assise (places)"
                type="number"
                min="0"
                value={createFormData.capaciteAssise}
                onChange={e =>
                  setCreateFormData({ ...createFormData, capaciteAssise: e.target.value })
                }
                error={createFormErrors.capaciteAssise}
              />
              <Input
                label="Capacité debout (personnes max)"
                type="number"
                min="0"
                value={createFormData.capaciteDebout}
                onChange={e =>
                  setCreateFormData({ ...createFormData, capaciteDebout: e.target.value })
                }
                error={createFormErrors.capaciteDebout}
              />
            </div>

            {/* Équipements inclus */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <span className="font-semibold text-slate-800 block">
                Équipements &amp; accessibilité
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={createFormData.accesPmr}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, accesPmr: e.target.checked })
                    }
                    className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                  />
                  <span>Accès PMR</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={createFormData.cuisineEquipee}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, cuisineEquipee: e.target.checked })
                    }
                    className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                  />
                  <span>Cuisine équipée</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={createFormData.climatisation}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, climatisation: e.target.checked })
                    }
                    className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                  />
                  <span>Climatisation</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={createFormData.parking}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, parking: e.target.checked })
                    }
                    className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                  />
                  <span>Parking</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={createFormData.sonoVideo}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, sonoVideo: e.target.checked })
                    }
                    className="rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                  />
                  <span>Sono / Vidéo</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={createFormData.actif}
                    onChange={e =>
                      setCreateFormData({ ...createFormData, actif: e.target.checked })
                    }
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Activer immédiatement</span>
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
              >
                Annuler
              </Button>

              <Button
                type="submit"
                size="sm"
                disabled={isSavingCreate}
                leftIcon={
                  isSavingCreate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )
                }
              >
                {isSavingCreate ? 'Création en cours...' : 'Créer la salle communale'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </AdminLayout>
  );
}
