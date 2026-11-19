/**
 * =============================================================================
 * PubliLoc — Module Tâches Techniques (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 12 : Gestion et automatisation des tâches pour les services techniques
 * (préparation de salle, nettoyage, maintenance, réparations de dommages)
 * =============================================================================
 */

export const TECHNICAL_TASK_TYPES = {
  NETTOYAGE: 'NETTOYAGE',
  PREPARATION_SALLE: 'PREPARATION_SALLE',
  MAINTENANCE_EQUIPEMENT: 'MAINTENANCE_EQUIPEMENT',
  REPARATION_DOMMAGE: 'REPARATION_DOMMAGE',
  CONTROLE_SECURITE: 'CONTROLE_SECURITE',
} as const;

export type TechnicalTaskType =
  (typeof TECHNICAL_TASK_TYPES)[keyof typeof TECHNICAL_TASK_TYPES];

export const TECHNICAL_TASK_PRIORITIES = {
  BASSE: 'BASSE',
  NORMALE: 'NORMALE',
  HAUTE: 'HAUTE',
  URGENTE: 'URGENTE',
} as const;

export type TechnicalTaskPriority =
  (typeof TECHNICAL_TASK_PRIORITIES)[keyof typeof TECHNICAL_TASK_PRIORITIES];

export const TECHNICAL_TASK_STATUSES = {
  A_FAIRE: 'A_FAIRE',
  EN_COURS: 'EN_COURS',
  TERMINEE: 'TERMINEE',
  ANNULEE: 'ANNULEE',
} as const;

export type TechnicalTaskStatus =
  (typeof TECHNICAL_TASK_STATUSES)[keyof typeof TECHNICAL_TASK_STATUSES];

export interface TechnicalTaskEntity {
  id: string;
  reservation_id: string | null;
  room_id: string | null;
  damage_id: string | null;
  titre: string;
  description: string | null;
  type: TechnicalTaskType;
  priorite: TechnicalTaskPriority;
  statut: TechnicalTaskStatus;
  assigne_a_user_id: string | null;
  date_echeance: Date | null;
  date_cloture: Date | null;
  rapport: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface TechnicalTaskWithDetails extends TechnicalTaskEntity {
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
    nom: string;
    prenom: string;
    email: string;
  } | null;
}

export interface CreateTechnicalTaskInput {
  titre: string;
  description?: string | null;
  type: TechnicalTaskType;
  priorite?: TechnicalTaskPriority;
  statut?: TechnicalTaskStatus;
  reservation_id?: string | null;
  room_id?: string | null;
  damage_id?: string | null;
  assigne_a_user_id?: string | null;
  date_echeance?: string | Date | null;
  rapport?: string | null;
}

export interface UpdateTechnicalTaskInput {
  titre?: string;
  description?: string | null;
  type?: TechnicalTaskType;
  priorite?: TechnicalTaskPriority;
  statut?: TechnicalTaskStatus;
  assigne_a_user_id?: string | null;
  date_echeance?: string | Date | null;
  date_cloture?: string | Date | null;
  rapport?: string | null;
  reservation_id?: string | null;
  room_id?: string | null;
  damage_id?: string | null;
}

export interface TechnicalTaskFilterOptions {
  statut?: TechnicalTaskStatus | TechnicalTaskStatus[];
  type?: TechnicalTaskType | TechnicalTaskType[];
  priorite?: TechnicalTaskPriority | TechnicalTaskPriority[];
  reservation_id?: string;
  room_id?: string;
  assigne_a_user_id?: string;
  search?: string;
  limit?: number;
  offset?: number;
}
