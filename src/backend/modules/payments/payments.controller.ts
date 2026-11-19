/**
 * =============================================================================
 * PubliLoc — Module Règlements & Paiements (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Contrôleur HTTP Next.js -> Service -> Repository
 * Conformité :
 * - POST /api/payments : Réservé aux gestionnaires/administrateurs (requireGestionnaire)
 * - GET /api/payments?invoiceId=... : Contrôle de propriété usager ou privilège gestionnaire (403 sinon)
 * - GET /api/payments/:id : Consultation par id avec vérification d'accès
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { PaymentsService, paymentsService } from './payments.service';
import {
  createPaymentSchema,
  paymentQuerySchema,
} from './payments.schemas';
import { requireAuth, requireGestionnaire } from '../../middlewares/auth.middleware';
import {
  validateRequestBody,
  validateQueryParams,
} from '../../middlewares/validation.middleware';
import { ValidationError } from '../../errors/app-error';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { HttpStatus } from '../../errors/http-status';

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class PaymentsController {
  constructor(private service: PaymentsService = paymentsService) {}

  /**
   * POST /api/payments
   * Enregistrement d'un nouveau paiement sur une facture
   * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
   */
  async createPayment(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createPaymentSchema);

      const payment = await this.service.createPayment(input, user, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: payment,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentsController.createPayment'
      );
    }
  }

  /**
   * GET /api/payments?invoiceId=...
   * Consultation des paiements associés à une facture ou liste globale
   * Accessible au titulaire de la facture (CITOYEN) ou aux GESTIONNAIRE/ADMINISTRATEUR (403 sinon)
   */
  async getPayments(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const filters = validateQueryParams(req.url, paymentQuerySchema);

      const payments = await this.service.getPayments(
        user,
        {
          invoiceId: filters.invoiceId,
          statut: filters.statut,
          type: filters.type,
        },
        { correlationId }
      );

      const response = NextResponse.json({
        success: true,
        data: payments,
        meta: {
          total: payments.length,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentsController.getPayments'
      );
    }
  }

  /**
   * GET /api/payments/:id
   * Consultation du détail d'un paiement individuel
   * Accessible au titulaire de la facture ou à un gestionnaire/administrateur
   */
  async getPaymentById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant du paiement est manquant.");
      }

      const payment = await this.service.getPaymentById(id, user, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: payment,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'PaymentsController.getPaymentById'
      );
    }
  }
}

export const paymentsController = new PaymentsController();
