'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  Wrench,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Home,
  CheckSquare,
  AlertCircle,
  Eye,
  Trash2,
  Calendar,
  Layers,
  Building2,
  FileText,
  User,
  XCircle,
} from 'lucide-react';

interface TechnicalTask {
  id: string;
  titre: string;
  description: string | null;
  type:
    | 'NETTOYAGE'
    | 'PREPARATION_SALLE'
    | 'MAINTENANCE_EQUIPEMENT'
    | 'REPARATION_DOMMAGE'
    | 'CONTROLE_SECURITE';
  priorite: 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
  statut: 'A_FAIRE' | 'EN_COURS' | 'TERMINEE' | 'ANNULEE';
  reservation_id: string | null;
  room_id: string | null;
  damage_id: string | null;
  assigne_a_user_id: string | null;
  date_echeance: string | null;
  date_cloture: string | null;
  rapport: string | null;
  created_at: string;
  updated_at: string;
  reservation?: {
    id: string;
    reference: string;
    titre_evenement: string;
    statut: string;
  } | null;
  room?: {
    id: string;
    nom: string;
    code: string;
  } | null;
  assigne_a?: {
    id: string;
    nom?: string;
    prenom?: string;
    email: string;
  } | null;
}

interface RoomOption {
  id: string;
  nom: string;
  code: string;
}

