/**
 * =============================================================================
 * PubliLoc — Module Gabarit de Facturation (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table singleton invoice_template_config (Migration 005)
 * =============================================================================
 */

/**
 * Entité brute issue de la table singleton `invoice_template_config`
 */
export interface InvoiceTemplateConfigEntity {
  id: number; // Contrainte CHECK (id = 1)
  nom_entite: string;
  adresse_ligne1: string;
  adresse_ligne2: string | null;
  code_postal: string;
  ville: string;
  siret: string; // 14 chiffres
  email_contact: string | null;
  telephone_contact: string | null;
  iban_masque: string | null;
  mentions_legales_pied_page: string | null;
  logo_document_id: string | null;
  updated_at: Date;
}

/**
 * DTO renvoyé aux clients de l'API (camelCase)
 */
export interface InvoiceTemplateDto {
  id: number;
  nomEntite: string;
  adresseLigne1: string;
  adresseLigne2: string | null;
  codePostal: string;
  ville: string;
  siret: string;
  emailContact: string | null;
  telephoneContact: string | null;
  ibanMasque: string | null;
  mentionsLegalesPiedPage: string | null;
  logoDocumentId: string | null;
  updatedAt: string;
}

/**
 * Entrée de mise à jour (PATCH)
 */
export interface UpdateInvoiceTemplateInput {
  nomEntite?: string;
  adresseLigne1?: string;
  adresseLigne2?: string | null;
  codePostal?: string;
  ville?: string;
  siret?: string;
  emailContact?: string | null;
  telephoneContact?: string | null;
  ibanMasque?: string | null;
  mentionsLegalesPiedPage?: string | null;
  logoDocumentId?: string | null;
}

/**
 * Convertit une entité base de données en DTO API camelCase
 */
export function mapEntityToDto(entity: InvoiceTemplateConfigEntity): InvoiceTemplateDto {
  return {
    id: entity.id,
    nomEntite: entity.nom_entite,
    adresseLigne1: entity.adresse_ligne1,
    adresseLigne2: entity.adresse_ligne2,
    codePostal: entity.code_postal,
    ville: entity.ville,
    siret: entity.siret,
    emailContact: entity.email_contact,
    telephoneContact: entity.telephone_contact,
    ibanMasque: entity.iban_masque,
    mentionsLegalesPiedPage: entity.mentions_legales_pied_page,
    logoDocumentId: entity.logo_document_id,
    updatedAt:
      entity.updated_at instanceof Date
        ? entity.updated_at.toISOString()
        : String(entity.updated_at),
  };
}
