/**
 * =============================================================================
 * PubliLoc — Module Gabarit de Facturation (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table singleton invoice_template_config & CDC Section Facturation
 * =============================================================================
 */

import { z } from 'zod';

/**
 * Schéma Zod de validation de la mise à jour partielle (PATCH) du gabarit
 */
export const updateInvoiceTemplateSchema = z
  .object({
    nomEntite: z
      .string({ error: 'Le nom de l’entité doit être une chaîne de caractères' })
      .trim()
      .min(1, 'Le nom de l’entité ne peut pas être vide')
      .max(255, 'Le nom de l’entité ne peut pas dépasser 255 caractères')
      .optional(),

    adresseLigne1: z
      .string({ error: 'L’adresse (ligne 1) doit être une chaîne de caractères' })
      .trim()
      .min(1, 'L’adresse (ligne 1) ne peut pas être vide')
      .max(255, 'L’adresse (ligne 1) ne peut pas dépasser 255 caractères')
      .optional(),

    adresseLigne2: z
      .string({ error: 'Le complément d’adresse doit être une chaîne de caractères' })
      .trim()
      .max(255, 'Le complément d’adresse ne peut pas dépasser 255 caractères')
      .nullable()
      .optional(),

    codePostal: z
      .string({ error: 'Le code postal doit être une chaîne de caractères' })
      .trim()
      .min(1, 'Le code postal ne peut pas être vide')
      .max(10, 'Le code postal ne peut pas dépasser 10 caractères')
      .optional(),

    ville: z
      .string({ error: 'La ville doit être une chaîne de caractères' })
      .trim()
      .min(1, 'La ville ne peut pas être vide')
      .max(100, 'La ville ne peut pas dépasser 100 caractères')
      .optional(),

    siret: z
      .string({ error: 'Le numéro SIRET doit être une chaîne de caractères' })
      .trim()
      .regex(/^[0-9]{14}$/, 'Le numéro SIRET doit être composé d’exactement 14 chiffres')
      .optional(),

    emailContact: z
      .string({ error: 'L’email de contact doit être une chaîne de caractères' })
      .trim()
      .email('Format d’adresse email de contact invalide')
      .max(255, 'L’email de contact ne peut pas dépasser 255 caractères')
      .nullable()
      .optional(),

    telephoneContact: z
      .string({ error: 'Le téléphone de contact doit être une chaîne de caractères' })
      .trim()
      .max(30, 'Le numéro de téléphone ne peut pas dépasser 30 caractères')
      .nullable()
      .optional(),

    ibanMasque: z
      .string({ error: 'L’IBAN masqué doit être une chaîne de caractères' })
      .trim()
      .max(34, 'L’IBAN masqué ne peut pas dépasser 34 caractères')
      .nullable()
      .optional(),

    mentionsLegalesPiedPage: z
      .string({ error: 'Les mentions légales doivent être une chaîne de caractères' })
      .trim()
      .nullable()
      .optional(),

    logoDocumentId: z
      .string({ error: 'L’identifiant du document de logo doit être une chaîne UUID' })
      .trim()
      .uuid('Le logoDocumentId doit être un UUID valide')
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Au moins un champ modifiable doit être fourni pour la mise à jour du gabarit',
  });

export type UpdateInvoiceTemplateInputValidated = z.infer<typeof updateInvoiceTemplateSchema>;
