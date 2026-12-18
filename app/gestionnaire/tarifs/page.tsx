'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { Select } from '@/src/ui/components/Select';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { Modal } from '@/src/ui/components/Modal';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { formatCentimesToEuros, formatProfileType } from '@/src/frontend/utils/format';
import {
  Plus,
  Search,
  AlertCircle,
  Loader2,
  Edit,
  CheckCircle2,
  Calendar,
  Building2,
  Package,
  Receipt,
  ShieldAlert,
  Power,
  Euro,
} from 'lucide-react';
import {
  TariffSeasonEntity,
  RoomTariffWithSeason,
  EquipmentTariffWithSeason,
  UserProfileType,
  RoomTariffUnit,
  EquipmentTariffUnit,
} from '@/src/backend/modules/tariffs/tariffs.types';

// ============================================================================
// Types & Constants
// ============================================================================

interface RoomOption {
  id: string;
  nom: string;
  code: string;
}

interface EquipmentOption {
  id: string;
  nom: string;
  code: string;
}

const USER_PROFILES: { value: UserProfileType; label: string }[] = [
  { value: 'PARTICULIER_RESIDENT', label: 'Particulier résident (communal)' },
  { value: 'PARTICULIER_EXTERIEUR', label: 'Particulier extérieur' },
  { value: 'ASSOCIATION_COMMUNALE', label: 'Association communale' },
  { value: 'ASSOCIATION_EXTERIEURE', label: 'Association extérieure' },
  { value: 'ENTREPRISE', label: 'Entreprise / Professionnel' },
];

const ROOM_UNITS: { value: RoomTariffUnit; label: string }[] = [
  { value: 'HEURE', label: 'À l’heure (horaire)' },
  { value: 'DEMI_JOURNEE', label: 'Demi-journée (matin ou après-midi)' },
  { value: 'JOURNEE', label: 'Journée complète' },
  { value: 'WEEKEND', label: 'Week-end (samedi-dimanche)' },
  { value: 'FORFAIT_EVENEMENT', label: 'Forfait événementiel global' },
];

const EQUIPMENT_UNITS: { value: EquipmentTariffUnit; label: string }[] = [
  { value: 'UNITE_JOUR', label: 'Par unité / jour' },
  { value: 'FORFAIT_WEEKEND', label: 'Forfait week-end' },
  { value: 'FORFAIT_EVENEMENT', label: 'Forfait événementiel' },
];

function formatRoomUnitLabel(unit: string): string {
  switch (unit) {
    case 'HEURE':
      return 'À l’heure';
    case 'DEMI_JOURNEE':
      return 'Demi-journée';
    case 'JOURNEE':
      return 'Journée';
    case 'WEEKEND':
      return 'Week-end';
    case 'FORFAIT_EVENEMENT':
      return 'Forfait événement';
    default:
      return unit;
  }
}

function formatEquipmentUnitLabel(unit: string): string {
  switch (unit) {
    case 'UNITE_JOUR':
      return 'Unité / Jour';
    case 'FORFAIT_WEEKEND':
      return 'Forfait week-end';
    case 'FORFAIT_EVENEMENT':
      return 'Forfait événement';
    default:
      return unit;
  }
}

// ============================================================================
// Main Component
// ============================================================================

