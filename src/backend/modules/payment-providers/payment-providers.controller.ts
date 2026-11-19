/**
 * =============================================================================
 * PubliLoc — Module Prestataires de Paiement (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/payment-providers : Strictement réservé aux administrateurs (requireAdministrateur)
 * - PATCH /api/payment-providers/:id : Strictement réservé aux administrateurs (requireAdministrateur)
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  PaymentProvidersService,
  paymentProvidersService,
} from './payment-providers.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { ValidationError } from '../../errors/app-error';

export interface RouteContext {
  params: Promise<{ id: string }>;
}

export class PaymentProvidersController {
  constructor(
    private service: PaymentProvidersService = paymentProvidersService
  ) {}

  /**
   * GET /api/payment-providers
   * Consultation de l'ensemble du catalogue des prestataires de paiement
   * Réservé strictement aux ADMINISTRATEURS (sécurisation des clés/identifiants techniques)
   */
  async getAll(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const providers = await this.service.getAllProviders(correlationId);

      const response = NextResponse.json({
        success: true,
        data: providers,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentProvidersController.getAll'
      );
    }
  }

  /**
   * GET /api/payment-providers/:id
   * Consultation détaillée d'un prestataire de paiement spécifique
   * Réservé strictement aux ADMINISTRATEURS
   */
  async getById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant du prestataire est obligatoire");
      }

      const provider = await this.service.getProviderById(id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: provider,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentProvidersController.getById'
      );
    }
  }

  /**
   * PATCH /api/payment-providers/:id
   * Mise à jour de l'activation (actif) et de la configuration (JSONB)
   * Réservé strictement aux ADMINISTRATEURS
   */
  async patchProvider(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant du prestataire est obligatoire");
      }

      let body: unknown;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Le corps de la requête doit être un objet JSON valide');
      }

      if (!body || typeof body !== 'object') {
        throw new ValidationError('Le corps de la requête doit être un objet JSON');
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Client';

      const updated = await this.service.updateProvider(id, body, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: updated,
        message: 'Prestataire de paiement mis à jour avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentProvidersController.patchProvider'
      );
    }
  }
}

export const paymentProvidersController = new PaymentProvidersController();
