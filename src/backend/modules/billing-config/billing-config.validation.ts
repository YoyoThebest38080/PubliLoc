/**
 * =============================================================================
 * PubliLoc — Module Configuration Facturation & Paiement (Schémas Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Validation stricte des bascules paiement et facturation
 * =============================================================================
 */

import { z } from 'zod';

/**
 * Schéma Zod de validation partielle pour PATCH /api/billing-config
 * Accepte les formats snake_case et camelCase pour une flexibilité maximale
 */
export const updateBillingConfigSchema = z
  .object({
    paiement_en_ligne_actif: z
      .boolean({ error: 'Le champ paiement_en_ligne_actif doit être un booléen' })
      .optional(),

    paiementEnLigneActif: z
      .boolean({ error: 'Le champ paiementEnLigneActif doit être un booléen' })
      .optional(),

    suivi_paiements_actif: z
      .boolean({ error: 'Le champ suivi_paiements_actif doit être un booléen' })
      .optional(),

    suiviPaiementsActif: z
      .boolean({ error: 'Le champ suiviPaiementsActif doit être un booléen' })
      .optional(),

    facturation_electronique_active: z
      .boolean({ error: 'Le champ facturation_electronique_active doit être un booléen' })
      .optional(),

    facturationElectroniqueActive: z
      .boolean({ error: 'Le champ facturationElectroniqueActive doit être un booléen' })
      .optional(),

    pdp_configuration: z
      .record(z.string(), z.unknown(), {
        error: 'La configuration PDP doit être un objet JSON valide',
      })
      .optional(),

    pdpConfiguration: z
      .record(z.string(), z.unknown(), {
        error: 'La configuration PDP doit être un objet JSON valide',
      })
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.paiement_en_ligne_actif !== undefined ||
      data.paiementEnLigneActif !== undefined ||
      data.suivi_paiements_actif !== undefined ||
      data.suiviPaiementsActif !== undefined ||
      data.facturation_electronique_active !== undefined ||
      data.facturationElectroniqueActive !== undefined ||
      data.pdp_configuration !== undefined ||
      data.pdpConfiguration !== undefined,
    {
      message: 'Au moins un champ de configuration doit être fourni pour la mise à jour',
    }
  );

export type UpdateBillingConfigValidated = z.infer<typeof updateBillingConfigSchema>;

export interface NormalizedBillingConfigUpdate {
  paiement_en_ligne_actif?: boolean;
  suivi_paiements_actif?: boolean;
  facturation_electronique_active?: boolean;
  pdp_configuration?: Record<string, unknown>;
}

/**
 * Normalise l'objet validé vers les clés de la base de données (snake_case)
 */
export function normalizeUpdateInput(
  validated: UpdateBillingConfigValidated
): NormalizedBillingConfigUpdate {
  const normalized: NormalizedBillingConfigUpdate = {};

  if (validated.paiement_en_ligne_actif !== undefined) {
    normalized.paiement_en_ligne_actif = validated.paiement_en_ligne_actif;
  } else if (validated.paiementEnLigneActif !== undefined) {
    normalized.paiement_en_ligne_actif = validated.paiementEnLigneActif;
  }

  if (validated.suivi_paiements_actif !== undefined) {
    normalized.suivi_paiements_actif = validated.suivi_paiements_actif;
  } else if (validated.suiviPaiementsActif !== undefined) {
    normalized.suivi_paiements_actif = validated.suiviPaiementsActif;
  }

  if (validated.facturation_electronique_active !== undefined) {
    normalized.facturation_electronique_active = validated.facturation_electronique_active;
  } else if (validated.facturationElectroniqueActive !== undefined) {
    normalized.facturation_electronique_active = validated.facturationElectroniqueActive;
  }

  if (validated.pdp_configuration !== undefined) {
    normalized.pdp_configuration = validated.pdp_configuration;
  } else if (validated.pdpConfiguration !== undefined) {
    normalized.pdp_configuration = validated.pdpConfiguration;
  }

  return normalized;
}
