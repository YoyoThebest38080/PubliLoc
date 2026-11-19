/**
 * =============================================================================
 * PubliLoc — Module Signatures & Acquittements (Types et Modèles TypeScript)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Repository -> Service -> Controller
 * Source de vérité : 001_initial_schema.sql & 006_add_validation_formelle_method.sql
 * =============================================================================
 */

export type RoleSignataire = 'USAGER' | 'ELU_MAIRE' | 'GESTIONNAIRE';

export type MethodeSignature =
  | 'VALIDATION_FORMELLE'
  | 'ELECTRONIQUE_OTP'
  | 'TRACE_MANUSCRIT'
  | 'CERTIFICAT';

export interface SignatureEntity {
  id: string; // UUID
  document_id: string; // UUID
  signed_by_user_id: string; // UUID
  role_signataire: RoleSignataire;
  date_signature: Date;
  ip_signataire: string;
  user_agent: string | null;
  methode_signature: MethodeSignature;
  signature_hash: string;
  certificat_reference: string | null;
  created_at: Date;

  // Données enrichies optionnelles issues de la jointure users / user_profiles
  signer_email?: string;
  signer_nom?: string;
  signer_prenom?: string;
  trace_document_id?: string;
}

export interface CreateTraceSignatureServiceInput {
  documentId: string;
  traceImage: string;
  ip: string;
  userAgent?: string | null;
  roleSignataireRequested?: RoleSignataire;
  signedByUserIdRequested?: string;
  certificatReference?: string | null;
}

export interface CreateSignatureInput {
  document_id: string;
  signed_by_user_id: string;
  role_signataire: RoleSignataire;
  ip_signataire: string;
  user_agent?: string | null;
  methode_signature?: MethodeSignature;
  certificat_reference?: string | null;
}

export type CreateFormalSignatureInput = CreateSignatureInput;

export interface SignatureOtpSessionEntity {
  id: string; // UUID
  document_id: string; // UUID
  user_id: string; // UUID
  role_signataire: RoleSignataire;
  otp_hash: string;
  attempts_count: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
}

export interface RequestOtpResult {
  sessionId: string;
  documentId: string;
  expiresAt: string;
  maxAttempts: number;
  message: string;
  recipientEmailObfuscated: string;
}
