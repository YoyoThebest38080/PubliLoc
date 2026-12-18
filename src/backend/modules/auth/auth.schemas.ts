/**
 * =============================================================================
 * PubliLoc — Module Authentification (Schémas de validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { z } from 'zod';
import { PROFILE_TYPES } from './auth.types';

/**
 * Règle de mot de passe sécurisé :
 * - Au moins 8 caractères
 * - Au moins une majuscule
 * - Au moins une minuscule
 * - Au moins un chiffre ou caractère spécial
 */
export const passwordSchema = z
  .string({ error: 'Le mot de passe est obligatoire' })
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
  .max(100, 'Le mot de passe ne peut pas dépasser 100 caractères')
  .regex(/[A-Z]/, 'Le mot de passe doit contenir au moins une lettre majuscule')
  .regex(/[a-z]/, 'Le mot de passe doit contenir au moins une lettre minuscule')
  .regex(
    /[0-9]|[^A-Za-z0-9]/,
    'Le mot de passe doit contenir au moins un chiffre ou caractère spécial',
  );

/**
 * Schéma d'inscription usager
 * Note de sécurité : L'inscription publique crée TOUJOURS un compte usager avec le rôle CITOYEN.
 * Aucun champ 'role' n'est accepté ou pris en compte dans ce schéma.
 */
export const registerSchema = z.object({
  email: z
    .string({ error: "L'adresse email est obligatoire" })
    .trim()
    .toLowerCase()
    .email("Format d'adresse email invalide")
    .max(255, "L'adresse email est trop longue"),
  password: passwordSchema,
  consentRgpd: z
    .boolean({ error: 'Le consentement RGPD est obligatoire' })
    .refine(val => val === true, {
      message: 'Vous devez accepter le traitement de vos données conformément au RGPD',
    }),
  // Champs optionnels pour création concomitante du profil usager
  profile: z
    .object({
      profileType: z.enum([
        PROFILE_TYPES.PARTICULIER_RESIDENT,
        PROFILE_TYPES.PARTICULIER_EXTERIEUR,
        PROFILE_TYPES.ASSOCIATION_COMMUNALE,
        PROFILE_TYPES.ASSOCIATION_EXTERIEURE,
        PROFILE_TYPES.ENTREPRISE,
      ]),
      nom: z.string().trim().min(1, 'Le nom est obligatoire').max(100),
      prenom: z.string().trim().min(1, 'Le prénom est obligatoire').max(100),
      organisationNom: z.string().trim().max(150).optional(),
      numeroSiret: z.string().trim().max(14).optional(),
      telephone: z.string().trim().min(4, 'Numéro de téléphone requis').max(25),
      adresseLigne1: z.string().trim().min(1, "L'adresse est obligatoire").max(255),
      adresseLigne2: z.string().trim().max(255).optional(),
      codePostal: z.string().trim().min(4, 'Code postal invalide').max(10),
      ville: z.string().trim().min(1, 'La ville est obligatoire').max(100),
    })
    .optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * Schéma de connexion usager (supporte le second facteur optionnel mfaCode)
 */
export const loginSchema = z.object({
  email: z
    .string({ error: "L'adresse email est obligatoire" })
    .trim()
    .toLowerCase()
    .email("Format d'adresse email invalide"),
  password: z
    .string({ error: 'Le mot de passe est obligatoire' })
    .min(1, 'Le mot de passe est obligatoire'),
  mfaCode: z.string().trim().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Schéma de validation d'un challenge de second facteur (MFA Ticket + Code TOTP / Secours)
 */
export const mfaChallengeSchema = z.object({
  mfaTicket: z
    .string({ error: 'Le jeton de défi MFA est obligatoire' })
    .min(1, 'Le jeton de défi MFA est obligatoire'),
  code: z
    .string({ error: 'Le code de vérification TOTP ou de secours est obligatoire' })
    .trim()
    .min(6, 'Le code doit comporter au moins 6 caractères')
    .max(20, 'Le code est trop long'),
});

export type MfaChallengeInput = z.infer<typeof mfaChallengeSchema>;

/**
 * Schéma d'activation initiale du second facteur (code TOTP saisi + secret en cours d'enrôlement)
 */
export const mfaEnableSchema = z.object({
  secret: z
    .string({ error: 'Le secret d’enrôlement est obligatoire' })
    .trim()
    .min(16, 'Secret TOTP invalide'),
  code: z
    .string({ error: 'Le code TOTP est obligatoire' })
    .trim()
    .length(6, 'Le code TOTP doit comporter exactement 6 chiffres')
    .regex(/^[0-9]{6}$/, 'Le code TOTP doit être numérique'),
});

export type MfaEnableInput = z.infer<typeof mfaEnableSchema>;

/**
 * Schéma de désactivation volontaire du MFA (exige la confirmation du mot de passe actuel)
 */
export const mfaDisableSchema = z.object({
  currentPassword: z
    .string({
      error: 'Le mot de passe actuel est obligatoire pour désactiver la double authentification',
    })
    .min(1, 'Le mot de passe actuel est obligatoire'),
});

export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;

/**
 * Schéma de changement de mot de passe (première connexion ou renouvellement)
 * Exige le mot de passe actuel (ex: temporaire) et le nouveau mot de passe
 * soumis aux règles strictes de robustesse.
 */
export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ error: 'Le mot de passe actuel est obligatoire' })
    .min(1, 'Le mot de passe actuel est obligatoire'),
  newPassword: passwordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * Schéma de connexion rapide hors production (uniquement les rôles autorisés, snake_case)
 */
export const quickLoginSchema = z.object({
  role_id: z.enum(['CITOYEN', 'GESTIONNAIRE', 'ADMINISTRATEUR'], {
    error: 'Le profil de connexion rapide est invalide',
  }),
});

export type QuickLoginInput = z.infer<typeof quickLoginSchema>;
