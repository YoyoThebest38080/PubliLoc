/**
 * =============================================================================
 * PubliLoc — Module Tâches Techniques (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 12 : Validation stricte des données entrantes pour les tâches techniques
 * =============================================================================
 */

import { z } from 'zod';
import {
  TECHNICAL_TASK_TYPES,
  TECHNICAL_TASK_PRIORITIES,
  TECHNICAL_TASK_STATUSES,
} from './technical-tasks.types';

export const taskTypeSchema = z.enum([
  TECHNICAL_TASK_TYPES.NETTOYAGE,
  TECHNICAL_TASK_TYPES.PREPARATION_SALLE,
  TECHNICAL_TASK_TYPES.MAINTENANCE_EQUIPEMENT,
  TECHNICAL_TASK_TYPES.REPARATION_DOMMAGE,
  TECHNICAL_TASK_TYPES.CONTROLE_SECURITE,
]);

export const taskPrioritySchema = z.enum([
  TECHNICAL_TASK_PRIORITIES.BASSE,
  TECHNICAL_TASK_PRIORITIES.NORMALE,
  TECHNICAL_TASK_PRIORITIES.HAUTE,
  TECHNICAL_TASK_PRIORITIES.URGENTE,
]);

export const taskStatusSchema = z.enum([
  TECHNICAL_TASK_STATUSES.A_FAIRE,
  TECHNICAL_TASK_STATUSES.EN_COURS,
  TECHNICAL_TASK_STATUSES.TERMINEE,
  TECHNICAL_TASK_STATUSES.ANNULEE,
]);

export const createTechnicalTaskSchema = z.object({
  titre: z
    .string()
    .min(1, 'Le titre est obligatoire')
    .max(200, 'Titre trop long (max 200 caractères)'),
  description: z.string().max(3000, 'Description trop longue').optional().nullable(),
  type: taskTypeSchema,
  priorite: taskPrioritySchema.default(TECHNICAL_TASK_PRIORITIES.NORMALE),
  statut: taskStatusSchema.default(TECHNICAL_TASK_STATUSES.A_FAIRE),
  reservation_id: z.string().uuid('Identifiant de réservation invalide').optional().nullable(),
  room_id: z.string().uuid('Identifiant de salle invalide').optional().nullable(),
  damage_id: z.string().uuid('Identifiant de dommage/dégradation invalide').optional().nullable(),
  assigne_a_user_id: z
    .string()
    .uuid('Identifiant d’utilisateur assigné invalide')
    .optional()
    .nullable(),
  date_echeance: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional()
    .nullable(),
  rapport: z.string().max(5000, 'Rapport trop long').optional().nullable(),
});

export const updateTechnicalTaskSchema = z.object({
  titre: z.string().min(1).max(200).optional(),
  description: z.string().max(3000).optional().nullable(),
  type: taskTypeSchema.optional(),
  priorite: taskPrioritySchema.optional(),
  statut: taskStatusSchema.optional(),
  reservation_id: z.string().uuid().optional().nullable(),
  room_id: z.string().uuid().optional().nullable(),
  damage_id: z.string().uuid().optional().nullable(),
  assigne_a_user_id: z.string().uuid().optional().nullable(),
  date_echeance: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional()
    .nullable(),
  date_cloture: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
    .optional()
    .nullable(),
  rapport: z.string().max(5000).optional().nullable(),
});

export const changeTaskStatusSchema = z.object({
  statut: taskStatusSchema,
  rapport: z.string().max(5000).optional().nullable(),
});

export const technicalTaskQuerySchema = z.object({
  statut: taskStatusSchema.optional(),
  type: taskTypeSchema.optional(),
  priorite: taskPrioritySchema.optional(),
  reservation_id: z.string().uuid().optional(),
  room_id: z.string().uuid().optional(),
  assigne_a_user_id: z.string().uuid().optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
  offset: z.coerce.number().int().min(0).default(0).optional(),
});
