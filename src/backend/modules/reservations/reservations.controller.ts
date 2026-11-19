/**
 * =============================================================================
 * PubliLoc — Module Réservations (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Contrôleur HTTP Next.js -> Service -> Repository
 * Conformité :
 * - POST /api/reservations : Accessible aux usagers authentifiés (requireAuth, tout rôle)
 * - GET /api/reservations : CITOYEN -> ses réservations uniquement ; GESTIONNAIRE/ADMINISTRATEUR -> toutes
 * - GET /api/reservations/:id : Contrôle de propriété ou privilège gestionnaire (403 sinon)
 * - En-tête de corrélation (X-Correlation-Id) et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { ReservationsService, reservationsService } from './reservations.service';
import {
  createReservationSchema,
  refuserReservationSchema,
  annulerReservationSchema,
  cancelSeriesSchema,
  refuseSeriesSchema,
  reservationQuerySchema,
  reservationRevenusQuerySchema,
} from './reservations.schemas';
import { requireAuth, requireGestionnaire } from '../../middlewares/auth.middleware';
import { validateRequestBody, validateQueryParams, validateInput } from '../../middlewares/validation.middleware';
import { ValidationError } from '../../errors/app-error';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { USER_ROLES } from '../auth/auth.types';
import { HttpStatus } from '../../errors/http-status';

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class ReservationsController {
  constructor(private service: ReservationsService = reservationsService) {}

  /**
   * POST /api/reservations
   * Création d'une nouvelle réservation
   * Réservé aux usagers authentifiés (tout rôle)
   */
  async createReservation(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const input = await validateRequestBody(req, createReservationSchema);

      const reservation = await this.service.createReservation(user.sub, input, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: reservation,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.createReservation'
      );
    }
  }

  /**
   * GET /api/reservations
   * Consultation des réservations avec filtrage automatique selon le rôle :
   * - CITOYEN : uniquement ses propres réservations
   * - GESTIONNAIRE / ADMINISTRATEUR : l'ensemble des réservations
   */
  async getReservations(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const queryParams = validateQueryParams(req.url, reservationQuerySchema);

      let result;
      if (user.role === USER_ROLES.CITOYEN) {
        result = await this.service.getUserReservations(
          user.sub,
          {
            page: queryParams.page,
            limit: queryParams.limit,
            statut: queryParams.statut,
            dateDebut: queryParams.dateDebut,
            dateFin: queryParams.dateFin,
          },
          correlationId
        );
      } else {
        result = await this.service.getAllReservations(
          {
            userId: queryParams.userId,
            statut: queryParams.statut,
            dateDebut: queryParams.dateDebut,
            dateFin: queryParams.dateFin,
            page: queryParams.page,
            limit: queryParams.limit,
          },
          correlationId
        );
      }

      const response = NextResponse.json({
        success: true,
        data: result.items,
        pagination: {
          page: queryParams.page,
          limit: queryParams.limit,
          total: result.total,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ReservationsController.getReservations');
    }
  }

  /**
   * GET /api/reservations/:id
   * Consultation du détail d'une réservation par son identifiant
   * Accessible au propriétaire de la réservation ou à un gestionnaire / administrateur
   */
  async getReservationById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        const response = NextResponse.json(
          {
            success: false,
            error: { message: 'Identifiant de réservation requis' },
          },
          { status: HttpStatus.BAD_REQUEST }
        );
        return withCorrelationHeader(response, correlationId);
      }

      const reservation = await this.service.getReservationById(id, user, correlationId);

      const response = NextResponse.json({
        success: true,
        data: reservation,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.getReservationById'
      );
    }
  }

  /**
   * PATCH /api/reservations/:id/valider
   * Validation d'une réservation en attente d'instruction
   * Réservé aux gestionnaires et administrateurs (requireGestionnaire)
   */
  async validerReservation(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        const response = NextResponse.json(
          {
            success: false,
            error: { message: 'Identifiant de réservation requis' },
          },
          { status: HttpStatus.BAD_REQUEST }
        );
        return withCorrelationHeader(response, correlationId);
      }

      const reservation = await this.service.validerReservation(id, user, correlationId);

      const response = NextResponse.json({
        success: true,
        data: reservation,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.validerReservation'
      );
    }
  }

  /**
   * PATCH /api/reservations/:id/cloturer
   * Clôture d'une réservation validée vers le statut TERMINEE
   * Réservé aux gestionnaires et administrateurs (requireGestionnaire)
   */
  async cloturerReservation(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        throw new ValidationError('Identifiant de réservation obligatoire.');
      }

      const reservation = await this.service.cloturerReservation(id, user, correlationId);

      const response = NextResponse.json({
        success: true,
        data: reservation,
        message: 'Réservation clôturée avec succès (statut TERMINEE).',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.cloturerReservation'
      );
    }
  }

  /**
   * PATCH /api/reservations/:id/refuser
   * Refus d'une réservation en attente d'instruction avec motif obligatoire
   * Réservé aux gestionnaires et administrateurs (requireGestionnaire)
   */
  async refuserReservation(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        const response = NextResponse.json(
          {
            success: false,
            error: { message: 'Identifiant de réservation requis' },
          },
          { status: HttpStatus.BAD_REQUEST }
        );
        return withCorrelationHeader(response, correlationId);
      }

      const body = await validateRequestBody(req, refuserReservationSchema);

      const reservation = await this.service.refuserReservation(
        id,
        user,
        body.motifRefus,
        correlationId
      );

      const response = NextResponse.json({
        success: true,
        data: reservation,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.refuserReservation'
      );
    }
  }

  /**
   * PATCH /api/reservations/:id/annuler
   * Annulation d'une réservation par l'usager propriétaire
   * Accessible uniquement à l'usager propriétaire (reservation.user_id === user.sub)
   * 403 pour toute tentative sur une réservation qui n'appartient pas à l'appelant
   */
  async annulerReservation(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        const response = NextResponse.json(
          {
            success: false,
            error: { message: 'Identifiant de réservation requis' },
          },
          { status: HttpStatus.BAD_REQUEST }
        );
        return withCorrelationHeader(response, correlationId);
      }

      let bodyRaw: unknown = {};
      try {
        const text = await req.text();
        if (text && text.trim().length > 0) {
          bodyRaw = JSON.parse(text);
        }
      } catch {
        throw new ValidationError('Invalid JSON body format');
      }

      const body = validateInput(annulerReservationSchema, bodyRaw);

      const reservation = await this.service.annulerReservation(
        id,
        user,
        body.motifAnnulation,
        correlationId
      );

      const response = NextResponse.json({
        success: true,
        data: reservation,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.annulerReservation'
      );
    }
  }

  /**
   * GET /api/reservations/revenus
   * Statistiques et indicateur des revenus générés (Phase 15).
   * Restreint aux gestionnaires et administrateurs.
   */
  async getReservationsRevenus(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const queryParams = validateQueryParams(req.url, reservationRevenusQuerySchema);

      const revenusData = await this.service.getReservationsRevenus({
        dateDebut: queryParams.dateDebut,
        dateFin: queryParams.dateFin,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: revenusData,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.getReservationsRevenus'
      );
    }
  }

  /**
   * POST /api/reservations/series
   * Création d'une nouvelle série de réservations récurrentes
   */
  async createSeries(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const input = await validateRequestBody(req, createReservationSchema);

      if (!input.recurrence) {
        throw new ValidationError("Les paramètres de récurrence sont obligatoires pour créer une série.", [
          { path: 'recurrence', message: 'Paramètre de récurrence requis' },
        ]);
      }

      const result = await this.service.createReservationSeries(user.sub, input, {
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.createSeries'
      );
    }
  }

  /**
   * GET /api/reservations/series
   * Consultation de l'ensemble des séries de l'usager connecté
   */
  async getUserSeries(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const seriesList = await this.service.getUserSeries(user.sub);

      const response = NextResponse.json({
        success: true,
        data: seriesList,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.getUserSeries'
      );
    }
  }

  /**
   * GET /api/reservations/series/:id
   * Consultation du détail d'une série avec toutes ses occurrences
   */
  async getSeriesById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const params = await context.params;
      const seriesId = params.id;

      if (!seriesId) {
        throw new ValidationError("L'identifiant de la série est requis.");
      }

      const serie = await this.service.getSeriesById(seriesId, user, correlationId);

      const response = NextResponse.json({
        success: true,
        data: serie,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.getSeriesById'
      );
    }
  }

  /**
   * POST /api/reservations/series/:id/valider (ou PATCH)
   * Validation d'une série entière et de toutes ses occurrences futures en attente
   * Réservé aux gestionnaires et administrateurs
   */
  async validerSerie(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const params = await context.params;
      const seriesId = params.id;

      if (!seriesId) {
        throw new ValidationError("L'identifiant de la série est requis.");
      }

      const result = await this.service.validerSerie(seriesId, user);

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.validerSerie'
      );
    }
  }

  /**
   * POST /api/reservations/series/:id/refuser (ou PATCH)
   * Refus motivé d'une série entière et de ses occurrences en attente
   * Réservé aux gestionnaires et administrateurs
   */
  async refuserSerie(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const params = await context.params;
      const seriesId = params.id;

      if (!seriesId) {
        throw new ValidationError("L'identifiant de la série est requis.");
      }

      const input = await validateRequestBody(req, refuseSeriesSchema);
      const result = await this.service.refuserSerie(seriesId, user, input.motifRefus);

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.refuserSerie'
      );
    }
  }

  /**
   * POST /api/reservations/series/:id/annuler (ou PATCH)
   * Annulation de toutes les occurrences futures d'une série
   * Accessible au propriétaire ou aux gestionnaires
   */
  async annulerSerie(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const params = await context.params;
      const seriesId = params.id;

      if (!seriesId) {
        throw new ValidationError("L'identifiant de la série est requis.");
      }

      let input: { motifAnnulation?: string; aPartirDeDate?: string } = {};
      try {
        input = await validateRequestBody(req, cancelSeriesSchema);
      } catch (_) {
        // Corps optionnel
      }

      const pivotDate = input.aPartirDeDate ? new Date(input.aPartirDeDate) : null;
      const result = await this.service.annulerSerie(
        seriesId,
        user,
        input.motifAnnulation,
        pivotDate
      );

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'ReservationsController.annulerSerie'
      );
    }
  }
}

export const reservationsController = new ReservationsController();
