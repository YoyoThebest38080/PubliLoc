/**
 * =============================================================================
 * PubliLoc — Module États des Lieux (Contrôleur API Next.js)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Contrôleur HTTP Next.js -> Service -> Repository
 * Conformité :
 * - POST /api/etats-des-lieux : Réservé aux gestionnaires/administrateurs (requireGestionnaire)
 * - GET /api/etats-des-lieux : Consultation sécurisée selon rôle (usager restreint à ses réservations)
 * - GET /api/etats-des-lieux/[id] : Consultation détaillée avec photos et agent
 * - PATCH /api/etats-des-lieux/[id] : Modification réservée aux gestionnaires
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { EtatsDesLieuxService } from './etats-des-lieux.service';
import {
  createEtatDesLieuxSchema,
  updateEtatDesLieuxSchema,
  etatDesLieuxQuerySchema,
} from './etats-des-lieux.schemas';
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

export type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class EtatsDesLieuxController {
  constructor(private service: EtatsDesLieuxService = new EtatsDesLieuxService()) {}

  /**
   * POST /api/etats-des-lieux
   * Réalisation d'un état des lieux d'entrée ou de sortie
   * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
   */
  async createEtatDesLieux(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createEtatDesLieuxSchema);

      const etatDesLieux = await this.service.createEtatDesLieux(input, user);

      const response = NextResponse.json(
        {
          success: true,
          data: etatDesLieux,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'EtatsDesLieuxController.createEtatDesLieux'
      );
    }
  }

  /**
   * GET /api/etats-des-lieux
   * Consultation des états des lieux avec filtre optionnel sur la réservation
   */
  async getEtatsDesLieux(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const filters = validateQueryParams(req.url, etatDesLieuxQuerySchema);
      const reservationId = filters.reservationId || filters.reservation_id;

      let result;
      if (reservationId) {
        result = await this.service.getEtatsDesLieuxByReservation(reservationId, user);
      } else {
        result = await this.service.listEtatsDesLieux(
          {
            reservation_id: reservationId,
            type: filters.type,
          },
          user
        );
      }

      const response = NextResponse.json({
        success: true,
        data: result,
        meta: {
          total: Array.isArray(result) ? result.length : 1,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'EtatsDesLieuxController.getEtatsDesLieux'
      );
    }
  }

  /**
   * GET /api/etats-des-lieux/[id]
   * Consultation du détail d'un état des lieux avec ses photos et son agent
   */
  async getEtatDesLieuxById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant de l'état des lieux est manquant.");
      }

      const etat = await this.service.getEtatDesLieuxById(id, user);

      const response = NextResponse.json({
        success: true,
        data: etat,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'EtatsDesLieuxController.getEtatDesLieuxById'
      );
    }
  }

  /**
   * PATCH /api/etats-des-lieux/[id]
   * Modification d'un état des lieux existant (réservé gestionnaires/administrateurs)
   */
  async updateEtatDesLieux(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant de l'état des lieux est manquant.");
      }

      const input = await validateRequestBody(req, updateEtatDesLieuxSchema);
      const updated = await this.service.updateEtatDesLieux(id, input, user);

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'EtatsDesLieuxController.updateEtatDesLieux'
      );
    }
  }

  /**
   * POST /api/etats-des-lieux/[id]/photos
   * Rattachement d'une ou plusieurs photos (documents existants) à un état des lieux
   * Réservé aux gestionnaires et administrateurs
   */
  async attachPhotos(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await context.params;
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError("L'identifiant de l'état des lieux est manquant.");
      }

      const body = await req.json();
      const documentIds: string[] = Array.isArray(body.document_ids)
        ? body.document_ids
        : body.document_id
        ? [body.document_id]
        : [];

      if (documentIds.length === 0) {
        throw new ValidationError(
          'Au moins un identifiant de document (document_id ou document_ids) est requis.'
        );
      }

      const result = await this.service.attachPhotos(id, documentIds, user);

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'EtatsDesLieuxController.attachPhotos'
      );
    }
  }
}

export const etatsDesLieuxController = new EtatsDesLieuxController();
