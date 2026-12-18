/**
 * =============================================================================
 * PubliLoc — Module RGPD & Rétention des Données (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 17 du RGPD (Droit à l'effacement / Limitation de conservation)
 *
 * Règles Métier :
 * - Calcul d'éligibilité basé sur la durée configurée (commune_config.rgpd_duree_conservation_annees)
 * - Durée par défaut en base : 5 ans (valeur de référence à valider par la collectivité & son DPO)
 * - Anonymisation irréversible des données nominatives (email, nom, prénom, téléphone, adresse)
 * - Préservation stricte des données comptables et statistiques (factures, montants, références)
 * - Traçabilité dans audit_logs SANS aucune donnée personnelle
 * =============================================================================
 */

import { BadRequestError, ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { rgpdRepository } from './rgpd.repository';
import { sessionRevocationService } from '../auth/session-revocation.service';
import {
  AnonymisationItemResult,
  IRgpdRepository,
  RgpdAnonymisationResult,
  RgpdRetentionConfig,
  RgpdStats,
} from './rgpd.types';

export interface UserEligibilityCheckInput {
  userId: string;
  roleId: string;
  statut: string;
  lastLoginAt: Date | string | null;
  createdAt: Date | string;
  hasActiveReservations: boolean;
  hasRecentPastReservations: boolean;
  hasPendingInvoices: boolean;
}

export function computeCutoffDate(retentionYears: number, referenceDate?: Date | string): Date {
  const base = referenceDate ? new Date(referenceDate) : new Date();
  if (isNaN(base.getTime())) {
    throw new Error('Date de référence invalide pour le calcul de rétention');
  }
  const cutoff = new Date(base);
  cutoff.setFullYear(cutoff.getFullYear() - retentionYears);
  return cutoff;
}

export function checkUserEligibility(
  input: UserEligibilityCheckInput,
  retentionYears: number,
  referenceDate?: Date | string,
): { eligible: boolean; reason?: string } {
  // 1. Exclusion des comptes administratifs et gestionnaires
  if (input.roleId === 'ADMINISTRATEUR' || input.roleId === 'GESTIONNAIRE') {
    return {
      eligible: false,
      reason: 'Compte personnel de collectivité non éligible à la purge usager',
    };
  }

  // 2. Exclusion des comptes déjà anonymisés
  if (input.statut === 'ANONYMISE') {
    return { eligible: false, reason: 'Compte déjà anonymisé' };
  }

  const cutoff = computeCutoffDate(retentionYears, referenceDate);
  const lastActivityDate = input.lastLoginAt
    ? new Date(input.lastLoginAt)
    : new Date(input.createdAt);

  // 3. Inactivité insuffisante
  if (lastActivityDate >= cutoff) {
    return { eligible: false, reason: 'Activité récente inférieure à la durée de rétention' };
  }

  // 4. Présence de réservations en cours ou futures
  if (input.hasActiveReservations) {
    return { eligible: false, reason: 'Réservations en cours ou à venir existantes' };
  }

  // 5. Présence de réservations récentes passées dans la fenêtre de rétention
  if (input.hasRecentPastReservations) {
    return { eligible: false, reason: 'Réservations récentes dans la période de rétention' };
  }

  // 6. Présence de factures impayées
  if (input.hasPendingInvoices) {
    return { eligible: false, reason: 'Factures impayées ou en attente d’encaissement' };
  }

  return { eligible: true };
}

export class RgpdService {
  constructor(private repository: IRgpdRepository = rgpdRepository) {}

  /**
   * Consultation des statistiques et de la durée de rétention en vigueur
   */
  async getStats(referenceDate?: Date): Promise<RgpdStats> {
    const config = await this.repository.getRetentionConfig();
    return this.repository.getStats(config.dureeConservationAnnees, referenceDate);
  }

  /**
   * Consultation du paramètre de rétention
   */
  async getRetentionConfig(): Promise<RgpdRetentionConfig> {
    return this.repository.getRetentionConfig();
  }

  /**
   * Mise à jour de la politique de rétention (durée en années)
   * Réservée à l'administrateur
   */
  async updateRetentionConfig(
    years: unknown,
    context: {
      adminUserId: string;
      correlationId?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
    },
  ): Promise<RgpdRetentionConfig> {
    const numYears = Number(years);

    if (!Number.isInteger(numYears) || numYears < 1 || numYears > 20) {
      throw new ValidationError(
        'La durée de conservation RGPD doit être un nombre entier compris entre 1 et 20 ans.',
      );
    }

    const previousConfig = await this.repository.getRetentionConfig();
    const updated = await this.repository.updateRetentionConfig(numYears, context.adminUserId);

    // Journalisation administrative de la modification de politique
    await this.repository.recordConfigAuditLog({
      userId: context.adminUserId,
      action: 'MODIF_CONFIG',
      entiteType: 'CONFIGURATION',
      entiteId: '1',
      details: {
        champ: 'rgpd_duree_conservation_annees',
        ancienneValeur: previousConfig.dureeConservationAnnees,
        nouvelleValeur: numYears,
        modifieParUserId: context.adminUserId,
      },
      correlationId: context.correlationId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    logger.info('Politique de rétention RGPD mise à jour', {
      context: 'RgpdService.updateRetentionConfig',
      correlationId: context.correlationId || undefined,
      meta: {
        adminUserId: context.adminUserId,
        previousYears: previousConfig.dureeConservationAnnees,
        newYears: numYears,
      },
    });

    return updated;
  }

  /**
   * Orchestre le processus d'anonymisation des comptes inactifs :
   * 1. Récupère la durée paramétrée
   * 2. Sélectionne les comptes éligibles
   * 3. Anonymise chaque compte de façon atomique
   * 4. Enregistre une trace immuable sans données personnelles
   * 5. Retourne le compte rendu d'exécution
   */
  async runAnonymisation(options: {
    mode: 'AUTOMATIQUE' | 'MANUEL';
    adminUserId?: string | null;
    correlationId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    referenceDate?: Date;
  }): Promise<RgpdAnonymisationResult> {
    const config = await this.repository.getRetentionConfig();
    const retentionYears = config.dureeConservationAnnees;
    const cutoffDate = computeCutoffDate(retentionYears, options.referenceDate);

    logger.info(
      `[RgpdService] Démarrage de l’anonymisation RGPD (${options.mode}) - Rétention: ${retentionYears} ans`,
      {
        context: 'RgpdService.runAnonymisation',
        correlationId: options.correlationId || undefined,
        meta: {
          mode: options.mode,
          retentionYears,
          cutoffDate: cutoffDate.toISOString(),
        },
      },
    );

    const eligibleUserIds = await this.repository.findEligibleUserIds(
      retentionYears,
      options.referenceDate,
    );

    const details: AnonymisationItemResult[] = [];
    let totalAnonymises = 0;
    let totalErreurs = 0;

    for (const userId of eligibleUserIds) {
      try {
        const success = await this.repository.anonymizeUser(userId, {
          mode: options.mode,
          retentionYears,
          adminUserId: options.adminUserId,
          correlationId: options.correlationId,
          ipAddress: options.ipAddress,
          userAgent: options.userAgent,
          referenceDate: options.referenceDate,
        });

        if (success) {
          totalAnonymises++;
          details.push({ userId, success: true });
          // Invalidation immédiate de toutes les sessions actives de l'usager anonymisé (RGPD)
          await sessionRevocationService.revokeAllUserSessions(
            userId,
            'RGPD_ANONYMISATION',
            options.correlationId || undefined,
          );
        } else {
          details.push({
            userId,
            success: false,
            error: 'Compte déjà anonymisé ou modifié en cours',
          });
        }
      } catch (err: unknown) {
        totalErreurs++;
        const errorMessage = err instanceof Error ? err.message : String(err);
        logger.error(`[RgpdService] Erreur lors de l'anonymisation de l'usager`, {
          context: 'RgpdService.runAnonymisation',
          correlationId: options.correlationId || undefined,
          meta: { userId },
          error: err instanceof Error ? err : new Error(String(err)),
        });
        details.push({ userId, success: false, error: errorMessage });
      }
    }

    const result: RgpdAnonymisationResult = {
      totalEligibles: eligibleUserIds.length,
      totalAnonymises,
      totalErreurs,
      mode: options.mode,
      executedAt: new Date().toISOString(),
      retentionAnnees: retentionYears,
      dateLimiteInactivite: cutoffDate.toISOString(),
      details,
    };

    logger.info(
      `[RgpdService] Fin de l’anonymisation RGPD (${options.mode}) : ${totalAnonymises}/${eligibleUserIds.length} traités`,
      {
        context: 'RgpdService.runAnonymisation',
        correlationId: options.correlationId || undefined,
        meta: {
          totalEligibles: eligibleUserIds.length,
          totalAnonymises,
          totalErreurs,
        },
      },
    );

    return result;
  }
}

export const rgpdService = new RgpdService();
