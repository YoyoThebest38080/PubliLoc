/**
 * =============================================================================
 * PubliLoc — Module Tarification (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Lecture publique des saisons actives et des tarifs applicables
 * - Filtrage par profil usager (userProfileType) et date (résolution temporelle)
 * - Création, modification et désactivation STRICTEMENT protégées par requireGestionnaire (403 si citoyen, 401 si non authentifié)
 * - En-tête de corrélation (X-Correlation-Id) et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { TariffsService, tariffsService } from './tariffs.service';
import {
  createTariffSeasonSchema,
  updateTariffSeasonSchema,
  seasonQuerySchema,
  createRoomTariffSchema,
  updateRoomTariffSchema,
  roomTariffQuerySchema,
  roomTariffBatchQuerySchema,
  createEquipmentTariffSchema,
  updateEquipmentTariffSchema,
  equipmentTariffQuerySchema,
} from './tariffs.schemas';
import { requireGestionnaire, authenticate } from '../../middlewares/auth.middleware';
import { validateRequestBody, validateQueryParams } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { USER_ROLES } from '../auth/auth.types';
import { HttpStatus } from '../../errors/http-status';
import { UserProfileType, RoomTariffUnit, EquipmentTariffUnit } from './tariffs.types';

type RouteContext = {
  params:
    | Promise<{
        id?: string;
        roomId?: string;
        equipmentId?: string;
        tariffId?: string;
      }>
    | {
        id?: string;
        roomId?: string;
        equipmentId?: string;
        tariffId?: string;
      };
};

export class TariffsController {
  constructor(private service: TariffsService = tariffsService) {}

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

  // ===========================================================================
  // 1. ENDPOINTS SAISONS TARIFAIRES (/api/tariffs/seasons)
  // ===========================================================================

  /**
   * GET /api/tariffs/seasons
   * Accès public : consultation des saisons actives.
   * Gestionnaire : peut consulter l'ensemble des saisons avec activesUniquement=false.
   */
  async getSeasons(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const isManager = this.isManagerUser(req);
      const queryParams = validateQueryParams(req.url, seasonQuerySchema);

      const actifOnly = isManager && queryParams.activesUniquement === false ? false : true;

      const seasons = await this.service.listSeasons({
        actifOnly,
        search: queryParams.search,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: seasons,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getSeasons');
    }
  }

  /**
   * GET /api/tariffs/seasons/:id
   * Récupère une saison par son identifiant
   */
  async getSeasonById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de saison requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const season = await this.service.getSeasonById(id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: season,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getSeasonById');
    }
  }

  /**
   * POST /api/tariffs/seasons
   * Création d'une saison tarifaire (réservé aux gestionnaires)
   */
  async createSeason(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const body = await validateRequestBody(req, createTariffSeasonSchema);

      const created = await this.service.createSeason(
        {
          code: body.code,
          libelle: body.libelle,
          date_debut: (body.date_debut || body.dateDebut)!,
          date_fin: (body.date_fin || body.dateFin)!,
          actif: body.actif !== undefined ? body.actif : true,
        },
        correlationId,
      );

      const response = NextResponse.json(
        {
          success: true,
          data: created,
        },
        { status: HttpStatus.CREATED },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.createSeason');
    }
  }

  /**
   * PATCH /api/tariffs/seasons/:id
   * Mise à jour d'une saison tarifaire (réservé aux gestionnaires)
   */
  async updateSeason(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de saison requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const body = await validateRequestBody(req, updateTariffSeasonSchema);

      const updated = await this.service.updateSeason(
        id,
        {
          code: body.code,
          libelle: body.libelle,
          date_debut: body.date_debut || body.dateDebut,
          date_fin: body.date_fin || body.dateFin,
          actif: body.actif,
        },
        correlationId,
      );

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.updateSeason');
    }
  }

  /**
   * DELETE /api/tariffs/seasons/:id
   * Désactivation d'une saison tarifaire (soft delete : actif = false)
   */
  async deactivateSeason(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const id = resolvedParams.id;

      if (!id) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de saison requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const deactivated = await this.service.deactivateSeason(id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: deactivated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.deactivateSeason');
    }
  }

  // ===========================================================================
  // 2. ENDPOINTS TARIFS SALLES (/api/tariffs/rooms)
  // ===========================================================================

  /**
   * GET /api/tariffs/rooms/:roomId
   * Accès public : retourne la grille tarifaire active applicable,
   * filtrable par profil usager (userProfileType) et date.
   */
  async getRoomTariffs(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const roomId = resolvedParams.roomId || resolvedParams.id;

      if (!roomId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de salle requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const isManager = this.isManagerUser(req);
      const queryParams = validateQueryParams(req.url, roomTariffQuerySchema);

      const userProfileType = (queryParams.userProfileType ||
        queryParams.user_profile_type ||
        queryParams.profil) as UserProfileType | undefined;

      const uniteTarification = (queryParams.uniteTarification ||
        queryParams.unite_tarification) as RoomTariffUnit | undefined;

      const tariffs = await this.service.getRoomTariffs(roomId, {
        userProfileType,
        date: queryParams.date,
        uniteTarification,
        actifOnly: isManager && queryParams.activesUniquement === false ? false : true,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: tariffs,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getRoomTariffs');
    }
  }

  /**
   * GET /api/tariffs/rooms/batch
   * Accès public : résolution par lot des tarifs applicables pour plusieurs salles
   * Accepte en query string :
   * - roomIds (séparés par virgule, requis)
   * - userProfileTypes (séparés par virgule, optionnel)
   * - uniteTarification (optionnel)
   * - date (YYYY-MM-DD, optionnel)
   */
  async getRoomTariffsBatch(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const queryParams = validateQueryParams(req.url, roomTariffBatchQuerySchema);

      const tariffs = await this.service.getRoomTariffsBatch(queryParams.roomIds, {
        userProfileTypes: queryParams.userProfileTypes,
        date: queryParams.date,
        uniteTarification: queryParams.uniteTarification,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: tariffs,
      });

      // Optimisation HTTP Cache pour la consultation publique des tarifs
      response.headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=180');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getRoomTariffsBatch');
    }
  }

  /**
   * GET /api/tariffs/rooms/:roomId/:tariffId
   * Récupère un tarif de salle précis
   */
  async getRoomTariffById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const tariff = await this.service.getRoomTariffById(tariffId, correlationId);

      const response = NextResponse.json({
        success: true,
        data: tariff,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getRoomTariffById');
    }
  }

  /**
   * POST /api/tariffs/rooms
   * Création d'un tarif pour une salle (protégé par requireGestionnaire)
   */
  async createRoomTariff(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const body = await validateRequestBody(req, createRoomTariffSchema);

      const created = await this.service.createRoomTariff(
        {
          room_id: (body.room_id || body.roomId)!,
          user_profile_type: (body.user_profile_type || body.userProfileType)!,
          season_id: body.season_id !== undefined ? body.season_id : body.seasonId,
          unite_tarification: (body.unite_tarification || body.uniteTarification)!,
          prix_ht_centimes: (body.prix_ht_centimes !== undefined
            ? body.prix_ht_centimes
            : body.prixHtCentimes)!,
          taux_tva: body.taux_tva !== undefined ? body.taux_tva : body.tauxTva,
          prix_ttc_centimes:
            body.prix_ttc_centimes !== undefined ? body.prix_ttc_centimes : body.prixTtcCentimes,
          caution_centimes:
            body.caution_centimes !== undefined ? body.caution_centimes : body.cautionCentimes,
          date_effet: body.date_effet || body.dateEffet,
          date_expiration:
            body.date_expiration !== undefined ? body.date_expiration : body.dateExpiration,
          actif: body.actif,
        },
        correlationId,
      );

      const response = NextResponse.json(
        {
          success: true,
          data: created,
        },
        { status: HttpStatus.CREATED },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.createRoomTariff');
    }
  }

  /**
   * PATCH /api/tariffs/rooms/:roomId/:tariffId ou PATCH /api/tariffs/rooms/:tariffId
   * Mise à jour d'un tarif de salle (protégé par requireGestionnaire)
   */
  async updateRoomTariff(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const body = await validateRequestBody(req, updateRoomTariffSchema);

      const updated = await this.service.updateRoomTariff(
        tariffId,
        {
          user_profile_type: body.user_profile_type || body.userProfileType,
          season_id: body.season_id !== undefined ? body.season_id : body.seasonId,
          unite_tarification: body.unite_tarification || body.uniteTarification,
          prix_ht_centimes:
            body.prix_ht_centimes !== undefined ? body.prix_ht_centimes : body.prixHtCentimes,
          taux_tva: body.taux_tva !== undefined ? body.taux_tva : body.tauxTva,
          prix_ttc_centimes:
            body.prix_ttc_centimes !== undefined ? body.prix_ttc_centimes : body.prixTtcCentimes,
          caution_centimes:
            body.caution_centimes !== undefined ? body.caution_centimes : body.cautionCentimes,
          date_effet: body.date_effet || body.dateEffet,
          date_expiration:
            body.date_expiration !== undefined ? body.date_expiration : body.dateExpiration,
          actif: body.actif,
        },
        correlationId,
      );

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.updateRoomTariff');
    }
  }

  /**
   * DELETE /api/tariffs/rooms/:roomId/:tariffId
   * Désactivation d'un tarif de salle (soft delete : actif = false, réservé aux gestionnaires)
   */
  async deactivateRoomTariff(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const deactivated = await this.service.deactivateRoomTariff(tariffId, correlationId);

      const response = NextResponse.json({
        success: true,
        data: deactivated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.deactivateRoomTariff');
    }
  }

  // ===========================================================================
  // 3. ENDPOINTS TARIFS ÉQUIPEMENTS (/api/tariffs/equipment)
  // ===========================================================================

  /**
   * GET /api/tariffs/equipment/:equipmentId
   * Accès public : retourne la grille tarifaire active applicable,
   * filtrable par profil usager (userProfileType) et date.
   */
  async getEquipmentTariffs(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const equipmentId = resolvedParams.equipmentId || resolvedParams.id;

      if (!equipmentId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de matériel requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const isManager = this.isManagerUser(req);
      const queryParams = validateQueryParams(req.url, equipmentTariffQuerySchema);

      const userProfileType = (queryParams.userProfileType ||
        queryParams.user_profile_type ||
        queryParams.profil) as UserProfileType | undefined;

      const uniteTarification = (queryParams.uniteTarification ||
        queryParams.unite_tarification) as EquipmentTariffUnit | undefined;

      const tariffs = await this.service.getEquipmentTariffs(equipmentId, {
        userProfileType,
        date: queryParams.date,
        uniteTarification,
        actifOnly: isManager && queryParams.activesUniquement === false ? false : true,
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: tariffs,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.getEquipmentTariffs');
    }
  }

  /**
   * GET /api/tariffs/equipment/:equipmentId/:tariffId
   * Récupère un tarif d'équipement précis
   */
  async getEquipmentTariffById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const tariff = await this.service.getEquipmentTariffById(tariffId, correlationId);

      const response = NextResponse.json({
        success: true,
        data: tariff,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'TariffsController.getEquipmentTariffById',
      );
    }
  }

  /**
   * POST /api/tariffs/equipment
   * Création d'un tarif pour un équipement (protégé par requireGestionnaire)
   */
  async createEquipmentTariff(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const body = await validateRequestBody(req, createEquipmentTariffSchema);

      const created = await this.service.createEquipmentTariff(
        {
          equipment_id: (body.equipment_id || body.equipmentId)!,
          user_profile_type: (body.user_profile_type || body.userProfileType)!,
          season_id: body.season_id !== undefined ? body.season_id : body.seasonId,
          unite_tarification: (body.unite_tarification || body.uniteTarification)!,
          prix_ht_centimes: (body.prix_ht_centimes !== undefined
            ? body.prix_ht_centimes
            : body.prixHtCentimes)!,
          taux_tva: body.taux_tva !== undefined ? body.taux_tva : body.tauxTva,
          prix_ttc_centimes:
            body.prix_ttc_centimes !== undefined ? body.prix_ttc_centimes : body.prixTtcCentimes,
          caution_unitaire_centimes:
            body.caution_unitaire_centimes !== undefined
              ? body.caution_unitaire_centimes
              : body.cautionUnitaireCentimes,
          date_effet: body.date_effet || body.dateEffet,
          date_expiration:
            body.date_expiration !== undefined ? body.date_expiration : body.dateExpiration,
          actif: body.actif,
        },
        correlationId,
      );

      const response = NextResponse.json(
        {
          success: true,
          data: created,
        },
        { status: HttpStatus.CREATED },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.createEquipmentTariff');
    }
  }

  /**
   * PATCH /api/tariffs/equipment/:equipmentId/:tariffId ou PATCH /api/tariffs/equipment/:tariffId
   * Mise à jour d'un tarif d'équipement (protégé par requireGestionnaire)
   */
  async updateEquipmentTariff(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const body = await validateRequestBody(req, updateEquipmentTariffSchema);

      const updated = await this.service.updateEquipmentTariff(
        tariffId,
        {
          user_profile_type: body.user_profile_type || body.userProfileType,
          season_id: body.season_id !== undefined ? body.season_id : body.seasonId,
          unite_tarification: body.unite_tarification || body.uniteTarification,
          prix_ht_centimes:
            body.prix_ht_centimes !== undefined ? body.prix_ht_centimes : body.prixHtCentimes,
          taux_tva: body.taux_tva !== undefined ? body.taux_tva : body.tauxTva,
          prix_ttc_centimes:
            body.prix_ttc_centimes !== undefined ? body.prix_ttc_centimes : body.prixTtcCentimes,
          caution_unitaire_centimes:
            body.caution_unitaire_centimes !== undefined
              ? body.caution_unitaire_centimes
              : body.cautionUnitaireCentimes,
          date_effet: body.date_effet || body.dateEffet,
          date_expiration:
            body.date_expiration !== undefined ? body.date_expiration : body.dateExpiration,
          actif: body.actif,
        },
        correlationId,
      );

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TariffsController.updateEquipmentTariff');
    }
  }

  /**
   * DELETE /api/tariffs/equipment/:equipmentId/:tariffId
   * Désactivation d'un tarif d'équipement (soft delete : actif = false, réservé aux gestionnaires)
   */
  async deactivateEquipmentTariff(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireGestionnaire(req);

      const resolvedParams = await Promise.resolve(context.params);
      const tariffId = resolvedParams.tariffId || resolvedParams.id;

      if (!tariffId) {
        return NextResponse.json(
          { success: false, error: { message: 'Identifiant de tarif requis' } },
          { status: HttpStatus.BAD_REQUEST },
        );
      }

      const deactivated = await this.service.deactivateEquipmentTariff(tariffId, correlationId);

      const response = NextResponse.json({
        success: true,
        data: deactivated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'TariffsController.deactivateEquipmentTariff',
      );
    }
  }
}

export const tariffsController = new TariffsController();
