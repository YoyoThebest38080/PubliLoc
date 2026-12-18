/**
 * =============================================================================
 * PubliLoc — Module Tarification (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : tables tariff_seasons, room_tariffs, equipment_tariffs
 * =============================================================================
 */

import { query } from '../../database/pool';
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

export interface ITariffsRepository {
  // --- Saisons Tarifaires ---
  findAllSeasons(filters?: { actifOnly?: boolean; search?: string }): Promise<TariffSeasonEntity[]>;
  findSeasonById(id: string): Promise<TariffSeasonEntity | null>;
  findSeasonByCode(code: string): Promise<TariffSeasonEntity | null>;
  createSeason(data: CreateTariffSeasonInput): Promise<TariffSeasonEntity>;
  updateSeason(id: string, data: UpdateTariffSeasonInput): Promise<TariffSeasonEntity | null>;
  deactivateSeason(id: string): Promise<TariffSeasonEntity | null>;

  // --- Tarifs Salles ---
  findAllRoomTariffs(
    roomId: string,
    filters?: { actifOnly?: boolean; userProfileType?: UserProfileType },
  ): Promise<RoomTariffWithSeason[]>;
  findRoomTariffById(id: string): Promise<RoomTariffWithSeason | null>;
  findConflictingRoomTariff(
    roomId: string,
    userProfileType: UserProfileType,
    uniteTarification: RoomTariffUnit,
    seasonId: string | null,
    excludeId?: string,
  ): Promise<RoomTariffEntity | null>;
  createRoomTariff(data: CreateRoomTariffInput): Promise<RoomTariffEntity>;
  updateRoomTariff(id: string, data: UpdateRoomTariffInput): Promise<RoomTariffEntity | null>;
  deactivateRoomTariff(id: string): Promise<RoomTariffEntity | null>;
  resolveApplicableRoomTariff(
    roomId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason | null>;
  resolveApplicableRoomTariffsGrid(
    roomId: string,
    userProfileType?: UserProfileType,
    dateStr?: string,
    uniteTarification?: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason[]>;
  resolveApplicableRoomTariffsBatch(
    roomIds: string[],
    userProfileTypes?: UserProfileType[],
    dateStr?: string,
    uniteTarification?: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason[]>;

  // --- Tarifs Équipements ---
  findAllEquipmentTariffs(
    equipmentId: string,
    filters?: { actifOnly?: boolean; userProfileType?: UserProfileType },
  ): Promise<EquipmentTariffWithSeason[]>;
  findEquipmentTariffById(id: string): Promise<EquipmentTariffWithSeason | null>;
  findConflictingEquipmentTariff(
    equipmentId: string,
    userProfileType: UserProfileType,
    uniteTarification: EquipmentTariffUnit,
    seasonId: string | null,
    excludeId?: string,
  ): Promise<EquipmentTariffEntity | null>;
  createEquipmentTariff(data: CreateEquipmentTariffInput): Promise<EquipmentTariffEntity>;
  updateEquipmentTariff(
    id: string,
    data: UpdateEquipmentTariffInput,
  ): Promise<EquipmentTariffEntity | null>;
  deactivateEquipmentTariff(id: string): Promise<EquipmentTariffEntity | null>;
  resolveApplicableEquipmentTariff(
    equipmentId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: EquipmentTariffUnit,
  ): Promise<EquipmentTariffWithSeason | null>;
  resolveApplicableEquipmentTariffsGrid(
    equipmentId: string,
    userProfileType?: UserProfileType,
    dateStr?: string,
    uniteTarification?: EquipmentTariffUnit,
  ): Promise<EquipmentTariffWithSeason[]>;
}

export class TariffsRepository implements ITariffsRepository {
  // ===========================================================================
  // 1. GESTION DES SAISONS TARIFAIRES (tariff_seasons)
  // ===========================================================================

  async findAllSeasons(filters?: {
    actifOnly?: boolean;
    search?: string;
  }): Promise<TariffSeasonEntity[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (filters?.actifOnly !== false) {
      conditions.push(`actif = TRUE`);
    }

    if (filters?.search?.trim()) {
      values.push(`%${filters.search.trim()}%`);
      conditions.push(`(code ILIKE $${idx} OR libelle ILIKE $${idx})`);
      idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif
      FROM tariff_seasons
      ${whereClause}
      ORDER BY date_debut ASC, code ASC;
    `;

    const res = await query<TariffSeasonEntity>(sql, values);
    return res.rows;
  }

  async findSeasonById(id: string): Promise<TariffSeasonEntity | null> {
    const sql = `
      SELECT 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif
      FROM tariff_seasons
      WHERE id = $1;
    `;
    const res = await query<TariffSeasonEntity>(sql, [id]);
    return res.rows[0] || null;
  }

  async findSeasonByCode(code: string): Promise<TariffSeasonEntity | null> {
    const sql = `
      SELECT 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif
      FROM tariff_seasons
      WHERE UPPER(code) = UPPER($1);
    `;
    const res = await query<TariffSeasonEntity>(sql, [code.trim()]);
    return res.rows[0] || null;
  }

  async createSeason(data: CreateTariffSeasonInput): Promise<TariffSeasonEntity> {
    const sql = `
      INSERT INTO tariff_seasons (
        code,
        libelle,
        date_debut,
        date_fin,
        actif
      ) VALUES ($1, $2, $3::date, $4::date, $5)
      RETURNING 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif;
    `;
    const values = [
      data.code.trim().toUpperCase(),
      data.libelle.trim(),
      data.date_debut,
      data.date_fin,
      data.actif !== undefined ? data.actif : true,
    ];
    const res = await query<TariffSeasonEntity>(sql, values);
    return res.rows[0];
  }

  async updateSeason(
    id: string,
    data: UpdateTariffSeasonInput,
  ): Promise<TariffSeasonEntity | null> {
    const updates: string[] = [];
    const values: unknown[] = [id];
    let idx = 2;

    if (data.code !== undefined) {
      updates.push(`code = $${idx++}`);
      values.push(data.code.trim().toUpperCase());
    }
    if (data.libelle !== undefined) {
      updates.push(`libelle = $${idx++}`);
      values.push(data.libelle.trim());
    }
    if (data.date_debut !== undefined) {
      updates.push(`date_debut = $${idx++}::date`);
      values.push(data.date_debut);
    }
    if (data.date_fin !== undefined) {
      updates.push(`date_fin = $${idx++}::date`);
      values.push(data.date_fin);
    }
    if (data.actif !== undefined) {
      updates.push(`actif = $${idx++}`);
      values.push(data.actif);
    }

    if (updates.length === 0) {
      return this.findSeasonById(id);
    }

    const sql = `
      UPDATE tariff_seasons
      SET ${updates.join(', ')}
      WHERE id = $1
      RETURNING 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif;
    `;
    const res = await query<TariffSeasonEntity>(sql, values);
    return res.rows[0] || null;
  }

  async deactivateSeason(id: string): Promise<TariffSeasonEntity | null> {
    const sql = `
      UPDATE tariff_seasons
      SET actif = FALSE
      WHERE id = $1
      RETURNING 
        id,
        code,
        libelle,
        date_debut::text AS date_debut,
        date_fin::text AS date_fin,
        actif;
    `;
    const res = await query<TariffSeasonEntity>(sql, [id]);
    return res.rows[0] || null;
  }

  // ===========================================================================
  // 2. GESTION DES TARIFS SALLES (room_tariffs)
  // ===========================================================================

  async findAllRoomTariffs(
    roomId: string,
    filters?: { actifOnly?: boolean; userProfileType?: UserProfileType },
  ): Promise<RoomTariffWithSeason[]> {
    const conditions: string[] = ['rt.room_id = $1'];
    const values: unknown[] = [roomId];
    let idx = 2;

    if (filters?.actifOnly !== false) {
      conditions.push('rt.actif = TRUE');
    }

    if (filters?.userProfileType) {
      conditions.push(`rt.user_profile_type = $${idx++}`);
      values.push(filters.userProfileType);
    }

    const sql = `
      SELECT 
        rt.id,
        rt.room_id,
        rt.user_profile_type,
        rt.season_id,
        rt.unite_tarification,
        rt.prix_ht_centimes,
        rt.taux_tva::float AS taux_tva,
        rt.prix_ttc_centimes,
        rt.caution_centimes,
        rt.date_effet::text AS date_effet,
        rt.date_expiration::text AS date_expiration,
        rt.actif,
        rt.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        r.nom AS room_nom
      FROM room_tariffs rt
      INNER JOIN rooms r ON r.id = rt.room_id
      LEFT JOIN tariff_seasons ts ON ts.id = rt.season_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY 
        rt.user_profile_type ASC,
        rt.unite_tarification ASC,
        rt.date_effet DESC;
    `;

    const res = await query<RoomTariffWithSeason>(sql, values);
    return res.rows;
  }

  async findRoomTariffById(id: string): Promise<RoomTariffWithSeason | null> {
    const sql = `
      SELECT 
        rt.id,
        rt.room_id,
        rt.user_profile_type,
        rt.season_id,
        rt.unite_tarification,
        rt.prix_ht_centimes,
        rt.taux_tva::float AS taux_tva,
        rt.prix_ttc_centimes,
        rt.caution_centimes,
        rt.date_effet::text AS date_effet,
        rt.date_expiration::text AS date_expiration,
        rt.actif,
        rt.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        r.nom AS room_nom
      FROM room_tariffs rt
      INNER JOIN rooms r ON r.id = rt.room_id
      LEFT JOIN tariff_seasons ts ON ts.id = rt.season_id
      WHERE rt.id = $1;
    `;
    const res = await query<RoomTariffWithSeason>(sql, [id]);
    return res.rows[0] || null;
  }

  async findConflictingRoomTariff(
    roomId: string,
    userProfileType: UserProfileType,
    uniteTarification: RoomTariffUnit,
    seasonId: string | null,
    excludeId?: string,
  ): Promise<RoomTariffEntity | null> {
    const conditions = [
      'room_id = $1',
      'user_profile_type = $2',
      'unite_tarification = $3',
      'actif = TRUE',
    ];
    const values: unknown[] = [roomId, userProfileType, uniteTarification];
    let idx = 4;

    if (seasonId) {
      conditions.push(`season_id = $${idx++}`);
      values.push(seasonId);
    } else {
      conditions.push('season_id IS NULL');
    }

    if (excludeId) {
      conditions.push(`id <> $${idx++}`);
      values.push(excludeId);
    }

    const sql = `
      SELECT 
        id,
        room_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at
      FROM room_tariffs
      WHERE ${conditions.join(' AND ')};
    `;
    const res = await query<RoomTariffEntity>(sql, values);
    return res.rows[0] || null;
  }

  async createRoomTariff(data: CreateRoomTariffInput): Promise<RoomTariffEntity> {
    const sql = `
      INSERT INTO room_tariffs (
        room_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva,
        prix_ttc_centimes,
        caution_centimes,
        date_effet,
        date_expiration,
        actif
      ) VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        COALESCE($9::date, CURRENT_DATE),
        $10::date,
        $11
      )
      RETURNING 
        id,
        room_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;

    const values = [
      data.room_id,
      data.user_profile_type,
      data.season_id || null,
      data.unite_tarification,
      data.prix_ht_centimes,
      data.taux_tva !== undefined ? data.taux_tva : 20.0,
      data.prix_ttc_centimes,
      data.caution_centimes !== undefined ? data.caution_centimes : 0,
      data.date_effet || null,
      data.date_expiration || null,
      data.actif !== undefined ? data.actif : true,
    ];

    const res = await query<RoomTariffEntity>(sql, values);
    return res.rows[0];
  }

  async updateRoomTariff(
    id: string,
    data: UpdateRoomTariffInput,
  ): Promise<RoomTariffEntity | null> {
    const updates: string[] = [];
    const values: unknown[] = [id];
    let idx = 2;

    if (data.user_profile_type !== undefined) {
      updates.push(`user_profile_type = $${idx++}`);
      values.push(data.user_profile_type);
    }
    if (data.season_id !== undefined) {
      updates.push(`season_id = $${idx++}`);
      values.push(data.season_id);
    }
    if (data.unite_tarification !== undefined) {
      updates.push(`unite_tarification = $${idx++}`);
      values.push(data.unite_tarification);
    }
    if (data.prix_ht_centimes !== undefined) {
      updates.push(`prix_ht_centimes = $${idx++}`);
      values.push(data.prix_ht_centimes);
    }
    if (data.taux_tva !== undefined) {
      updates.push(`taux_tva = $${idx++}`);
      values.push(data.taux_tva);
    }
    if (data.prix_ttc_centimes !== undefined) {
      updates.push(`prix_ttc_centimes = $${idx++}`);
      values.push(data.prix_ttc_centimes);
    }
    if (data.caution_centimes !== undefined) {
      updates.push(`caution_centimes = $${idx++}`);
      values.push(data.caution_centimes);
    }
    if (data.date_effet !== undefined) {
      updates.push(`date_effet = $${idx++}::date`);
      values.push(data.date_effet);
    }
    if (data.date_expiration !== undefined) {
      updates.push(`date_expiration = $${idx++}::date`);
      values.push(data.date_expiration);
    }
    if (data.actif !== undefined) {
      updates.push(`actif = $${idx++}`);
      values.push(data.actif);
    }

    if (updates.length === 0) {
      return this.findRoomTariffById(id);
    }

    const sql = `
      UPDATE room_tariffs
      SET ${updates.join(', ')}
      WHERE id = $1
      RETURNING 
        id,
        room_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;
    const res = await query<RoomTariffEntity>(sql, values);
    return res.rows[0] || null;
  }

  async deactivateRoomTariff(id: string): Promise<RoomTariffEntity | null> {
    const sql = `
      UPDATE room_tariffs
      SET actif = FALSE
      WHERE id = $1
      RETURNING 
        id,
        room_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;
    const res = await query<RoomTariffEntity>(sql, [id]);
    return res.rows[0] || null;
  }

  async resolveApplicableRoomTariff(
    roomId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason | null> {
    const sql = `
      SELECT 
        rt.id,
        rt.room_id,
        rt.user_profile_type,
        rt.season_id,
        rt.unite_tarification,
        rt.prix_ht_centimes,
        rt.taux_tva::float AS taux_tva,
        rt.prix_ttc_centimes,
        rt.caution_centimes,
        rt.date_effet::text AS date_effet,
        rt.date_expiration::text AS date_expiration,
        rt.actif,
        rt.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        r.nom AS room_nom,
        TRUE AS is_applicable_now
      FROM room_tariffs rt
      INNER JOIN rooms r ON r.id = rt.room_id
      LEFT JOIN tariff_seasons ts ON ts.id = rt.season_id
      WHERE rt.room_id = $1
        AND rt.user_profile_type = $2
        AND rt.unite_tarification = $3
        AND rt.actif = TRUE
        AND rt.date_effet <= $4::date
        AND (rt.date_expiration IS NULL OR rt.date_expiration >= $4::date)
        AND (
          rt.season_id IS NULL
          OR (ts.actif = TRUE AND ts.date_debut <= $4::date AND ts.date_fin >= $4::date)
        )
      ORDER BY 
        (CASE WHEN rt.season_id IS NOT NULL THEN 1 ELSE 2 END) ASC,
        rt.date_effet DESC
      LIMIT 1;
    `;

    const res = await query<RoomTariffWithSeason>(sql, [
      roomId,
      userProfileType,
      uniteTarification,
      dateStr,
    ]);
    return res.rows[0] || null;
  }

  async resolveApplicableRoomTariffsGrid(
    roomId: string,
    userProfileType?: UserProfileType,
    dateStr?: string,
    uniteTarification?: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason[]> {
    const targetDate = dateStr || new Date().toISOString().split('T')[0];

    const conditions: string[] = [
      'rt.room_id = $1',
      'rt.actif = TRUE',
      'rt.date_effet <= $2::date',
      '(rt.date_expiration IS NULL OR rt.date_expiration >= $2::date)',
      `(rt.season_id IS NULL OR (ts.actif = TRUE AND ts.date_debut <= $2::date AND ts.date_fin >= $2::date))`,
    ];
    const values: unknown[] = [roomId, targetDate];
    let idx = 3;

    if (userProfileType) {
      conditions.push(`rt.user_profile_type = $${idx++}`);
      values.push(userProfileType);
    }

    if (uniteTarification) {
      conditions.push(`rt.unite_tarification = $${idx++}`);
      values.push(uniteTarification);
    }

    // Sélectionne pour chaque combinaison (user_profile_type, unite_tarification)
    // le tarif le plus prioritaire (saisonnier en premier si actif, sinon annuel)
    const sql = `
      SELECT DISTINCT ON (rt.user_profile_type, rt.unite_tarification)
        rt.id,
        rt.room_id,
        rt.user_profile_type,
        rt.season_id,
        rt.unite_tarification,
        rt.prix_ht_centimes,
        rt.taux_tva::float AS taux_tva,
        rt.prix_ttc_centimes,
        rt.caution_centimes,
        rt.date_effet::text AS date_effet,
        rt.date_expiration::text AS date_expiration,
        rt.actif,
        rt.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        r.nom AS room_nom,
        TRUE AS is_applicable_now
      FROM room_tariffs rt
      INNER JOIN rooms r ON r.id = rt.room_id
      LEFT JOIN tariff_seasons ts ON ts.id = rt.season_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY 
        rt.user_profile_type ASC,
        rt.unite_tarification ASC,
        (CASE WHEN rt.season_id IS NOT NULL THEN 1 ELSE 2 END) ASC,
        rt.date_effet DESC;
    `;

    const res = await query<RoomTariffWithSeason>(sql, values);
    return res.rows;
  }

  async resolveApplicableRoomTariffsBatch(
    roomIds: string[],
    userProfileTypes?: UserProfileType[],
    dateStr?: string,
    uniteTarification?: RoomTariffUnit,
  ): Promise<RoomTariffWithSeason[]> {
    if (!roomIds || roomIds.length === 0) {
      return [];
    }

    const targetDate = dateStr || new Date().toISOString().split('T')[0];

    const conditions: string[] = [
      'rt.room_id = ANY($1::uuid[])',
      'rt.actif = TRUE',
      'rt.date_effet <= $2::date',
      '(rt.date_expiration IS NULL OR rt.date_expiration >= $2::date)',
      `(rt.season_id IS NULL OR (ts.actif = TRUE AND ts.date_debut <= $2::date AND ts.date_fin >= $2::date))`,
    ];
    const values: unknown[] = [roomIds, targetDate];
    let idx = 3;

    if (userProfileTypes && userProfileTypes.length > 0) {
      conditions.push(`rt.user_profile_type = ANY($${idx++}::text[])`);
      values.push(userProfileTypes);
    }

    if (uniteTarification) {
      conditions.push(`rt.unite_tarification = $${idx++}`);
      values.push(uniteTarification);
    }

    const sql = `
      SELECT DISTINCT ON (rt.room_id, rt.user_profile_type, rt.unite_tarification)
        rt.id,
        rt.room_id,
        rt.user_profile_type,
        rt.season_id,
        rt.unite_tarification,
        rt.prix_ht_centimes,
        rt.taux_tva::float AS taux_tva,
        rt.prix_ttc_centimes,
        rt.caution_centimes,
        rt.date_effet::text AS date_effet,
        rt.date_expiration::text AS date_expiration,
        rt.actif,
        rt.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        r.nom AS room_nom,
        TRUE AS is_applicable_now
      FROM room_tariffs rt
      INNER JOIN rooms r ON r.id = rt.room_id
      LEFT JOIN tariff_seasons ts ON ts.id = rt.season_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY 
        rt.room_id ASC,
        rt.user_profile_type ASC,
        rt.unite_tarification ASC,
        (CASE WHEN rt.season_id IS NOT NULL THEN 1 ELSE 2 END) ASC,
        rt.date_effet DESC;
    `;

    const res = await query<RoomTariffWithSeason>(sql, values);
    return res.rows;
  }

  // ===========================================================================
  // 3. GESTION DES TARIFS ÉQUIPEMENTS (equipment_tariffs)
  // ===========================================================================

  async findAllEquipmentTariffs(
    equipmentId: string,
    filters?: { actifOnly?: boolean; userProfileType?: UserProfileType },
  ): Promise<EquipmentTariffWithSeason[]> {
    const conditions: string[] = ['et.equipment_id = $1'];
    const values: unknown[] = [equipmentId];
    let idx = 2;

    if (filters?.actifOnly !== false) {
      conditions.push('et.actif = TRUE');
    }

    if (filters?.userProfileType) {
      conditions.push(`et.user_profile_type = $${idx++}`);
      values.push(filters.userProfileType);
    }

    const sql = `
      SELECT 
        et.id,
        et.equipment_id,
        et.user_profile_type,
        et.season_id,
        et.unite_tarification,
        et.prix_ht_centimes,
        et.taux_tva::float AS taux_tva,
        et.prix_ttc_centimes,
        et.caution_unitaire_centimes,
        et.date_effet::text AS date_effet,
        et.date_expiration::text AS date_expiration,
        et.actif,
        et.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        e.nom AS equipment_nom
      FROM equipment_tariffs et
      INNER JOIN equipment e ON e.id = et.equipment_id
      LEFT JOIN tariff_seasons ts ON ts.id = et.season_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY 
        et.user_profile_type ASC,
        et.unite_tarification ASC,
        et.date_effet DESC;
    `;

    const res = await query<EquipmentTariffWithSeason>(sql, values);
    return res.rows;
  }

  async findEquipmentTariffById(id: string): Promise<EquipmentTariffWithSeason | null> {
    const sql = `
      SELECT 
        et.id,
        et.equipment_id,
        et.user_profile_type,
        et.season_id,
        et.unite_tarification,
        et.prix_ht_centimes,
        et.taux_tva::float AS taux_tva,
        et.prix_ttc_centimes,
        et.caution_unitaire_centimes,
        et.date_effet::text AS date_effet,
        et.date_expiration::text AS date_expiration,
        et.actif,
        et.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        e.nom AS equipment_nom
      FROM equipment_tariffs et
      INNER JOIN equipment e ON e.id = et.equipment_id
      LEFT JOIN tariff_seasons ts ON ts.id = et.season_id
      WHERE et.id = $1;
    `;
    const res = await query<EquipmentTariffWithSeason>(sql, [id]);
    return res.rows[0] || null;
  }

  async findConflictingEquipmentTariff(
    equipmentId: string,
    userProfileType: UserProfileType,
    uniteTarification: EquipmentTariffUnit,
    seasonId: string | null,
    excludeId?: string,
  ): Promise<EquipmentTariffEntity | null> {
    const conditions = [
      'equipment_id = $1',
      'user_profile_type = $2',
      'unite_tarification = $3',
      'actif = TRUE',
    ];
    const values: unknown[] = [equipmentId, userProfileType, uniteTarification];
    let idx = 4;

    if (seasonId) {
      conditions.push(`season_id = $${idx++}`);
      values.push(seasonId);
    } else {
      conditions.push('season_id IS NULL');
    }

    if (excludeId) {
      conditions.push(`id <> $${idx++}`);
      values.push(excludeId);
    }

    const sql = `
      SELECT 
        id,
        equipment_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_unitaire_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at
      FROM equipment_tariffs
      WHERE ${conditions.join(' AND ')};
    `;
    const res = await query<EquipmentTariffEntity>(sql, values);
    return res.rows[0] || null;
  }

  async createEquipmentTariff(data: CreateEquipmentTariffInput): Promise<EquipmentTariffEntity> {
    const sql = `
      INSERT INTO equipment_tariffs (
        equipment_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva,
        prix_ttc_centimes,
        caution_unitaire_centimes,
        date_effet,
        date_expiration,
        actif
      ) VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        COALESCE($9::date, CURRENT_DATE),
        $10::date,
        $11
      )
      RETURNING 
        id,
        equipment_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_unitaire_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;

    const values = [
      data.equipment_id,
      data.user_profile_type,
      data.season_id || null,
      data.unite_tarification,
      data.prix_ht_centimes,
      data.taux_tva !== undefined ? data.taux_tva : 20.0,
      data.prix_ttc_centimes,
      data.caution_unitaire_centimes !== undefined ? data.caution_unitaire_centimes : 0,
      data.date_effet || null,
      data.date_expiration || null,
      data.actif !== undefined ? data.actif : true,
    ];

    const res = await query<EquipmentTariffEntity>(sql, values);
    return res.rows[0];
  }

  async updateEquipmentTariff(
    id: string,
    data: UpdateEquipmentTariffInput,
  ): Promise<EquipmentTariffEntity | null> {
    const updates: string[] = [];
    const values: unknown[] = [id];
    let idx = 2;

    if (data.user_profile_type !== undefined) {
      updates.push(`user_profile_type = $${idx++}`);
      values.push(data.user_profile_type);
    }
    if (data.season_id !== undefined) {
      updates.push(`season_id = $${idx++}`);
      values.push(data.season_id);
    }
    if (data.unite_tarification !== undefined) {
      updates.push(`unite_tarification = $${idx++}`);
      values.push(data.unite_tarification);
    }
    if (data.prix_ht_centimes !== undefined) {
      updates.push(`prix_ht_centimes = $${idx++}`);
      values.push(data.prix_ht_centimes);
    }
    if (data.taux_tva !== undefined) {
      updates.push(`taux_tva = $${idx++}`);
      values.push(data.taux_tva);
    }
    if (data.prix_ttc_centimes !== undefined) {
      updates.push(`prix_ttc_centimes = $${idx++}`);
      values.push(data.prix_ttc_centimes);
    }
    if (data.caution_unitaire_centimes !== undefined) {
      updates.push(`caution_unitaire_centimes = $${idx++}`);
      values.push(data.caution_unitaire_centimes);
    }
    if (data.date_effet !== undefined) {
      updates.push(`date_effet = $${idx++}::date`);
      values.push(data.date_effet);
    }
    if (data.date_expiration !== undefined) {
      updates.push(`date_expiration = $${idx++}::date`);
      values.push(data.date_expiration);
    }
    if (data.actif !== undefined) {
      updates.push(`actif = $${idx++}`);
      values.push(data.actif);
    }

    if (updates.length === 0) {
      return this.findEquipmentTariffById(id);
    }

    const sql = `
      UPDATE equipment_tariffs
      SET ${updates.join(', ')}
      WHERE id = $1
      RETURNING 
        id,
        equipment_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_unitaire_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;
    const res = await query<EquipmentTariffEntity>(sql, values);
    return res.rows[0] || null;
  }

  async deactivateEquipmentTariff(id: string): Promise<EquipmentTariffEntity | null> {
    const sql = `
      UPDATE equipment_tariffs
      SET actif = FALSE
      WHERE id = $1
      RETURNING 
        id,
        equipment_id,
        user_profile_type,
        season_id,
        unite_tarification,
        prix_ht_centimes,
        taux_tva::float AS taux_tva,
        prix_ttc_centimes,
        caution_unitaire_centimes,
        date_effet::text AS date_effet,
        date_expiration::text AS date_expiration,
        actif,
        created_at;
    `;
    const res = await query<EquipmentTariffEntity>(sql, [id]);
    return res.rows[0] || null;
  }

  async resolveApplicableEquipmentTariff(
    equipmentId: string,
    userProfileType: UserProfileType,
    dateStr: string,
    uniteTarification: EquipmentTariffUnit,
  ): Promise<EquipmentTariffWithSeason | null> {
    const sql = `
      SELECT 
        et.id,
        et.equipment_id,
        et.user_profile_type,
        et.season_id,
        et.unite_tarification,
        et.prix_ht_centimes,
        et.taux_tva::float AS taux_tva,
        et.prix_ttc_centimes,
        et.caution_unitaire_centimes,
        et.date_effet::text AS date_effet,
        et.date_expiration::text AS date_expiration,
        et.actif,
        et.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        e.nom AS equipment_nom,
        TRUE AS is_applicable_now
      FROM equipment_tariffs et
      INNER JOIN equipment e ON e.id = et.equipment_id
      LEFT JOIN tariff_seasons ts ON ts.id = et.season_id
      WHERE et.equipment_id = $1
        AND et.user_profile_type = $2
        AND et.unite_tarification = $3
        AND et.actif = TRUE
        AND et.date_effet <= $4::date
        AND (et.date_expiration IS NULL OR et.date_expiration >= $4::date)
        AND (
          et.season_id IS NULL
          OR (ts.actif = TRUE AND ts.date_debut <= $4::date AND ts.date_fin >= $4::date)
        )
      ORDER BY 
        (CASE WHEN et.season_id IS NOT NULL THEN 1 ELSE 2 END) ASC,
        et.date_effet DESC
      LIMIT 1;
    `;

    const res = await query<EquipmentTariffWithSeason>(sql, [
      equipmentId,
      userProfileType,
      uniteTarification,
      dateStr,
    ]);
    return res.rows[0] || null;
  }

  async resolveApplicableEquipmentTariffsGrid(
    equipmentId: string,
    userProfileType?: UserProfileType,
    dateStr?: string,
    uniteTarification?: EquipmentTariffUnit,
  ): Promise<EquipmentTariffWithSeason[]> {
    const targetDate = dateStr || new Date().toISOString().split('T')[0];

    const conditions: string[] = [
      'et.equipment_id = $1',
      'et.actif = TRUE',
      'et.date_effet <= $2::date',
      '(et.date_expiration IS NULL OR et.date_expiration >= $2::date)',
      `(et.season_id IS NULL OR (ts.actif = TRUE AND ts.date_debut <= $2::date AND ts.date_fin >= $2::date))`,
    ];
    const values: unknown[] = [equipmentId, targetDate];
    let idx = 3;

    if (userProfileType) {
      conditions.push(`et.user_profile_type = $${idx++}`);
      values.push(userProfileType);
    }

    if (uniteTarification) {
      conditions.push(`et.unite_tarification = $${idx++}`);
      values.push(uniteTarification);
    }

    const sql = `
      SELECT DISTINCT ON (et.user_profile_type, et.unite_tarification)
        et.id,
        et.equipment_id,
        et.user_profile_type,
        et.season_id,
        et.unite_tarification,
        et.prix_ht_centimes,
        et.taux_tva::float AS taux_tva,
        et.prix_ttc_centimes,
        et.caution_unitaire_centimes,
        et.date_effet::text AS date_effet,
        et.date_expiration::text AS date_expiration,
        et.actif,
        et.created_at,
        ts.code AS season_code,
        ts.libelle AS season_libelle,
        e.nom AS equipment_nom,
        TRUE AS is_applicable_now
      FROM equipment_tariffs et
      INNER JOIN equipment e ON e.id = et.equipment_id
      LEFT JOIN tariff_seasons ts ON ts.id = et.season_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY 
        et.user_profile_type ASC,
        et.unite_tarification ASC,
        (CASE WHEN et.season_id IS NOT NULL THEN 1 ELSE 2 END) ASC,
        et.date_effet DESC;
    `;

    const res = await query<EquipmentTariffWithSeason>(sql, values);
    return res.rows;
  }
}

export const tariffsRepository = new TariffsRepository();
