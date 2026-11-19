/**
 * =============================================================================
 * PubliLoc — Module Facturation (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 7 (Factures et Rapprochements)
 * =============================================================================
 */

export const INVOICE_TYPES = {
  ACOMPTE: 'ACOMPTE',
  SOLDE: 'SOLDE',
  AVOIR: 'AVOIR',
  DOMMAGES: 'DOMMAGES',
} as const;

export type InvoiceType = (typeof INVOICE_TYPES)[keyof typeof INVOICE_TYPES];

export const INVOICE_STATUSES = {
  EMISE: 'EMISE',
  PAYEE: 'PAYEE',
  ANNULEE: 'ANNULEE',
  EN_RETARD: 'EN_RETARD',
} as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[keyof typeof INVOICE_STATUSES];

/**
 * Entité brute de la table `invoices`
 */
export interface InvoiceEntity {
  id: string;
  reservation_id: string;
  type_facture: InvoiceType;
  reference: string;
  document_id: string | null;
  montant_ht_centimes: number;
  montant_tva_centimes: number;
  montant_ttc_centimes: number;
  statut: InvoiceStatus;
  date_emission: string; // YYYY-MM-DD
  date_echeance: string; // YYYY-MM-DD
  date_paiement: Date | null;
  chorus_pro_statut?: string | null;
  chorus_pro_identifiant?: string | null;
  chorus_pro_depot_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Facture enrichie des métadonnées de réservation et de l'usager
 */
export interface InvoiceWithDetails extends InvoiceEntity {
  reservation_reference: string;
  reservation_titre_evenement: string;
  reservation_user_id: string;
  reservation_statut: string;
  user_email: string;
  user_prenom: string | null;
  user_nom: string | null;
  user_organisation_nom: string | null;
}

/**
 * DTO de création d'une facture
 */
export interface CreateInvoiceDto {
  reservationId: string;
  typeFacture: InvoiceType;
  montantHtCentimes: number;
  montantTvaCentimes: number;
  montantTtcCentimes: number;
  dateEmission?: string; // YYYY-MM-DD, optionnel (par défaut: aujourd'hui)
  dateEcheance: string; // YYYY-MM-DD, obligatoire et postérieure à dateEmission
  documentId?: string | null;
}

/**
 * DTO de mise à jour du statut d'une facture
 */
export interface UpdateInvoiceStatusDto {
  statut: 'ANNULEE';
}

/**
 * Filtres de requête sur les factures
 */
export interface InvoiceQueryFilters {
  reservationId?: string;
  userId?: string;
  statut?: InvoiceStatus;
  typeFacture?: InvoiceType;
}

/**
 * Contrat d'interface du Repository de facturation
 */
export interface IInvoicesRepository {
  createInvoice(data: CreateInvoiceDto): Promise<InvoiceWithDetails>;
  getInvoiceById(id: string): Promise<InvoiceWithDetails | null>;
  getInvoicesByReservationId(reservationId: string): Promise<InvoiceWithDetails[]>;
  getInvoicesByUserId(userId: string): Promise<InvoiceWithDetails[]>;
  getAllInvoices(filters?: InvoiceQueryFilters): Promise<InvoiceWithDetails[]>;
  updateInvoiceStatus(id: string, statut: InvoiceStatus): Promise<InvoiceWithDetails>;
}
