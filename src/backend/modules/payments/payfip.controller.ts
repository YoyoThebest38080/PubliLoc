/**
 * =============================================================================
 * PubliLoc — Module Télépaiement PayFiP (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - RBAC : Initiation ouverte aux usagers authentifiés (CITOYEN pour ses factures, GESTIONNAIRE, ADMIN)
 * - Webhook DGFiP : Sécurisé par jeton d'authentification IPN
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { payfipService, PayfipService } from './payfip.service';
import { requireRole } from '../../middlewares/auth.middleware';
import { USER_ROLES } from '../auth/auth.types';
import { BadRequestError } from '../../errors/app-error';
import { handleControllerError } from '../../middlewares/error.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { HttpStatus } from '../../errors/http-status';

const initiateSchema = z.object({
  invoice_id: z.string().uuid('Identifiant de facture invalide'),
  return_url: z.string().trim().optional(),
});

export class PayfipController {
  constructor(private service: PayfipService = payfipService) {}

  /**
   * POST /api/payments/payfip/initiate
   * Initiation d'un paiement en ligne PayFiP
   */
  async initiatePayment(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireRole(req, [
        USER_ROLES.CITOYEN,
        USER_ROLES.GESTIONNAIRE,
        USER_ROLES.ADMINISTRATEUR,
      ]);

      const body = await req.json().catch(() => ({}));
      const parsed = initiateSchema.safeParse(body);
      if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message || 'Données invalides';
        throw new BadRequestError(firstError);
      }

      const originUrl = req.nextUrl ? req.nextUrl.origin : new URL(req.url).origin;
      const result = await this.service.initiatePayment(
        {
          invoiceId: parsed.data.invoice_id,
          returnUrl: parsed.data.return_url,
        },
        user,
        { correlationId, originUrl }
      );

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(error, correlationId, 'PayfipController.initiatePayment');
    }
  }

  /**
   * POST /api/payments/payfip/notification
   * Notification asynchrone IPN émise par PayFiP DGFiP
   */
  async handleNotification(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const url = new URL(req.url);
      const queryToken = url.searchParams.get('token');
      const headerToken =
        req.headers.get('x-payfip-token') ||
        req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

      // Lecture du corps (POST) ou des query params (GET)
      let body: Record<string, unknown> = {};
      if (req.method === 'POST') {
        body = await req.json().catch(async () => {
          const formData = await req.formData().catch(() => null);
          if (formData) {
            const formObj: Record<string, unknown> = {};
            formData.forEach((value, key) => {
              formObj[key] = value;
            });
            return formObj;
          }
          return {};
        });
      }

      const idop =
        (url.searchParams.get('idop') ||
          url.searchParams.get('idOp') ||
          body.idop ||
          body.idOp) as string;

      const resultat =
        (url.searchParams.get('resultat') ||
          body.resultat ||
          url.searchParams.get('res') ||
          body.res) as string;

      const refdet = (url.searchParams.get('refdet') || body.refdet) as string | undefined;
      const montant = url.searchParams.get('montant') || (body.montant as string | undefined);
      const token = (queryToken || headerToken || body.token) as string | undefined;

      const result = await this.service.handleNotification(
        {
          idop,
          resultat,
          refdet,
          montant,
          token,
        },
        { correlationId }
      );

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(error, correlationId, 'PayfipController.handleNotification');
    }
  }

  /**
   * GET /api/payments/payfip/status?idOp=...
   * Consultation du statut d'une transaction PayFiP
   */
  async getStatus(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireRole(req, [
        USER_ROLES.CITOYEN,
        USER_ROLES.GESTIONNAIRE,
        USER_ROLES.ADMINISTRATEUR,
      ]);

      const url = new URL(req.url);
      const idOp = url.searchParams.get('idOp') || url.searchParams.get('idop');
      if (!idOp) {
        throw new BadRequestError("Le paramètre 'idOp' est requis.");
      }

      const status = await this.service.getTransactionStatus(idOp, user, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: status,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(error, correlationId, 'PayfipController.getStatus');
    }
  }
}

export const payfipController = new PayfipController();
