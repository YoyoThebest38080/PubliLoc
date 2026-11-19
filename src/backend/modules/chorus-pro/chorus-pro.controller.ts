/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - RBAC à 2 niveaux (requête contrôleur + vérification ressource service)
 * - Traçabilité X-Correlation-Id
 * - Gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ChorusProService, chorusProService } from './chorus-pro.service';
import { requireRole, requireGestionnaire } from '../../middlewares/auth.middleware';
import { USER_ROLES } from '../auth/auth.types';
import { BadRequestError } from '../../errors/app-error';
import { handleControllerError } from '../../middlewares/error.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { HttpStatus } from '../../errors/http-status';

const transmitSchema = z.object({
  destinataire_siret: z
    .string()
    .trim()
    .regex(/^[0-9]{14}$/, 'Le SIRET destinataire doit comporter exactement 14 chiffres')
    .optional()
    .or(z.literal('')),
  code_service_executant: z.string().trim().max(100).optional(),
  commentaire: z.string().trim().max(500).optional(),
});

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class ChorusProController {
  constructor(private service: ChorusProService = chorusProService) {}

  /**
   * POST /api/invoices/:id/chorus-pro/transmit
   * Dépôt de la facture auprès de Chorus Pro
   */
  async transmitInvoice(
    req: NextRequest,
    context: RouteContext
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const params = await Promise.resolve(context.params);
      const invoiceId = params.id;

      if (!invoiceId) {
        throw new BadRequestError("L'identifiant de la facture est requis.");
      }

      const body = await req.json().catch(() => ({}));
      const parsed = transmitSchema.safeParse(body);
      if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message || 'Données invalides';
        throw new BadRequestError(firstError);
      }

      const result = await this.service.transmitInvoice(
        invoiceId,
        user,
        {
          destinataireSiret: parsed.data.destinataire_siret || undefined,
          codeServiceExecutant: parsed.data.code_service_executant || undefined,
          commentaire: parsed.data.commentaire || undefined,
          correlationId,
        }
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
      return handleControllerError(
        error,
        correlationId,
        'ChorusProController.transmitInvoice'
      );
    }
  }

  /**
   * POST /api/invoices/:id/chorus-pro/sync
   * Actualisation du statut de traitement auprès de Chorus Pro
   */
  async syncStatus(
    req: NextRequest,
    context: RouteContext
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const params = await Promise.resolve(context.params);
      const invoiceId = params.id;

      if (!invoiceId) {
        throw new BadRequestError("L'identifiant de la facture est requis.");
      }

      const result = await this.service.syncInvoiceStatus(invoiceId, user, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(
        error,
        correlationId,
        'ChorusProController.syncStatus'
      );
    }
  }

  /**
   * GET /api/invoices/:id/chorus-pro/status
   * Consultation du statut et de l'historique
   */
  async getStatus(
    req: NextRequest,
    context: RouteContext
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireRole(req, [
        USER_ROLES.CITOYEN,
        USER_ROLES.GESTIONNAIRE,
        USER_ROLES.ADMINISTRATEUR,
      ]);
      const params = await Promise.resolve(context.params);
      const invoiceId = params.id;

      if (!invoiceId) {
        throw new BadRequestError("L'identifiant de la facture est requis.");
      }

      const result = await this.service.getInvoiceChorusStatus(invoiceId, user);

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(
        error,
        correlationId,
        'ChorusProController.getStatus'
      );
    }
  }

  /**
   * GET /api/invoices/:id/chorus-pro/xml
   * Téléchargement du XML Factur-X conforme EN 16931
   */
  async getXml(
    req: NextRequest,
    context: RouteContext
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireRole(req, [
        USER_ROLES.CITOYEN,
        USER_ROLES.GESTIONNAIRE,
        USER_ROLES.ADMINISTRATEUR,
      ]);
      const params = await Promise.resolve(context.params);
      const invoiceId = params.id;

      if (!invoiceId) {
        throw new BadRequestError("L'identifiant de la facture est requis.");
      }

      const { reference, xml } = await this.service.getInvoiceFacturxXml(
        invoiceId,
        user
      );

      return new NextResponse(xml, {
        status: HttpStatus.OK,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="factur-x-${reference}.xml"`,
          'X-Correlation-Id': correlationId,
        },
      });
    } catch (error) {
      return handleControllerError(
        error,
        correlationId,
        'ChorusProController.getXml'
      );
    }
  }
}

export const chorusProController = new ChorusProController();
