/**
 * =============================================================================
 * PubliLoc — Module Règlements & Paiements (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Validation stricte des contraintes du schéma SQL (types, moyen_paiement, statut)
 * - Montant obligatoirement entier et strictement positif (CHECK montant_centimes > 0)
 * - Prise en charge transparente de la nomenclature camelCase et snake_case
 * =============================================================================
 */

import { z } from 'zod';
import { PAYMENT_TYPES, PAYMENT_METHODS, PAYMENT_STATUSES } from './payments.types';

export const paymentTypeSchema = z.enum([
  PAYMENT_TYPES.ACOMPTE,
  PAYMENT_TYPES.SOLDE,
  PAYMENT_TYPES.CAUTION_ENCAISSEMENT,
  PAYMENT_TYPES.REMBOURSEMENT,
]);

export const paymentMethodSchema = z.enum([
  PAYMENT_METHODS.PAYFIP,
  PAYMENT_METHODS.CARTE_BANCAIRE,
  PAYMENT_METHODS.VIREMENT,
  PAYMENT_METHODS.CHEQUE,
  PAYMENT_METHODS.ESPECES,
]);

export const paymentStatusSchema = z.enum([
  PAYMENT_STATUSES.EN_ATTENTE,
  PAYMENT_STATUSES.VALIDE,
  PAYMENT_STATUSES.ECHOUE,
  PAYMENT_STATUSES.ANNULE,
]);

/**
 * Schéma de création d'un paiement
 */
export const createPaymentSchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    return {
      invoiceId: val.invoiceId ?? val.invoice_id,
      type: val.type,
      moyenPaiement: val.moyenPaiement ?? val.moyen_paiement,
      referenceTransaction: val.referenceTransaction ?? val.reference_transaction ?? null,
      montantCentimes: val.montantCentimes ?? val.montant_centimes,
      datePaiement: val.datePaiement ?? val.date_paiement,
      statut: val.statut ?? PAYMENT_STATUSES.VALIDE,
    };
  },
  z.object({
    invoiceId: z.string().uuid("L'identifiant de la facture doit être un UUID valide"),
    type: paymentTypeSchema,
    moyenPaiement: paymentMethodSchema,
    referenceTransaction: z
      .string()
      .max(100, 'La référence de transaction ne peut pas dépasser 100 caractères')
      .nullable()
      .optional(),
    montantCentimes: z.coerce
      .number()
      .int('Le montant doit être un entier en centimes')
      .positive('Le montant doit être strictement supérieur à 0 centime'),
    datePaiement: z
      .string()
      .optional()
      .refine(val => !val || !isNaN(Date.parse(val)), {
        message: 'La date de paiement doit être une date valide',
      }),
    statut: paymentStatusSchema.optional().default(PAYMENT_STATUSES.VALIDE),
  }),
);

/**
 * Schéma de filtrage des paiements
 */
export const paymentQuerySchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    return {
      invoiceId: val.invoiceId ?? val.invoice_id,
      statut: val.statut,
      type: val.type,
    };
  },
  z.object({
    invoiceId: z.string().uuid("L'identifiant de la facture doit être un UUID valide").optional(),
    statut: paymentStatusSchema.optional(),
    type: paymentTypeSchema.optional(),
  }),
);
