/**
 * =============================================================================
 * PubliLoc — Module Documents & Pièces Justificatives (Schémas de validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier et contraintes alignées sur le schéma PostgreSQL 001_initial_schema.sql :
 * - Types de document énumérés : CONVENTION, FACTURE, DEVIS, ETAT_DES_LIEUX,
 *   ATTESTATION_ASSURANCE, JUSTIFICATIF_DOMICILE, REGLEMENT_INTERIEUR,
 *   PHOTO_SALLE, PHOTO_ETAT_DES_LIEUX, AUTRE_ADMINISTRATIF
 * - Statut de vérification : NON_VERIFIE, VALIDE, REJETE, PURGE
 * - Mise à jour du statut : NON_VERIFIE -> VALIDE ou REJETE
 * - Contraintes : taille_octets > 0, storage_uri non vide, nom_fichier non vide
 * =============================================================================
 */

import { z } from 'zod';
import { DocumentType, DocumentVerificationStatus } from './documents.types';

export const DOCUMENT_TYPES = [
  'CONVENTION',
  'FACTURE',
  'DEVIS',
  'ETAT_DES_LIEUX',
  'ATTESTATION_ASSURANCE',
  'JUSTIFICATIF_DOMICILE',
  'REGLEMENT_INTERIEUR',
  'PHOTO_SALLE',
  'PHOTO_ETAT_DES_LIEUX',
  'AUTRE_ADMINISTRATIF',
] as const satisfies readonly DocumentType[];

export const DOCUMENT_VERIFICATION_STATUSES = [
  'NON_VERIFIE',
  'VALIDE',
  'REJETE',
  'PURGE',
] as const satisfies readonly DocumentVerificationStatus[];

export const ALLOWED_STATUS_UPDATES = ['VALIDE', 'REJETE', 'PURGE'] as const;

/**
 * Plafond maximal de taille pour tout fichier téléversé ou enregistré (10 Mo).
 * Protège les ressources serveur/base de données contre le déni de service et la saturation du stockage,
 * tout en autorisant les documents PDF administratifs multipages à haute résolution.
 */
export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 Mo

export const createDocumentSchema = z.object({
  reference: z
    .string()
    .max(100, 'La référence ne peut excéder 100 caractères')
    .trim()
    .optional()
    .nullable(),
  type: z.enum(DOCUMENT_TYPES, {
    error:
      'Le type de document doit être parmi : CONVENTION, FACTURE, DEVIS, ETAT_DES_LIEUX, ATTESTATION_ASSURANCE, JUSTIFICATIF_DOMICILE, REGLEMENT_INTERIEUR, PHOTO_SALLE, PHOTO_ETAT_DES_LIEUX, AUTRE_ADMINISTRATIF',
  }),
  nom_fichier: z
    .string({
      error: 'Le nom de fichier est obligatoire',
    })
    .min(1, 'Le nom de fichier est obligatoire')
    .max(255, 'Le nom de fichier ne peut excéder 255 caractères')
    .trim(),
  mime_type: z
    .string({
      error: 'Le type MIME est obligatoire',
    })
    .min(1, 'Le type MIME est obligatoire')
    .max(100, 'Le type MIME ne peut excéder 100 caractères')
    .trim(),
  taille_octets: z.coerce
    .number({
      error: 'La taille en octets est obligatoire',
    })
    .int('La taille en octets doit être un entier')
    .positive('La taille en octets doit être strictement supérieure à 0')
    .max(
      MAX_DOCUMENT_FILE_SIZE_BYTES,
      `La taille du document ne peut excéder 10 Mo (${MAX_DOCUMENT_FILE_SIZE_BYTES} octets)`,
    ),
  checksum_sha256: z
    .string()
    .max(64, 'Le checksum SHA-256 ne peut excéder 64 caractères')
    .trim()
    .optional()
    .nullable(),
  storage_uri: z
    .string({
      error: "L'URI de stockage est obligatoire",
    })
    .min(1, "L'URI de stockage est obligatoire")
    .max(500, "L'URI de stockage ne peut excéder 500 caractères")
    .trim(),
  uploader_user_id: z
    .string()
    .uuid("L'identifiant de l'utilisateur uploader doit être un UUID valide")
    .optional()
    .nullable(),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

export const documentQuerySchema = z.object({
  type: z.enum(DOCUMENT_TYPES).optional(),
  uploader_user_id: z.string().uuid().optional(),
  statut_verification: z.enum(DOCUMENT_VERIFICATION_STATUSES).optional(),
  search: z.string().max(100).optional(),
});

export const updateDocumentVerificationStatusSchema = z
  .object({
    statut_verification: z.enum(ALLOWED_STATUS_UPDATES, {
      error: 'Le statut de vérification est obligatoire et doit être soit VALIDE, REJETE ou PURGE',
    }),
    motif_rejet: z.string().max(500).optional().nullable(),
    motif_purge: z.string().max(500).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const motif = (data.motif_purge ?? data.motif_rejet)?.trim();
    if (data.statut_verification === 'PURGE' && !motif) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motif_purge'],
        message: "Un motif est obligatoire pour procéder à la purge d'un document",
      });
    }
  });

export const documentIdSchema = z.object({
  id: z.string().uuid("L'identifiant du document doit être un UUID valide"),
});

export const rawDocumentQuerySchema = z.object({
  uri: z
    .string({
      error: "Le paramètre 'uri' est obligatoire",
    })
    .min(1, "Le paramètre 'uri' ne peut pas être vide")
    .trim(),
});
