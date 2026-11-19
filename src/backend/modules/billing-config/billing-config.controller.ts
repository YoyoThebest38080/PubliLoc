/**
 * =============================================================================
 * PubliLoc — Module Configuration Facturation & Paiement (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/billing-config : Strictement réservé aux administrateurs (requireAdministrateur)
 * - PATCH /api/billing-config : Strictement réservé aux administrateurs (requireAdministrateur)
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  BillingConfigService,
  billingConfigService,
} from './billing-config.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { ValidationError } from '../../errors/app-error';

export class BillingConfigController {
  constructor(
    private service: BillingConfigService = billingConfigService
  ) {}

  /**
   * GET /api/billing-config
   * Consultation de la configuration des options de facturation et de paiement
   * Réservé exclusivement aux profils ADMINISTRATEUR
   */
  async getConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Strictement réservé à l'administrateur
      requireAdministrateur(req);

      // 2. Récupération des données
      const result = await this.service.getBillingConfig(correlationId);

      const responsePayload: Record<string, unknown> = {
        success: true,
        data: result.dto,
      };

      if (result.warning) {
        responsePayload.warning = result.warning;
      }

      const response = NextResponse.json(responsePayload);
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'BillingConfigController.getConfig'
      );
    }
  }

  /**
   * PATCH /api/billing-config
   * Mise à jour partielle des bascules de paiement et facturation électronique
   * Réservé exclusivement aux profils ADMINISTRATEUR
   */
  async updateConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Strictement réservé à l'administrateur
      const adminUser = requireAdministrateur(req);

      // 2. Extraction du corps de la requête JSON
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Format du corps de la requête JSON invalide');
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      // 3. Exécution métier
      const result = await this.service.updateBillingConfig(
        body as Record<string, unknown>,
        {
          adminUser,
          correlationId,
          ipAddress,
          userAgent,
        }
      );

      const responsePayload: Record<string, unknown> = {
        success: true,
        data: result.dto,
        message: 'Configuration de facturation mise à jour avec succès',
      };

      if (result.warning) {
        responsePayload.warning = result.warning;
      }

      const response = NextResponse.json(responsePayload);
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'BillingConfigController.updateConfig'
      );
    }
  }
}

export const billingConfigController = new BillingConfigController();
