/**
 * =============================================================================
 * PubliLoc — Module Configuration Facturation & Paiement (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table commune_config (Migration 005)
 * Paramètres gérés :
 * - paiement_en_ligne_actif
 * - suivi_paiements_actif
 * - facturation_electronique_active
 * - pdp_configuration
 * =============================================================================
 */

/**
 * Entité brute lue depuis la table singleton `commune_config`
 */
export interface BillingConfigEntity {
  id: number;
  paiement_en_ligne_actif: boolean;
  suivi_paiements_actif: boolean;
  facturation_electronique_active: boolean;
  pdp_configuration: Record<string, unknown>;
  updated_at: Date;
  updated_by_user_id?: string | null;
}

/**
 * DTO retourné par l'API pour les clients (supporte camelCase et snake_case)
 */
export interface BillingConfigDto {
  paiementEnLigneActif: boolean;
  suiviPaiementsActif: boolean;
  facturationElectroniqueActive: boolean;
  pdpConfiguration: Record<string, unknown>;
  paiement_en_ligne_actif: boolean;
  suivi_paiements_actif: boolean;
  facturation_electronique_active: boolean;
  pdp_configuration: Record<string, unknown>;
  updatedAt: string;
  warning?: string | null;
}

/**
 * Entrée de mise à jour (PATCH /api/billing-config)
 */
export interface UpdateBillingConfigInput {
  paiement_en_ligne_actif?: boolean;
  paiementEnLigneActif?: boolean;
  suivi_paiements_actif?: boolean;
  suiviPaiementsActif?: boolean;
  facturation_electronique_active?: boolean;
  facturationElectroniqueActive?: boolean;
  pdp_configuration?: Record<string, unknown>;
  pdpConfiguration?: Record<string, unknown>;
}

/**
 * Résultat d'une opération sur la configuration de facturation
 */
export interface BillingConfigResult {
  dto: BillingConfigDto;
  warning?: string | null;
}

/**
 * Convertit une entité base de données en DTO API
 */
export function mapEntityToDto(
  entity: BillingConfigEntity,
  warning?: string | null,
): BillingConfigDto {
  const pdpConfig =
    entity.pdp_configuration &&
    typeof entity.pdp_configuration === 'object' &&
    !Array.isArray(entity.pdp_configuration)
      ? entity.pdp_configuration
      : {};

  return {
    paiementEnLigneActif: Boolean(entity.paiement_en_ligne_actif),
    suiviPaiementsActif: Boolean(entity.suivi_paiements_actif),
    facturationElectroniqueActive: Boolean(entity.facturation_electronique_active),
    pdpConfiguration: pdpConfig,
    paiement_en_ligne_actif: Boolean(entity.paiement_en_ligne_actif),
    suivi_paiements_actif: Boolean(entity.suivi_paiements_actif),
    facturation_electronique_active: Boolean(entity.facturation_electronique_active),
    pdp_configuration: pdpConfig,
    updatedAt:
      entity.updated_at instanceof Date
        ? entity.updated_at.toISOString()
        : String(entity.updated_at),
    warning: warning || null,
  };
}
