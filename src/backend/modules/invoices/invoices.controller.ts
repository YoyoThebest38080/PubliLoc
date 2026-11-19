/**
 * =============================================================================
 * PubliLoc — Module Facturation (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Contrôleur HTTP Next.js -> Service -> Repository
 * Conformité :
 * - POST /api/invoices : Réservé aux gestionnaires/administrateurs (requireGestionnaire)
 * - GET /api/invoices : CITOYEN -> ses factures uniquement ; GESTIONNAIRE/ADMIN -> toutes
 * - GET /api/invoices/:id : Contrôle de propriété ou privilège gestionnaire (403 sinon)
 * - PATCH /api/invoices/:id : Réservé aux gestionnaires/administrateurs, annulation uniquement
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { InvoicesService, invoicesService } from './invoices.service';
import {
  createInvoiceSchema,
  updateInvoiceStatusSchema,
  invoiceQuerySchema,
} from './invoices.schemas';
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

export class InvoicesController {
  constructor(private service: InvoicesService = invoicesService) {}

  /**
   * POST /api/invoices
   * Création d'une nouvelle facture liée à une réservation
   * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
   */
  async createInvoice(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createInvoiceSchema);

      const invoice = await this.service.createInvoice(input, user, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: invoice,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoicesController.createInvoice'
      );
    }
  }

  /**
   * GET /api/invoices
   * Consultation des factures avec filtrage automatique selon le rôle :
   * - CITOYEN : uniquement les factures liées à ses propres réservations
   * - GESTIONNAIRE / ADMINISTRATEUR : ensemble des factures
   */
  async getInvoices(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const filters = validateQueryParams(req.url, invoiceQuerySchema);

      const invoices = await this.service.getInvoices(
        user,
        {
          reservationId: filters.reservationId || filters.reservation_id,
          userId: filters.userId || filters.user_id,
          statut: filters.statut,
          typeFacture: filters.typeFacture || filters.type_facture,
        },
        { correlationId }
      );

      const response = NextResponse.json({
        success: true,
        data: invoices,
        meta: {
          total: invoices.length,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoicesController.getInvoices'
      );
    }
  }

  /**
   * GET /api/invoices/:id
   * Consultation du détail d'une facture
   * Accessible au propriétaire de la réservation ou à un gestionnaire/administrateur (403 sinon)
   */
  async getInvoiceById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant de la facture est manquant.");
      }

      const invoice = await this.service.getInvoiceById(id, user, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: invoice,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoicesController.getInvoiceById'
      );
    }
  }

  /**
   * PATCH /api/invoices/:id
   * Annulation d'une facture existante
   * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
   */
  async patchInvoice(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant de la facture est manquant.");
      }

      await validateRequestBody(req, updateInvoiceStatusSchema);

      const invoice = await this.service.annulerFacture(id, user, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: invoice,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoicesController.patchInvoice'
      );
    }
  }
}

export const invoicesController = new InvoicesController();
