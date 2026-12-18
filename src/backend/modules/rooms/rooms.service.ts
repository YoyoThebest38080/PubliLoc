/**
 * =============================================================================
 * PubliLoc — Module Salles (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier & validations de cohérence :
 * - Les salles inactives ne doivent jamais apparaître dans les résultats publics
 * - Contrôle d'unicité sur le code de la salle
 * - Validations strictes de surface (> 0) et de capacité (>= 0, au moins une > 0)
 * - Traçabilité structurée via logger
 * =============================================================================
 */

import { IRoomsRepository, roomsRepository } from './rooms.repository';
import {
  RoomEntity,
  RoomPhotoEntity,
  RoomWithPhotos,
  CreateRoomInput,
  UpdateRoomInput,
  AddPhotoInput,
  UpdatePhotoInput,
  PhotoOrderInput,
  RoomOccupationStats,
  RoomsOccupationResponse,
  TopReservedRoomItem,
  TopReservedRoomsResponse,
} from './rooms.types';
import { NotFoundError, ConflictError, ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export class RoomsService {
  constructor(private repo: IRoomsRepository = roomsRepository) {}

  /**
   * Consultation publique des salles : ne retourne strictement que les salles actives.
   * Filtre optionnel sur la capacité minimale et recherche textuelle.
   */
  async listPublicRooms(params?: {
    capaciteMin?: number;
    search?: string;
    correlationId?: string;
  }): Promise<RoomWithPhotos[]> {
    logger.info('Consultation publique de la liste des salles', {
      context: 'RoomsService.listPublicRooms',
      correlationId: params?.correlationId,
      meta: {
        capaciteMin: params?.capaciteMin,
        search: params?.search,
      },
    });

    return this.repo.findAll({
      actifOnly: true,
      capaciteMin: params?.capaciteMin,
      search: params?.search,
    });
  }

  /**
   * Consultation interne pour les gestionnaires et administrateurs.
   * Permet de lister toutes les salles, ou de filtrer par statut actif/inactif.
   */
  async listRoomsForManager(params?: {
    actifOnly?: boolean;
    actif?: boolean;
    capaciteMin?: number;
    search?: string;
    correlationId?: string;
  }): Promise<RoomWithPhotos[]> {
    logger.info('Consultation gestionnaire de la liste des salles', {
      context: 'RoomsService.listRoomsForManager',
      correlationId: params?.correlationId,
      meta: {
        actifOnly: params?.actifOnly,
        actif: params?.actif,
        capaciteMin: params?.capaciteMin,
        search: params?.search,
      },
    });

    return this.repo.findAll({
      actifOnly: params?.actifOnly,
      actif: params?.actif,
      capaciteMin: params?.capaciteMin,
      search: params?.search,
    });
  }

  /**
   * Récupération publique d'une salle par son ID :
   * Si la salle est inactive, renvoie impérativement une erreur 404 (NotFoundError).
   */
  async getPublicRoomById(id: string, correlationId?: string): Promise<RoomWithPhotos> {
    const room = await this.repo.findById(id);

    if (!room || !room.actif) {
      logger.warn('Tentative d’accès public à une salle inexistante ou inactive', {
        context: 'RoomsService.getPublicRoomById',
        correlationId,
        meta: { roomId: id, found: !!room, actif: room?.actif },
      });
      throw new NotFoundError('Salle municipale introuvable ou inactive');
    }

    return room;
  }

  /**
   * Récupération d'une salle pour un gestionnaire (inclut les salles inactives).
   */
  async getRoomById(id: string, correlationId?: string): Promise<RoomWithPhotos> {
    const room = await this.repo.findById(id);

    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    return room;
  }

  /**
   * Création d'une nouvelle salle municipale.
   * Réservé aux gestionnaires et administrateurs.
   */
  async createRoom(
    data: CreateRoomInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomEntity> {
    // 1. Validations de cohérence métier
    this.validateRoomConsistency(data);

    // 2. Contrôle de l'unicité du code
    const existing = await this.repo.findByCode(data.code);
    if (existing) {
      logger.warn('Conflit lors de la création de salle : code déjà existant', {
        context: 'RoomsService.createRoom',
        correlationId: context.correlationId,
        meta: { code: data.code },
      });
      throw new ConflictError(`Une salle municipale avec le code "${data.code}" existe déjà.`);
    }

    // 3. Persistance
    const newRoom = await this.repo.create(data);

    logger.info('Salle municipale créée avec succès', {
      context: 'RoomsService.createRoom',
      correlationId: context.correlationId,
      meta: {
        roomId: newRoom.id,
        code: newRoom.code,
        createdBy: context.user.sub,
      },
    });

    return newRoom;
  }

  /**
   * Mise à jour des informations d'une salle municipale.
   */
  async updateRoom(
    id: string,
    data: UpdateRoomInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomEntity> {
    // 1. Vérification de l'existence de la salle
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    // 2. Si le code change, vérification de l'unicité
    if (data.code && data.code.trim().toUpperCase() !== existing.code.toUpperCase()) {
      const duplicate = await this.repo.findByCode(data.code);
      if (duplicate && duplicate.id !== id) {
        throw new ConflictError(`Une salle municipale avec le code "${data.code}" existe déjà.`);
      }
    }

    // 3. Validation de cohérence si surface ou capacité sont modifiées
    if (data.surface_m2 !== undefined && data.surface_m2 <= 0) {
      throw new ValidationError('La surface en m2 doit être strictement supérieure à 0');
    }
    if (data.capacite_assise !== undefined && data.capacite_assise < 0) {
      throw new ValidationError('La capacité assise ne peut pas être négative');
    }
    if (data.capacite_debout !== undefined && data.capacite_debout < 0) {
      throw new ValidationError('La capacité debout ne peut pas être négative');
    }

    // 4. Exécution de la mise à jour
    const updated = await this.repo.update(id, data);
    if (!updated) {
      throw new NotFoundError('Impossible de mettre à jour la salle spécifiée');
    }

    logger.info('Salle municipale mise à jour avec succès', {
      context: 'RoomsService.updateRoom',
      correlationId: context.correlationId,
      meta: {
        roomId: id,
        updatedBy: context.user.sub,
      },
    });

    return updated;
  }

  /**
   * Désactivation d'une salle municipale (Soft Delete : actif = false).
   * La salle n'est pas supprimée physiquement pour préserver l'historique et l'intégrité référentielle.
   */
  async deactivateRoom(
    id: string,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomEntity> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const deactivated = await this.repo.deactivate(id);
    if (!deactivated) {
      throw new NotFoundError('Impossible de désactiver la salle');
    }

    logger.info('Salle municipale désactivée avec succès', {
      context: 'RoomsService.deactivateRoom',
      correlationId: context.correlationId,
      meta: {
        roomId: id,
        code: deactivated.code,
        deactivatedBy: context.user.sub,
      },
    });

    return deactivated;
  }

  /**
   * Gestion des photos : liste des photos d'une salle
   */
  async getPhotos(
    roomId: string,
    options?: { isManager?: boolean; correlationId?: string },
  ): Promise<RoomPhotoEntity[]> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    if (!options?.isManager && !room.actif) {
      throw new NotFoundError('Salle municipale introuvable ou inactive');
    }

    return this.repo.getPhotosByRoomId(roomId);
  }

  /**
   * Ajout d'une photo à une salle municipale
   */
  async addPhoto(
    roomId: string,
    data: AddPhotoInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomPhotoEntity> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const photo = await this.repo.addPhoto(roomId, {
      ...data,
      uploader_user_id: context.user.sub,
    });

    logger.info('Photo ajoutée à la salle avec succès', {
      context: 'RoomsService.addPhoto',
      correlationId: context.correlationId,
      meta: {
        roomId,
        photoId: photo.id,
        isPrincipale: photo.is_principale,
        addedBy: context.user.sub,
      },
    });

    return photo;
  }

  /**
   * Suppression d'une photo d'une salle
   */
  async deletePhoto(
    roomId: string,
    photoId: string,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<void> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const photo = await this.repo.getPhotoById(roomId, photoId);
    if (!photo) {
      throw new NotFoundError('Photo introuvable pour cette salle');
    }

    const deleted = await this.repo.deletePhoto(roomId, photoId);
    if (!deleted) {
      throw new NotFoundError('Impossible de supprimer la photo');
    }

    logger.info('Photo de salle supprimée', {
      context: 'RoomsService.deletePhoto',
      correlationId: context.correlationId,
      meta: {
        roomId,
        photoId,
        deletedBy: context.user.sub,
      },
    });
  }

  /**
   * Définition atomique d'une photo comme principale
   */
  async setPrimaryPhoto(
    roomId: string,
    photoId: string,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomPhotoEntity> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const updated = await this.repo.setPrimaryPhoto(roomId, photoId);
    if (!updated) {
      throw new NotFoundError('Photo introuvable pour cette salle');
    }

    logger.info('Photo principale définie pour la salle', {
      context: 'RoomsService.setPrimaryPhoto',
      correlationId: context.correlationId,
      meta: {
        roomId,
        photoId,
        updatedBy: context.user.sub,
      },
    });

    return updated;
  }

  /**
   * Mise à jour des métadonnées d'une photo (ordre, légende)
   */
  async updatePhoto(
    roomId: string,
    photoId: string,
    data: UpdatePhotoInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<RoomPhotoEntity> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const updated = await this.repo.updatePhoto(roomId, photoId, data);
    if (!updated) {
      throw new NotFoundError('Photo introuvable pour cette salle');
    }

    return updated;
  }

  /**
   * Réordonnancement en bloc des photos d'une salle
   */
  async reorderPhotos(
    roomId: string,
    orders: PhotoOrderInput[],
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<void> {
    const room = await this.repo.findById(roomId);
    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    await this.repo.reorderPhotos(roomId, orders);

    logger.info('Photos de la salle réordonnées avec succès', {
      context: 'RoomsService.reorderPhotos',
      correlationId: context.correlationId,
      meta: {
        roomId,
        count: orders.length,
        updatedBy: context.user.sub,
      },
    });
  }

  /**
   * Validation de cohérence métier pour les salles
   */
  private validateRoomConsistency(data: CreateRoomInput): void {
    if (data.surface_m2 <= 0) {
      throw new ValidationError('La surface en m2 doit être strictement supérieure à 0.');
    }

    const assise = data.capacite_assise ?? 0;
    const debout = data.capacite_debout ?? 0;

    if (assise < 0 || debout < 0) {
      throw new ValidationError('Les capacités assise et debout doivent être positives ou nulles.');
    }

    if (assise === 0 && debout === 0) {
      throw new ValidationError(
        'Au moins une capacité (assise ou debout) doit être strictement supérieure à 0.',
      );
    }
  }

  /**
   * Consultation de la disponibilité d'une salle avec calcul des créneaux occupés et dates indisponibles
   */
  async getRoomAvailability(
    roomIdOrCode: string,
    params?: { dateDebut?: string; dateFin?: string; correlationId?: string },
  ): Promise<{
    roomId: string;
    roomNom: string;
    actif: boolean;
    occupiedSlots: {
      id: string;
      dateDebut: string;
      dateFin: string;
      statutCreneau: string;
    }[];
    unavailableDates: string[];
  }> {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        roomIdOrCode,
      );
    const room = isUuid
      ? await this.repo.findById(roomIdOrCode)
      : await this.repo.findByCode(roomIdOrCode);

    if (!room) {
      throw new NotFoundError('Salle municipale introuvable');
    }

    const occupiedSlots = await this.repo.getRoomOccupiedSlots(
      room.id,
      params?.dateDebut,
      params?.dateFin,
    );

    const unavailableSet = new Set<string>();

    for (const slot of occupiedSlots) {
      const start = new Date(slot.dateDebut);
      const end = new Date(slot.dateFin);

      // Traiter les dates en heure locale / UTC de façon consistante
      const curr = new Date(start);
      curr.setHours(0, 0, 0, 0);
      const endBoundary = new Date(end);
      endBoundary.setHours(0, 0, 0, 0);

      while (curr.getTime() <= endBoundary.getTime()) {
        const yyyy = curr.getFullYear();
        const mm = String(curr.getMonth() + 1).padStart(2, '0');
        const dd = String(curr.getDate()).padStart(2, '0');
        unavailableSet.add(`${yyyy}-${mm}-${dd}`);
        curr.setDate(curr.getDate() + 1);
      }
    }

    const unavailableDates = Array.from(unavailableSet).sort();

    logger.info('Disponibilités de la salle consultées', {
      context: 'RoomsService.getRoomAvailability',
      correlationId: params?.correlationId,
      meta: {
        roomId: room.id,
        occupiedSlotsCount: occupiedSlots.length,
        unavailableDatesCount: unavailableDates.length,
      },
    });

    return {
      roomId: room.id,
      roomNom: room.nom,
      actif: room.actif,
      occupiedSlots,
      unavailableDates,
    };
  }

  /**
   * Calcul du taux d'occupation des salles communales actives sur une période donnée.
   *
   * Règles métier & conformité :
   * - Restreint aux salles actives (actif = true).
   * - Période par défaut : le mois courant si non spécifiée (du 1er jour 00:00 au dernier jour 23:59:59.999).
   * - Heures disponibles : durée totale de la période en heures (24h/24h sur la période bornée).
   * - Heures occupées : calculées à partir des créneaux de réservation bloquants via getRoomOccupiedSlots.
   *   Exclut rigoureusement les créneaux annulés (statut_creneau = 'ANNULE') et les dossiers
   *   refusés ou annulés (r.statut IN ('REFUSEE', 'ANNULEE_USAGER', 'ANNULEE_ADMIN')).
   * - Prise en compte stricte des intersections : si un créneau déborde de la période demandée,
   *   seule la fraction d'heures comprise à l'intérieur de la période est décomptée.
   * - Taux d'occupation : (heuresOccupees / heuresDisponibles) * 100, plafonné à 100% et arrondi à 2 décimales.
   */
  async getRoomsOccupation(params?: {
    dateDebut?: string;
    dateFin?: string;
    correlationId?: string;
  }): Promise<RoomsOccupationResponse> {
    const now = new Date();

    // Calcul par défaut : mois calendaire courant
    let start: Date;
    if (params?.dateDebut) {
      start = new Date(params.dateDebut);
      if (isNaN(start.getTime())) {
        throw new ValidationError(
          'Format de dateDebut invalide. Utilisez le format ISO (ex: 2026-09-01)',
        );
      }
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    }

    let end: Date;
    if (params?.dateFin) {
      end = new Date(params.dateFin);
      if (isNaN(end.getTime())) {
        throw new ValidationError(
          'Format de dateFin invalide. Utilisez le format ISO (ex: 2026-09-30)',
        );
      }
    } else {
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    if (end.getTime() <= start.getTime()) {
      throw new ValidationError(
        'La date de fin doit être strictement postérieure à la date de début.',
      );
    }

    const startMs = start.getTime();
    const endMs = end.getTime();
    const totalHoursPeriod = Math.round(((endMs - startMs) / (1000 * 60 * 60)) * 100) / 100;

    // Récupération de toutes les salles actives
    const activeRooms = await this.repo.findAll({ actifOnly: true });

    const startIso = start.toISOString();
    const endIso = end.toISOString();

    const statsList: RoomOccupationStats[] = [];

    for (const room of activeRooms) {
      const occupiedSlots = await this.repo.getRoomOccupiedSlots(room.id, startIso, endIso);

      let totalOccupiedMs = 0;
      let validSlotsCount = 0;

      for (const slot of occupiedSlots) {
        const slotStart = new Date(slot.dateDebut).getTime();
        const slotEnd = new Date(slot.dateFin).getTime();

        // Intersection de l'intervalle avec la fenêtre de la période
        const clampedStart = Math.max(slotStart, startMs);
        const clampedEnd = Math.min(slotEnd, endMs);

        if (clampedEnd > clampedStart) {
          totalOccupiedMs += clampedEnd - clampedStart;
          validSlotsCount++;
        }
      }

      const heuresOccupees = Math.round((totalOccupiedMs / (1000 * 60 * 60)) * 100) / 100;
      const rawRate = totalHoursPeriod > 0 ? (heuresOccupees / totalHoursPeriod) * 100 : 0;
      const tauxOccupation = Math.min(100, Math.max(0, Math.round(rawRate * 100) / 100));

      statsList.push({
        roomId: room.id,
        roomNom: room.nom,
        roomCode: room.code,
        capaciteDebout: room.capacite_debout,
        capaciteAssise: room.capacite_assise,
        heuresDisponibles: totalHoursPeriod,
        heuresOccupees,
        tauxOccupation,
        creneauxOccupesCount: validSlotsCount,
      });
    }

    // Tri par taux d'occupation décroissant
    statsList.sort(
      (a, b) => b.tauxOccupation - a.tauxOccupation || a.roomNom.localeCompare(b.roomNom),
    );

    const totalRates = statsList.reduce((acc, s) => acc + s.tauxOccupation, 0);
    const tauxMoyen =
      statsList.length > 0 ? Math.round((totalRates / statsList.length) * 100) / 100 : 0;

    logger.info('Calcul du taux d’occupation des salles réalisé avec succès', {
      context: 'RoomsService.getRoomsOccupation',
      correlationId: params?.correlationId,
      meta: {
        dateDebut: startIso,
        dateFin: endIso,
        totalHeuresPeriode: totalHoursPeriod,
        sallesCount: statsList.length,
        tauxOccupationMoyen: tauxMoyen,
      },
    });

    return {
      dateDebut: startIso,
      dateFin: endIso,
      totalHeuresPeriode: totalHoursPeriod,
      sallesCount: statsList.length,
      tauxOccupationMoyen: tauxMoyen,
      salles: statsList,
    };
  }

  /**
   * Calcul du classement des salles les plus réservées sur une période donnée (Top des salles).
   *
   * Règles métier :
   * - Restreint aux salles actives (actif = true).
   * - Période par défaut : le mois courant si non spécifiée.
   * - Décompte des réservations effectives (exclut REFUSEE, ANNULEE_USAGER, ANNULEE_ADMIN et créneaux ANNULE).
   * - Tri décroissant par nombre de réservations.
   * - Gestion des égalités : départage déterministe par ordre alphabétique du nom de la salle.
   * - Gestion des salles sans réservation : incluses avec reservationsCount = 0.
   * - Période vide : toutes les salles ont reservationsCount = 0.
   * - Limite par défaut : 5 salles (Top 5).
   */
  async getTopReservedRooms(params?: {
    dateDebut?: string;
    dateFin?: string;
    limit?: number;
    correlationId?: string;
  }): Promise<TopReservedRoomsResponse> {
    const now = new Date();

    let start: Date;
    if (params?.dateDebut) {
      start = new Date(params.dateDebut);
      if (isNaN(start.getTime())) {
        throw new ValidationError(
          'Format de dateDebut invalide. Utilisez le format ISO (ex: 2026-09-01)',
        );
      }
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    }

    let end: Date;
    if (params?.dateFin) {
      end = new Date(params.dateFin);
      if (isNaN(end.getTime())) {
        throw new ValidationError(
          'Format de dateFin invalide. Utilisez le format ISO (ex: 2026-09-30)',
        );
      }
    } else {
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    if (end.getTime() <= start.getTime()) {
      throw new ValidationError(
        'La date de fin doit être strictement postérieure à la date de début.',
      );
    }

    const startIso = start.toISOString();
    const endIso = end.toISOString();

    const activeRooms = await this.repo.findAll({ actifOnly: true });
    const counts = await this.repo.getRoomsReservationCounts(startIso, endIso);
    const countMap = new Map(counts.map(c => [c.roomId, c]));

    const rankedRooms: TopReservedRoomItem[] = activeRooms.map(room => {
      const c = countMap.get(room.id);
      return {
        roomId: room.id,
        roomNom: room.nom,
        roomCode: room.code,
        capaciteDebout: room.capacite_debout,
        capaciteAssise: room.capacite_assise,
        surfaceM2: room.surface_m2,
        reservationsCount: c ? Number(c.reservationsCount) : 0,
        creneauxCount: c ? Number(c.creneauxCount) : 0,
      };
    });

    // Tri par nombre de réservations décroissant, puis nom alphabétique en cas d'égalité
    rankedRooms.sort(
      (a, b) => b.reservationsCount - a.reservationsCount || a.roomNom.localeCompare(b.roomNom),
    );

    const limit = Math.max(1, params?.limit ?? 5);
    const topSalles = rankedRooms.slice(0, limit);

    logger.info('Calcul du top des salles les plus réservées réalisé avec succès', {
      context: 'RoomsService.getTopReservedRooms',
      correlationId: params?.correlationId,
      meta: {
        dateDebut: startIso,
        dateFin: endIso,
        totalSallesActives: activeRooms.length,
        limit,
        topCount: topSalles.length,
      },
    });

    return {
      dateDebut: startIso,
      dateFin: endIso,
      totalSallesActives: activeRooms.length,
      limit,
      topSalles,
      allSalles: rankedRooms,
    };
  }
}

export const roomsService = new RoomsService();
