/**
 * =============================================================================
 * PubliLoc — Module Tâches Techniques (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Contrôleur HTTP Next.js -> Service -> Repository
 * Conformité RBAC : Accessible aux GESTIONNAIRE et ADMINISTRATEUR
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { TechnicalTasksService, technicalTasksService } from './technical-tasks.service';
import {
  createTechnicalTaskSchema,
  updateTechnicalTaskSchema,
  changeTaskStatusSchema,
  technicalTaskQuerySchema,
} from './technical-tasks.schemas';
import { requireGestionnaire } from '../../middlewares/auth.middleware';
import { validateRequestBody, validateQueryParams } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { HttpStatus } from '../../errors/http-status';

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class TechnicalTasksController {
  constructor(
    private service: TechnicalTasksService = technicalTasksService
  ) {}

  /**
   * GET /api/technical-tasks
   * Liste paginée et filtrable des tâches techniques
   */
  async getAllTasks(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const query = validateQueryParams(req.url, technicalTaskQuerySchema);

      const result = await this.service.getAllTasks({
        statut: query.statut,
        type: query.type,
        priorite: query.priorite,
        reservation_id: query.reservation_id,
        room_id: query.room_id,
        assigne_a_user_id: query.assigne_a_user_id,
        search: query.search,
        limit: query.limit,
        offset: query.offset,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: result.tasks,
          pagination: {
            total: result.total,
            limit: query.limit ?? 50,
            offset: query.offset ?? 0,
          },
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.getAllTasks');
    }
  }

  /**
   * POST /api/technical-tasks
   * Création manuelle d'une tâche technique
   */
  async createTask(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createTechnicalTaskSchema);

      const task = await this.service.createTask(input, user);

      const response = NextResponse.json(
        {
          success: true,
          data: task,
          message: 'Tâche technique créée avec succès',
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.createTask');
    }
  }

  /**
   * GET /api/technical-tasks/[id]
   * Consultation d'une tâche technique spécifique
   */
  async getTaskById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: 'Identifiant de tâche manquant' },
          { status: HttpStatus.BAD_REQUEST }
        );
      }

      const task = await this.service.getTaskById(id);

      const response = NextResponse.json(
        { success: true, data: task },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.getTaskById');
    }
  }

  /**
   * PATCH /api/technical-tasks/[id]
   * Mise à jour des informations d'une tâche technique
   */
  async updateTask(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: 'Identifiant de tâche manquant' },
          { status: HttpStatus.BAD_REQUEST }
        );
      }

      const input = await validateRequestBody(req, updateTechnicalTaskSchema);
      const updated = await this.service.updateTask(id, input, user);

      const response = NextResponse.json(
        {
          success: true,
          data: updated,
          message: 'Tâche technique mise à jour avec succès',
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.updateTask');
    }
  }

  /**
   * POST /api/technical-tasks/[id]/statut
   * Changement de statut dédié d'une tâche technique
   */
  async changeStatus(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: 'Identifiant de tâche manquant' },
          { status: HttpStatus.BAD_REQUEST }
        );
      }

      const input = await validateRequestBody(req, changeTaskStatusSchema);
      const updated = await this.service.changeTaskStatus(
        id,
        input.statut,
        input.rapport,
        user
      );

      const response = NextResponse.json(
        {
          success: true,
          data: updated,
          message: `Statut mis à jour : ${input.statut}`,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.changeStatus');
    }
  }

  /**
   * DELETE /api/technical-tasks/[id]
   * Suppression d'une tâche technique
   */
  async deleteTask(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams?.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: 'Identifiant de tâche manquant' },
          { status: HttpStatus.BAD_REQUEST }
        );
      }

      await this.service.deleteTask(id, user);

      const response = NextResponse.json(
        {
          success: true,
          message: 'Tâche technique supprimée avec succès',
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (err: unknown) {
      return handleControllerError(err, correlationId, 'TechnicalTasksController.deleteTask');
    }
  }
}

export const technicalTasksController = new TechnicalTasksController();
