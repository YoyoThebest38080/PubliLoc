/**
 * =============================================================================
 * PubliLoc — Module Configuration Notifications (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/notification-config : Réservé exclusivement à ADMINISTRATEUR
 * - PATCH /api/notification-config : Réservé exclusivement à ADMINISTRATEUR
 * - POST /api/notification-config/test : Réservé exclusivement à ADMINISTRATEUR
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  NotificationConfigService,
  notificationConfigService,
} from './notification-config.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { ValidationError } from '../../errors/app-error';

export class NotificationConfigController {
  constructor(
    private service: NotificationConfigService = notificationConfigService
  ) {}

  /**
   * GET /api/notification-config
   * Consultation de la configuration des notifications
   */
  async getConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const result = await this.service.getConfig(correlationId);

      const response = NextResponse.json({
        success: true,
        data: result,
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'NotificationConfigController.getConfig'
      );
    }
  }

  /**
   * PATCH /api/notification-config
   * Mise à jour partielle de la configuration des notifications
   */
  async updateConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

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

      const result = await this.service.updateConfig(
        body as Record<string, unknown>,
        {
          adminUser,
          correlationId,
          ipAddress,
          userAgent,
        }
      );

      const response = NextResponse.json({
        success: true,
        data: result,
        message: 'Configuration des notifications mise à jour avec succès',
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'NotificationConfigController.updateConfig'
      );
    }
  }

  /**
   * POST /api/notification-config/test
   * Envoi d'un message test par l'administrateur
   */
  async testConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      let body: Record<string, unknown> = {};
      try {
        const parsed = await req.json();
        if (parsed && typeof parsed === 'object') {
          body = parsed;
        }
      } catch {
        // Corps optionnel
        body = {};
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      const result = await this.service.sendTestNotification(body, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: 'Test de notification effectué avec succès',
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'NotificationConfigController.testConfig'
      );
    }
  }
}

export const notificationConfigController = new NotificationConfigController();
