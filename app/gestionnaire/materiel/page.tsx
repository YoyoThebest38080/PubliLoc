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
import { Select } from '@/src/ui/components/Select';
import { Textarea } from '@/src/ui/components/Textarea';
import { Modal } from '@/src/ui/components/Modal';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { Pagination } from '@/src/ui/components/Pagination';
import {
  Plus,
  Search,
  CheckCircle2,
  Wrench,
  AlertCircle,
  Loader2,
  Edit,
  Eye,
  Power,
  ShieldAlert,
  Filter,
  RotateCcw,
  Package,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

interface EquipmentData {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  categorie: string;
  quantiteStock: number;
  quantiteEnMaintenance: number;
  quantiteDisponible: number;
  defaultRoomId: string | null;
  defaultRoomNom?: string | null;
  cautionUnitaireCentimes: number;
  actif: boolean;
}

interface MaintenanceData {
  id: string;
  equipmentId: string;
  quantite: number;
  motif: string;
  statut: 'EN_COURS' | 'RESOLUE' | 'REFORME_DEFINITIVE';
  dateDebut: string;
  dateFin: string | null;
}

interface RoomOption {
  id: string;
  nom: string;
  code: string;
}

interface EquipmentFormData {
  code: string;
  nom: string;
  description: string;
  categorie: string;
  quantiteStock: string;
  defaultRoomId: string;
  cautionUnitaireEuros: string;
  actif: boolean;
}

const DEFAULT_EQUIPMENT_FORM: EquipmentFormData = {
  code: '',
  nom: '',
  description: '',
  categorie: 'MOBILIER',
  quantiteStock: '1',
  defaultRoomId: '',
  cautionUnitaireEuros: '0',
  actif: true,
};

const CATEGORY_OPTIONS = [
  { value: 'MOBILIER', label: 'MOBILIER' },
  { value: 'AUDIOVISUEL', label: 'AUDIOVISUEL' },
  { value: 'CUISINE', label: 'CUISINE' },
  { value: 'SCENIQUE', label: 'SCENIQUE' },
  { value: 'AUTRE', label: 'AUTRE' },
];

function normalizeEquipment(e: any): EquipmentData {
  return {
    id: e.id,
    code: e.code,
    nom: e.nom,
    description: e.description ?? null,
    categorie: e.categorie,
    quantiteStock: Number(e.quantite_stock ?? e.quantiteStock ?? 0),
    quantiteEnMaintenance: Number(e.quantite_en_maintenance ?? e.quantiteEnMaintenance ?? 0),
    quantiteDisponible: Number(e.quantite_disponible ?? e.quantiteDisponible ?? 0),
    defaultRoomId: e.default_room_id ?? e.defaultRoomId ?? null,
    defaultRoomNom: e.default_room_nom ?? e.defaultRoomNom ?? null,
    cautionUnitaireCentimes: Number(e.caution_unitaire_centimes ?? e.cautionUnitaireCentimes ?? 0),
    actif: Boolean(e.actif),
  };
}

function normalizeMaintenance(m: any): MaintenanceData {
  return {
    id: m.id,
    equipmentId: m.equipment_id ?? m.equipmentId,
    quantite: Number(m.quantite ?? 0),
    motif: m.motif,
    statut: m.statut,
    dateDebut: m.date_debut ?? m.dateDebut,
    dateFin: m.date_fin ?? m.dateFin ?? null,
  };
}

export default function MaterialsManagementPage() {
  const toast = useToast();
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [equipments, setEquipments] = useState<EquipmentData[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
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

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TOUS' | 'ACTIF' | 'INACTIF' | 'MAINTENANCE'>(
    'TOUS',
  );

  // Equipment Detail & Edit Modal
  const [selectedEqForDetails, setSelectedEqForDetails] = useState<EquipmentData | null>(null);
  const [detailModalMode, setDetailModalMode] = useState<'details' | 'edit'>('details');
  const [editFormData, setEditFormData] = useState<EquipmentFormData>(DEFAULT_EQUIPMENT_FORM);
  const [editFormErrors, setEditFormErrors] = useState<Record<string, string>>({});
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [editApiError, setEditApiError] = useState<string | null>(null);
  const [isTogglingActif, setIsTogglingActif] = useState<boolean>(false);

  // Equipment Create Modal
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createFormData, setCreateFormData] = useState<EquipmentFormData>(DEFAULT_EQUIPMENT_FORM);
  const [createFormErrors, setCreateFormErrors] = useState<Record<string, string>>({});
  const [isSavingCreate, setIsSavingCreate] = useState<boolean>(false);
  const [createApiError, setCreateApiError] = useState<string | null>(null);

  // Maintenance modal
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentData | null>(null);
  const [maintenances, setMaintenances] = useState<MaintenanceData[]>([]);
  const [isLoadingMaintenances, setIsLoadingMaintenances] = useState<boolean>(false);
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null);
  const [isClosingId, setIsClosingId] = useState<string | null>(null);

  // New maintenance declaration inside modal
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newMaintQty, setNewMaintQty] = useState<string>('1');
  const [newMaintMotif, setNewMaintMotif] = useState<string>('');
  const [isSubmittingMaint, setIsSubmittingMaint] = useState<boolean>(false);

  const loadEquipments = () => {
    setIsLoading(true);
    setError(null);
    apiClient
      .get<any[]>('/api/equipment?activesUniquement=false')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const list = res.data.map(normalizeEquipment);
          setEquipments(list);
          if (selectedEquipment) {
            const current = list.find(e => e.id === selectedEquipment.id);
            if (current) setSelectedEquipment(current);
          }
          if (selectedEqForDetails) {
            const current = list.find(e => e.id === selectedEqForDetails.id);
            if (current) setSelectedEqForDetails(current);
          }
        } else {
          setError(res.error?.message || 'Impossible de charger l’inventaire du matériel');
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
            setRooms(res.data.map((r: any) => ({ id: r.id, nom: r.nom, code: r.code })));
          }
        })
        .catch(() => {});

      apiClient
        .get<any[]>('/api/equipment?activesUniquement=false')
        .then(res => {
          if (!isMounted) return;
          if (res.success && Array.isArray(res.data)) {
            setEquipments(res.data.map(normalizeEquipment));
          } else {
            setError(res.error?.message || 'Impossible de charger l’inventaire du matériel');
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

  // Validation according to backend Zod constraints
  const validateEquipmentForm = (
    data: EquipmentFormData,
  ): { errors: Record<string, string>; isValid: boolean } => {
    const errors: Record<string, string> = {};

    if (!data.code.trim()) {
      errors.code = 'Le code du matériel est obligatoire';
    } else if (data.code.trim().length > 50) {
      errors.code = 'Le code ne peut excéder 50 caractères';
    }

    if (!data.nom.trim()) {
      errors.nom = 'Le nom du matériel est obligatoire';
    } else if (data.nom.trim().length > 150) {
      errors.nom = 'Le nom ne peut excéder 150 caractères';
    }

    if (!['MOBILIER', 'AUDIOVISUEL', 'CUISINE', 'SCENIQUE', 'AUTRE'].includes(data.categorie)) {
      errors.categorie = 'Catégorie non valide';
    }

    const stock = parseInt(data.quantiteStock, 10);
    if (isNaN(stock) || stock < 0) {
      errors.quantiteStock = 'La quantité en stock doit être un entier supérieur ou égal à 0';
    }

    const caution = parseFloat(data.cautionUnitaireEuros);
    if (isNaN(caution) || caution < 0) {
      errors.cautionUnitaireEuros = 'Le montant de la caution doit être positif ou nul';
    }

    return { errors, isValid: Object.keys(errors).length === 0 };
  };

  // Open Details Modal
  const handleOpenDetails = (eq: EquipmentData) => {
    setSelectedEqForDetails(eq);
    setDetailModalMode('details');
    setEditApiError(null);
    setEditFormErrors({});
  };

  // Switch to Edit Mode
  const handleSwitchToEdit = () => {
    if (!selectedEqForDetails) return;
    setEditFormData({
      code: selectedEqForDetails.code,
      nom: selectedEqForDetails.nom,
      description: selectedEqForDetails.description || '',
      categorie: selectedEqForDetails.categorie,
      quantiteStock: String(selectedEqForDetails.quantiteStock),
      defaultRoomId: selectedEqForDetails.defaultRoomId || '',
      cautionUnitaireEuros: String(selectedEqForDetails.cautionUnitaireCentimes / 100),
      actif: selectedEqForDetails.actif,
    });
    setEditFormErrors({});
    setEditApiError(null);
    setDetailModalMode('edit');
  };

  // Submit Update Equipment (PATCH /api/equipment/:id)
  const handleUpdateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEqForDetails) return;

    const { errors, isValid } = validateEquipmentForm(editFormData);
    if (!isValid) {
      setEditFormErrors(errors);
      toast.error('Formulaire incomplet', 'Veuillez vérifier les informations saisies.');
      return;
    }

    setIsSavingEdit(true);
    setEditApiError(null);

    const cautionCentimes = Math.round(parseFloat(editFormData.cautionUnitaireEuros) * 100);
    const payload = {
      code: editFormData.code.trim(),
      nom: editFormData.nom.trim(),
      description: editFormData.description.trim() ? editFormData.description.trim() : null,
      categorie: editFormData.categorie,
      quantiteStock: parseInt(editFormData.quantiteStock, 10) || 0,
      defaultRoomId: editFormData.defaultRoomId ? editFormData.defaultRoomId : null,
      cautionUnitaireCentimes: isNaN(cautionCentimes) ? 0 : cautionCentimes,
      actif: editFormData.actif,
    };

    try {
      const res = await apiClient.patch<any>(`/api/equipment/${selectedEqForDetails.id}`, payload);
      if (res.success && res.data) {
        const updated = normalizeEquipment(res.data);
        setEquipments(prev => prev.map(eq => (eq.id === updated.id ? updated : eq)));
        setSelectedEqForDetails(updated);
        setDetailModalMode('details');
        toast.success(
          'Matériel mis à jour',
          `Les informations de « ${updated.nom} » ont été enregistrées avec succès.`,
        );
      } else {
        const msg = res.error?.message || 'Erreur lors de la mise à jour de l’équipement';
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

  // Toggle Equipment Active status
  const handleToggleActif = async (eq: EquipmentData, newActif: boolean) => {
    setIsTogglingActif(true);
    try {
      const res = await apiClient.patch<any>(`/api/equipment/${eq.id}`, { actif: newActif });
      if (res.success && res.data) {
        const updated = normalizeEquipment(res.data);
        setEquipments(prev => prev.map(item => (item.id === updated.id ? updated : item)));
        setSelectedEqForDetails(updated);
        toast.success(
          'Statut mis à jour',
          `Le matériel « ${updated.nom} » est maintenant ${newActif ? 'actif et disponible' : 'désactivé (réformé / hors service)'}.`,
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

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setCreateFormData(DEFAULT_EQUIPMENT_FORM);
    setCreateFormErrors({});
    setCreateApiError(null);
    setIsCreateOpen(true);
  };

  // Submit Create Equipment (POST /api/equipment)
  const handleCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();

    const { errors, isValid } = validateEquipmentForm(createFormData);
    if (!isValid) {
      setCreateFormErrors(errors);
      toast.error('Formulaire incomplet', 'Veuillez vérifier les informations saisies.');
      return;
    }

    setIsSavingCreate(true);
    setCreateApiError(null);

    const cautionCentimes = Math.round(parseFloat(createFormData.cautionUnitaireEuros) * 100);
    const payload = {
      code: createFormData.code.trim(),
      nom: createFormData.nom.trim(),
      description: createFormData.description.trim() ? createFormData.description.trim() : null,
      categorie: createFormData.categorie,
      quantiteStock: parseInt(createFormData.quantiteStock, 10) || 0,
      defaultRoomId: createFormData.defaultRoomId ? createFormData.defaultRoomId : null,
      cautionUnitaireCentimes: isNaN(cautionCentimes) ? 0 : cautionCentimes,
      actif: createFormData.actif,
    };

    try {
      const res = await apiClient.post<any>('/api/equipment', payload);
      if (res.success && res.data) {
        const created = normalizeEquipment(res.data);
        setEquipments(prev => [created, ...prev]);
        setIsCreateOpen(false);
        toast.success(
          'Équipement créé',
          `Le matériel « ${created.nom} » (code : ${created.code}) a été ajouté au stock municipal.`,
        );
        loadEquipments();
      } else {
        const msg = res.error?.message || 'Erreur lors de la création de l’équipement';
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

  const handleOpenMaintenanceModal = (eq: EquipmentData) => {
    setSelectedEquipment(eq);
    setShowAddForm(false);
    setNewMaintQty('1');
    setNewMaintMotif('');
    loadMaintenances(eq.id);
  };

  const loadMaintenances = async (equipmentId: string) => {
    setIsLoadingMaintenances(true);
    setMaintenanceError(null);
    try {
      const res = await apiClient.get<any[]>(`/api/equipment/${equipmentId}/maintenances`);
      if (res.success && Array.isArray(res.data)) {
        setMaintenances(res.data.map(normalizeMaintenance));
      } else {
        setMaintenanceError(res.error?.message || 'Impossible de charger les immobilisations');
      }
    } catch {
      setMaintenanceError('Erreur de communication avec le serveur');
    } finally {
      setIsLoadingMaintenances(false);
    }
  };

  const handleCloseMaintenance = async (maintenanceId: string) => {
    if (!selectedEquipment) return;
    setIsClosingId(maintenanceId);
    try {
      const res = await apiClient.post<any>(
        `/api/equipment/${selectedEquipment.id}/maintenances/${maintenanceId}/close`,
        { statut: 'RESOLUE' },
      );
      if (res.success) {
        toast.success(
          'Immobilisation clôturée',
          'Le matériel a été remis dans le stock disponible communal.',
        );
        loadMaintenances(selectedEquipment.id);
        loadEquipments();
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible de clôturer l’immobilisation');
      }
    } catch {
      toast.error('Erreur', 'Erreur de communication avec le serveur');
    } finally {
      setIsClosingId(null);
    }
  };

  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEquipment) return;
    const qty = parseInt(newMaintQty, 10);
    if (isNaN(qty) || qty <= 0) {
      toast.error('Erreur de saisie', 'La quantité immobilisée doit être supérieure à zéro.');
      return;
    }
    if (qty > selectedEquipment.quantiteDisponible) {
      toast.error(
        'Stock insuffisant',
        `Vous ne pouvez immobiliser que ${selectedEquipment.quantiteDisponible} unité(s) actuellement disponible(s).`,
      );
      return;
    }
    if (!newMaintMotif.trim()) {
      toast.error('Erreur de saisie', 'Veuillez préciser le motif de maintenance ou révision.');
      return;
    }

    setIsSubmittingMaint(true);
    try {
      const res = await apiClient.post<any>(`/api/equipment/${selectedEquipment.id}/maintenances`, {
        quantite: qty,
        motif: newMaintMotif.trim(),
      });
      if (res.success) {
        toast.success(
          'Immobilisation enregistrée',
          `${qty} unité(s) mise(s) en révision avec succès.`,
        );
        setShowAddForm(false);
        setNewMaintQty('1');
        setNewMaintMotif('');
        loadMaintenances(selectedEquipment.id);
        loadEquipments();
      } else {
        toast.error('Erreur', res.error?.message || 'Impossible d’enregistrer l’immobilisation');
      }
    } catch {
      toast.error('Erreur', 'Erreur de communication avec le serveur');
    } finally {
      setIsSubmittingMaint(false);
    }
  };

  const totalCount = equipments.length;
  const activeCount = equipments.filter(e => e.actif).length;
  const inactiveCount = equipments.filter(e => !e.actif).length;
  const maintenanceCount = equipments.filter(e => e.quantiteEnMaintenance > 0).length;

  // Tri et pagination
  type EquipmentSortField =
    'nom' | 'categorie' | 'stock' | 'disponible' | 'maintenance' | 'caution' | 'statut';
  type SortDirection = 'asc' | 'desc';
  const [sortField, setSortField] = useState<EquipmentSortField>('nom');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 10;

  const handleSort = (field: EquipmentSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setCurrentPage(1);
  };

  const filteredEquipments = useMemo(() => {
    return equipments.filter(eq => {
      if (statusFilter === 'ACTIF' && !eq.actif) return false;
      if (statusFilter === 'INACTIF' && eq.actif) return false;
      if (statusFilter === 'MAINTENANCE' && eq.quantiteEnMaintenance === 0) return false;
      if (categoryFilter && eq.categorie !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = eq.nom.toLowerCase().includes(q);
        const matchCode = eq.code.toLowerCase().includes(q);
        const matchDesc = eq.description ? eq.description.toLowerCase().includes(q) : false;
        const roomAttached = rooms.find(r => r.id === eq.defaultRoomId);
        const matchRoom = (eq.defaultRoomNom || roomAttached?.nom || '').toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchDesc && !matchRoom) {
          return false;
        }
      }
      return true;
    });
  }, [equipments, statusFilter, categoryFilter, searchQuery, rooms]);

  const sortedEquipments = useMemo(() => {
    return [...filteredEquipments].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'nom': {
          comparison = a.nom.localeCompare(b.nom, 'fr');
          if (comparison === 0) comparison = a.code.localeCompare(b.code, 'fr');
          break;
        }
        case 'categorie': {
          comparison = a.categorie.localeCompare(b.categorie, 'fr');
          break;
        }
        case 'stock': {
          comparison = a.quantiteStock - b.quantiteStock;
          break;
        }
        case 'disponible': {
          comparison = a.quantiteDisponible - b.quantiteDisponible;
          break;
        }
        case 'maintenance': {
          comparison = a.quantiteEnMaintenance - b.quantiteEnMaintenance;
          break;
        }
        case 'caution': {
          comparison = a.cautionUnitaireCentimes - b.cautionUnitaireCentimes;
          break;
        }
        case 'statut': {
          comparison = a.actif === b.actif ? 0 : a.actif ? -1 : 1;
          break;
        }
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredEquipments, sortField, sortDirection]);

  const totalPages = Math.ceil(sortedEquipments.length / pageSize);
  const safeCurrentPage = totalPages > 0 ? Math.min(Math.max(1, currentPage), totalPages) : 1;

  const paginatedEquipments = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return sortedEquipments.slice(start, start + pageSize);
  }, [sortedEquipments, safeCurrentPage, pageSize]);

  if (isAuthLoading) {
    return (
      <AdminLayout title="Parc de Matériel &amp; Équipements">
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
            La gestion du parc de matériel et des équipements prêtés est réservée aux profils{' '}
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
        { label: 'Parc de matériel', isCurrent: true },
      ]}
      title="Parc de Matériel &amp; Équipements Prêtés"
      subtitle="Suivi des stocks, maintenances et cautions unitaires conformément au schéma SQL communal."
      actions={
        <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={handleOpenCreateModal}>
          Ajouter un équipement
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Barre de recherche, catégories et filtre sur l'état opérationnel */}
        {!isLoading && !error && equipments.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
            <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
              {/* Recherche textuelle et catégorie */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                <div className="w-full sm:w-80">
                  <Input
                    id="search-equipment-input"
                    placeholder="Rechercher par nom, code, salle rattachée..."
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    leftIcon={<Search className="w-4 h-4 text-slate-400" />}
                  />
                </div>

                <div className="w-full sm:w-60">
                  <Select
                    id="filter-equipment-category"
                    value={categoryFilter}
                    onChange={e => {
                      setCategoryFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Toutes les catégories"
                    options={[
                      { value: '', label: 'Toutes les catégories' },
                      { value: 'AUDIOVISUEL', label: 'Audiovisuel' },
                      { value: 'MOBILIER', label: 'Mobilier' },
                      { value: 'SCENIQUE', label: 'Scénique' },
                      { value: 'CUISINE', label: 'Cuisine' },
                      { value: 'AUTRE', label: 'Autre' },
                    ]}
                  />
                </div>
              </div>

              {/* Filtre sur l'état opérationnel (Actif / Inactif / Maintenance) */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-600 mr-1 hidden sm:inline-flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  État :
                </span>
                <div
                  role="group"
                  aria-label="Filtrer le matériel par état opérationnel"
                  className="inline-flex rounded-xl p-1 bg-slate-100 border border-slate-200 text-xs"
                >
                  <button
                    type="button"
                    id="filter-equipment-status-all"
                    onClick={() => {
                      setStatusFilter('TOUS');
                      setCurrentPage(1);
                    }}
                    aria-pressed={statusFilter === 'TOUS'}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'TOUS'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Tous</span>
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
                    id="filter-equipment-status-actif"
                    onClick={() => {
                      setStatusFilter('ACTIF');
                      setCurrentPage(1);
                    }}
                    aria-pressed={statusFilter === 'ACTIF'}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'ACTIF'
                        ? 'bg-white text-emerald-800 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-emerald-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span>Opérationnels</span>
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
                    id="filter-equipment-status-inactif"
                    onClick={() => {
                      setStatusFilter('INACTIF');
                      setCurrentPage(1);
                    }}
                    aria-pressed={statusFilter === 'INACTIF'}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                      statusFilter === 'INACTIF'
                        ? 'bg-white text-rose-800 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-rose-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span>Hors service / Réformés</span>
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

                  {maintenanceCount > 0 && (
                    <button
                      type="button"
                      id="filter-equipment-status-maintenance"
                      onClick={() => {
                        setStatusFilter('MAINTENANCE');
                        setCurrentPage(1);
                      }}
                      aria-pressed={statusFilter === 'MAINTENANCE'}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                        statusFilter === 'MAINTENANCE'
                          ? 'bg-white text-amber-800 shadow-2xs font-semibold'
                          : 'text-slate-600 hover:text-amber-700'
                      }`}
                    >
                      <Wrench className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>En révision</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-xxs ${
                          statusFilter === 'MAINTENANCE'
                            ? 'bg-amber-600 text-white'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {maintenanceCount}
                      </span>
                    </button>
                  )}
                </div>

                {(searchQuery || categoryFilter || statusFilter !== 'TOUS') && (
                  <Button
                    id="reset-equipment-filters-button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSearchQuery('');
                      setCategoryFilter('');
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

            {/* Compteur indicatif */}
            <div className="text-xxs text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
              <span>
                Affichage de{' '}
                <strong className="text-slate-700 font-semibold">
                  {filteredEquipments.length}
                </strong>{' '}
                référence{filteredEquipments.length > 1 ? 's' : ''} sur{' '}
                <strong className="text-slate-700 font-semibold">{totalCount}</strong> au total
              </span>
              {(searchQuery || categoryFilter || statusFilter !== 'TOUS') && (
                <span className="text-slate-400 font-medium">Filtres actifs appliqués</span>
              )}
            </div>
          </div>
        )}

        {/* Loading state */}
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
                <p className="font-semibold text-sm">Chargement du matériel impossible</p>
                <p className="text-xs text-amber-700">{error}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={loadEquipments}>
              Réessayer
            </Button>
          </div>
        ) : equipments.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-2">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-medium text-slate-800">Aucun matériel communal répertorié</p>
            <p className="text-xs text-slate-400">
              L’inventaire du matériel municipal est actuellement vide.
            </p>
          </div>
        ) : filteredEquipments.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
            <Filter className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-medium text-slate-800">
              Aucun matériel ne correspond aux critères de filtre sélectionnés
            </p>
            <p className="text-xs text-slate-400">
              {statusFilter !== 'TOUS' &&
                `État : ${statusFilter === 'ACTIF' ? 'Opérationnels' : statusFilter === 'INACTIF' ? 'Hors service / Réformés' : 'En révision'}. `}
              {categoryFilter && `Catégorie : ${categoryFilter}. `}
              {searchQuery && `Recherche : « ${searchQuery} ».`}
            </p>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('');
                setStatusFilter('TOUS');
                setCurrentPage(1);
              }}
            >
              Réinitialiser les filtres
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Table caption="Inventaire du matériel communal">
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
                      aria-label={`Trier par désignation ou code, ordre ${sortField === 'nom' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par désignation ou code"
                    >
                      <span>Désignation &amp; Code</span>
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
                      sortField === 'categorie'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('categorie')}
                      aria-label={`Trier par catégorie, ordre ${sortField === 'categorie' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par catégorie"
                    >
                      <span>Catégorie (SQL)</span>
                      {sortField === 'categorie' ? (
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
                      sortField === 'stock'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('stock')}
                      aria-label={`Trier par stock total, ordre ${sortField === 'stock' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par stock total"
                    >
                      <span>Stock Total</span>
                      {sortField === 'stock' ? (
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
                      sortField === 'disponible'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('disponible')}
                      aria-label={`Trier par quantité disponible, ordre ${sortField === 'disponible' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par quantité disponible"
                    >
                      <span>Disponible</span>
                      {sortField === 'disponible' ? (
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
                      sortField === 'maintenance'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('maintenance')}
                      aria-label={`Trier par maintenance en cours, ordre ${sortField === 'maintenance' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par maintenance en cours"
                    >
                      <span>Maintenance en cours</span>
                      {sortField === 'maintenance' ? (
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
                      sortField === 'caution'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('caution')}
                      aria-label={`Trier par montant de caution, ordre ${sortField === 'caution' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par montant de caution"
                    >
                      <span>Caution / Unité</span>
                      {sortField === 'caution' ? (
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
                      aria-label={`Trier par état actif ou inactif, ordre ${sortField === 'statut' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par état actif/inactif"
                    >
                      <span>État</span>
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
                {paginatedEquipments.map(eq => {
                  const roomAttached = rooms.find(r => r.id === eq.defaultRoomId);
                  const roomDisplay = eq.defaultRoomNom || roomAttached?.nom || null;

                  return (
                    <TableRow key={eq.id}>
                      <TableCell>
                        <strong className="text-xs font-bold text-slate-900 block">{eq.nom}</strong>
                        <span className="text-xxs text-slate-400 font-mono">code : {eq.code}</span>
                        {roomDisplay && (
                          <span className="text-xxs text-slate-500 block truncate max-w-[180px]">
                            Rattaché : {roomDisplay}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-mono text-xxs font-semibold text-slate-700">
                          {eq.categorie}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-800">
                        {eq.quantiteStock} unités
                      </TableCell>
                      <TableCell className="text-xs">
                        <span
                          className={`font-bold ${
                            eq.quantiteDisponible <= 3 ? 'text-amber-600' : 'text-emerald-700'
                          }`}
                        >
                          {eq.quantiteDisponible} disponibles
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        {eq.quantiteEnMaintenance > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium text-xxs">
                            <Wrench className="w-3 h-3" />
                            <span>{eq.quantiteEnMaintenance} en révision</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 text-xxs">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Aucune</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-bold text-slate-900">
                        {eq.cautionUnitaireCentimes / 100} €
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xxs font-semibold inline-block ${
                            eq.actif
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {eq.actif ? 'Actif' : 'Inactif'}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                            onClick={() => handleOpenDetails(eq)}
                          >
                            Fiche / Modifier
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenMaintenanceModal(eq)}
                          >
                            Immobilisations
                          </Button>
                        </div>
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
              totalItems={sortedEquipments.length}
              pageSize={pageSize}
            />
          </div>
        )}
      </div>

      {/* Maintenance modal */}
      {selectedEquipment && (
        <Modal
          isOpen={Boolean(selectedEquipment)}
          onClose={() => {
            setSelectedEquipment(null);
            setMaintenances([]);
            setShowAddForm(false);
          }}
          title={`Immobilisations & Maintenance • ${selectedEquipment.nom}`}
          description={`Stock total : ${selectedEquipment.quantiteStock} unité(s) | Disponible : ${selectedEquipment.quantiteDisponible} | En révision : ${selectedEquipment.quantiteEnMaintenance}`}
          size="lg"
        >
          <div className="space-y-6 text-xs">
            {/* Header action to toggle form */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="font-bold text-slate-800 text-sm">
                Périodes d’indisponibilité technique
              </span>
              <Button
                size="sm"
                variant={showAddForm ? 'ghost' : 'primary'}
                leftIcon={showAddForm ? undefined : <Plus className="w-4 h-4" />}
                onClick={() => setShowAddForm(!showAddForm)}
              >
                {showAddForm ? 'Fermer le formulaire' : 'Déclarer une immobilisation'}
              </Button>
            </div>

            {/* Add Maintenance Form */}
            {showAddForm && (
              <form
                onSubmit={handleCreateMaintenance}
                className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3"
              >
                <h4 className="font-bold text-slate-900">
                  Nouvelle immobilisation pour révision / panne
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xxs font-semibold text-slate-600 mb-1">
                      Quantité à immobiliser (Max dispo : {selectedEquipment.quantiteDisponible})
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={selectedEquipment.quantiteDisponible}
                      value={newMaintQty}
                      onChange={e => setNewMaintQty(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xxs font-semibold text-slate-600 mb-1">
                      Motif de l’immobilisation
                    </label>
                    <Input
                      placeholder="Ex: Réparation connectique, contrôle semestriel..."
                      value={newMaintMotif}
                      onChange={e => setNewMaintMotif(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAddForm(false)}
                  >
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    isLoading={isSubmittingMaint}
                    disabled={selectedEquipment.quantiteDisponible <= 0}
                  >
                    Valider l’immobilisation
                  </Button>
                </div>
              </form>
            )}

            {/* Maintenances List */}
            {isLoadingMaintenances ? (
              <div className="p-8 text-center text-slate-500 space-y-2">
                <Loader2 className="w-5 h-5 animate-spin mx-auto text-slate-400" />
                <p className="text-xxs">Chargement des immobilisations...</p>
              </div>
            ) : maintenanceError ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 flex items-center justify-between">
                <span>{maintenanceError}</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => loadMaintenances(selectedEquipment.id)}
                >
                  Réessayer
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h5 className="font-semibold text-slate-700 text-xxs uppercase tracking-wider mb-2">
                    En cours d’indisponibilité (
                    {maintenances.filter(m => m.statut === 'EN_COURS').length})
                  </h5>
                  {maintenances.filter(m => m.statut === 'EN_COURS').length === 0 ? (
                    <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-200/80 text-emerald-800 text-xxs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Toutes les unités sont opérationnelles. Aucune immobilisation en cours.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {maintenances
                        .filter(m => m.statut === 'EN_COURS')
                        .map(m => (
                          <div
                            key={m.id}
                            className="p-3 bg-white rounded-xl border border-amber-200/80 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-xxs">
                                  {m.quantite} unité(s)
                                </span>
                                <span className="font-semibold text-slate-800 text-xs">
                                  {m.motif}
                                </span>
                              </div>
                              <p className="text-xxs text-slate-400">
                                Début : {new Date(m.dateDebut).toLocaleDateString('fr-FR')}
                                {m.dateFin &&
                                  ` • Fin prévue : ${new Date(m.dateFin).toLocaleDateString('fr-FR')}`}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={isClosingId === m.id}
                              onClick={() => handleCloseMaintenance(m.id)}
                            >
                              Clôturer (Remettre en stock)
                            </Button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {/* Resolved / past maintenances */}
                {maintenances.filter(m => m.statut !== 'EN_COURS').length > 0 && (
                  <div className="pt-3 border-t border-slate-100">
                    <h5 className="font-semibold text-slate-500 text-xxs uppercase tracking-wider mb-2">
                      Historique des interventions clôturées (
                      {maintenances.filter(m => m.statut !== 'EN_COURS').length})
                    </h5>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {maintenances
                        .filter(m => m.statut !== 'EN_COURS')
                        .map(m => (
                          <div
                            key={m.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xxs flex items-center justify-between text-slate-600"
                          >
                            <div>
                              <span className="font-medium text-slate-800">
                                {m.quantite} unité(s)
                              </span>{' '}
                              &bull; {m.motif}
                              <span className="text-slate-400 block">
                                Clôturé le{' '}
                                {m.dateFin ? new Date(m.dateFin).toLocaleDateString('fr-FR') : '-'}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-xxs font-mono">
                              {m.statut}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedEquipment(null);
                  setMaintenances([]);
                  setShowAddForm(false);
                }}
              >
                Fermer
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 1 & 2. MODAL DÉTAILS ET MODIFICATION DE L'ÉQUIPEMENT */}
      {selectedEqForDetails && (
        <Modal
          isOpen={Boolean(selectedEqForDetails)}
          onClose={() => {
            setSelectedEqForDetails(null);
            setDetailModalMode('details');
            setEditApiError(null);
          }}
          title={
            detailModalMode === 'details'
              ? `Fiche matériel • ${selectedEqForDetails.nom}`
              : `Modifier le matériel • ${selectedEqForDetails.nom}`
          }
          description={`Code : ${selectedEqForDetails.code} | Catégorie : ${selectedEqForDetails.categorie}`}
          size="lg"
        >
          {detailModalMode === 'details' ? (
            /* VUE DE DÉTAIL COMPLÈTE */
            <div className="space-y-5 text-xs">
              {/* Statut & Toggle actif/inactif */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200 gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-3 h-3 rounded-full ${
                      selectedEqForDetails.actif
                        ? 'bg-emerald-500 ring-4 ring-emerald-100'
                        : 'bg-rose-500 ring-4 ring-rose-100'
                    }`}
                  />
                  <div>
                    <p className="font-bold text-slate-800 text-sm">
                      {selectedEqForDetails.actif
                        ? 'Matériel actif au catalogue'
                        : 'Matériel inactif / réformé'}
                    </p>
                    <p className="text-slate-500 text-xxs">
                      {selectedEqForDetails.actif
                        ? 'Sélectionnable lors des demandes de réservation par les usagers.'
                        : 'Retiré des réservations et non affiché aux usagers.'}
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant={selectedEqForDetails.actif ? 'outline' : 'primary'}
                  disabled={isTogglingActif}
                  leftIcon={
                    isTogglingActif ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Power className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={() =>
                    handleToggleActif(selectedEqForDetails, !selectedEqForDetails.actif)
                  }
                >
                  {selectedEqForDetails.actif ? 'Désactiver le matériel' : 'Réactiver le matériel'}
                </Button>
              </div>

              {/* Description */}
              {selectedEqForDetails.description ? (
                <div className="p-3 bg-white border border-slate-200 rounded-xl">
                  <span className="font-semibold text-slate-700 block mb-1">
                    Description &amp; Spécifications
                  </span>
                  <p className="text-slate-600 leading-relaxed">
                    {selectedEqForDetails.description}
                  </p>
                </div>
              ) : (
                <p className="text-slate-400 italic">
                  Aucune description renseignée pour ce matériel.
                </p>
              )}

              {/* Métriques et Attributs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Stock & Disponibilité */}
                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                  <span className="text-slate-400 font-semibold block uppercase text-xxs tracking-wider">
                    Gestion des stocks
                  </span>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedEqForDetails.quantiteStock} unités au total
                  </p>
                  <div className="space-y-0.5 text-xxs text-slate-600">
                    <p className="text-emerald-700 font-semibold">
                      &bull; {selectedEqForDetails.quantiteDisponible} disponible(s)
                    </p>
                    <p className="text-amber-700 font-semibold">
                      &bull; {selectedEqForDetails.quantiteEnMaintenance} en révision technique
                    </p>
                  </div>
                </div>

                {/* Caution financière */}
                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                  <span className="text-slate-400 font-semibold block uppercase text-xxs tracking-wider">
                    Caution municipale
                  </span>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedEqForDetails.cautionUnitaireCentimes / 100} € / unité
                  </p>
                  <p className="text-xxs text-slate-500">
                    Montant exact : {selectedEqForDetails.cautionUnitaireCentimes} centimes
                  </p>
                </div>

                {/* Rattachement */}
                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                  <span className="text-slate-400 font-semibold block uppercase text-xxs tracking-wider">
                    Salle par défaut
                  </span>
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {selectedEqForDetails.defaultRoomNom ||
                      rooms.find(r => r.id === selectedEqForDetails.defaultRoomId)?.nom ||
                      'Aucune (stock centralisé)'}
                  </p>
                  <p className="text-xxs text-slate-500">
                    {selectedEqForDetails.defaultRoomId
                      ? `ID: ${selectedEqForDetails.defaultRoomId.substring(0, 8)}...`
                      : 'Non rattaché'}
                  </p>
                </div>
              </div>

              {/* Pied de modale */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <Button size="sm" variant="outline" onClick={() => setSelectedEqForDetails(null)}>
                  Fermer
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Wrench className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const eq = selectedEqForDetails;
                      setSelectedEqForDetails(null);
                      handleOpenMaintenanceModal(eq);
                    }}
                  >
                    Immobilisations
                  </Button>
                  <Button
                    size="sm"
                    leftIcon={<Edit className="w-3.5 h-3.5" />}
                    onClick={handleSwitchToEdit}
                  >
                    Modifier ce matériel
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* FORMULAIRE DE MODIFICATION (PATCH /api/equipment/:id) */
            <form onSubmit={handleUpdateEquipment} className="space-y-4 text-xs">
              {editApiError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{editApiError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Code d’inventaire (unique)"
                  isRequired
                  value={editFormData.code}
                  onChange={e => setEditFormData({ ...editFormData, code: e.target.value })}
                  error={editFormErrors.code}
                  placeholder="EX: MIC-HF-01"
                />

                <Input
                  label="Désignation du matériel"
                  isRequired
                  value={editFormData.nom}
                  onChange={e => setEditFormData({ ...editFormData, nom: e.target.value })}
                  error={editFormErrors.nom}
                  placeholder="EX: Micro sans fil HF"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Catégorie (SQL)"
                  isRequired
                  value={editFormData.categorie}
                  onChange={e => setEditFormData({ ...editFormData, categorie: e.target.value })}
                  options={CATEGORY_OPTIONS}
                  error={editFormErrors.categorie}
                />

                <Input
                  label="Quantité totale en stock"
                  isRequired
                  type="number"
                  min="0"
                  value={editFormData.quantiteStock}
                  onChange={e =>
                    setEditFormData({ ...editFormData, quantiteStock: e.target.value })
                  }
                  error={editFormErrors.quantiteStock}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Salle de rattachement par défaut (optionnelle)"
                  value={editFormData.defaultRoomId}
                  onChange={e =>
                    setEditFormData({ ...editFormData, defaultRoomId: e.target.value })
                  }
                  placeholder="Aucune salle (stock centralisé)"
                  options={[
                    { value: '', label: 'Aucune salle (stock centralisé)' },
                    ...rooms.map(r => ({ value: r.id, label: `${r.nom} (${r.code})` })),
                  ]}
                />

                <Input
                  label="Montant caution unitaire (€)"
                  isRequired
                  type="number"
                  min="0"
                  step="1"
                  value={editFormData.cautionUnitaireEuros}
                  onChange={e =>
                    setEditFormData({ ...editFormData, cautionUnitaireEuros: e.target.value })
                  }
                  error={editFormErrors.cautionUnitaireEuros}
                  placeholder="50"
                  helperText="Sera converti en centimes (ex: 50 € = 5000 centimes)"
                />
              </div>

              <Textarea
                label="Description technique et conditions d'usage"
                value={editFormData.description}
                onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                rows={2}
                placeholder="Spécifications, accessoires inclus..."
              />

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-800 block">Statut d’exploitation</span>
                  <span className="text-slate-500 text-xxs">
                    Activer ou désactiver ce matériel dans le catalogue
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editFormData.actif}
                    onChange={e => setEditFormData({ ...editFormData, actif: e.target.checked })}
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Matériel actif</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDetailModalMode('details')}
                >
                  Retour à la fiche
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

      {/* 3. MODAL CRÉATION D'UN NOUVEL ÉQUIPEMENT (POST /api/equipment) */}
      {isCreateOpen && (
        <Modal
          isOpen={isCreateOpen}
          onClose={() => {
            setIsCreateOpen(false);
            setCreateApiError(null);
          }}
          title="Ajouter un nouvel équipement communal"
          description="Enregistrement d'un matériel prêté aux usagers (schéma PostgreSQL)."
          size="lg"
        >
          <form onSubmit={handleCreateEquipment} className="space-y-4 text-xs">
            {createApiError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{createApiError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Code d’inventaire (unique)"
                isRequired
                value={createFormData.code}
                onChange={e => setCreateFormData({ ...createFormData, code: e.target.value })}
                error={createFormErrors.code}
                placeholder="EX: PROJECTEUR-LED-01"
              />

              <Input
                label="Désignation du matériel"
                isRequired
                value={createFormData.nom}
                onChange={e => setCreateFormData({ ...createFormData, nom: e.target.value })}
                error={createFormErrors.nom}
                placeholder="EX: Projecteur vidéo Full HD"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Catégorie (SQL)"
                isRequired
                value={createFormData.categorie}
                onChange={e => setCreateFormData({ ...createFormData, categorie: e.target.value })}
                options={CATEGORY_OPTIONS}
                error={createFormErrors.categorie}
              />

              <Input
                label="Quantité initiale en stock"
                isRequired
                type="number"
                min="0"
                value={createFormData.quantiteStock}
                onChange={e =>
                  setCreateFormData({ ...createFormData, quantiteStock: e.target.value })
                }
                error={createFormErrors.quantiteStock}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Salle de rattachement par défaut (optionnelle)"
                value={createFormData.defaultRoomId}
                onChange={e =>
                  setCreateFormData({ ...createFormData, defaultRoomId: e.target.value })
                }
                placeholder="Aucune salle (stock centralisé)"
                options={[
                  { value: '', label: 'Aucune salle (stock centralisé)' },
                  ...rooms.map(r => ({ value: r.id, label: `${r.nom} (${r.code})` })),
                ]}
              />

              <Input
                label="Montant caution unitaire (€)"
                isRequired
                type="number"
                min="0"
                step="1"
                value={createFormData.cautionUnitaireEuros}
                onChange={e =>
                  setCreateFormData({ ...createFormData, cautionUnitaireEuros: e.target.value })
                }
                error={createFormErrors.cautionUnitaireEuros}
                placeholder="50"
                helperText="Enregistré en centimes côté base de données"
              />
            </div>

            <Textarea
              label="Description technique et conditions d'usage"
              value={createFormData.description}
              onChange={e => setCreateFormData({ ...createFormData, description: e.target.value })}
              rows={2}
              placeholder="Description des fonctionnalités, contenu du pack..."
            />

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="font-semibold text-slate-800 block">Disponibilité immédiate</span>
                <span className="text-slate-500 text-xxs">
                  Activer dès à présent dans le catalogue municipal
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={createFormData.actif}
                  onChange={e => setCreateFormData({ ...createFormData, actif: e.target.checked })}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Matériel actif</span>
              </label>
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
                {isSavingCreate ? 'Création en cours...' : 'Créer l’équipement communal'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </AdminLayout>
  );
}