const TYPE_LABELS: Record<string, { label: string; icon: any; color: string }> = {
  PREPARATION_SALLE: {
    label: 'Préparation de salle',
    icon: Sparkles,
    color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  NETTOYAGE: {
    label: 'Nettoyage & Propreté',
    icon: RotateCcw,
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MAINTENANCE_EQUIPEMENT: {
    label: 'Maintenance équipement',
    icon: Wrench,
    color: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  REPARATION_DOMMAGE: {
    label: 'Réparation dommage',
    icon: AlertTriangle,
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  CONTROLE_SECURITE: {
    label: 'Contrôle sécurité',
    icon: CheckSquare,
    color: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

const PRIORITY_BADGES: Record<string, { label: string; color: string }> = {
  BASSE: { label: 'Basse', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  NORMALE: { label: 'Normale', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  HAUTE: { label: 'Haute', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  URGENTE: { label: 'Urgente', color: 'bg-red-50 text-red-700 border-red-200 font-semibold' },
};

const STATUS_BADGES: Record<string, { label: string; color: string; icon: any }> = {
  A_FAIRE: { label: 'À faire', color: 'bg-amber-50 text-amber-800 border-amber-300', icon: Clock },
  EN_COURS: {
    label: 'En cours',
    color: 'bg-blue-50 text-blue-800 border-blue-300',
    icon: RotateCcw,
  },
  TERMINEE: {
    label: 'Terminée',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: CheckCircle2,
  },
  ANNULEE: {
    label: 'Annulée',
    color: 'bg-slate-100 text-slate-600 border-slate-300',
    icon: XCircle,
  },
};

export default function TechnicalTasksPage() {
  const { showToast, success, error } = useToast();

  const [tasks, setTasks] = useState<TechnicalTask[]>([]);
  const [totalTasks, setTotalTasks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<RoomOption[]>([]);

  // Filtres
  const [filterStatut, setFilterStatut] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterPriorite, setFilterPriorite] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Modales
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TechnicalTask | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<TechnicalTask | null>(null);

  // Formulaire de création
  const [formData, setFormData] = useState({
    titre: '',
    description: '',
    type: 'PREPARATION_SALLE',
    priorite: 'NORMALE',
    room_id: '',
    date_echeance: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Formulaire de clôture / rapport
  const [closingReport, setClosingReport] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Chargement des salles pour les listes déroulantes
  useEffect(() => {
    apiClient
      .get<RoomOption[]>('/api/rooms?actif=true')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setRooms(res.data);
        }
      })
      .catch(() => {});
  }, []);

  // Chargement des tâches
  const fetchTasks = useCallback(
    async (showLoading = false) => {
      if (showLoading) {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams();
        if (filterStatut !== 'ALL') params.set('statut', filterStatut);
        if (filterType !== 'ALL') params.set('type', filterType);
        if (filterPriorite !== 'ALL') params.set('priorite', filterPriorite);
        if (searchTerm.trim()) params.set('search', searchTerm.trim());
        params.set('limit', String(pageSize));
        params.set('offset', String((currentPage - 1) * pageSize));

        const res = await apiClient.get<TechnicalTask[]>(
          `/api/technical-tasks?${params.toString()}`,
        );
        if (res.success && Array.isArray(res.data)) {
          setTasks(res.data);
          setTotalTasks(res.pagination?.total ?? res.data.length);
        } else {
          setTasks([]);
          setTotalTasks(0);
        }
      } catch (err: any) {
        error('Erreur', err?.message || 'Impossible de charger les tâches techniques');
        setTasks([]);
      } finally {
        setLoading(false);
      }
    },
    [filterStatut, filterType, filterPriorite, searchTerm, currentPage, error],
  );

  useEffect(() => {
    let isMounted = true;
    const params = new URLSearchParams();
    if (filterStatut !== 'ALL') params.set('statut', filterStatut);
    if (filterType !== 'ALL') params.set('type', filterType);
    if (filterPriorite !== 'ALL') params.set('priorite', filterPriorite);
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    params.set('limit', String(pageSize));
    params.set('offset', String((currentPage - 1) * pageSize));

    apiClient
      .get<TechnicalTask[]>(`/api/technical-tasks?${params.toString()}`)
      .then(res => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setTasks(res.data);
          setTotalTasks(res.pagination?.total ?? res.data.length);
        } else {
          setTasks([]);
          setTotalTasks(0);
        }
      })
      .catch((err: any) => {
        if (!isMounted) return;
        error('Erreur', err?.message || 'Impossible de charger les tâches techniques');
        setTasks([]);
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [filterStatut, filterType, filterPriorite, searchTerm, currentPage, error]);

  // Statistiques de synthèse calculées
  const stats = useMemo(() => {
    const aFaire = tasks.filter(t => t.statut === 'A_FAIRE').length;
    const enCours = tasks.filter(t => t.statut === 'EN_COURS').length;
    const terminees = tasks.filter(t => t.statut === 'TERMINEE').length;
    const urgentes = tasks.filter(
      t => t.priorite === 'URGENTE' && t.statut !== 'TERMINEE' && t.statut !== 'ANNULEE',
    ).length;
    return { aFaire, enCours, terminees, urgentes };
  }, [tasks]);

  // Création d'une nouvelle tâche manuelle
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.titre.trim()) {
      error('Champ requis', 'Le titre de la tâche est obligatoire.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        titre: formData.titre.trim(),
        description: formData.description.trim() || undefined,
        type: formData.type,
        priorite: formData.priorite,
        room_id: formData.room_id || undefined,
        date_echeance: formData.date_echeance
          ? new Date(formData.date_echeance).toISOString()
          : undefined,
      };

      const res = await apiClient.post('/api/technical-tasks', payload);
      if (res.success) {
        success('Succès', 'Tâche technique créée avec succès.');
        setIsCreateModalOpen(false);
        setFormData({
          titre: '',
          description: '',
          type: 'PREPARATION_SALLE',
          priorite: 'NORMALE',
          room_id: '',
          date_echeance: '',
        });
        fetchTasks();
      }
    } catch (err: any) {
      error('Erreur', err?.message || 'Erreur lors de la création de la tâche');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Mise à jour rapide du statut
  const handleUpdateStatus = async (task: TechnicalTask, newStatus: string, report?: string) => {
    setIsUpdatingStatus(true);
    try {
      const res = await apiClient.post<TechnicalTask>(`/api/technical-tasks/${task.id}/statut`, {
        statut: newStatus,
        rapport: report || undefined,
      });

      if (res.success && res.data) {
        success('Statut mis à jour', `Statut : ${STATUS_BADGES[newStatus]?.label || newStatus}`);
        if (selectedTask && selectedTask.id === task.id) {
          setSelectedTask(res.data);
        }
        fetchTasks();
      }
    } catch (err: any) {
      error('Erreur', err?.message || 'Impossible de mettre à jour le statut');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Suppression
  const handleDeleteTask = async () => {
    if (!taskToDelete) return;
    setIsSubmitting(true);
    try {
      const res = await apiClient.delete(`/api/technical-tasks/${taskToDelete.id}`);
      if (res.success) {
        success('Succès', 'Tâche supprimée avec succès.');
        setIsDeleteModalOpen(false);
        setTaskToDelete(null);
        if (selectedTask?.id === taskToDelete.id) {
          setIsDetailsModalOpen(false);
        }
        fetchTasks();
      }
    } catch (err: any) {
      error('Erreur', err?.message || 'Erreur lors de la suppression de la tâche');
    } finally {
      setIsSubmitting(false);
    }
  };

  const breadcrumbs = [
    { label: 'Gestionnaire', href: '/gestionnaire' },
    { label: 'Tâches techniques', href: '/gestionnaire/taches' },
  ];

  return (
    <AdminLayout
      breadcrumbs={breadcrumbs}
      title="Tâches Techniques & Interventions"
      subtitle="Supervision des travaux de préparation, nettoyage et réparations des services municipaux"
      actions={
        <Button
          id="btn-creer-tache"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          <Plus className="w-4 h-4" />
          Nouvelle tâche
        </Button>
      }
    >
      {/* 1. Synthèse Chiffrée */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              À faire
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-700">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.aFaire}</p>
          <span className="text-xxs text-slate-400">En attente de prise en charge</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              En cours
            </span>
            <div className="p-2 rounded-lg bg-blue-50 text-blue-700">
              <RotateCcw className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.enCours}</p>
          <span className="text-xxs text-slate-400">Interventions actives</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Urgences
            </span>
            <div className="p-2 rounded-lg bg-red-50 text-red-700">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-red-600 mt-2">{stats.urgentes}</p>
          <span className="text-xxs text-slate-400">Priorité urgente à traiter</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Terminées
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.terminees}</p>
          <span className="text-xxs text-slate-400">Clôturées avec rapport</span>
        </div>
      </div>

      {/* 2. Barre de Filtres */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs mb-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-1 flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="input-recherche-tache"
              type="text"
              aria-label="Rechercher une tâche par titre, description ou rapport"
              placeholder="Rechercher par titre, description ou rapport..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>

          <div className="w-full sm:w-44">
            <select
              id="select-filter-statut"
              aria-label="Filtrer les tâches par statut"
              value={filterStatut}
              onChange={e => {
                setFilterStatut(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Tous les statuts</option>
              <option value="A_FAIRE">À faire</option>
              <option value="EN_COURS">En cours</option>
              <option value="TERMINEE">Terminée</option>
              <option value="ANNULEE">Annulée</option>
            </select>
          </div>

          <div className="w-full sm:w-48">
            <select
              id="select-filter-type"
              aria-label="Filtrer les tâches par type d'intervention"
              value={filterType}
              onChange={e => {
                setFilterType(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Tous les types</option>
              <option value="PREPARATION_SALLE">Préparation salle</option>
              <option value="NETTOYAGE">Nettoyage</option>
              <option value="MAINTENANCE_EQUIPEMENT">Maintenance matériel</option>
              <option value="REPARATION_DOMMAGE">Réparation dommage</option>
              <option value="CONTROLE_SECURITE">Contrôle sécurité</option>
            </select>
          </div>

          <div className="w-full sm:w-36">
            <select
              id="select-filter-priorite"
              aria-label="Filtrer les tâches par niveau de priorité"
              value={filterPriorite}
              onChange={e => {
                setFilterPriorite(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Toute priorité</option>
              <option value="URGENTE">Urgente</option>
              <option value="HAUTE">Haute</option>
              <option value="NORMALE">Normale</option>
              <option value="BASSE">Basse</option>
            </select>
          </div>
        </div>

        {(searchTerm ||
          filterStatut !== 'ALL' ||
          filterType !== 'ALL' ||
          filterPriorite !== 'ALL') && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchTerm('');
              setFilterStatut('ALL');
              setFilterType('ALL');
              setFilterPriorite('ALL');
              setCurrentPage(1);
            }}
            className="text-xs text-slate-500 hover:text-slate-800"
          >
            Réinitialiser
          </Button>
        )}
      </div>

      {/* 3. Tableau des Tâches */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <RotateCcw className="w-6 h-6 mx-auto animate-spin mb-2" />
            Chargement des tâches techniques...
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center">
            <CheckSquare className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-700">Aucune tâche technique trouvée</p>
            <p className="text-xs text-slate-400 mt-1">
              Les tâches sont générées automatiquement lors de la validation des réservations ou des
              états des lieux, ou peuvent être créées manuellement.
            </p>
          </div>
        ) : (
          <Table caption="Liste des interventions et tâches techniques municipales">
            <TableHeader>
              <TableRow className="bg-slate-50/75 border-b border-slate-200">
                <TableHead className="w-1/4">Tâche & Type</TableHead>
                <TableHead>Rattachement</TableHead>
                <TableHead>Priorité</TableHead>
                <TableHead>Échéance</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map(task => {
                const typeInfo = TYPE_LABELS[task.type] || {
                  label: task.type,
                  icon: CheckSquare,
                  color: 'bg-slate-100 text-slate-700',
                };
                const priorityInfo = PRIORITY_BADGES[task.priorite] || {
                  label: task.priorite,
                  color: 'bg-slate-100 text-slate-700',
                };
                const statusInfo = STATUS_BADGES[task.statut] || {
                  label: task.statut,
                  color: 'bg-slate-100 text-slate-700',
                  icon: Clock,
                };
                const TypeIcon = typeInfo.icon;
                const StatusIcon = statusInfo.icon;

                return (
                  <TableRow key={task.id} className="hover:bg-slate-50/50 transition-colors">
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="font-medium text-slate-900 text-sm line-clamp-1">
                          {task.titre}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-xxs px-2 py-0.5 rounded-full border ${typeInfo.color}`}
                          >
                            <TypeIcon className="w-3 h-3" />
                            {typeInfo.label}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-col text-xs text-slate-600 gap-0.5">
                        {task.room && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Building2 className="w-3 h-3 text-slate-400" />
                            {task.room.nom}
                          </span>
                        )}
                        {task.reservation && (
                          <span className="inline-flex items-center gap-1 text-xxs text-indigo-600">
                            <FileText className="w-3 h-3 text-indigo-400" />
                            {task.reservation.reference} ({task.reservation.titre_evenement})
                          </span>
                        )}
                        {task.damage_id && (
                          <span className="inline-flex items-center gap-1 text-xxs text-rose-600 font-medium">
                            <AlertTriangle className="w-3 h-3 text-rose-400" />
                            Constat dommage
                          </span>
                        )}
                        {!task.room && !task.reservation && !task.damage_id && (
                          <span className="text-slate-400 italic">Intervention générale</span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <span
                        className={`inline-flex text-xxs px-2 py-0.5 rounded border ${priorityInfo.color}`}
                      >
                        {priorityInfo.label}
                      </span>
                    </TableCell>

                    <TableCell>
                      <div className="text-xs text-slate-600 flex items-center gap-1">
                        {task.date_echeance ? (
                          <>
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {new Date(task.date_echeance).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </>
                        ) : (
                          <span className="text-slate-400 italic">Non définie</span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 text-xxs px-2 py-0.5 rounded-full border ${statusInfo.color}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        {statusInfo.label}
                      </span>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {task.statut === 'A_FAIRE' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleUpdateStatus(task, 'EN_COURS')}
                            className="text-xxs px-2 py-1 text-blue-700 hover:bg-blue-50 border-blue-200"
                            title="Démarrer l'intervention"
                          >
                            Démarrer
                          </Button>
                        )}
                        {task.statut === 'EN_COURS' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedTask(task);
                              setClosingReport('');
                              setIsDetailsModalOpen(true);
                            }}
                            className="text-xxs px-2 py-1 text-emerald-700 hover:bg-emerald-50 border-emerald-200"
                            title="Clôturer avec rapport"
                          >
                            Terminer
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedTask(task);
                            setClosingReport(task.rapport || '');
                            setIsDetailsModalOpen(true);
                          }}
                          className="text-slate-600 hover:text-slate-900 p-1.5"
                          title="Voir les détails"
                          aria-label={`Voir les détails de la tâche ${task.titre}`}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setTaskToDelete(task);
                            setIsDeleteModalOpen(true);
                          }}
                          className="text-rose-600 hover:text-rose-800 p-1.5 hover:bg-rose-50"
                          title="Supprimer la tâche"
                          aria-label={`Supprimer la tâche ${task.titre}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {totalTasks > pageSize && (
          <div className="p-4 border-t border-slate-200 flex justify-center">
            <Pagination
              currentPage={currentPage}
              totalPages={Math.ceil(totalTasks / pageSize)}
              onPageChange={page => setCurrentPage(page)}
            />
          </div>
        )}
      </div>

      {/* 4. Modal Création de Tâche */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Créer une tâche technique"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div>
            <label
              htmlFor="tache-modal-titre"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Titre de l&apos;intervention *
            </label>
            <input
              id="tache-modal-titre"
              type="text"
              required
              value={formData.titre}
              onChange={e => setFormData({ ...formData, titre: e.target.value })}
              placeholder="Ex: Nettoyage grande salle après gala"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tache-modal-type"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Type de prestation
              </label>
              <select
                id="tache-modal-type"
                value={formData.type}
                onChange={e => setFormData({ ...formData, type: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              >
                <option value="PREPARATION_SALLE">Préparation de salle</option>
                <option value="NETTOYAGE">Nettoyage</option>
                <option value="MAINTENANCE_EQUIPEMENT">Maintenance équipement</option>
                <option value="REPARATION_DOMMAGE">Réparation de dommage</option>
                <option value="CONTROLE_SECURITE">Contrôle de sécurité</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tache-modal-priorite"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Priorité
              </label>
              <select
                id="tache-modal-priorite"
                value={formData.priorite}
                onChange={e => setFormData({ ...formData, priorite: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              >
                <option value="BASSE">Basse</option>
                <option value="NORMALE">Normale</option>
                <option value="HAUTE">Haute</option>
                <option value="URGENTE">Urgente</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tache-modal-salle"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Salle concernée (optionnel)
              </label>
              <select
                id="tache-modal-salle"
                value={formData.room_id}
                onChange={e => setFormData({ ...formData, room_id: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Aucune / Non spécifiée --</option>
                {rooms.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.nom} ({r.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tache-modal-echeance"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Date & heure d&apos;échéance (optionnel)
              </label>
              <input
                id="tache-modal-echeance"
                type="datetime-local"
                value={formData.date_echeance}
                onChange={e => setFormData({ ...formData, date_echeance: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="tache-modal-description"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Consignes & Description
            </label>
            <textarea
              id="tache-modal-description"
              rows={3}
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              placeholder="Instructions pour les agents municipaux ou prestataires techniques..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsCreateModalOpen(false)}>
              Annuler
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {isSubmitting ? 'Création en cours...' : 'Créer la tâche'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 5. Modal Détails & Clôture de Tâche */}
      {selectedTask && (
        <Modal
          isOpen={isDetailsModalOpen}
          onClose={() => setIsDetailsModalOpen(false)}
          title={`Détail de la tâche : ${selectedTask.titre}`}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
              <span
                className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border ${TYPE_LABELS[selectedTask.type]?.color || 'bg-slate-100'}`}
              >
                {TYPE_LABELS[selectedTask.type]?.label || selectedTask.type}
              </span>
              <span
                className={`inline-flex text-xs px-2.5 py-1 rounded border ${PRIORITY_BADGES[selectedTask.priorite]?.color || 'bg-slate-100'}`}
              >
                Priorité {PRIORITY_BADGES[selectedTask.priorite]?.label || selectedTask.priorite}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border ${STATUS_BADGES[selectedTask.statut]?.color || 'bg-slate-100'}`}
              >
                {STATUS_BADGES[selectedTask.statut]?.label || selectedTask.statut}
              </span>
            </div>

            {/* Informations de contexte */}
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
              <div>
                <span className="text-slate-400 block text-xxs font-semibold uppercase">Salle</span>
                <span className="font-medium text-slate-800">
                  {selectedTask.room
                    ? `${selectedTask.room.nom} (${selectedTask.room.code})`
                    : 'Non assignée'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-xxs font-semibold uppercase">
                  Réservation liée
                </span>
                <span className="font-medium text-indigo-600">
                  {selectedTask.reservation ? (
                    <Link href="/gestionnaire/reservations" className="hover:underline">
                      {selectedTask.reservation.reference} -{' '}
                      {selectedTask.reservation.titre_evenement}
                    </Link>
                  ) : (
                    'Aucune'
                  )}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-xxs font-semibold uppercase">
                  Échéance
                </span>
                <span className="font-medium text-slate-800">
                  {selectedTask.date_echeance
                    ? new Date(selectedTask.date_echeance).toLocaleString('fr-FR')
                    : 'Aucune'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-xxs font-semibold uppercase">
                  Date de clôture
                </span>
                <span className="font-medium text-slate-800">
                  {selectedTask.date_cloture
                    ? new Date(selectedTask.date_cloture).toLocaleString('fr-FR')
                    : 'Non clôturée'}
                </span>
              </div>
            </div>

            {selectedTask.description && (
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1">Consignes</span>
                <p className="text-xs text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                  {selectedTask.description}
                </p>
              </div>
            )}

            {/* Saisie ou consultation du rapport d'intervention */}
            <div>
              <label
                htmlFor="tache-modal-rapport"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Rapport d&apos;intervention{' '}
                {selectedTask.statut === 'TERMINEE' ? '(Enregistré)' : '(Pour clôture)'}
              </label>
              {selectedTask.statut === 'TERMINEE' ? (
                <p
                  id="tache-modal-rapport"
                  className="text-xs text-slate-700 bg-emerald-50/50 p-3 rounded-lg border border-emerald-100"
                >
                  {selectedTask.rapport || 'Aucun rapport rédigé.'}
                </p>
              ) : (
                <textarea
                  id="tache-modal-rapport"
                  rows={3}
                  value={closingReport}
                  onChange={e => setClosingReport(e.target.value)}
                  placeholder="Compte-rendu d'intervention (ex: locaux nettoyés, matériel installé et testé)..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
              )}
            </div>

            {/* Actions de changement de statut */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div className="flex gap-2">
                {selectedTask.statut === 'A_FAIRE' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus(selectedTask, 'EN_COURS')}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
                  >
                    Passer en cours
                  </Button>
                )}
                {selectedTask.statut === 'EN_COURS' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus(selectedTask, 'TERMINEE', closingReport)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    Clôturer & Valider l&apos;intervention
                  </Button>
                )}
                {selectedTask.statut === 'TERMINEE' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus(selectedTask, 'EN_COURS')}
                    className="text-xs text-amber-700 hover:bg-amber-50 border-amber-200"
                  >
                    Rouvrir l&apos;intervention
                  </Button>
                )}
                {selectedTask.statut !== 'ANNULEE' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus(selectedTask, 'ANNULEE')}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Annuler la tâche
                  </Button>
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsDetailsModalOpen(false)}
              >
                Fermer
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 6. Modal Suppression */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Supprimer la tâche technique"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Êtes-vous sûr de vouloir supprimer définitivement la tâche suivante :
          </p>
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 font-medium">
            {taskToDelete?.titre}
          </div>
          <p className="text-xxs text-slate-400">
            Cette action est irréversible. Les statistiques et historiques associés seront purgés.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsDeleteModalOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={handleDeleteTask}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {isSubmitting ? 'Suppression...' : 'Confirmer la suppression'}
            </Button>
          </div>
        </div>
      </Modal>
    </AdminLayout>
  );
}
