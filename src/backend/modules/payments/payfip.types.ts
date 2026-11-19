/**
 * =============================================================================
 * PubliLoc — Module Télépaiement PayFiP (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges TIPI / PayFiP (DGFiP)
 * =============================================================================
 */

export const PAYFIP_TRANSACTION_STATUSES = {
  INITIALISE: 'INITIALISE',
  CONFIRME: 'CONFIRME',
  REFUSE: 'REFUSE',
  ANNULE: 'ANNULE',
} as const;

export type PayfipTransactionStatus =
  (typeof PAYFIP_TRANSACTION_STATUSES)[keyof typeof PAYFIP_TRANSACTION_STATUSES];

export const PAYFIP_RESULT_CODES = {
  PAYE: 'P',
  VALIDE: 'V',
  REFUSE: 'R',
  ABANDON: 'A',
} as const;

export interface PayfipTransactionEntity {
  id: string;
  id_op: string;
  invoice_id: string;
  user_id: string | null;
  reference_dette: string;
  montant_centimes: number;
  mel_redevable: string | null;
  statut: PayfipTransactionStatus;
  payment_id: string | null;
  resultat_code: string | null;
  mode: string;
  redirect_url: string;
  token_securite: string;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

export interface PayfipInitiateDto {
  invoiceId: string;
  returnUrl?: string;
}

export interface PayfipInitiateResult {
  success: boolean;
  idOp: string;
  redirectUrl: string;
  montantCentimes: number;
  invoiceReference: string;
}

export interface PayfipNotificationPayload {
  idop: string;
  resultat: string;
  refdet?: string;
  montant?: number | string;
  token?: string;
}

export interface PayfipNotificationResult {
  success: boolean;
  statut: PayfipTransactionStatus;
  paymentId?: string;
  alreadyProcessed?: boolean;
  message?: string;
}

export interface PayfipStatusResult {
  idOp: string;
  statut: PayfipTransactionStatus;
  resultatCode: string | null;
  montantCentimes: number;
  invoiceId: string;
  invoiceReference: string;
  invoiceStatut: string;
  paymentId: string | null;
  completedAt: string | null;
}

export interface PayfipCreerPaiementParams {
  numcli: string;
  exer: number;
  refdet: string;
  montant: number; // en centimes
  mel: string;
  urlnotif: string;
  urlcli?: string;
  urlredirect?: string;
  objet?: string;
  saisie: 'T' | 'W';
  mode: 'TEST' | 'PRODUCTION';
}

export interface PayfipCreerPaiementResult {
  idOp: string;
  redirectUrl: string;
}

export interface PayfipDetailPaiementParams {
  idOp: string;
  mode?: 'TEST' | 'PRODUCTION';
  numcli?: string;
}

export interface PayfipDetailPaiementResult {
  idOp: string;
  resultat: string; // 'P', 'V', 'R', 'A', 'Z'
  montant?: number; // en centimes
  refdet?: string;
  numcli?: string;
  rawResponse?: string;
}

export interface IPayfipClient {
  creerPaiementSecurise(
    params: PayfipCreerPaiementParams
  ): Promise<PayfipCreerPaiementResult>;
  recupererDetailPaiementSecurise(
    params: PayfipDetailPaiementParams
  ): Promise<PayfipDetailPaiementResult>;
}
