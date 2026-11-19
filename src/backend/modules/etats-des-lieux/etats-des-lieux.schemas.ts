/**
 * =============================================================================
 * PubliLoc — Module États des Lieux (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Validation stricte des entrées API (création, mise à jour, filtres)
 * - Validation des dégradations avec sévérité et description détaillée
 * - Protection contre les injections et payloads incohérents
 * =============================================================================
 */

import { z } from 'zod';
import {
  ETAT_DES_LIEUX_TYPES,
  ETAT_GENERAL_VALUES,
  DEGRADATION_GRAVITES,
} from './etats-des-lieux.types';

export const degradationItemSchema = z.object({
  id: z.string().min(1).default(() => crypto.randomUUID()),
  element: z.string().min(1, "L'élément concerné est obligatoire").max(150),
  description: z.string().min(1, 'La description est obligatoire').max(1000),
  gravite: z.enum([
    DEGRADATION_GRAVITES.FAIBLE,
    DEGRADATION_GRAVITES.MOYENNE,
    DEGRADATION_GRAVITES.ELEVEE,
    DEGRADATION_GRAVITES.CRITIQUE,
  ]),
  cout_estime_centimes: z.number().int().nonnegative().optional(),
});

export const createEtatDesLieuxSchema = z.object({
  reservation_id: z.string().uuid("L'identifiant de réservation doit être un UUID valide"),
  type: z.enum([ETAT_DES_LIEUX_TYPES.ENTREE, ETAT_DES_LIEUX_TYPES.SORTIE]),
  date_realisation: z
    .string()
    .datetime()
    .or(z.date())
    .optional(),
  etat_general: z.enum([
    ETAT_GENERAL_VALUES.EXCELLENT,
    ETAT_GENERAL_VALUES.BON,
    ETAT_GENERAL_VALUES.SATISFAISANT,
    ETAT_GENERAL_VALUES.DEGRADE,
    ETAT_GENERAL_VALUES.MAUVAIS,
  ]),
  commentaires: z.string().max(3000).nullable().optional(),
  degradations: z.array(degradationItemSchema).default([]),
});

export const updateEtatDesLieuxSchema = z.object({
  etat_general: z
    .enum([
      ETAT_GENERAL_VALUES.EXCELLENT,
      ETAT_GENERAL_VALUES.BON,
      ETAT_GENERAL_VALUES.SATISFAISANT,
      ETAT_GENERAL_VALUES.DEGRADE,
      ETAT_GENERAL_VALUES.MAUVAIS,
    ])
    .optional(),
  commentaires: z.string().max(3000).nullable().optional(),
  degradations: z.array(degradationItemSchema).optional(),
});

export const etatDesLieuxQuerySchema = z.object({
  reservation_id: z.string().uuid().optional(),
  reservationId: z.string().uuid().optional(),
  type: z.enum([ETAT_DES_LIEUX_TYPES.ENTREE, ETAT_DES_LIEUX_TYPES.SORTIE]).optional(),
});

export const etatDesLieuxIdSchema = z.object({
  id: z.string().uuid("L'identifiant d'état des lieux doit être un UUID valide"),
});
