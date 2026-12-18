/**
 * =============================================================================
 * PubliLoc — Module Tarification (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier et validations de cohérence :
 * - Un tarif désactivé ou hors de sa période de validité (date_effet / date_expiration)
 *   ne doit JAMAIS être retourné comme applicable.
 * - Validation stricte de cohérence des montants :
 *     * HT >= 0, Caution >= 0, TTC >= 0
 *     * Taux de TVA compris entre 0% et 100%
 *     * Cohérence mathématique : prix_ttc = round(prix_ht * (1 + taux_tva / 100))
 * - Validation temporelle : date_expiration >= date_effet, date_fin >= date_debut
 * - Détection et blocage des conflits d'unicité (uq_room_tariffs_no_conflict, etc.)
 * =============================================================================
 */

import { ITariffsRepository, tariffsRepository } from './tariffs.repository';
import {
  TariffSeasonEntity,
  RoomTariffEntity,
  RoomTariffWithSeason,
  EquipmentTariffEntity,
  EquipmentTariffWithSeason,
  CreateTariffSeasonInput,
  UpdateTariffSeasonInput,
  CreateRoomTariffInput,
  UpdateRoomTariffInput,
  CreateEquipmentTariffInput,
  UpdateEquipmentTariffInput,
  UserProfileType,
  RoomTariffUnit,
  EquipmentTariffUnit,
} from './tariffs.types';
import { query } from '../../database/pool';
import { NotFoundError, ConflictError, ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';

export class TariffsService {
  constructor(private repo: ITariffsRepository = tariffsRepository) {}

  /**
   * Valide la cohérence comptable entre le prix HT, le taux de TVA et le prix TTC.
   * Retourne le prix TTC calculé ou vérifié.
   */
  private validateAndComputeTtc(
    prixHtCentimes: number,
    tauxTva: number,
    prixTtcCentimes?: number,
  ): number {
    if (prixHtCentimes < 0) {
      throw new ValidationError('Le prix HT en centimes ne peut pas être négatif.');
    }
    if (tauxTva < 0 || tauxTva > 100) {
      throw new ValidationError(`Le taux de TVA (${tauxTva}%) doit être compris entre 0% et 100%.`);
    }

    const computedTtc = Math.round(prixHtCentimes * (1 + tauxTva / 100));

    if (prixTtcCentimes !== undefined && prixTtcCentimes !== null) {
      if (prixTtcCentimes < 0) {
        throw new ValidationError('Le prix TTC en centimes ne peut pas être négatif.');
      }
      // Tolérance d'un centime pour les arrondis comptables usuels
      if (Math.abs(prixTtcCentimes - computedTtc) > 1) {
        throw new ValidationError(
          `Incohérence tarifaire : pour un montant HT de ${prixHtCentimes} centimes et une TVA de ${tauxTva}%, le prix TTC attendu est de ${computedTtc} centimes (fourni: ${prixTtcCentimes}).`,
        );
      }
      return prixTtcCentimes;
    }

    return computedTtc;
  }

  // ===========================================================================
  // 1. SAISONS TARIFAIRES
  // ===========================================================================

  async listSeasons(params?: {
    actifOnly?: boolean;
    search?: string;
    correlationId?: string;
  }): Promise<TariffSeasonEntity[]> {
    logger.info('Consultation de la liste des saisons tarifaires', {
      context: 'TariffsService.listSeasons',
      correlationId: params?.correlationId,
      meta: { actifOnly: params?.actifOnly, search: params?.search },
    });

    return this.repo.findAllSeasons({
      actifOnly: params?.actifOnly !== false,
      search: params?.search,
    });
  }

  async getSeasonById(id: string, correlationId?: string): Promise<TariffSeasonEntity> {
    const season = await this.repo.findSeasonById(id);
    if (!season) {
      logger.warn('Saison tarifaire introuvable', {
        context: 'TariffsService.getSeasonById',
        correlationId,
        meta: { seasonId: id },
      });
      throw new NotFoundError(`La saison tarifaire [${id}] n'existe pas.`);
    }
    return season;
  }

  async createSeason(
    data: CreateTariffSeasonInput,
    correlationId?: string,
  ): Promise<TariffSeasonEntity> {
    if (data.date_fin < data.date_debut) {
      throw new ValidationError(
        `La date de fin (${data.date_fin}) doit être postérieure ou égale à la date de début (${data.date_debut}).`,
      );
    }

    const existing = await this.repo.findSeasonByCode(data.code);
    if (existing) {
      logger.warn('Conflit lors de la création de la saison : code existant', {
        context: 'TariffsService.createSeason',
        correlationId,
        meta: { code: data.code },
      });
      throw new ConflictError(
        `Une saison tarifaire avec le code [${data.code.trim().toUpperCase()}] existe déjà.`,
      );
    }

    const created = await this.repo.createSeason(data);

    logger.info('Saison tarifaire créée avec succès', {
      context: 'TariffsService.createSeason',
      correlationId,
      meta: { seasonId: created.id, code: created.code },
    });

    return created;
  }

  async updateSeason(
    id: string,
    data: UpdateTariffSeasonInput,
    correlationId?: string,
  ): Promise<TariffSeasonEntity> {
    const current = await this.getSeasonById(id, correlationId);

    const targetDebut = data.date_debut || current.date_debut;
    const targetFin = data.date_fin || current.date_fin;

    if (targetFin < targetDebut) {
      throw new ValidationError(
        `La date de fin (${targetFin}) doit être postérieure ou égale à la date de début (${targetDebut}).`,
      );
    }

    if (data.code && data.code.trim().toUpperCase() !== current.code) {
      const existing = await this.repo.findSeasonByCode(data.code);
      if (existing && existing.id !== id) {
        throw new ConflictError(
          `Une autre saison tarifaire avec le code [${data.code.trim().toUpperCase()}] existe déjà.`,
        );
      }
    }

    const updated = await this.repo.updateSeason(id, data);
    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour la saison tarifaire [${id}].`);
    }

    logger.info('Saison tarifaire mise à jour', {
      context: 'TariffsService.updateSeason',
      correlationId,
      meta: { seasonId: id },
    });

    return updated;
  }

  async deactivateSeason(id: string, correlationId?: string): Promise<TariffSeasonEntity> {
    await this.getSeasonById(id, correlationId);

    const deactivated = await this.repo.deactivateSeason(id);
    if (!deactivated) {
      throw new NotFoundError(`Impossible de désactiver la saison tarifaire [${id}].`);
    }

    logger.info('Saison tarifaire désactivée', {
      context: 'TariffsService.deactivateSeason',
      correlationId,
      meta: { seasonId: id },
    });

    return deactivated;
  }

  // ===========================================================================
  // 2. TARIFS SALLES (room_tariffs)
  // ===========================================================================

  /**
   * Vérifie l'existence de la salle référencée
   */
  private async ensureRoomExists(roomId: string): Promise<void> {
    const res = await query<{ id: string }>('SELECT id FROM rooms WHERE id = $1;', [roomId]);
    if (!res.rows[0]) {
      throw new NotFoundError(`La salle communale [${roomId}] n'existe pas.`);
    }
  }

  /**
   * Consultation de la grille tarifaire active d'une salle,
   * avec filtrage par profil usager et résolution à une date donnée.
   */
  async getRoomTariffs(
    roomId: string,
    options?: {
      userProfileType?: UserProfileType;
      date?: string;
      uniteTarification?: RoomTariffUnit;
      actifOnly?: boolean;
      correlationId?: string;
    },
  ): Promise<RoomTariffWithSeason[]> {
    await this.ensureRoomExists(roomId);

    // Si une date spécifique ou des filtres de résolution sont demandés
    if (options?.date || options?.userProfileType || options?.uniteTarification) {
      logger.info('Résolution des tarifs applicables pour la salle', {
        context: 'TariffsService.getRoomTariffs.resolve',
        correlationId: options?.correlationId,
        meta: {
          roomId,
          userProfileType: options?.userProfileType,
          date: options?.date,
          uniteTarification: options?.uniteTarification,
        },
      });

      return this.repo.resolveApplicableRoomTariffsGrid(
        roomId,
        options.userProfileType,
        options.date,
        options.uniteTarification,
      );
    }

    // Sinon, retourne la liste des tarifs configurés pour cette salle
    return this.repo.findAllRoomTariffs(roomId, {
      actifOnly: options?.actifOnly !== false,
      userProfileType: options?.userProfileType,
    });
  }

  /**
   * Résolution par lot des tarifs applicables pour plusieurs salles et profils.
   * Ne lève pas d'erreur si une salle n'a pas de tarif configuré (ignore et continue).
   */
  async getRoomTariffsBatch(
    roomIds: string[],
    options?: {
      userProfileTypes?: UserProfileType[];
      date?: string;
      uniteTarification?: RoomTariffUnit;
      correlationId?: string;
    },
  ): Promise<RoomTariffWithSeason[]> {
    logger.info('Résolution par lot des tarifs salles', {
      context: 'TariffsService.getRoomTariffsBatch',
      correlationId: options?.correlationId,
      meta: {
        roomCount: roomIds.length,
        userProfileTypes: options?.userProfileTypes,
        date: options?.date,
        uniteTarification: options?.uniteTarification,
      },
    });

    return this.repo.resolveApplicableRoomTariffsBatch(
      roomIds,
      options?.userProfileTypes,
      options?.date,
      options?.uniteTarification,
    );
  }

  async getRoomTariffById(id: string, correlationId?: string): Promise<RoomTariffWithSeason> {
    const tariff = await this.repo.findRoomTariffById(id);
    if (!tariff) {
      logger.warn('Tarif salle introuvable', {
        context: 'TariffsService.getRoomTariffById',
        correlationId,
        meta: { tariffId: id },
      });
      throw new NotFoundError(`Le tarif de salle [${id}] n'existe pas.`);
    }
    return tariff;
  }

  /**
   * Résout le tarif unique applicable pour une combinaison exacte (salle, profil, date, unité).
   * Retourne null si aucun tarif valide n'existe pour cette date.
   */
  async resolveRoomTariff(
    roomId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: RoomTariffUnit,
    correlationId?: string,
  ): Promise<RoomTariffWithSeason | null> {
    await this.ensureRoomExists(roomId);

    const tariff = await this.repo.resolveApplicableRoomTariff(
      roomId,
      userProfileType,
      dateStr,
      uniteTarification,
    );

    if (!tariff) {
      logger.warn('Aucun tarif applicable trouvé pour la salle à cette date', {
        context: 'TariffsService.resolveRoomTariff',
        correlationId,
        meta: { roomId, userProfileType, dateStr, uniteTarification },
      });
      return null;
    }

    return tariff;
  }

  async createRoomTariff(
    data: CreateRoomTariffInput,
    correlationId?: string,
  ): Promise<RoomTariffEntity> {
    await this.ensureRoomExists(data.room_id);

    // Vérifier la saison si spécifiée
    if (data.season_id) {
      await this.getSeasonById(data.season_id, correlationId);
    }

    // Cohérence des dates
    if (data.date_effet && data.date_expiration && data.date_expiration < data.date_effet) {
      throw new ValidationError(
        `La date d'expiration (${data.date_expiration}) doit être postérieure ou égale à la date d'effet (${data.date_effet}).`,
      );
    }

    // Cohérence des montants
    const tauxTva = data.taux_tva !== undefined ? data.taux_tva : 20.0;
    const finalPrixTtc = this.validateAndComputeTtc(
      data.prix_ht_centimes,
      tauxTva,
      data.prix_ttc_centimes,
    );

    if (data.caution_centimes !== undefined && data.caution_centimes < 0) {
      throw new ValidationError('Le montant de caution ne peut pas être négatif.');
    }

    // Vérifier les conflits d'unicité si actif
    if (data.actif !== false) {
      const conflict = await this.repo.findConflictingRoomTariff(
        data.room_id,
        data.user_profile_type,
        data.unite_tarification,
        data.season_id || null,
      );
      if (conflict) {
        throw new ConflictError(
          `Un tarif actif existe déjà pour cette salle, ce profil usager [${data.user_profile_type}], cette unité [${data.unite_tarification}] et cette saison.`,
        );
      }
    }

    const created = await this.repo.createRoomTariff({
      ...data,
      taux_tva: tauxTva,
      prix_ttc_centimes: finalPrixTtc,
    });

    logger.info('Tarif de salle créé avec succès', {
      context: 'TariffsService.createRoomTariff',
      correlationId,
      meta: {
        tariffId: created.id,
        roomId: created.room_id,
        profil: created.user_profile_type,
        unite: created.unite_tarification,
      },
    });

    return created;
  }

  async updateRoomTariff(
    id: string,
    data: UpdateRoomTariffInput,
    correlationId?: string,
  ): Promise<RoomTariffEntity> {
    const current = await this.getRoomTariffById(id, correlationId);

    // Vérifier la saison si modifiée
    if (data.season_id) {
      await this.getSeasonById(data.season_id, correlationId);
    }

    // Cohérence des dates
    const targetEffet = data.date_effet || current.date_effet;
    const targetExpiration =
      data.date_expiration !== undefined ? data.date_expiration : current.date_expiration;
    if (targetEffet && targetExpiration && targetExpiration < targetEffet) {
      throw new ValidationError(
        `La date d'expiration (${targetExpiration}) doit être postérieure ou égale à la date d'effet (${targetEffet}).`,
      );
    }

    // Cohérence des montants
    const targetHt =
      data.prix_ht_centimes !== undefined ? data.prix_ht_centimes : current.prix_ht_centimes;
    const targetTva = data.taux_tva !== undefined ? data.taux_tva : current.taux_tva;
    const finalPrixTtc = this.validateAndComputeTtc(targetHt, targetTva, data.prix_ttc_centimes);

    if (data.caution_centimes !== undefined && data.caution_centimes < 0) {
      throw new ValidationError('Le montant de caution ne peut pas être négatif.');
    }

    // Vérifier conflit si on active ou change les attributs d'unicité
    const willBeActif = data.actif !== undefined ? data.actif : current.actif;
    if (willBeActif) {
      const targetProfil = data.user_profile_type || current.user_profile_type;
      const targetUnite = data.unite_tarification || current.unite_tarification;
      const targetSeason = data.season_id !== undefined ? data.season_id : current.season_id;

      const conflict = await this.repo.findConflictingRoomTariff(
        current.room_id,
        targetProfil,
        targetUnite,
        targetSeason,
        id,
      );
      if (conflict) {
        throw new ConflictError(
          `Un autre tarif actif existe déjà pour cette salle, ce profil usager [${targetProfil}], cette unité [${targetUnite}] et cette saison.`,
        );
      }
    }

    const updated = await this.repo.updateRoomTariff(id, {
      ...data,
      prix_ttc_centimes: finalPrixTtc,
    });

    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour le tarif de salle [${id}].`);
    }

    logger.info('Tarif de salle mis à jour', {
      context: 'TariffsService.updateRoomTariff',
      correlationId,
      meta: { tariffId: id },
    });

    return updated;
  }

  async deactivateRoomTariff(id: string, correlationId?: string): Promise<RoomTariffEntity> {
    await this.getRoomTariffById(id, correlationId);

    const deactivated = await this.repo.deactivateRoomTariff(id);
    if (!deactivated) {
      throw new NotFoundError(`Impossible de désactiver le tarif de salle [${id}].`);
    }

    logger.info('Tarif de salle désactivé', {
      context: 'TariffsService.deactivateRoomTariff',
      correlationId,
      meta: { tariffId: id },
    });

    return deactivated;
  }

  // ===========================================================================
  // 3. TARIFS ÉQUIPEMENTS (equipment_tariffs)
  // ===========================================================================

  /**
   * Vérifie l'existence de l'équipement référencé
   */
  private async ensureEquipmentExists(equipmentId: string): Promise<void> {
    const res = await query<{ id: string }>('SELECT id FROM equipment WHERE id = $1;', [
      equipmentId,
    ]);
    if (!res.rows[0]) {
      throw new NotFoundError(`Le matériel communal [${equipmentId}] n'existe pas.`);
    }
  }

  /**
   * Consultation de la grille tarifaire active d'un équipement,
   * avec filtrage par profil usager et résolution à une date donnée.
   */
  async getEquipmentTariffs(
    equipmentId: string,
    options?: {
      userProfileType?: UserProfileType;
      date?: string;
      uniteTarification?: EquipmentTariffUnit;
      actifOnly?: boolean;
      correlationId?: string;
    },
  ): Promise<EquipmentTariffWithSeason[]> {
    await this.ensureEquipmentExists(equipmentId);

    // Si une date spécifique ou des filtres de résolution sont demandés
    if (options?.date || options?.userProfileType || options?.uniteTarification) {
      logger.info('Résolution des tarifs applicables pour le matériel', {
        context: 'TariffsService.getEquipmentTariffs.resolve',
        correlationId: options?.correlationId,
        meta: {
          equipmentId,
          userProfileType: options?.userProfileType,
          date: options?.date,
          uniteTarification: options?.uniteTarification,
        },
      });

      return this.repo.resolveApplicableEquipmentTariffsGrid(
        equipmentId,
        options.userProfileType,
        options.date,
        options.uniteTarification,
      );
    }

    // Sinon, retourne la liste des tarifs configurés pour ce matériel
    return this.repo.findAllEquipmentTariffs(equipmentId, {
      actifOnly: options?.actifOnly !== false,
      userProfileType: options?.userProfileType,
    });
  }

  async getEquipmentTariffById(
    id: string,
    correlationId?: string,
  ): Promise<EquipmentTariffWithSeason> {
    const tariff = await this.repo.findEquipmentTariffById(id);
    if (!tariff) {
      logger.warn('Tarif équipement introuvable', {
        context: 'TariffsService.getEquipmentTariffById',
        correlationId,
        meta: { tariffId: id },
      });
      throw new NotFoundError(`Le tarif de matériel [${id}] n'existe pas.`);
    }
    return tariff;
  }

  /**
   * Résout le tarif unique applicable pour une combinaison exacte (équipement, profil, date, unité).
   * Retourne null si aucun tarif valide n'existe pour cette date.
   */
  async resolveEquipmentTariff(
    equipmentId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: EquipmentTariffUnit,
    correlationId?: string,
  ): Promise<EquipmentTariffWithSeason | null> {
    await this.ensureEquipmentExists(equipmentId);

    const tariff = await this.repo.resolveApplicableEquipmentTariff(
      equipmentId,
      userProfileType,
      dateStr,
      uniteTarification,
    );

    if (!tariff) {
      logger.warn('Aucun tarif applicable trouvé pour le matériel à cette date', {
        context: 'TariffsService.resolveEquipmentTariff',
        correlationId,
        meta: { equipmentId, userProfileType, dateStr, uniteTarification },
      });
      return null;
    }

    return tariff;
  }

  async createEquipmentTariff(
    data: CreateEquipmentTariffInput,
    correlationId?: string,
  ): Promise<EquipmentTariffEntity> {
    await this.ensureEquipmentExists(data.equipment_id);

    // Vérifier la saison si spécifiée
    if (data.season_id) {
      await this.getSeasonById(data.season_id, correlationId);
    }

    // Cohérence des dates
    if (data.date_effet && data.date_expiration && data.date_expiration < data.date_effet) {
      throw new ValidationError(
        `La date d'expiration (${data.date_expiration}) doit être postérieure ou égale à la date d'effet (${data.date_effet}).`,
      );
    }

    // Cohérence des montants
    const tauxTva = data.taux_tva !== undefined ? data.taux_tva : 20.0;
    const finalPrixTtc = this.validateAndComputeTtc(
      data.prix_ht_centimes,
      tauxTva,
      data.prix_ttc_centimes,
    );

    if (data.caution_unitaire_centimes !== undefined && data.caution_unitaire_centimes < 0) {
      throw new ValidationError('Le montant de caution unitaire ne peut pas être négatif.');
    }

    // Vérifier les conflits d'unicité si actif
    if (data.actif !== false) {
      const conflict = await this.repo.findConflictingEquipmentTariff(
        data.equipment_id,
        data.user_profile_type,
        data.unite_tarification,
        data.season_id || null,
      );
      if (conflict) {
        throw new ConflictError(
          `Un tarif actif existe déjà pour ce matériel, ce profil usager [${data.user_profile_type}], cette unité [${data.unite_tarification}] et cette saison.`,
        );
      }
    }

    const created = await this.repo.createEquipmentTariff({
      ...data,
      taux_tva: tauxTva,
      prix_ttc_centimes: finalPrixTtc,
    });

    logger.info('Tarif de matériel créé avec succès', {
      context: 'TariffsService.createEquipmentTariff',
      correlationId,
      meta: {
        tariffId: created.id,
        equipmentId: created.equipment_id,
        profil: created.user_profile_type,
        unite: created.unite_tarification,
      },
    });

    return created;
  }

  async updateEquipmentTariff(
    id: string,
    data: UpdateEquipmentTariffInput,
    correlationId?: string,
  ): Promise<EquipmentTariffEntity> {
    const current = await this.getEquipmentTariffById(id, correlationId);

    // Vérifier la saison si modifiée
    if (data.season_id) {
      await this.getSeasonById(data.season_id, correlationId);
    }

    // Cohérence des dates
    const targetEffet = data.date_effet || current.date_effet;
    const targetExpiration =
      data.date_expiration !== undefined ? data.date_expiration : current.date_expiration;
    if (targetEffet && targetExpiration && targetExpiration < targetEffet) {
      throw new ValidationError(
        `La date d'expiration (${targetExpiration}) doit être postérieure ou égale à la date d'effet (${targetEffet}).`,
      );
    }

    // Cohérence des montants
    const targetHt =
      data.prix_ht_centimes !== undefined ? data.prix_ht_centimes : current.prix_ht_centimes;
    const targetTva = data.taux_tva !== undefined ? data.taux_tva : current.taux_tva;
    const finalPrixTtc = this.validateAndComputeTtc(targetHt, targetTva, data.prix_ttc_centimes);

    if (data.caution_unitaire_centimes !== undefined && data.caution_unitaire_centimes < 0) {
      throw new ValidationError('Le montant de caution unitaire ne peut pas être négatif.');
    }

    // Vérifier conflit si on active ou change les attributs d'unicité
    const willBeActif = data.actif !== undefined ? data.actif : current.actif;
    if (willBeActif) {
      const targetProfil = data.user_profile_type || current.user_profile_type;
      const targetUnite = data.unite_tarification || current.unite_tarification;
      const targetSeason = data.season_id !== undefined ? data.season_id : current.season_id;

      const conflict = await this.repo.findConflictingEquipmentTariff(
        current.equipment_id,
        targetProfil,
        targetUnite,
        targetSeason,
        id,
      );
      if (conflict) {
        throw new ConflictError(
          `Un autre tarif actif existe déjà pour ce matériel, ce profil usager [${targetProfil}], cette unité [${targetUnite}] et cette saison.`,
        );
      }
    }

    const updated = await this.repo.updateEquipmentTariff(id, {
      ...data,
      prix_ttc_centimes: finalPrixTtc,
    });

    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour le tarif de matériel [${id}].`);
    }

    logger.info('Tarif de matériel mis à jour', {
      context: 'TariffsService.updateEquipmentTariff',
      correlationId,
      meta: { tariffId: id },
    });

    return updated;
  }

  async deactivateEquipmentTariff(
    id: string,
    correlationId?: string,
  ): Promise<EquipmentTariffEntity> {
    await this.getEquipmentTariffById(id, correlationId);

    const deactivated = await this.repo.deactivateEquipmentTariff(id);
    if (!deactivated) {
      throw new NotFoundError(`Impossible de désactiver le tarif de matériel [${id}].`);
    }

    logger.info('Tarif de matériel désactivé', {
      context: 'TariffsService.deactivateEquipmentTariff',
      correlationId,
      meta: { tariffId: id },
    });

    return deactivated;
  }
}

export const tariffsService = new TariffsService();
