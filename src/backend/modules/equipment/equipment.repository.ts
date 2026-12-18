/**
 * =============================================================================
 * PubliLoc — Module Matériel & Équipements (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : tables equipment, equipment_maintenances
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  EquipmentEntity,
  EquipmentWithStock,
  EquipmentMaintenanceEntity,
  EquipmentFilterOptions,
  CreateEquipmentInput,
  UpdateEquipmentInput,
  CreateMaintenanceInput,
  UpdateMaintenanceInput,
  CloseMaintenanceInput,
  EquipmentMaintenanceStatus,
} from './equipment.types';

export interface IEquipmentRepository {
  findAll(filters?: EquipmentFilterOptions): Promise<EquipmentWithStock[]>;
  findById(id: string): Promise<EquipmentWithStock | null>;
  findByCode(code: string): Promise<EquipmentEntity | null>;
  create(data: CreateEquipmentInput): Promise<EquipmentEntity>;
  update(id: string, data: UpdateEquipmentInput): Promise<EquipmentEntity | null>;
  deactivate(id: string): Promise<EquipmentEntity | null>;

  getMaintenancesByEquipmentId(
    equipmentId: string,
    statut?: EquipmentMaintenanceStatus,
  ): Promise<EquipmentMaintenanceEntity[]>;
  getMaintenanceById(
    equipmentId: string,
    maintenanceId: string,
  ): Promise<EquipmentMaintenanceEntity | null>;
  createMaintenance(
    equipmentId: string,
    data: CreateMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity>;
  updateMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: UpdateMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity | null>;
  closeMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: CloseMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity | null>;
  getActiveMaintenancesQuantity(
    equipmentId: string,
    excludeMaintenanceId?: string,
  ): Promise<number>;
}

export class EquipmentRepository implements IEquipmentRepository {
  /**
   * Récupère la liste des matériels avec calcul direct du stock disponible
   */
  async findAll(filters?: EquipmentFilterOptions): Promise<EquipmentWithStock[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (filters?.actif !== undefined) {
      conditions.push(`e.actif = $${paramIndex++}`);
      values.push(filters.actif);
    } else if (filters?.actifOnly === true) {
      conditions.push(`e.actif = true`);
    }

    if (filters?.categorie) {
      conditions.push(`e.categorie = $${paramIndex++}`);
      values.push(filters.categorie);
    }

    if (filters?.defaultRoomId) {
      conditions.push(`e.default_room_id = $${paramIndex++}`);
      values.push(filters.defaultRoomId);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      conditions.push(
        `(e.nom ILIKE $${paramIndex} OR e.code ILIKE $${paramIndex} OR e.description ILIKE $${paramIndex})`,
      );
      values.push(`%${filters.search.trim()}%`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        e.id,
        e.code,
        e.nom,
        e.description,
        e.categorie,
        e.quantite_stock,
        e.default_room_id,
        e.caution_unitaire_centimes,
        e.actif,
        e.created_at,
        e.updated_at,
        r.nom AS default_room_nom,
        COALESCE(SUM(em.quantite) FILTER (WHERE em.statut = 'EN_COURS'), 0)::int AS quantite_en_maintenance,
        GREATEST(0, e.quantite_stock - COALESCE(SUM(em.quantite) FILTER (WHERE em.statut = 'EN_COURS'), 0)::int)::int AS quantite_disponible
      FROM equipment e
      LEFT JOIN rooms r ON r.id = e.default_room_id
      LEFT JOIN equipment_maintenances em ON em.equipment_id = e.id
      ${whereClause}
      GROUP BY e.id, r.nom
      ORDER BY e.nom ASC;
    `;

    const res = await query<EquipmentWithStock>(sql, values);
    return res.rows;
  }

  /**
   * Récupère un équipement par son UUID avec calcul du stock disponible
   */
  async findById(id: string): Promise<EquipmentWithStock | null> {
    const sql = `
      SELECT
        e.id,
        e.code,
        e.nom,
        e.description,
        e.categorie,
        e.quantite_stock,
        e.default_room_id,
        e.caution_unitaire_centimes,
        e.actif,
        e.created_at,
        e.updated_at,
        r.nom AS default_room_nom,
        COALESCE(SUM(em.quantite) FILTER (WHERE em.statut = 'EN_COURS'), 0)::int AS quantite_en_maintenance,
        GREATEST(0, e.quantite_stock - COALESCE(SUM(em.quantite) FILTER (WHERE em.statut = 'EN_COURS'), 0)::int)::int AS quantite_disponible
      FROM equipment e
      LEFT JOIN rooms r ON r.id = e.default_room_id
      LEFT JOIN equipment_maintenances em ON em.equipment_id = e.id
      WHERE e.id = $1
      GROUP BY e.id, r.nom
      LIMIT 1;
    `;

    const res = await query<EquipmentWithStock>(sql, [id]);
    return res.rows[0] || null;
  }

  /**
   * Recherche un matériel par son code unique
   */
  async findByCode(code: string): Promise<EquipmentEntity | null> {
    const sql = `
      SELECT
        id,
        code,
        nom,
        description,
        categorie,
        quantite_stock,
        default_room_id,
        caution_unitaire_centimes,
        actif,
        created_at,
        updated_at
      FROM equipment
      WHERE code = $1
      LIMIT 1;
    `;

    const res = await query<EquipmentEntity>(sql, [code.trim()]);
    return res.rows[0] || null;
  }

  /**
   * Crée un nouveau matériel
   */
  async create(data: CreateEquipmentInput): Promise<EquipmentEntity> {
    const sql = `
      INSERT INTO equipment (
        code,
        nom,
        description,
        categorie,
        quantite_stock,
        default_room_id,
        caution_unitaire_centimes,
        actif
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8
      )
      RETURNING
        id,
        code,
        nom,
        description,
        categorie,
        quantite_stock,
        default_room_id,
        caution_unitaire_centimes,
        actif,
        created_at,
        updated_at;
    `;

    const values = [
      data.code.trim(),
      data.nom.trim(),
      data.description ?? null,
      data.categorie,
      data.quantite_stock,
      data.default_room_id ?? null,
      data.caution_unitaire_centimes ?? 0,
      data.actif ?? true,
    ];

    const res = await query<EquipmentEntity>(sql, values);
    return res.rows[0];
  }

  /**
   * Met à jour les informations d'un matériel
   */
  async update(id: string, data: UpdateEquipmentInput): Promise<EquipmentEntity | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    const addField = (col: string, val: unknown) => {
      if (val !== undefined) {
        fields.push(`${col} = $${paramIndex++}`);
        values.push(val);
      }
    };

    addField('code', data.code?.trim());
    addField('nom', data.nom?.trim());
    addField('description', data.description);
    addField('categorie', data.categorie);
    addField('quantite_stock', data.quantite_stock);
    addField('default_room_id', data.default_room_id);
    addField('caution_unitaire_centimes', data.caution_unitaire_centimes);
    addField('actif', data.actif);

    if (fields.length === 0) {
      return this.findById(id);
    }

    fields.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(id);

    const sql = `
      UPDATE equipment
      SET ${fields.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING
        id,
        code,
        nom,
        description,
        categorie,
        quantite_stock,
        default_room_id,
        caution_unitaire_centimes,
        actif,
        created_at,
        updated_at;
    `;

    const res = await query<EquipmentEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Désactive un matériel (soft delete, pas de suppression physique)
   */
  async deactivate(id: string): Promise<EquipmentEntity | null> {
    const sql = `
      UPDATE equipment
      SET actif = FALSE, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING
        id,
        code,
        nom,
        description,
        categorie,
        quantite_stock,
        default_room_id,
        caution_unitaire_centimes,
        actif,
        created_at,
        updated_at;
    `;

    const res = await query<EquipmentEntity>(sql, [id]);
    return res.rows[0] || null;
  }

  /**
   * Récupère la liste des maintenances d'un matériel
   */
  async getMaintenancesByEquipmentId(
    equipmentId: string,
    statut?: EquipmentMaintenanceStatus,
  ): Promise<EquipmentMaintenanceEntity[]> {
    const conditions = ['em.equipment_id = $1'];
    const values: unknown[] = [equipmentId];

    if (statut) {
      conditions.push('em.statut = $2');
      values.push(statut);
    }

    const sql = `
      SELECT
        em.id,
        em.equipment_id,
        em.quantite,
        em.date_debut,
        em.date_fin,
        em.motif,
        em.statut,
        em.enregistre_par_user_id,
        u.email AS enregistre_par_email,
        em.created_at,
        em.updated_at
      FROM equipment_maintenances em
      LEFT JOIN users u ON u.id = em.enregistre_par_user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY em.date_debut DESC, em.created_at DESC;
    `;

    const res = await query<EquipmentMaintenanceEntity>(sql, values);
    return res.rows;
  }

  /**
   * Récupère une maintenance précise par identifiant
   */
  async getMaintenanceById(
    equipmentId: string,
    maintenanceId: string,
  ): Promise<EquipmentMaintenanceEntity | null> {
    const sql = `
      SELECT
        em.id,
        em.equipment_id,
        em.quantite,
        em.date_debut,
        em.date_fin,
        em.motif,
        em.statut,
        em.enregistre_par_user_id,
        u.email AS enregistre_par_email,
        em.created_at,
        em.updated_at
      FROM equipment_maintenances em
      LEFT JOIN users u ON u.id = em.enregistre_par_user_id
      WHERE em.equipment_id = $1 AND em.id = $2
      LIMIT 1;
    `;

    const res = await query<EquipmentMaintenanceEntity>(sql, [equipmentId, maintenanceId]);
    return res.rows[0] || null;
  }

  /**
   * Crée un enregistrement d'immobilisation pour maintenance
   */
  async createMaintenance(
    equipmentId: string,
    data: CreateMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity> {
    const sql = `
      INSERT INTO equipment_maintenances (
        equipment_id,
        quantite,
        motif,
        date_debut,
        date_fin,
        statut,
        enregistre_par_user_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7
      )
      RETURNING
        id,
        equipment_id,
        quantite,
        date_debut,
        date_fin,
        motif,
        statut,
        enregistre_par_user_id,
        created_at,
        updated_at;
    `;

    const values = [
      equipmentId,
      data.quantite,
      data.motif.trim(),
      data.date_debut ?? new Date(),
      data.date_fin ?? null,
      data.statut ?? 'EN_COURS',
      data.enregistre_par_user_id ?? null,
    ];

    const res = await query<EquipmentMaintenanceEntity>(sql, values);
    return res.rows[0];
  }

  /**
   * Met à jour une maintenance existante
   */
  async updateMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: UpdateMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    const addField = (col: string, val: unknown) => {
      if (val !== undefined) {
        fields.push(`${col} = $${paramIndex++}`);
        values.push(val);
      }
    };

    addField('quantite', data.quantite);
    addField('motif', data.motif?.trim());
    addField('date_debut', data.date_debut);
    addField('date_fin', data.date_fin);
    addField('statut', data.statut);

    if (fields.length === 0) {
      return this.getMaintenanceById(equipmentId, maintenanceId);
    }

    fields.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(equipmentId, maintenanceId);

    const sql = `
      UPDATE equipment_maintenances
      SET ${fields.join(', ')}
      WHERE equipment_id = $${paramIndex++} AND id = $${paramIndex}
      RETURNING
        id,
        equipment_id,
        quantite,
        date_debut,
        date_fin,
        motif,
        statut,
        enregistre_par_user_id,
        created_at,
        updated_at;
    `;

    const res = await query<EquipmentMaintenanceEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Clôture une maintenance (statut RESOLUE ou REFORME_DEFINITIVE)
   */
  async closeMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: CloseMaintenanceInput,
  ): Promise<EquipmentMaintenanceEntity | null> {
    const sql = `
      UPDATE equipment_maintenances
      SET
        statut = $1,
        date_fin = COALESCE($2, CURRENT_TIMESTAMP),
        updated_at = CURRENT_TIMESTAMP
      WHERE equipment_id = $3 AND id = $4
      RETURNING
        id,
        equipment_id,
        quantite,
        date_debut,
        date_fin,
        motif,
        statut,
        enregistre_par_user_id,
        created_at,
        updated_at;
    `;

    const values = [
      data.statut ?? 'RESOLUE',
      data.date_fin ?? new Date(),
      equipmentId,
      maintenanceId,
    ];

    const res = await query<EquipmentMaintenanceEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Calcule la somme cumulée des quantités actuellement immobilisées en maintenance 'EN_COURS'
   */
  async getActiveMaintenancesQuantity(
    equipmentId: string,
    excludeMaintenanceId?: string,
  ): Promise<number> {
    const conditions = ['equipment_id = $1', "statut = 'EN_COURS'"];
    const values: unknown[] = [equipmentId];

    if (excludeMaintenanceId) {
      conditions.push('id != $2');
      values.push(excludeMaintenanceId);
    }

    const sql = `
      SELECT COALESCE(SUM(quantite), 0)::int AS total
      FROM equipment_maintenances
      WHERE ${conditions.join(' AND ')};
    `;

    const res = await query<{ total: number }>(sql, values);
    return res.rows[0]?.total ?? 0;
  }
}

export const equipmentRepository = new EquipmentRepository();
