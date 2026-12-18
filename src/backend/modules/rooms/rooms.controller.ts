/**
 * =============================================================================
 * PubliLoc — Module Salles (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Lecture publique (uniquement les salles actives)
 * - Écriture strictement protégée par requireGestionnaire (GESTIONNAIRE ou ADMINISTRATEUR)
 * - Gestion atomique des photos et cohérence Zod
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { RoomsService, roomsService } from './rooms.service';
import {
  createRoomSchema,
  updateRoomSchema,
  roomQuerySchema,
  roomOccupationQuerySchema,
  topReservedRoomsQuerySchema,
  addRoomPhotoSchema,
  updateRoomPhotoSchema,
  reorderRoomPhotosSchema,
} from './rooms.schemas';
import {
  requireGestionnaire,
  requireAdministrateur,
  authenticate,
} from '../../middlewares/auth.middleware';
import { validateRequestBody, validateQueryParams } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { USER_ROLES } from '../auth/auth.types';

type RouteContext = {
  params: Promise<{ id?: string; photoId?: string }> | { id?: string; photoId?: string };
};

export class RoomsController {
  constructor(private service: RoomsService = roomsService) {}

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
   * GET /api/rooms
   * Consultation de la liste des salles (publique : actives uniquement, ou gestionnaire avec filtres)
   */
  async getRooms(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const isManager = this.isManagerUser(req);
      const queryParams = validateQueryParams(req.url, roomQuerySchema);

      let rooms;
      const hasManagerFilter =
        queryParams.activesUniquement === false ||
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

        rooms = await this.service.listRoomsForManager({
          actifOnly: false,
          actif: explicitActif,
          capaciteMin: queryParams.capaciteMin,
          search: queryParams.search,
          correlationId,
        });
      } else {
        rooms = await this.service.listPublicRooms({
          capaciteMin: queryParams.capaciteMin,
          search: queryParams.search,
          correlationId,
        });
      }

      const response = NextResponse.json({
        success: true,
        data: rooms,
      });

      if (isManager) {
        response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      } else {
        response.headers.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
      }
      response.headers.set('Vary', 'Authorization, Cookie');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getRooms');
    }
  }

  /**
   * GET /api/rooms/:id
   * Récupération du détail d'une salle par son ID
   * Les salles inactives retournent une erreur 404 pour le public
   */
  async getRoomById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const isManager = this.isManagerUser(req);

      const room = isManager
        ? await this.service.getRoomById(id, correlationId)
        : await this.service.getPublicRoomById(id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: room,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getRoomById');
    }
  }

  /**
   * GET /api/rooms/:id/disponibilites
   * Consultation publique des créneaux occupés et dates indisponibles d'une salle
   */
  async getRoomAvailability(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const { searchParams } = new URL(req.url);
      const dateDebut = searchParams.get('dateDebut') || undefined;
      const dateFin = searchParams.get('dateFin') || undefined;

      const availability = await this.service.getRoomAvailability(id, {
        dateDebut,
        dateFin,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: availability,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getRoomAvailability');
    }
  }

  /**
   * POST /api/rooms
   * Création d'une nouvelle salle municipale
   * Protégé exclusivement par requireGestionnaire (GESTIONNAIRE / ADMINISTRATEUR)
   */
  async createRoom(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const input = await validateRequestBody(req, createRoomSchema);

      const newRoom = await this.service.createRoom(input, {
        user,
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: newRoom,
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.createRoom');
    }
  }

  /**
   * PATCH /api/rooms/:id
   * Mise à jour d'une salle municipale existante
   * Protégé par requireGestionnaire
   */
  async updateRoom(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, updateRoomSchema);
      const updatedRoom = await this.service.updateRoom(id, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: updatedRoom,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.updateRoom');
    }
  }

  /**
   * DELETE /api/rooms/:id
   * Désactivation (soft delete) d'une salle municipale
   * Protégé par requireGestionnaire
   */
  async deactivateRoom(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const deactivatedRoom = await this.service.deactivateRoom(id, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Salle désactivée avec succès',
        data: deactivatedRoom,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.deactivateRoom');
    }
  }

  /**
   * GET /api/rooms/:id/photos
   * Consultation des photos d'une salle
   */
  async getRoomPhotos(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;

      if (!roomId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const isManager = this.isManagerUser(req);
      const photos = await this.service.getPhotos(roomId, { isManager, correlationId });

      const response = NextResponse.json({
        success: true,
        data: photos,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getRoomPhotos');
    }
  }

  /**
   * POST /api/rooms/:id/photos
   * Ajout d'une photo à une salle
   * Protégé par requireGestionnaire
   */
  async addRoomPhoto(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;

      if (!roomId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, addRoomPhotoSchema);
      const photo = await this.service.addPhoto(roomId, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: photo,
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.addRoomPhoto');
    }
  }

  /**
   * PATCH /api/rooms/:id/photos/:photoId
   * Mise à jour d'une photo (ordre, légende, principale)
   * Protégé par requireGestionnaire
   */
  async updateRoomPhoto(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;
      const photoId = resolvedParams.photoId;

      if (!roomId || !photoId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiants de salle et de photo requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, updateRoomPhotoSchema);
      const photo = await this.service.updatePhoto(roomId, photoId, input, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: photo,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.updateRoomPhoto');
    }
  }

  /**
   * DELETE /api/rooms/:id/photos/:photoId
   * Suppression d'une photo
   * Protégé par requireGestionnaire
   */
  async deleteRoomPhoto(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;
      const photoId = resolvedParams.photoId;

      if (!roomId || !photoId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiants de salle et de photo requis' } },
          { status: 400 },
        );
      }

      await this.service.deletePhoto(roomId, photoId, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Photo supprimée avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.deleteRoomPhoto');
    }
  }

  /**
   * POST ou PATCH /api/rooms/:id/photos/:photoId/primary
   * Définition atomique d'une photo comme photo principale de la salle
   * Protégé par requireGestionnaire
   */
  async setPrimaryPhoto(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;
      const photoId = resolvedParams.photoId;

      if (!roomId || !photoId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiants de salle et de photo requis' } },
          { status: 400 },
        );
      }

      const photo = await this.service.setPrimaryPhoto(roomId, photoId, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Photo principale définie avec succès',
        data: photo,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.setPrimaryPhoto');
    }
  }

  /**
   * PATCH /api/rooms/:id/photos (réordonnancement en bloc)
   */
  async reorderPhotos(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.id;

      if (!roomId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: 400 },
        );
      }

      const input = await validateRequestBody(req, reorderRoomPhotosSchema);
      await this.service.reorderPhotos(roomId, input.photos, {
        user,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        message: 'Ordre des photos mis à jour avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.reorderPhotos');
    }
  }

  /**
   * GET /api/rooms/occupation
   * Taux d'occupation des salles communales
   * Strictement réservé aux rôles GESTIONNAIRE et ADMINISTRATEUR
   */
  async getRoomsOccupation(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const queryParams = validateQueryParams(req.url, roomOccupationQuerySchema);

      const result = await this.service.getRoomsOccupation({
        dateDebut: queryParams.dateDebut,
        dateFin: queryParams.dateFin,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      // Contrôle de cache
      response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getRoomsOccupation');
    }
  }

  /**
   * GET /api/rooms/top-reserved
   * Classement des salles les plus réservées sur une période donnée (Top des salles)
   * Strictement réservé au rôle ADMINISTRATEUR
   */
  async getTopReservedRooms(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const queryParams = validateQueryParams(req.url, topReservedRoomsQuerySchema);

      const result = await this.service.getTopReservedRooms({
        dateDebut: queryParams.dateDebut,
        dateFin: queryParams.dateFin,
        limit: queryParams.limit,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'RoomsController.getTopReservedRooms');
    }
  }
}

export const roomsController = new RoomsController();
