/**
 * =============================================================================
 * PubliLoc — Module Règlements & Paiements (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 7 (Factures, Paiements et Rapprochements)
 * =============================================================================
 */

import { PoolClient } from 'pg';

export const PAYMENT_TYPES = {
  ACOMPTE: 'ACOMPTE',
  SOLDE: 'SOLDE',
  CAUTION_ENCAISSEMENT: 'CAUTION_ENCAISSEMENT',
  REMBOURSEMENT: 'REMBOURSEMENT',
} as const;

export type PaymentType = (typeof PAYMENT_TYPES)[keyof typeof PAYMENT_TYPES];

export const PAYMENT_METHODS = {
  PAYFIP: 'PAYFIP',
  CARTE_BANCAIRE: 'CARTE_BANCAIRE',
  VIREMENT: 'VIREMENT',
  CHEQUE: 'CHEQUE',
  ESPECES: 'ESPECES',
} as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const PAYMENT_STATUSES = {
  EN_ATTENTE: 'EN_ATTENTE',
  VALIDE: 'VALIDE',
  ECHOUE: 'ECHOUE',
  ANNULE: 'ANNULE',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

/**
 * Entité brute de la table `payments`
 */
export interface PaymentEntity {
  id: string;
  invoice_id: string;
  type: PaymentType;
  moyen_paiement: PaymentMethod;
  reference_transaction: string | null;
  montant_centimes: number;
  date_paiement: Date;
  statut: PaymentStatus;
  enregistre_par_user_id: string | null;
  created_at: Date;
}

/**
 * Règlement enrichi des métadonnées de la facture, de la réservation et de l'usager
 */
export interface PaymentWithDetails extends PaymentEntity {
  invoice_reference: string;
  invoice_statut: string;
  invoice_montant_ttc_centimes: number;
  invoice_date_echeance: string;
  reservation_id: string;
  reservation_reference: string;
  reservation_titre_evenement: string;
  reservation_user_id: string;
  user_email: string;
  user_nom: string | null;
  user_prenom: string | null;
  enregistre_par_email: string | null;
}

/**
 * Résumé de facture pour les contrôles métier de paiement
 */
export interface InvoiceSummaryForPayment {
  id: string;
  reference: string;
  montant_ttc_centimes: number;
  statut: string;
  reservation_id: string;
  reservation_reference: string;
  reservation_user_id: string;
}

/**
 * DTO de création d'un paiement
 */
export interface CreatePaymentDto {
  invoiceId: string;
  type: PaymentType;
  moyenPaiement: PaymentMethod;
  montantCentimes: number;
  referenceTransaction?: string | null;
  datePaiement?: string; // Date ISO ou YYYY-MM-DD
  statut?: PaymentStatus;
}

/**
 * Filtres de requête sur les paiements
 */
export interface PaymentQueryFilters {
  invoiceId?: string;
  statut?: PaymentStatus;
  type?: PaymentType;
}

/**
 * Contrat d'interface du Repository de paiements
 */
export interface IPaymentsRepository {
  createPaymentTransaction(
    data: CreatePaymentDto,
    enregistreParUserId: string
  ): Promise<PaymentWithDetails>;
  getPaymentsByInvoiceId(invoiceId: string): Promise<PaymentWithDetails[]>;
  getPaymentById(id: string): Promise<PaymentWithDetails | null>;
  getAllPayments(filters?: PaymentQueryFilters): Promise<PaymentWithDetails[]>;
  getInvoiceSummaryForPayment(
    invoiceId: string,
    client?: PoolClient
  ): Promise<InvoiceSummaryForPayment | null>;
  getSumValidePaymentsByInvoiceId(
    invoiceId: string,
    client?: PoolClient
  ): Promise<number>;
}
