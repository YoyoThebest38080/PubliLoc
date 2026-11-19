/**
 * =============================================================================
 * PubliLoc — Module Configuration Communale & Contenus Légaux (Contrôleur)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Route publique : GET /api/commune/config (sans auth)
 * - Routes admin : GET/PATCH /api/admin/commune-config (requireAdministrateur)
 * - Headers de corrélation et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { communeService, CommuneService } from './commune.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';

export class CommuneController {
  constructor(private service: CommuneService = communeService) {}

  /**
   * GET /api/commune/config
   * Consultation publique des coordonnées, horaires et textes légaux
   */
  async getPublicConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const data = await this.service.getPublicConfig();
      const response = NextResponse.json({
        success: true,
        data,
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'CommuneController.getPublicConfig');
    }
  }

  /**
   * GET /api/admin/commune-config
   * Consultation complète de la configuration communale
   * Réservé exclusivement à ADMINISTRATEUR
   */
  async getAdminConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);
      const data = await this.service.getAdminConfig();
      const response = NextResponse.json({
        success: true,
        data,
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'CommuneController.getAdminConfig');
    }
  }

  /**
   * PATCH /api/admin/commune-config
   * Mise à jour des coordonnées, horaires d'accueil et contenus légaux
   * Réservé exclusivement à ADMINISTRATEUR
   */
  async updateAdminConfig(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = requireAdministrateur(req);
      const body = await req.json();

      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || undefined;

      const updated = await this.service.updateConfig(body, {
        userId: authUser.sub,
        ipAddress: clientIp,
        userAgent,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: updated,
        message: 'Configuration communale mise à jour avec succès.',
      });
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'CommuneController.updateAdminConfig');
    }
  }
}

export const communeController = new CommuneController();
