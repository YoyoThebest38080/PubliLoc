/**
 * =============================================================================
 * PubliLoc — Module Facturation (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Validation stricte des contraintes du schéma SQL (types de facture, montants positifs, dates)
 * - Tolérance comptable d'arrondi (HT + TVA = TTC à 1 centime près)
 * - Prise en charge transparente de la nomenclature camelCase et snake_case
 * =============================================================================
 */

import { z } from 'zod';
import { INVOICE_TYPES, INVOICE_STATUSES } from './invoices.types';

export const invoiceTypeSchema = z.enum([
  INVOICE_TYPES.ACOMPTE,
  INVOICE_TYPES.SOLDE,
  INVOICE_TYPES.AVOIR,
  INVOICE_TYPES.DOMMAGES,
]);

export const invoiceStatusSchema = z.enum([
  INVOICE_STATUSES.EMISE,
  INVOICE_STATUSES.PAYEE,
  INVOICE_STATUSES.ANNULEE,
  INVOICE_STATUSES.EN_RETARD,
]);

/**
 * Schéma de création d'une facture
 */
export const createInvoiceSchema = z
  .preprocess(
    (val: any) => {
      if (!val || typeof val !== 'object') return val;
      return {
        reservationId: val.reservationId ?? val.reservation_id,
        typeFacture: val.typeFacture ?? val.type_facture,
        montantHtCentimes: val.montantHtCentimes ?? val.montant_ht_centimes,
        montantTvaCentimes: val.montantTvaCentimes ?? val.montant_tva_centimes,
        montantTtcCentimes: val.montantTtcCentimes ?? val.montant_ttc_centimes,
        dateEmission: val.dateEmission ?? val.date_emission,
        dateEcheance: val.dateEcheance ?? val.date_echeance,
        documentId: val.documentId ?? val.document_id ?? null,
      };
    },
    z.object({
      reservationId: z.string().uuid("L'identifiant de réservation doit être un UUID valide"),
      typeFacture: invoiceTypeSchema,
      montantHtCentimes: z.coerce
        .number()
        .int('Le montant HT doit être un entier en centimes')
        .min(0, 'Le montant HT ne peut pas être négatif'),
      montantTvaCentimes: z.coerce
        .number()
        .int('Le montant de TVA doit être un entier en centimes')
        .min(0, 'Le montant de TVA ne peut pas être négatif'),
      montantTtcCentimes: z.coerce
        .number()
        .int('Le montant TTC doit être un entier en centimes')
        .min(0, 'Le montant TTC ne peut pas être négatif'),
      dateEmission: z
        .string()
        .optional()
        .refine(val => !val || !isNaN(Date.parse(val)), {
          message: "La date d'émission doit être une date valide",
        }),
      dateEcheance: z.string().refine(val => !isNaN(Date.parse(val)), {
        message: "La date d'échéance doit être une date valide",
      }),
      documentId: z
        .string()
        .uuid("L'identifiant du document doit être un UUID valide")
        .nullable()
        .optional(),
    }),
  )
  .refine(
    data => {
      // Vérification de la cohérence comptable HT + TVA = TTC à un centime près
      return (
        Math.abs(data.montantHtCentimes + data.montantTvaCentimes - data.montantTtcCentimes) <= 1
      );
    },
    {
      message:
        "Incohérence des montants : le montant TTC doit être égal à la somme du montant HT et de la TVA (à 1 centime d'arrondi près).",
      path: ['montantTtcCentimes'],
    },
  )
  .refine(
    data => {
      const emissionStr = data.dateEmission
        ? data.dateEmission.includes('T')
          ? data.dateEmission.split('T')[0]
          : data.dateEmission
        : new Date().toISOString().split('T')[0];
      const echeanceStr = data.dateEcheance.includes('T')
        ? data.dateEcheance.split('T')[0]
        : data.dateEcheance;
      const emissionTime = new Date(emissionStr).getTime();
      const echeanceTime = new Date(echeanceStr).getTime();
      return echeanceTime > emissionTime;
    },
    {
      message: "La date d'échéance doit être strictement postérieure à la date d'émission.",
      path: ['dateEcheance'],
    },
  );

/**
 * Schéma de mise à jour du statut d'une facture (seule l'annulation est autorisée dans cette phase)
 */
export const updateInvoiceStatusSchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    return {
      statut: val.statut,
    };
  },
  z.object({
    statut: z.literal('ANNULEE'),
  }),
);

/**
 * Schéma pour les filtres de recherche de factures
 */
export const invoiceQuerySchema = z.object({
  reservationId: z.string().uuid().optional(),
  reservation_id: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  user_id: z.string().uuid().optional(),
  statut: invoiceStatusSchema.optional(),
  typeFacture: invoiceTypeSchema.optional(),
  type_facture: invoiceTypeSchema.optional(),
});
