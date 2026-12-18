/**
 * =============================================================================
 * PubliLoc — Module Matériel & Équipements (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Lecture publique (uniquement le matériel actif avec stock disponible calculé)
 * - Écriture strictement protégée par requireGestionnaire (GESTIONNAIRE ou ADMINISTRATEUR)
 * - Gestion des périodes de maintenance et contrôles Zod
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { EquipmentService, equipmentService } from './equipment.service';
import {
  createEquipmentSchema,
  updateEquipmentSchema,
  equipmentQuerySchema,
  createMaintenanceSchema,
  updateMaintenanceSchema,
  closeMaintenanceSchema,
} from './equipment.schemas';
import { requireGestionnaire, authenticate } from '../../middlewares/auth.middleware';
import { validateRequestBody, validateQueryParams } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { USER_ROLES } from '../auth/auth.types';

type RouteContext = {
  params:
    Promise<{ id?: string; maintenanceId?: string }> | { id?: string; maintenanceId?: string };
};

export class EquipmentController {
  constructor(private service: EquipmentService = equipmentService) {}

  /**
   * Helper pour détecter si l'appelant est un gestionnaire ou un administrateur connecté
   */
  private isManagerUser(req: NextRequest): boolean {
    try {
      const user = authenticate(req);
      return user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;
    } catch {
      return false;
    }
  }

  /**
   * GET /api/equipment
   * Consultation du matériel (public : actif uniquement avec stock disponible calculé ; gestionnaire : tout ou filtré)
   */
  async getEquipment(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const isManager = this.isManagerUser(req);
      const queryParams = validateQueryParams(req.url, equipmentQuerySchema);

      let equipmentList;
      const hasManagerFilter =
        queryParams.activesUniquement === false ||
        queryParams.actifOnly === false ||
        queryParams.actif !== undefined ||
        queryParams.etat !== undefined;

      if (hasManagerFilter || isManager) {
        let explicitActif: boolean | undefined = undefined;
        if (queryParams.actif !== undefined) {
          explicitActif = queryParams.actif;
        } else if (queryParams.etat === 'actif' || queryParams.etat === 'active') {
          explicitActif = true;
        } else if (
          queryParams.etat === 'inactif' ||
          queryParams.etat === 'inactive' ||
          queryParams.etat === 'maintenance'
        ) {
          explicitActif = false;
        }

        equipmentList = await this.service.listEquipmentForManager({
          actifOnly: false,
          actif: explicitActif,
          categorie: queryParams.categorie,
          search: queryParams.search,
          defaultRoomId: queryParams.defaultRoomId ?? queryParams.default_room_id,
          correlationId,
        });
      } else {
        equipmentList = await this.service.listPublicEquipment({
          categorie: queryParams.categorie,
          search: queryParams.search,
          correlationId,
        });
      }

      const response = NextResponse.json({
        success: true,
        data: equipmentList,
      });

      if (isManager) {
        response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      } else {
        response.headers.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
      }
      response.headers.set('Vary', 'Authorization, Cookie');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.getEquipment');
    }
  }

  /**
   * GET /api/equipment/:id
   * Récupération du détail d'un équipement par son ID
   * Les matériels inactifs retournent une erreur 404 pour le public
   */
  async getEquipmentById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: 400 },
        );
      }

      const isManager = this.isManagerUser(req);

      const equipment = isManager
        ? await this.service.getEquipmentById(id, correlationId)
        : await this.service.getPublicEquipmentById(id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: equipment,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.getEquipmentById');
    }
  }

  /**
   * POST /api/equipment
   * Création d'un nouveau matériel communal
   * Protégé par requireGestionnaire
   */
  async createEquipment(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createEquipmentSchema);

      const newEquipment = await this.service.createEquipment(input, {
        user,
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: newEquipment,
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.createEquipment');
    }
  }

  /**
   * PATCH /api/equipment/:id
   * Mise à jour des informations d'un matériel existant
   * Protégé par requireGestionnaire
   */
  async updateEquipment(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, updateEquipmentSchema);
      const updatedEquipment = await this.service.updateEquipment(id, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: updatedEquipment,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.updateEquipment');
    }
  }

  /**
   * DELETE /api/equipment/:id
   * Désactivation (soft delete) d'un matériel
   * Protégé par requireGestionnaire
   */
  async deactivateEquipment(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: 400 },
        );
      }

      const deactivatedEquipment = await this.service.deactivateEquipment(id, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Matériel désactivé avec succès',
        data: deactivatedEquipment,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.deactivateEquipment');
    }
  }

  /**
   * GET /api/equipment/:id/maintenances
   * Consultation des maintenances d'un équipement
   * Protégé par requireGestionnaire
   */
  async getMaintenances(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: 400 },
        );
      }

      const maintenances = await this.service.listMaintenances(id, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: maintenances,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.getMaintenances');
    }
  }

  /**
   * POST /api/equipment/:id/maintenances
   * Enregistrement d'une nouvelle maintenance
   * Protégé par requireGestionnaire
   */
  async createMaintenance(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, createMaintenanceSchema);
      const maintenance = await this.service.createMaintenance(id, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: maintenance,
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.createMaintenance');
    }
  }

  /**
   * PATCH /api/equipment/:id/maintenances/:maintenanceId
   * Mise à jour ou clôture d'une maintenance
   * Protégé par requireGestionnaire
   */
  async updateMaintenance(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;
      const maintenanceId = resolvedParams.maintenanceId;

      if (!id || !maintenanceId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiants requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, updateMaintenanceSchema);
      const updated = await this.service.updateMaintenance(id, maintenanceId, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.updateMaintenance');
    }
  }

  /**
   * POST /api/equipment/:id/maintenances/:maintenanceId/close
   * Clôture explicite d'une maintenance
   * Protégé par requireGestionnaire
   */
  async closeMaintenance(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;
      const maintenanceId = resolvedParams.maintenanceId;

      if (!id || !maintenanceId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiants requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, closeMaintenanceSchema);
      const closed = await this.service.closeMaintenance(id, maintenanceId, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Maintenance clôturée avec succès',
        data: closed,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'EquipmentController.closeMaintenance');
    }
  }
}

export const equipmentController = new EquipmentController();
