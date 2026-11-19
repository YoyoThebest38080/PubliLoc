/**
 * =============================================================================
 * PubliLoc — Module Documents & Pièces Justificatives (Types et Modèles TypeScript)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Repository -> Service -> Controller
 * Source de vérité : 001_initial_schema.sql (table documents)
 * =============================================================================
 */

export type DocumentType =
  | 'CONVENTION'
  | 'FACTURE'
  | 'DEVIS'
  | 'ETAT_DES_LIEUX'
  | 'ATTESTATION_ASSURANCE'
  | 'JUSTIFICATIF_DOMICILE'
  | 'REGLEMENT_INTERIEUR'
  | 'PHOTO_SALLE'
  | 'PHOTO_ETAT_DES_LIEUX'
  | 'AUTRE_ADMINISTRATIF';

export type DocumentVerificationStatus = 'NON_VERIFIE' | 'VALIDE' | 'REJETE' | 'PURGE';

export interface DocumentEntity {
  id: string; // UUID
  reference: string | null;
  type: DocumentType;
  nom_fichier: string;
  mime_type: string;
  taille_octets: number;
  checksum_sha256: string | null;
  storage_uri: string;
  statut_verification: DocumentVerificationStatus;
  metadata: Record<string, unknown>;
  uploader_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface DocumentFilterOptions {
  type?: DocumentType;
  uploader_user_id?: string;
  statut_verification?: DocumentVerificationStatus;
  search?: string;
}

export interface CreateDocumentInput {
  reference?: string | null;
  type: DocumentType;
  nom_fichier: string;
  mime_type: string;
  taille_octets: number;
  checksum_sha256?: string | null;
  storage_uri: string;
  uploader_user_id?: string | null;
  metadata?: Record<string, unknown>;
}

export interface UpdateDocumentVerificationStatusInput {
  statut_verification: 'VALIDE' | 'REJETE' | 'PURGE';
  motif_rejet?: string | null;
  motif_purge?: string | null;
}
