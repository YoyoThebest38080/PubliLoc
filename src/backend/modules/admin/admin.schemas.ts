/**
 * =============================================================================
 * PubliLoc — Module Administration (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Sécurité RBAC & Provisioning Administratif
 * =============================================================================
 */

import { z } from 'zod';
import { USER_ROLES } from '../auth/auth.types';

/**
 * Rôles strictement autorisés pour le provisioning d'agents communaux
 * CITOYEN et tout autre rôle sont explicitement exclus.
 */
export const ADMIN_CREATABLE_ROLES = [
  USER_ROLES.GESTIONNAIRE,
  USER_ROLES.ADMINISTRATEUR,
] as const;

export type AdminCreatableRole = (typeof ADMIN_CREATABLE_ROLES)[number];

/**
 * Schéma de validation pour la création administrative d'utilisateurs
 * POST /api/admin/users
 */
export const adminCreateUserSchema = z.object({
  email: z
    .string({ error: "L'adresse email est obligatoire" })
    .trim()
    .toLowerCase()
    .email("Format d'adresse email invalide")
    .max(255, "L'adresse email est trop longue"),
  role: z.enum([USER_ROLES.GESTIONNAIRE, USER_ROLES.ADMINISTRATEUR], {
    error: 'Le rôle doit être soit GESTIONNAIRE, soit ADMINISTRATEUR',
  }),
  nom: z
    .string({ error: 'Le nom est obligatoire' })
    .trim()
    .min(1, 'Le nom ne peut pas être vide')
    .max(100, 'Le nom ne peut pas dépasser 100 caractères'),
  prenom: z
    .string({ error: 'Le prénom est obligatoire' })
    .trim()
    .min(1, 'Le prénom ne peut pas être vide')
    .max(100, 'Le prénom ne peut pas dépasser 100 caractères'),
  service: z
    .string({ error: 'Le service de rattachement est obligatoire' })
    .trim()
    .min(1, 'Le service de rattachement ne peut pas être vide')
    .max(150, 'Le service de rattachement ne peut pas dépasser 150 caractères'),
});

export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
