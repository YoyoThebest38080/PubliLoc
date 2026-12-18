/**
 * =============================================================================
 * PubliLoc — Module RGPD & Rétention des Données (Contrôleur API Next.js)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 17 du RGPD (Droit à l'effacement / Limitation de conservation)
 *
 * Points d'accès :
 * - GET  /api/admin/rgpd                : Consultation stats & rétention (requireAdministrateur)
 * - PATCH /api/admin/rgpd               : Mise à jour politique de rétention (requireAdministrateur)
 * - POST /api/admin/rgpd/anonymisation : Déclenchement manuel forcé (requireAdministrateur)
 * - POST /api/cron/rgpd-anonymisation  : Déclenchement automatique planifié (CRON_SECRET)
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { UnauthorizedError } from '../../errors/app-error';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { extractCronToken, isTokenValid } from '../cron/cron.controller';
import { logger } from '../../utils/logger';
import { RgpdService, rgpdService } from './rgpd.service';

export class RgpdController {
  constructor(private service: RgpdService = rgpdService) {}

  /**
   * GET /api/admin/rgpd
   * Consultation de la politique de rétention et statistiques de conformité
   * Réservé aux administrateurs
   */
  async getStats(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const stats = await this.service.getStats();

      const response = NextResponse.json({
        success: true,
        data: stats,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RgpdController.getStats');
    }
  }

  /**
   * PATCH /api/admin/rgpd
   * Mise à jour de la durée de rétention des comptes inactifs (en années)
   * Réservé aux administrateurs
   */
  async updateConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      const body = await req.json();
      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      const updated = await this.service.updateRetentionConfig(body?.dureeConservationAnnees, {
        adminUserId: adminUser.sub,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RgpdController.updateConfig');
    }
  }

  /**
   * POST /api/admin/rgpd/anonymisation
   * Déclenchement manuel forcé de la purge/anonymisation RGPD
   * Réservé exclusivement aux administrateurs
   */
  async handleManualAnonymisation(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      const result = await this.service.runAnonymisation({
        mode: 'MANUEL',
        adminUserId: adminUser.sub,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'RgpdController.handleManualAnonymisation',
      );
    }
  }

  /**
   * POST /api/cron/rgpd-anonymisation
   * Déclenchement automatique planifié de la purge/anonymisation RGPD
   * Protégé par CRON_SECRET (Jeton d'autorisation partagé)
   */
  async handleCronAnonymisation(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const providedToken = extractCronToken(req);
      const expectedSecret = process.env.CRON_SECRET;

      if (!isTokenValid(providedToken, expectedSecret)) {
        logger.warn(
          "[RgpdController] Tentative d'accès non autorisée au cron d'anonymisation RGPD",
          {
            correlationId,
            context: 'RgpdController.handleCronAnonymisation',
            meta: { hasToken: Boolean(providedToken), isSecretConfigured: Boolean(expectedSecret) },
          },
        );

        throw new UnauthorizedError(
          'Accès non autorisé : jeton de déclenchement cron manquant ou invalide.',
        );
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Cron Worker';

      const result = await this.service.runAnonymisation({
        mode: 'AUTOMATIQUE',
        adminUserId: null,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RgpdController.handleCronAnonymisation');
    }
  }
}

export const rgpdController = new RgpdController();
