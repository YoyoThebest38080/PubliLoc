/**
 * =============================================================================
 * PubliLoc — Module Configuration Facturation & Paiement (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Contrôle strict de non-vacuité de pdp_configuration à l'activation
 * - Avertissement contextuel (warning) si paiement en ligne et suivi sont désactivés
 * - Traçabilité réglementaire dans audit_logs (ACTION_ADMIN / CONFIGURATION)
 * =============================================================================
 */

import {
  BillingConfigResult,
  mapEntityToDto,
  UpdateBillingConfigInput,
} from './billing-config.types';
import {
  IBillingConfigRepository,
  billingConfigRepository,
} from './billing-config.repository';
import {
  updateBillingConfigSchema,
  normalizeUpdateInput,
} from './billing-config.validation';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export interface BillingConfigContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export const BILLING_WARNING_NO_TRACKING =
  "Attention : Le paiement en ligne et le suivi manuel des paiements sont tous deux désactivés. Aucune traçabilité des paiements ne sera alors assurée par l'application.";

export class BillingConfigService {
  constructor(
    private repository: IBillingConfigRepository = billingConfigRepository
  ) {}

  /**
   * Récupère la configuration actuelle des options de facturation et de paiement
   */
  async getBillingConfig(correlationId?: string): Promise<BillingConfigResult> {
    logger.info('Consultation de la configuration de facturation et paiement', {
      correlationId,
      context: 'BillingConfigService.getBillingConfig',
    });

    const config = await this.repository.getConfig();
    if (!config) {
      throw new NotFoundError(
        'Configuration communale introuvable. La ligne de configuration doit être initialisée (id = 1).'
      );
    }

    let warning: string | null = null;
    if (!config.paiement_en_ligne_actif && !config.suivi_paiements_actif) {
      warning = BILLING_WARNING_NO_TRACKING;
    }

    return {
      dto: mapEntityToDto(config, warning),
      warning,
    };
  }

  /**
   * Met à jour partiellement la configuration des options de facturation et de paiement
   *
   * Règles métier :
   * 1. Si facturation_electronique_active passe à true, pdp_configuration ne doit pas être vide.
   * 2. Si paiement_en_ligne_actif = false et suivi_paiements_actif = false, l'opération est
   *    autorisée mais un avertissement (warning) est inclus dans la réponse JSON.
   * 3. Traçabilité dans audit_logs (action = ACTION_ADMIN, entiteType = CONFIGURATION).
   */
  async updateBillingConfig(
    rawInput: UpdateBillingConfigInput,
    context?: BillingConfigContext
  ): Promise<BillingConfigResult> {
    // 1. Validation syntaxique Zod
    const parseResult = updateBillingConfigSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors de la mise à jour de la configuration de facturation',
        errorDetails
      );
    }

    const normalized = normalizeUpdateInput(parseResult.data);

    // 2. Récupération de l'état actuel
    const existing = await this.repository.getConfig();
    if (!existing) {
      throw new NotFoundError(
        'Configuration communale introuvable. La ligne de configuration doit être initialisée (id = 1).'
      );
    }

    // 3. Règle Métier 1 : Contrôle de non-vacuité de pdp_configuration si facturation électronique activée
    const willBeElectronicActive =
      normalized.facturation_electronique_active !== undefined
        ? normalized.facturation_electronique_active
        : existing.facturation_electronique_active;

    const effectivePdpConfig =
      normalized.pdp_configuration !== undefined
        ? normalized.pdp_configuration
        : existing.pdp_configuration;

    if (willBeElectronicActive) {
      const isConfigEmpty =
        !effectivePdpConfig ||
        typeof effectivePdpConfig !== 'object' ||
        Array.isArray(effectivePdpConfig) ||
        Object.keys(effectivePdpConfig).length === 0;

      if (isConfigEmpty) {
        throw new BadRequestError(
          "L'activation de la facturation électronique est impossible avec une configuration PDP vide. Veuillez renseigner les paramètres requis avant activation."
        );
      }
    }

    // 4. Règle Métier 2 : Avertissement si paiement en ligne inactif ET suivi des paiements inactif
    const willBeOnlinePaymentActive =
      normalized.paiement_en_ligne_actif !== undefined
        ? normalized.paiement_en_ligne_actif
        : existing.paiement_en_ligne_actif;

    const willBePaymentTrackingActive =
      normalized.suivi_paiements_actif !== undefined
        ? normalized.suivi_paiements_actif
        : existing.suivi_paiements_actif;

    let warning: string | null = null;
    if (!willBeOnlinePaymentActive && !willBePaymentTrackingActive) {
      warning = BILLING_WARNING_NO_TRACKING;
    }

    // 5. Persistance en base
    const updated = await this.repository.update({
      paiement_en_ligne_actif: normalized.paiement_en_ligne_actif,
      suivi_paiements_actif: normalized.suivi_paiements_actif,
      facturation_electronique_active: normalized.facturation_electronique_active,
      pdp_configuration: normalized.pdp_configuration,
      updated_by_user_id:
        context?.adminUser?.sub ||
        (context?.adminUser as unknown as { id?: string })?.id ||
        null,
    });

    if (!updated) {
      throw new NotFoundError(
        'Échec de la mise à jour de la configuration de facturation communale'
      );
    }

    // 6. Traçabilité dans audit_logs (ACTION_ADMIN / CONFIGURATION)
    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: '1',
        userId:
          context?.adminUser?.sub ||
          (context?.adminUser as unknown as { id?: string })?.id ||
          null,
        details: {
          action: 'UPDATE_BILLING_CONFIG',
          updatedFields: Object.keys(normalized),
          previousValues: {
            paiement_en_ligne_actif: existing.paiement_en_ligne_actif,
            suivi_paiements_actif: existing.suivi_paiements_actif,
            facturation_electronique_active: existing.facturation_electronique_active,
          },
          newValues: {
            paiement_en_ligne_actif: updated.paiement_en_ligne_actif,
            suivi_paiements_actif: updated.suivi_paiements_actif,
            facturation_electronique_active: updated.facturation_electronique_active,
          },
          adminEmail: context?.adminUser?.email,
          hasWarning: Boolean(warning),
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn(
        'Échec non-bloquant de la journalisation d’audit pour la configuration de facturation',
        {
          context: 'BillingConfigService.updateBillingConfig',
          error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
        }
      );
    }

    logger.info('Configuration de facturation communale mise à jour avec succès', {
      correlationId: context?.correlationId,
      context: 'BillingConfigService.updateBillingConfig',
      meta: {
        paiement_en_ligne_actif: updated.paiement_en_ligne_actif,
        suivi_paiements_actif: updated.suivi_paiements_actif,
        facturation_electronique_active: updated.facturation_electronique_active,
        adminEmail: context?.adminUser?.email,
        hasWarning: Boolean(warning),
      },
    });

    return {
      dto: mapEntityToDto(updated, warning),
      warning,
    };
  }
}

export const billingConfigService = new BillingConfigService();