export default function TariffsManagementPage() {
  const toast = useToast();

  // Tab state
  const [activeTab, setActiveTab] = useState<'saisons' | 'salles' | 'materiel'>('salles');

  // Auth / Role state
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  // Global filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showActivesOnly, setShowActivesOnly] = useState<boolean>(false);

  // Data lists
  const [seasons, setSeasons] = useState<TariffSeasonEntity[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [roomTariffs, setRoomTariffs] = useState<RoomTariffWithSeason[]>([]);

  const [equipments, setEquipments] = useState<EquipmentOption[]>([]);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string>('');
  const [equipmentTariffs, setEquipmentTariffs] = useState<EquipmentTariffWithSeason[]>([]);

  // Loading & error states
  const [isLoadingSeasons, setIsLoadingSeasons] = useState<boolean>(true);
  const [isLoadingRoomTariffs, setIsLoadingRoomTariffs] = useState<boolean>(false);
  const [isLoadingEquipmentTariffs, setIsLoadingEquipmentTariffs] = useState<boolean>(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // Season Modal State
  // --------------------------------------------------------------------------
  const [isSeasonModalOpen, setIsSeasonModalOpen] = useState<boolean>(false);
  const [seasonModalMode, setSeasonModalMode] = useState<'create' | 'edit'>('create');
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);
  const [seasonForm, setSeasonForm] = useState({
    code: '',
    libelle: '',
    dateDebut: '',
    dateFin: '',
    actif: true,
  });
  const [isSavingSeason, setIsSavingSeason] = useState<boolean>(false);
  const [seasonFormError, setSeasonFormError] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // Room Tariff Modal State
  // --------------------------------------------------------------------------
  const [isRoomTariffModalOpen, setIsRoomTariffModalOpen] = useState<boolean>(false);
  const [roomTariffModalMode, setRoomTariffModalMode] = useState<'create' | 'edit'>('create');
  const [editingRoomTariffId, setEditingRoomTariffId] = useState<string | null>(null);
  const [roomTariffForm, setRoomTariffForm] = useState({
    roomId: '',
    userProfileType: 'PARTICULIER_RESIDENT' as UserProfileType,
    seasonId: '',
    uniteTarification: 'JOURNEE' as RoomTariffUnit,
    prixHtEuros: '100.00',
    tauxTva: '20.0',
    cautionEuros: '500.00',
    dateEffet: '',
    dateExpiration: '',
    actif: true,
  });
  const [isSavingRoomTariff, setIsSavingRoomTariff] = useState<boolean>(false);
  const [roomTariffFormError, setRoomTariffFormError] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // Equipment Tariff Modal State
  // --------------------------------------------------------------------------
  const [isEquipmentTariffModalOpen, setIsEquipmentTariffModalOpen] = useState<boolean>(false);
  const [equipmentTariffModalMode, setEquipmentTariffModalMode] = useState<'create' | 'edit'>(
    'create',
  );
  const [editingEquipmentTariffId, setEditingEquipmentTariffId] = useState<string | null>(null);
  const [equipmentTariffForm, setEquipmentTariffForm] = useState({
    equipmentId: '',
    userProfileType: 'PARTICULIER_RESIDENT' as UserProfileType,
    seasonId: '',
    uniteTarification: 'UNITE_JOUR' as EquipmentTariffUnit,
    prixHtEuros: '20.00',
    tauxTva: '20.0',
    cautionEuros: '100.00',
    dateEffet: '',
    dateExpiration: '',
    actif: true,
  });
  const [isSavingEquipmentTariff, setIsSavingEquipmentTariff] = useState<boolean>(false);
  const [equipmentTariffFormError, setEquipmentTariffFormError] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // 1. Initial Authentication & Role Verification
  // --------------------------------------------------------------------------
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

  // --------------------------------------------------------------------------
  // 2. Data Reload Helpers
  // --------------------------------------------------------------------------
  const reloadSeasons = useCallback(() => {
    apiClient
      .get<TariffSeasonEntity[]>('/api/tariffs/seasons?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setSeasons(res.data);
        }
      })
      .catch(() => {
        setGlobalError('Erreur réseau lors de la récupération des saisons tarifaires.');
      });
  }, []);

  const reloadRooms = useCallback(() => {
    apiClient
      .get<any[]>('/api/rooms?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const list: RoomOption[] = res.data.map(r => ({
            id: r.id,
            nom: r.nom,
            code: r.code,
          }));
          setRooms(list);
          if (list.length > 0) {
            setSelectedRoomId(prev => prev || list[0].id);
          }
        }
      })
      .catch(() => {
        setGlobalError('Erreur réseau lors de la récupération des salles.');
      });
  }, []);

  const reloadEquipments = useCallback(() => {
    apiClient
      .get<any[]>('/api/equipment?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const list: EquipmentOption[] = res.data.map(eq => ({
            id: eq.id,
            nom: eq.nom,
            code: eq.code,
          }));
          setEquipments(list);
          if (list.length > 0) {
            setSelectedEquipmentId(prev => prev || list[0].id);
          }
        }
      })
      .catch(() => {
        setGlobalError('Erreur réseau lors de la récupération du matériel.');
      });
  }, []);

  const reloadRoomTariffs = useCallback(
    (roomId: string) => {
      if (!roomId) return;
      apiClient
        .get<RoomTariffWithSeason[]>(`/api/tariffs/rooms/${roomId}?activesUniquement=false`)
        .then(res => {
          if (res.success && Array.isArray(res.data)) {
            setRoomTariffs(res.data);
          } else {
            setRoomTariffs([]);
          }
        })
        .catch(() => {
          toast.error('Erreur', 'Impossible de charger les tarifs pour cette salle.');
        });
    },
    [toast],
  );

  const reloadEquipmentTariffs = useCallback(
    (equipmentId: string) => {
      if (!equipmentId) return;
      apiClient
        .get<EquipmentTariffWithSeason[]>(
          `/api/tariffs/equipment/${equipmentId}?activesUniquement=false`,
        )
        .then(res => {
          if (res.success && Array.isArray(res.data)) {
            setEquipmentTariffs(res.data);
          } else {
            setEquipmentTariffs([]);
          }
        })
        .catch(() => {
          toast.error('Erreur', 'Impossible de charger les tarifs pour ce matériel.');
        });
    },
    [toast],
  );

  // Initial loads on mount
  useEffect(() => {
    let isMounted = true;

    apiClient
      .get<TariffSeasonEntity[]>('/api/tariffs/seasons?activesUniquement=false')
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setSeasons(res.data);
        } else {
          setGlobalError(res.error?.message || 'Erreur lors du chargement des saisons.');
        }
      })
      .catch(() => {
        if (isMounted)
          setGlobalError('Erreur réseau lors de la récupération des saisons tarifaires.');
      })
      .finally(() => {
        if (isMounted) setIsLoadingSeasons(false);
      });

    apiClient
      .get<any[]>('/api/rooms?activesUniquement=false')
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          const list: RoomOption[] = res.data.map(r => ({
            id: r.id,
            nom: r.nom,
            code: r.code,
          }));
          setRooms(list);
          if (list.length > 0) {
            setSelectedRoomId(prev => prev || list[0].id);
          }
        }
      })
      .catch(() => {
        if (isMounted) setGlobalError('Erreur réseau lors de la récupération des salles.');
      });

    apiClient
      .get<any[]>('/api/equipment?activesUniquement=false')
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          const list: EquipmentOption[] = res.data.map(eq => ({
            id: eq.id,
            nom: eq.nom,
            code: eq.code,
          }));
          setEquipments(list);
          if (list.length > 0) {
            setSelectedEquipmentId(prev => prev || list[0].id);
          }
        }
      })
      .catch(() => {
        if (isMounted) setGlobalError('Erreur réseau lors de la récupération du matériel.');
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load room tariffs when selected room changes
  useEffect(() => {
    if (!selectedRoomId) return;
    let isMounted = true;

    apiClient
      .get<RoomTariffWithSeason[]>(`/api/tariffs/rooms/${selectedRoomId}?activesUniquement=false`)
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setRoomTariffs(res.data);
        } else {
          setRoomTariffs([]);
        }
      })
      .catch(() => {
        if (isMounted) {
          toast.error('Erreur', 'Impossible de charger les tarifs pour cette salle.');
          setRoomTariffs([]);
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingRoomTariffs(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedRoomId, toast]);

  // Load equipment tariffs when selected equipment changes
  useEffect(() => {
    if (!selectedEquipmentId) return;
    let isMounted = true;

    apiClient
      .get<EquipmentTariffWithSeason[]>(
        `/api/tariffs/equipment/${selectedEquipmentId}?activesUniquement=false`,
      )
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setEquipmentTariffs(res.data);
        } else {
          setEquipmentTariffs([]);
        }
      })
      .catch(() => {
        if (isMounted) {
          toast.error('Erreur', 'Impossible de charger les tarifs pour ce matériel.');
          setEquipmentTariffs([]);
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingEquipmentTariffs(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedEquipmentId, toast]);

  // --------------------------------------------------------------------------
  // Season Handlers
  // --------------------------------------------------------------------------
  const handleOpenCreateSeason = () => {
    const today = new Date().toISOString().split('T')[0];
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    const nextYearDate = nextYear.toISOString().split('T')[0];

    setSeasonModalMode('create');
    setEditingSeasonId(null);
    setSeasonForm({
      code: '',
      libelle: '',
      dateDebut: today,
      dateFin: nextYearDate,
      actif: true,
    });
    setSeasonFormError(null);
    setIsSeasonModalOpen(true);
  };

  const handleOpenEditSeason = (season: TariffSeasonEntity) => {
    setSeasonModalMode('edit');
    setEditingSeasonId(season.id);
    setSeasonForm({
      code: season.code,
      libelle: season.libelle,
      dateDebut: season.date_debut,
      dateFin: season.date_fin,
      actif: season.actif,
    });
    setSeasonFormError(null);
    setIsSeasonModalOpen(true);
  };

  const handleToggleSeasonStatus = async (season: TariffSeasonEntity) => {
    const newStatus = !season.actif;
    try {
      const res = await apiClient.patch<TariffSeasonEntity>(`/api/tariffs/seasons/${season.id}`, {
        actif: newStatus,
      });
      if (res.success) {
        toast.success(
          newStatus ? 'Saison activée' : 'Saison désactivée',
          `La saison « ${season.libelle} » est désormais ${newStatus ? 'active' : 'inactive'}.`,
        );
        reloadSeasons();
      } else {
        toast.error('Échec de mise à jour', res.error?.message || 'Une erreur est survenue.');
      }
    } catch {
      toast.error('Erreur réseau', 'Impossible de modifier le statut de la saison.');
    }
  };

  const handleSaveSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seasonForm.code.trim() || !seasonForm.libelle.trim()) {
      setSeasonFormError('Le code et le libellé sont obligatoires.');
      return;
    }
    if (!seasonForm.dateDebut || !seasonForm.dateFin) {
      setSeasonFormError('Les dates de début et de fin sont obligatoires.');
      return;
    }
    if (seasonForm.dateFin < seasonForm.dateDebut) {
      setSeasonFormError('La date de fin doit être postérieure ou égale à la date de début.');
      return;
    }

    setIsSavingSeason(true);
    setSeasonFormError(null);

    try {
      if (seasonModalMode === 'create') {
        const res = await apiClient.post<TariffSeasonEntity>('/api/tariffs/seasons', {
          code: seasonForm.code.trim().toUpperCase(),
          libelle: seasonForm.libelle.trim(),
          dateDebut: seasonForm.dateDebut,
          dateFin: seasonForm.dateFin,
          actif: seasonForm.actif,
        });

        if (res.success) {
          toast.success(
            'Saison créée',
            `La saison ${seasonForm.libelle} a été enregistrée avec succès.`,
          );
          setIsSeasonModalOpen(false);
          reloadSeasons();
        } else {
          setSeasonFormError(res.error?.message || 'Erreur lors de la création de la saison.');
        }
      } else if (editingSeasonId) {
        const res = await apiClient.patch<TariffSeasonEntity>(
          `/api/tariffs/seasons/${editingSeasonId}`,
          {
            code: seasonForm.code.trim().toUpperCase(),
            libelle: seasonForm.libelle.trim(),
            dateDebut: seasonForm.dateDebut,
            dateFin: seasonForm.dateFin,
            actif: seasonForm.actif,
          },
        );

        if (res.success) {
          toast.success('Saison modifiée', 'Les paramètres de la saison ont été mis à jour.');
          setIsSeasonModalOpen(false);
          reloadSeasons();
        } else {
          setSeasonFormError(res.error?.message || 'Erreur lors de la mise à jour de la saison.');
        }
      }
    } catch {
      setSeasonFormError('Erreur de communication avec le serveur communal.');
    } finally {
      setIsSavingSeason(false);
    }
  };

  // --------------------------------------------------------------------------
  // Room Tariff Handlers
  // --------------------------------------------------------------------------
  const handleOpenCreateRoomTariff = () => {
    if (!selectedRoomId) {
      toast.error('Sélection requise', 'Veuillez sélectionner une salle communale au préalable.');
      return;
    }
    const today = new Date().toISOString().split('T')[0];
    setRoomTariffModalMode('create');
    setEditingRoomTariffId(null);
    setRoomTariffForm({
      roomId: selectedRoomId,
      userProfileType: 'PARTICULIER_RESIDENT',
      seasonId: '',
      uniteTarification: 'JOURNEE',
      prixHtEuros: '150.00',
      tauxTva: '20.0',
      cautionEuros: '500.00',
      dateEffet: today,
      dateExpiration: '',
      actif: true,
    });
    setRoomTariffFormError(null);
    setIsRoomTariffModalOpen(true);
  };

  const handleOpenEditRoomTariff = (t: RoomTariffWithSeason) => {
    setRoomTariffModalMode('edit');
    setEditingRoomTariffId(t.id);
    setRoomTariffForm({
      roomId: t.room_id,
      userProfileType: t.user_profile_type,
      seasonId: t.season_id || '',
      uniteTarification: t.unite_tarification,
      prixHtEuros: (t.prix_ht_centimes / 100).toFixed(2),
      tauxTva: t.taux_tva.toString(),
      cautionEuros: (t.caution_centimes / 100).toFixed(2),
      dateEffet: t.date_effet,
      dateExpiration: t.date_expiration || '',
      actif: t.actif,
    });
    setRoomTariffFormError(null);
    setIsRoomTariffModalOpen(true);
  };

  const handleToggleRoomTariffStatus = async (t: RoomTariffWithSeason) => {
    const newStatus = !t.actif;
    try {
      const res = await apiClient.patch(`/api/tariffs/rooms/${t.room_id}/${t.id}`, {
        actif: newStatus,
      });
      if (res.success) {
        toast.success(
          newStatus ? 'Tarif activé' : 'Tarif désactivé',
          `Le tarif de salle est désormais ${newStatus ? 'actif' : 'inactif'}.`,
        );
        reloadRoomTariffs(t.room_id);
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible de mettre à jour ce tarif.');
      }
    } catch {
      toast.error('Erreur réseau', 'Impossible de modifier le tarif.');
    }
  };

  const handleSaveRoomTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    const prixHt = parseFloat(roomTariffForm.prixHtEuros || '0');
    const tauxTva = parseFloat(roomTariffForm.tauxTva || '20');
    const caution = parseFloat(roomTariffForm.cautionEuros || '0');

    if (isNaN(prixHt) || prixHt < 0) {
      setRoomTariffFormError('Le prix HT doit être un nombre positif ou nul.');
      return;
    }
    if (isNaN(tauxTva) || tauxTva < 0 || tauxTva > 100) {
      setRoomTariffFormError('Le taux de TVA doit être compris entre 0 et 100%.');
      return;
    }
    if (isNaN(caution) || caution < 0) {
      setRoomTariffFormError('La caution doit être un nombre positif ou nul.');
      return;
    }
    if (!roomTariffForm.dateEffet) {
      setRoomTariffFormError('La date d’effet est obligatoire.');
      return;
    }
    if (roomTariffForm.dateExpiration && roomTariffForm.dateExpiration < roomTariffForm.dateEffet) {
      setRoomTariffFormError(
        'La date d’expiration doit être postérieure ou égale à la date d’effet.',
      );
      return;
    }

    const prixHtCentimes = Math.round(prixHt * 100);
    const prixTtcCentimes = Math.round(prixHtCentimes * (1 + tauxTva / 100));
    const cautionCentimes = Math.round(caution * 100);

    setIsSavingRoomTariff(true);
    setRoomTariffFormError(null);

    try {
      if (roomTariffModalMode === 'create') {
        const payload = {
          roomId: roomTariffForm.roomId,
          userProfileType: roomTariffForm.userProfileType,
          seasonId: roomTariffForm.seasonId || null,
          uniteTarification: roomTariffForm.uniteTarification,
          prixHtCentimes,
          tauxTva,
          prixTtcCentimes,
          cautionCentimes,
          dateEffet: roomTariffForm.dateEffet,
          dateExpiration: roomTariffForm.dateExpiration || null,
          actif: roomTariffForm.actif,
        };

        const res = await apiClient.post('/api/tariffs/rooms', payload);
        if (res.success) {
          toast.success('Tarif enregistré', 'Le tarif de salle a été configuré avec succès.');
          setIsRoomTariffModalOpen(false);
          reloadRoomTariffs(roomTariffForm.roomId);
        } else {
          setRoomTariffFormError(res.error?.message || 'Erreur lors de la création du tarif.');
        }
      } else if (editingRoomTariffId) {
        const payload = {
          userProfileType: roomTariffForm.userProfileType,
          seasonId: roomTariffForm.seasonId || null,
          uniteTarification: roomTariffForm.uniteTarification,
          prixHtCentimes,
          tauxTva,
          prixTtcCentimes,
          cautionCentimes,
          dateEffet: roomTariffForm.dateEffet,
          dateExpiration: roomTariffForm.dateExpiration || null,
          actif: roomTariffForm.actif,
        };

        const res = await apiClient.patch(
          `/api/tariffs/rooms/${roomTariffForm.roomId}/${editingRoomTariffId}`,
          payload,
        );
        if (res.success) {
          toast.success('Tarif mis à jour', 'La grille tarifaire a été modifiée avec succès.');
          setIsRoomTariffModalOpen(false);
          reloadRoomTariffs(roomTariffForm.roomId);
        } else {
          setRoomTariffFormError(res.error?.message || 'Erreur lors de la mise à jour.');
        }
      }
    } catch {
      setRoomTariffFormError('Erreur réseau lors de la communication.');
    } finally {
      setIsSavingRoomTariff(false);
    }
  };

  // --------------------------------------------------------------------------
  // Equipment Tariff Handlers
  // --------------------------------------------------------------------------
  const handleOpenCreateEquipmentTariff = () => {
    if (!selectedEquipmentId) {
      toast.error(
        'Sélection requise',
        'Veuillez sélectionner un équipement communal au préalable.',
      );
      return;
    }
    const today = new Date().toISOString().split('T')[0];
    setEquipmentTariffModalMode('create');
    setEditingEquipmentTariffId(null);
    setEquipmentTariffForm({
      equipmentId: selectedEquipmentId,
      userProfileType: 'PARTICULIER_RESIDENT',
      seasonId: '',
      uniteTarification: 'UNITE_JOUR',
      prixHtEuros: '20.00',
      tauxTva: '20.0',
      cautionEuros: '100.00',
      dateEffet: today,
      dateExpiration: '',
      actif: true,
    });
    setEquipmentTariffFormError(null);
    setIsEquipmentTariffModalOpen(true);
  };

  const handleOpenEditEquipmentTariff = (t: EquipmentTariffWithSeason) => {
    setEquipmentTariffModalMode('edit');
    setEditingEquipmentTariffId(t.id);
    setEquipmentTariffForm({
      equipmentId: t.equipment_id,
      userProfileType: t.user_profile_type,
      seasonId: t.season_id || '',
      uniteTarification: t.unite_tarification,
      prixHtEuros: (t.prix_ht_centimes / 100).toFixed(2),
      tauxTva: t.taux_tva.toString(),
      cautionEuros: (t.caution_unitaire_centimes / 100).toFixed(2),
      dateEffet: t.date_effet,
      dateExpiration: t.date_expiration || '',
      actif: t.actif,
    });
    setEquipmentTariffFormError(null);
    setIsEquipmentTariffModalOpen(true);
  };

  const handleToggleEquipmentTariffStatus = async (t: EquipmentTariffWithSeason) => {
    const newStatus = !t.actif;
    try {
      const res = await apiClient.patch(`/api/tariffs/equipment/${t.equipment_id}/${t.id}`, {
        actif: newStatus,
      });
      if (res.success) {
        toast.success(
          newStatus ? 'Tarif activé' : 'Tarif désactivé',
          `Le tarif de matériel est désormais ${newStatus ? 'actif' : 'inactif'}.`,
        );
        reloadEquipmentTariffs(t.equipment_id);
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible de mettre à jour ce tarif.');
      }
    } catch {
      toast.error('Erreur réseau', 'Impossible de modifier le tarif.');
    }
  };

  const handleSaveEquipmentTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    const prixHt = parseFloat(equipmentTariffForm.prixHtEuros || '0');
    const tauxTva = parseFloat(equipmentTariffForm.tauxTva || '20');
    const caution = parseFloat(equipmentTariffForm.cautionEuros || '0');

    if (isNaN(prixHt) || prixHt < 0) {
      setEquipmentTariffFormError('Le prix HT doit être un nombre positif ou nul.');
      return;
    }
    if (isNaN(tauxTva) || tauxTva < 0 || tauxTva > 100) {
      setEquipmentTariffFormError('Le taux de TVA doit être compris entre 0 et 100%.');
      return;
    }
    if (isNaN(caution) || caution < 0) {
      setEquipmentTariffFormError('La caution unitaire doit être un nombre positif ou nul.');
      return;
    }
    if (!equipmentTariffForm.dateEffet) {
      setEquipmentTariffFormError('La date d’effet est obligatoire.');
      return;
    }
    if (
      equipmentTariffForm.dateExpiration &&
      equipmentTariffForm.dateExpiration < equipmentTariffForm.dateEffet
    ) {
      setEquipmentTariffFormError(
        'La date d’expiration doit être postérieure ou égale à la date d’effet.',
      );
      return;
    }

    const prixHtCentimes = Math.round(prixHt * 100);
    const prixTtcCentimes = Math.round(prixHtCentimes * (1 + tauxTva / 100));
    const cautionUnitaireCentimes = Math.round(caution * 100);

    setIsSavingEquipmentTariff(true);
    setEquipmentTariffFormError(null);

    try {
      if (equipmentTariffModalMode === 'create') {
        const payload = {
          equipmentId: equipmentTariffForm.equipmentId,
          userProfileType: equipmentTariffForm.userProfileType,
          seasonId: equipmentTariffForm.seasonId || null,
          uniteTarification: equipmentTariffForm.uniteTarification,
          prixHtCentimes,
          tauxTva,
          prixTtcCentimes,
          cautionUnitaireCentimes,
          dateEffet: equipmentTariffForm.dateEffet,
          dateExpiration: equipmentTariffForm.dateExpiration || null,
          actif: equipmentTariffForm.actif,
        };

        const res = await apiClient.post('/api/tariffs/equipment', payload);
        if (res.success) {
          toast.success('Tarif enregistré', 'Le tarif de matériel a été configuré avec succès.');
          setIsEquipmentTariffModalOpen(false);
          reloadEquipmentTariffs(equipmentTariffForm.equipmentId);
        } else {
          setEquipmentTariffFormError(res.error?.message || 'Erreur lors de la création du tarif.');
        }
      } else if (editingEquipmentTariffId) {
        const payload = {
          userProfileType: equipmentTariffForm.userProfileType,
          seasonId: equipmentTariffForm.seasonId || null,
          uniteTarification: equipmentTariffForm.uniteTarification,
          prixHtCentimes,
          tauxTva,
          prixTtcCentimes,
          cautionUnitaireCentimes,
          dateEffet: equipmentTariffForm.dateEffet,
          dateExpiration: equipmentTariffForm.dateExpiration || null,
          actif: equipmentTariffForm.actif,
        };

        const res = await apiClient.patch(
          `/api/tariffs/equipment/${equipmentTariffForm.equipmentId}/${editingEquipmentTariffId}`,
          payload,
        );
        if (res.success) {
          toast.success('Tarif mis à jour', 'La grille tarifaire de matériel a été mise à jour.');
          setIsEquipmentTariffModalOpen(false);
          reloadEquipmentTariffs(equipmentTariffForm.equipmentId);
        } else {
          setEquipmentTariffFormError(res.error?.message || 'Erreur lors de la mise à jour.');
        }
      }
    } catch {
      setEquipmentTariffFormError('Erreur réseau lors de la communication.');
    } finally {
      setIsSavingEquipmentTariff(false);
    }
  };

  // --------------------------------------------------------------------------
  // Filtered Lists
  // --------------------------------------------------------------------------
  const filteredSeasons = useMemo(() => {
    return seasons.filter(s => {
      if (showActivesOnly && !s.actif) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return s.code.toLowerCase().includes(q) || s.libelle.toLowerCase().includes(q);
    });
  }, [seasons, showActivesOnly, searchQuery]);

  const filteredRoomTariffs = useMemo(() => {
    return roomTariffs.filter(t => {
      if (showActivesOnly && !t.actif) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const profileStr = formatProfileType(t.user_profile_type).toLowerCase();
      const unitStr = formatRoomUnitLabel(t.unite_tarification).toLowerCase();
      const seasonStr = (t.season_libelle || t.season_code || '').toLowerCase();
      return profileStr.includes(q) || unitStr.includes(q) || seasonStr.includes(q);
    });
  }, [roomTariffs, showActivesOnly, searchQuery]);

  const filteredEquipmentTariffs = useMemo(() => {
    return equipmentTariffs.filter(t => {
      if (showActivesOnly && !t.actif) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const profileStr = formatProfileType(t.user_profile_type).toLowerCase();
      const unitStr = formatEquipmentUnitLabel(t.unite_tarification).toLowerCase();
      const seasonStr = (t.season_libelle || t.season_code || '').toLowerCase();
      return profileStr.includes(q) || unitStr.includes(q) || seasonStr.includes(q);
    });
  }, [equipmentTariffs, showActivesOnly, searchQuery]);

  // Selected entities helper
  const currentRoom = rooms.find(r => r.id === selectedRoomId);
  const currentEquipment = equipments.find(e => e.id === selectedEquipmentId);

  // Live calculation helpers for modals
  const liveRoomTtc = useMemo(() => {
    const ht = parseFloat(roomTariffForm.prixHtEuros || '0');
    const tva = parseFloat(roomTariffForm.tauxTva || '20');
    if (isNaN(ht) || isNaN(tva)) return '0.00';
    return (ht * (1 + tva / 100)).toFixed(2);
  }, [roomTariffForm.prixHtEuros, roomTariffForm.tauxTva]);

  const liveEquipmentTtc = useMemo(() => {
    const ht = parseFloat(equipmentTariffForm.prixHtEuros || '0');
    const tva = parseFloat(equipmentTariffForm.tauxTva || '20');
    if (isNaN(ht) || isNaN(tva)) return '0.00';
    return (ht * (1 + tva / 100)).toFixed(2);
  }, [equipmentTariffForm.prixHtEuros, equipmentTariffForm.tauxTva]);

  // --------------------------------------------------------------------------
  // Authorization Guard
  // --------------------------------------------------------------------------
  if (isAuthLoading) {
    return (
      <AdminLayout title="Grille des Tarifs Communaux">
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
            La consultation et la modification des grilles tarifaires délibérées en conseil
            municipal sont réservées aux profils{' '}
            <span className="font-semibold text-slate-800">GESTIONNAIRE</span> et{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span>.
          </p>
          <div className="pt-2">
            <Link href="/gestionnaire">
              <Button variant="outline" size="sm">
                Retour au tableau de bord
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  // --------------------------------------------------------------------------
  // Render Main View
  // --------------------------------------------------------------------------
  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Espace Gestionnaire', href: '/gestionnaire' },
        { label: 'Grille des tarifs', isCurrent: true },
      ]}
      title="Grille Tarifaire & Saisons Communales"
      subtitle="Barèmes officiels des salles et matériels votés en délibération, gestion des saisons et calcul de TVA."
      actions={
        <div className="flex items-center gap-2">
          {activeTab === 'saisons' && (
            <Button
              size="sm"
              onClick={handleOpenCreateSeason}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              Nouvelle saison
            </Button>
          )}
          {activeTab === 'salles' && (
            <Button
              size="sm"
              onClick={handleOpenCreateRoomTariff}
              leftIcon={<Plus className="w-4 h-4" />}
              disabled={rooms.length === 0}
            >
              Nouveau tarif salle
            </Button>
          )}
          {activeTab === 'materiel' && (
            <Button
              size="sm"
              onClick={handleOpenCreateEquipmentTariff}
              leftIcon={<Plus className="w-4 h-4" />}
              disabled={equipments.length === 0}
            >
              Nouveau tarif matériel
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {/* Global Error Banner */}
        {globalError && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <p className="text-xs">{globalError}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setGlobalError(null);
                reloadSeasons();
                reloadRooms();
                reloadEquipments();
              }}
            >
              Réessayer
            </Button>
          </div>
        )}

        {/* Tab Switcher */}
        <div
          className="bg-white border border-slate-200/80 rounded-2xl p-1.5 flex flex-wrap items-center gap-1 shadow-2xs"
          role="tablist"
          aria-label="Sections des tarifs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'salles'}
            onClick={() => setActiveTab('salles')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'salles'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Tarifs des salles</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-xxs font-bold ${
                activeTab === 'salles' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {rooms.length} salles
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'materiel'}
            onClick={() => setActiveTab('materiel')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'materiel'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Tarifs du matériel</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-xxs font-bold ${
                activeTab === 'materiel' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {equipments.length} articles
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'saisons'}
            onClick={() => setActiveTab('saisons')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'saisons'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Saisons tarifaires</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-xxs font-bold ${
                activeTab === 'saisons' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {seasons.length}
            </span>
          </button>
        </div>

        {/* Filter bar */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:w-80">
            <Input
              aria-label={
                activeTab === 'saisons'
                  ? 'Filtrer par code ou libellé de saison'
                  : 'Filtrer par profil, unité, saison'
              }
              placeholder={
                activeTab === 'saisons'
                  ? 'Filtrer par code ou libellé de saison...'
                  : 'Filtrer par profil, unité, saison...'
              }
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="flex items-center gap-4 w-full sm:w-auto justify-end">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showActivesOnly}
                onChange={e => setShowActivesOnly(e.target.checked)}
                className="w-4 h-4 rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)] border-slate-300"
              />
              <span>Tarifs &amp; saisons actifs uniquement</span>
            </label>
          </div>
        </div>

        {/* ================================================================= */}
        {/* SECTION 1 : SAISONS TARIFAIRES                                   */}
        {/* ================================================================= */}
        {activeTab === 'saisons' && (
          <div className="space-y-4">
            {isLoadingSeasons ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--theme-primary)]" />
                <p className="text-xs text-slate-500">Chargement des saisons tarifaires...</p>
              </div>
            ) : filteredSeasons.length === 0 ? (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
                <Calendar className="w-10 h-10 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-800 text-sm">Aucune saison tarifaire</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {searchQuery
                    ? 'Aucune saison ne correspond à votre filtre de recherche.'
                    : 'Les saisons permettent d’appliquer une tarification différenciée (ex: Haute saison estivale, Chauffage hiver).'}
                </p>
                <Button
                  size="sm"
                  onClick={handleOpenCreateSeason}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Créer une première saison
                </Button>
              </div>
            ) : (
              <Table caption="Calendrier des saisons tarifaires de la collectivité">
                <TableHeader>
                  <TableRow>
                    <TableHead>Code &amp; Intitulé</TableHead>
                    <TableHead>Période d&apos;application</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSeasons.map(season => {
                    const dDebut = new Date(season.date_debut).toLocaleDateString('fr-FR');
                    const dFin = new Date(season.date_fin).toLocaleDateString('fr-FR');
                    return (
                      <TableRow key={season.id}>
                        <TableCell>
                          <span className="font-mono text-xxs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                            {season.code}
                          </span>
                          <strong className="text-xs text-slate-900 block mt-1">
                            {season.libelle}
                          </strong>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              Du {dDebut} au {dFin}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={season.actif ? 'validee' : 'refusee'}
                            label={season.actif ? 'Actif' : 'Désactivé'}
                            size="sm"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditSeason(season)}
                              leftIcon={<Edit className="w-3.5 h-3.5" />}
                            >
                              Modifier
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleSeasonStatus(season)}
                              className={
                                season.actif
                                  ? 'text-amber-700 hover:bg-amber-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span className="ml-1">
                                {season.actif ? 'Désactiver' : 'Activer'}
                              </span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* SECTION 2 : TARIFS SALLES                                         */}
        {/* ================================================================= */}
        {activeTab === 'salles' && (
          <div className="space-y-6">
            {/* Room Selector Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block">
                  Salle communale active
                </span>
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[var(--theme-primary)]" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {currentRoom
                      ? `${currentRoom.nom} (${currentRoom.code})`
                      : 'Sélectionnez une salle'}
                  </h3>
                </div>
              </div>

              <div className="w-full md:w-80">
                <Select
                  value={selectedRoomId}
                  onChange={e => setSelectedRoomId(e.target.value)}
                  options={rooms.map(r => ({
                    value: r.id,
                    label: `${r.nom} (${r.code})`,
                  }))}
                  placeholder="Choisir une salle communale..."
                />
              </div>
            </div>

            {/* Room Tariffs Table */}
            {isLoadingRoomTariffs ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--theme-primary)]" />
                <p className="text-xs text-slate-500">Chargement de la grille tarifaire...</p>
              </div>
            ) : filteredRoomTariffs.length === 0 ? (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
                <Receipt className="w-10 h-10 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-800 text-sm">
                  Aucun tarif configuré pour cette salle
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {searchQuery
                    ? 'Aucun tarif ne correspond à vos filtres.'
                    : 'Créez les barèmes par profil usager (particulier résident, association, entreprise) et unité de durée.'}
                </p>
                <Button
                  size="sm"
                  onClick={handleOpenCreateRoomTariff}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Ajouter un tarif pour cette salle
                </Button>
              </div>
            ) : (
              <Table
                caption={`Grille tarifaire officielle pour la salle ${currentRoom?.nom || ''}`}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>Profil usager</TableHead>
                    <TableHead>Unité de calcul</TableHead>
                    <TableHead>Saison</TableHead>
                    <TableHead>Montant HT / TVA / TTC</TableHead>
                    <TableHead>Caution</TableHead>
                    <TableHead>Validité</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRoomTariffs.map(tariff => {
                    const seasonLabel =
                      tariff.season_libelle || tariff.season_code || 'Toutes saisons';
                    return (
                      <TableRow key={tariff.id}>
                        <TableCell className="text-xs">
                          <strong className="text-slate-900 block">
                            {formatProfileType(tariff.user_profile_type)}
                          </strong>
                          <span className="text-xxs font-mono text-slate-400">
                            {tariff.user_profile_type}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-800">
                          {formatRoomUnitLabel(tariff.unite_tarification)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span
                            className={`px-2 py-0.5 rounded text-xxs font-medium ${tariff.season_id ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-slate-100 text-slate-600'}`}
                          >
                            {seasonLabel}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs">
                          <strong className="text-slate-900 font-bold block text-sm">
                            {formatCentimesToEuros(tariff.prix_ttc_centimes)} TTC
                          </strong>
                          <span className="text-xxs text-slate-500">
                            HT : {formatCentimesToEuros(tariff.prix_ht_centimes)} (TVA{' '}
                            {tariff.taux_tva}%)
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-700">
                          {formatCentimesToEuros(tariff.caution_centimes)}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          <span className="block">
                            Dès le {new Date(tariff.date_effet).toLocaleDateString('fr-FR')}
                          </span>
                          {tariff.date_expiration ? (
                            <span className="text-xxs text-slate-400">
                              Jusqu&apos;au{' '}
                              {new Date(tariff.date_expiration).toLocaleDateString('fr-FR')}
                            </span>
                          ) : (
                            <span className="text-xxs text-slate-400">Durée indéterminée</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={tariff.actif ? 'validee' : 'refusee'}
                            label={tariff.actif ? 'Actif' : 'Inactif'}
                            size="sm"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditRoomTariff(tariff)}
                              leftIcon={<Edit className="w-3.5 h-3.5" />}
                            >
                              Modifier
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleRoomTariffStatus(tariff)}
                              className={
                                tariff.actif
                                  ? 'text-amber-700 hover:bg-amber-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span className="ml-1">
                                {tariff.actif ? 'Désactiver' : 'Activer'}
                              </span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* SECTION 3 : TARIFS MATÉRIEL                                       */}
        {/* ================================================================= */}
        {activeTab === 'materiel' && (
          <div className="space-y-6">
            {/* Equipment Selector Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block">
                  Équipement communal sélectionné
                </span>
                <div className="flex items-center gap-2">
                  <Package className="w-5 h-5 text-[var(--theme-primary)]" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {currentEquipment
                      ? `${currentEquipment.nom} (${currentEquipment.code})`
                      : 'Sélectionnez un matériel'}
                  </h3>
                </div>
              </div>

              <div className="w-full md:w-80">
                <Select
                  value={selectedEquipmentId}
                  onChange={e => setSelectedEquipmentId(e.target.value)}
                  options={equipments.map(eq => ({
                    value: eq.id,
                    label: `${eq.nom} (${eq.code})`,
                  }))}
                  placeholder="Choisir un matériel..."
                />
              </div>
            </div>

            {/* Equipment Tariffs Table */}
            {isLoadingEquipmentTariffs ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--theme-primary)]" />
                <p className="text-xs text-slate-500">Chargement de la grille matériel...</p>
              </div>
            ) : filteredEquipmentTariffs.length === 0 ? (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
                <Receipt className="w-10 h-10 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-800 text-sm">
                  Aucun tarif configuré pour ce matériel
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {searchQuery
                    ? 'Aucun tarif ne correspond à vos filtres.'
                    : 'Configurez la tarification unitaire par jour ou par forfait événementiel pour ce matériel communal.'}
                </p>
                <Button
                  size="sm"
                  onClick={handleOpenCreateEquipmentTariff}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Ajouter un tarif pour ce matériel
                </Button>
              </div>
            ) : (
              <Table
                caption={`Grille tarifaire officielle pour le matériel ${currentEquipment?.nom || ''}`}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>Profil usager</TableHead>
                    <TableHead>Unité de facturation</TableHead>
                    <TableHead>Saison</TableHead>
                    <TableHead>Montant HT / TVA / TTC</TableHead>
                    <TableHead>Caution unitaire</TableHead>
                    <TableHead>Validité</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEquipmentTariffs.map(tariff => {
                    const seasonLabel =
                      tariff.season_libelle || tariff.season_code || 'Toutes saisons';
                    return (
                      <TableRow key={tariff.id}>
                        <TableCell className="text-xs">
                          <strong className="text-slate-900 block">
                            {formatProfileType(tariff.user_profile_type)}
                          </strong>
                          <span className="text-xxs font-mono text-slate-400">
                            {tariff.user_profile_type}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-800">
                          {formatEquipmentUnitLabel(tariff.unite_tarification)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span
                            className={`px-2 py-0.5 rounded text-xxs font-medium ${tariff.season_id ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-slate-100 text-slate-600'}`}
                          >
                            {seasonLabel}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs">
                          <strong className="text-slate-900 font-bold block text-sm">
                            {formatCentimesToEuros(tariff.prix_ttc_centimes)} TTC
                          </strong>
                          <span className="text-xxs text-slate-500">
                            HT : {formatCentimesToEuros(tariff.prix_ht_centimes)} (TVA{' '}
                            {tariff.taux_tva}%)
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-700">
                          {formatCentimesToEuros(tariff.caution_unitaire_centimes)}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          <span className="block">
                            Dès le {new Date(tariff.date_effet).toLocaleDateString('fr-FR')}
                          </span>
                          {tariff.date_expiration ? (
                            <span className="text-xxs text-slate-400">
                              Jusqu&apos;au{' '}
                              {new Date(tariff.date_expiration).toLocaleDateString('fr-FR')}
                            </span>
                          ) : (
                            <span className="text-xxs text-slate-400">Durée indéterminée</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={tariff.actif ? 'validee' : 'refusee'}
                            label={tariff.actif ? 'Actif' : 'Inactif'}
                            size="sm"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditEquipmentTariff(tariff)}
                              leftIcon={<Edit className="w-3.5 h-3.5" />}
                            >
                              Modifier
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleEquipmentTariffStatus(tariff)}
                              className={
                                tariff.actif
                                  ? 'text-amber-700 hover:bg-amber-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span className="ml-1">
                                {tariff.actif ? 'Désactiver' : 'Activer'}
                              </span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL : CRÉATION / MODIFICATION DE SAISON                            */}
      {/* ===================================================================== */}
      <Modal
        isOpen={isSeasonModalOpen}
        onClose={() => {
          if (!isSavingSeason) setIsSeasonModalOpen(false);
        }}
        title={
          seasonModalMode === 'create'
            ? 'Créer une nouvelle saison tarifaire'
            : 'Modifier la saison tarifaire'
        }
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button
              variant="outline"
              size="sm"
              disabled={isSavingSeason}
              onClick={() => setIsSeasonModalOpen(false)}
            >
              Annuler
            </Button>
            <Button
              size="sm"
              disabled={isSavingSeason}
              onClick={handleSaveSeason}
              leftIcon={
                isSavingSeason ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )
              }
            >
              {isSavingSeason
                ? 'Enregistrement...'
                : seasonModalMode === 'create'
                  ? 'Créer la saison'
                  : 'Mettre à jour'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSaveSeason} className="space-y-4 text-xs">
          {seasonFormError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{seasonFormError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Code identifiant de la saison <span className="text-rose-600">*</span>
            </label>
            <Input
              value={seasonForm.code}
              onChange={e => setSeasonForm({ ...seasonForm, code: e.target.value.toUpperCase() })}
              placeholder="Ex: HAUTE_SAISON_2026, HIVER_CHAUFFAGE"
              isRequired
            />
            <span className="text-xxs text-slate-400 mt-1 block">
              Format conventionnel en lettres majuscules sans espaces.
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Libellé lisible <span className="text-rose-600">*</span>
            </label>
            <Input
              value={seasonForm.libelle}
              onChange={e => setSeasonForm({ ...seasonForm, libelle: e.target.value })}
              placeholder="Ex: Haute saison estivale (Juin à Septembre)"
              isRequired
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date de début (inclus) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="date"
                value={seasonForm.dateDebut}
                onChange={e => setSeasonForm({ ...seasonForm, dateDebut: e.target.value })}
                isRequired
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date de fin (inclus) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="date"
                value={seasonForm.dateFin}
                onChange={e => setSeasonForm({ ...seasonForm, dateFin: e.target.value })}
                isRequired
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <div>
              <strong className="text-xs text-slate-800 block">Statut de la saison</strong>
              <span className="text-xxs text-slate-400">
                Une saison désactivée n&apos;est plus prise en compte lors du calcul automatique des
                tarifs.
              </span>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={seasonForm.actif}
                onChange={e => setSeasonForm({ ...seasonForm, actif: e.target.checked })}
                className="w-4 h-4 rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)] border-slate-300"
              />
              <span className="text-xs font-semibold text-slate-700">Active</span>
            </label>
          </div>
        </form>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL : CRÉATION / MODIFICATION DE TARIF SALLE                       */}
      {/* ===================================================================== */}
      <Modal
        isOpen={isRoomTariffModalOpen}
        onClose={() => {
          if (!isSavingRoomTariff) setIsRoomTariffModalOpen(false);
        }}
        title={
          roomTariffModalMode === 'create'
            ? `Nouveau tarif • ${currentRoom?.nom || 'Salle'}`
            : 'Modifier le tarif de salle'
        }
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <Euro className="w-4 h-4 text-emerald-600" />
              <span>
                Calcul TTC direct :{' '}
                <strong className="text-slate-900 font-bold">{liveRoomTtc} €</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isSavingRoomTariff}
                onClick={() => setIsRoomTariffModalOpen(false)}
              >
                Annuler
              </Button>
              <Button
                size="sm"
                disabled={isSavingRoomTariff}
                onClick={handleSaveRoomTariff}
                leftIcon={
                  isSavingRoomTariff ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )
                }
              >
                {isSavingRoomTariff
                  ? 'Enregistrement...'
                  : roomTariffModalMode === 'create'
                    ? 'Enregistrer le tarif'
                    : 'Mettre à jour'}
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleSaveRoomTariff} className="space-y-4 text-xs">
          {roomTariffFormError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{roomTariffFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Profil usager <span className="text-rose-600">*</span>
              </label>
              <Select
                value={roomTariffForm.userProfileType}
                onChange={e =>
                  setRoomTariffForm({
                    ...roomTariffForm,
                    userProfileType: e.target.value as UserProfileType,
                  })
                }
                options={USER_PROFILES}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unité de tarification <span className="text-rose-600">*</span>
              </label>
              <Select
                value={roomTariffForm.uniteTarification}
                onChange={e =>
                  setRoomTariffForm({
                    ...roomTariffForm,
                    uniteTarification: e.target.value as RoomTariffUnit,
                  })
                }
                options={ROOM_UNITS}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Saison tarifaire optionnelle
            </label>
            <Select
              value={roomTariffForm.seasonId}
              onChange={e => setRoomTariffForm({ ...roomTariffForm, seasonId: e.target.value })}
              options={[
                { value: '', label: '— Aucune / Applicable toute l’année (tarif permanent) —' },
                ...seasons.map(s => ({
                  value: s.id,
                  label: `${s.libelle} (${s.code})`,
                })),
              ]}
            />
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Prix HT (€) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={roomTariffForm.prixHtEuros}
                onChange={e =>
                  setRoomTariffForm({ ...roomTariffForm, prixHtEuros: e.target.value })
                }
                placeholder="Ex: 150.00"
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Taux TVA (%) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={roomTariffForm.tauxTva}
                onChange={e => setRoomTariffForm({ ...roomTariffForm, tauxTva: e.target.value })}
                placeholder="20.0"
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Montant TTC résultant
              </label>
              <div className="h-10 px-3 py-2 bg-white border border-slate-300 rounded-lg flex items-center justify-between font-bold text-slate-900 text-sm">
                <span>{liveRoomTtc} €</span>
                <span className="text-xxs font-normal text-slate-400">calculé</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Montant de la caution exigée (€) <span className="text-rose-600">*</span>
            </label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={roomTariffForm.cautionEuros}
              onChange={e => setRoomTariffForm({ ...roomTariffForm, cautionEuros: e.target.value })}
              placeholder="Ex: 500.00"
              isRequired
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date d&apos;effet <span className="text-rose-600">*</span>
              </label>
              <Input
                type="date"
                value={roomTariffForm.dateEffet}
                onChange={e => setRoomTariffForm({ ...roomTariffForm, dateEffet: e.target.value })}
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date d&apos;expiration (optionnelle)
              </label>
              <Input
                type="date"
                value={roomTariffForm.dateExpiration}
                onChange={e =>
                  setRoomTariffForm({ ...roomTariffForm, dateExpiration: e.target.value })
                }
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <div>
              <strong className="text-xs text-slate-800 block">Disponibilité du tarif</strong>
              <span className="text-xxs text-slate-400">
                Cochez pour rendre ce barème éligible lors du calcul des devis et conventions.
              </span>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={roomTariffForm.actif}
                onChange={e => setRoomTariffForm({ ...roomTariffForm, actif: e.target.checked })}
                className="w-4 h-4 rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)] border-slate-300"
              />
              <span className="text-xs font-semibold text-slate-700">Tarif actif</span>
            </label>
          </div>
        </form>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL : CRÉATION / MODIFICATION DE TARIF MATÉRIEL                    */}
      {/* ===================================================================== */}
      <Modal
        isOpen={isEquipmentTariffModalOpen}
        onClose={() => {
          if (!isSavingEquipmentTariff) setIsEquipmentTariffModalOpen(false);
        }}
        title={
          equipmentTariffModalMode === 'create'
            ? `Nouveau tarif matériel • ${currentEquipment?.nom || 'Article'}`
            : 'Modifier le tarif de matériel'
        }
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <Euro className="w-4 h-4 text-emerald-600" />
              <span>
                TTC unitaire :{' '}
                <strong className="text-slate-900 font-bold">{liveEquipmentTtc} €</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isSavingEquipmentTariff}
                onClick={() => setIsEquipmentTariffModalOpen(false)}
              >
                Annuler
              </Button>
              <Button
                size="sm"
                disabled={isSavingEquipmentTariff}
                onClick={handleSaveEquipmentTariff}
                leftIcon={
                  isSavingEquipmentTariff ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )
                }
              >
                {isSavingEquipmentTariff
                  ? 'Enregistrement...'
                  : equipmentTariffModalMode === 'create'
                    ? 'Enregistrer le tarif'
                    : 'Mettre à jour'}
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleSaveEquipmentTariff} className="space-y-4 text-xs">
          {equipmentTariffFormError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{equipmentTariffFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Profil usager <span className="text-rose-600">*</span>
              </label>
              <Select
                value={equipmentTariffForm.userProfileType}
                onChange={e =>
                  setEquipmentTariffForm({
                    ...equipmentTariffForm,
                    userProfileType: e.target.value as UserProfileType,
                  })
                }
                options={USER_PROFILES}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unité de facturation <span className="text-rose-600">*</span>
              </label>
              <Select
                value={equipmentTariffForm.uniteTarification}
                onChange={e =>
                  setEquipmentTariffForm({
                    ...equipmentTariffForm,
                    uniteTarification: e.target.value as EquipmentTariffUnit,
                  })
                }
                options={EQUIPMENT_UNITS}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Saison tarifaire optionnelle
            </label>
            <Select
              value={equipmentTariffForm.seasonId}
              onChange={e =>
                setEquipmentTariffForm({ ...equipmentTariffForm, seasonId: e.target.value })
              }
              options={[
                { value: '', label: '— Aucune / Permanent toute l’année —' },
                ...seasons.map(s => ({
                  value: s.id,
                  label: `${s.libelle} (${s.code})`,
                })),
              ]}
            />
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Prix HT unitaire (€) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={equipmentTariffForm.prixHtEuros}
                onChange={e =>
                  setEquipmentTariffForm({ ...equipmentTariffForm, prixHtEuros: e.target.value })
                }
                placeholder="Ex: 20.00"
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Taux TVA (%) <span className="text-rose-600">*</span>
              </label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={equipmentTariffForm.tauxTva}
                onChange={e =>
                  setEquipmentTariffForm({ ...equipmentTariffForm, tauxTva: e.target.value })
                }
                placeholder="20.0"
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Prix TTC unitaire
              </label>
              <div className="h-10 px-3 py-2 bg-white border border-slate-300 rounded-lg flex items-center justify-between font-bold text-slate-900 text-sm">
                <span>{liveEquipmentTtc} €</span>
                <span className="text-xxs font-normal text-slate-400">calculé</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Caution unitaire (€) <span className="text-rose-600">*</span>
            </label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={equipmentTariffForm.cautionEuros}
              onChange={e =>
                setEquipmentTariffForm({ ...equipmentTariffForm, cautionEuros: e.target.value })
              }
              placeholder="Ex: 100.00"
              isRequired
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date d&apos;effet <span className="text-rose-600">*</span>
              </label>
              <Input
                type="date"
                value={equipmentTariffForm.dateEffet}
                onChange={e =>
                  setEquipmentTariffForm({ ...equipmentTariffForm, dateEffet: e.target.value })
                }
                isRequired
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date d&apos;expiration (optionnelle)
              </label>
              <Input
                type="date"
                value={equipmentTariffForm.dateExpiration}
                onChange={e =>
                  setEquipmentTariffForm({ ...equipmentTariffForm, dateExpiration: e.target.value })
                }
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <div>
              <strong className="text-xs text-slate-800 block">
                Disponibilité du tarif matériel
              </strong>
              <span className="text-xxs text-slate-400">
                Active ce barème pour le calcul des suppléments de matériel sur les réservations.
              </span>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={equipmentTariffForm.actif}
                onChange={e =>
                  setEquipmentTariffForm({ ...equipmentTariffForm, actif: e.target.checked })
                }
                className="w-4 h-4 rounded text-[var(--theme-primary)] focus:ring-[var(--theme-primary)] border-slate-300"
              />
              <span className="text-xs font-semibold text-slate-700">Tarif actif</span>
            </label>
          </div>
        </form>
      </Modal>
    </AdminLayout>
  );
}
