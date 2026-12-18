/**
 * =============================================================================
 * PubliLoc — Module Tâches Techniques (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table technical_tasks
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  TechnicalTaskEntity,
  TechnicalTaskWithDetails,
  CreateTechnicalTaskInput,
  UpdateTechnicalTaskInput,
  TechnicalTaskFilterOptions,
  TechnicalTaskType,
  TechnicalTaskPriority,
  TechnicalTaskStatus,
} from './technical-tasks.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeUuid(val?: string | null): string | null {
  if (!val) return null;
  return UUID_REGEX.test(val) ? val : null;
}

export interface ITechnicalTasksRepository {
  create(data: CreateTechnicalTaskInput): Promise<TechnicalTaskEntity>;
  findById(id: string): Promise<TechnicalTaskWithDetails | null>;
  findAll(
    options?: TechnicalTaskFilterOptions,
  ): Promise<{ tasks: TechnicalTaskWithDetails[]; total: number }>;
  update(id: string, data: UpdateTechnicalTaskInput): Promise<TechnicalTaskEntity | null>;
  delete(id: string): Promise<boolean>;
  findExistingTask(criteria: {
    reservation_id?: string | null;
    room_id?: string | null;
    damage_id?: string | null;
    type: TechnicalTaskType;
  }): Promise<TechnicalTaskEntity | null>;
}

export class TechnicalTasksRepository implements ITechnicalTasksRepository {
  constructor(private dbQuery: typeof query = query) {}

  private mapRowToEntity(row: any): TechnicalTaskEntity {
    return {
      id: row.id,
      reservation_id: row.reservation_id ?? null,
      room_id: row.room_id ?? null,
      damage_id: row.damage_id ?? null,
      titre: row.titre,
      description: row.description ?? null,
      type: row.type as TechnicalTaskType,
      priorite: row.priorite as TechnicalTaskPriority,
      statut: row.statut as TechnicalTaskStatus,
      assigne_a_user_id: row.assigne_a_user_id ?? null,
      date_echeance: row.date_echeance ? new Date(row.date_echeance) : null,
      date_cloture: row.date_cloture ? new Date(row.date_cloture) : null,
      rapport: row.rapport ?? null,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  private mapRowToWithDetails(row: any): TechnicalTaskWithDetails {
    const entity = this.mapRowToEntity(row);

    const reservation = row.reservation_id
      ? {
          id: row.reservation_id,
          reference: row.res_reference || '',
          titre_evenement: row.res_titre_evenement || '',
          statut: row.res_statut || '',
        }
      : null;

    const room = row.room_id
      ? {
          id: row.room_id,
          nom: row.room_nom || '',
          code: row.room_code || '',
        }
      : null;

    const assigne_a = row.assigne_a_user_id
      ? {
          id: row.assigne_a_user_id,
          nom: row.assignee_nom || '',
          prenom: row.assignee_prenom || '',
          email: row.assignee_email || '',
        }
      : null;

    return {
      ...entity,
      reservation,
      room,
      assigne_a,
    };
  }

  async create(data: CreateTechnicalTaskInput): Promise<TechnicalTaskEntity> {
    const dateEcheance = data.date_echeance ? new Date(data.date_echeance) : null;

    const sql = `
      INSERT INTO technical_tasks (
        titre,
        description,
        type,
        priorite,
        statut,
        reservation_id,
        room_id,
        damage_id,
        assigne_a_user_id,
        date_echeance,
        rapport
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *;
    `;

    const res = await this.dbQuery(sql, [
      data.titre,
      data.description ?? null,
      data.type,
      data.priorite || 'NORMALE',
      data.statut || 'A_FAIRE',
      sanitizeUuid(data.reservation_id),
      sanitizeUuid(data.room_id),
      data.damage_id ?? null,
      sanitizeUuid(data.assigne_a_user_id),
      dateEcheance ? dateEcheance.toISOString() : null,
      data.rapport ?? null,
    ]);

    return this.mapRowToEntity(res.rows[0]);
  }

  async findById(id: string): Promise<TechnicalTaskWithDetails | null> {
    const sql = `
      SELECT
        t.*,
        r.reference AS res_reference,
        r.titre_evenement AS res_titre_evenement,
        r.statut AS res_statut,
        rm.nom AS room_nom,
        rm.code AS room_code,
        up.nom AS assignee_nom,
        up.prenom AS assignee_prenom,
        u.email AS assignee_email
      FROM technical_tasks t
      LEFT JOIN reservations r ON t.reservation_id = r.id
      LEFT JOIN rooms rm ON t.room_id = rm.id
      LEFT JOIN users u ON t.assigne_a_user_id = u.id
      LEFT JOIN user_profiles up ON up.user_id = u.id
      WHERE t.id = $1;
    `;

    const res = await this.dbQuery(sql, [id]);
    if (res.rows.length === 0) {
      return null;
    }

    return this.mapRowToWithDetails(res.rows[0]);
  }

  async findExistingTask(criteria: {
    reservation_id?: string | null;
    room_id?: string | null;
    damage_id?: string | null;
    type: TechnicalTaskType;
  }): Promise<TechnicalTaskEntity | null> {
    const conditions: string[] = ['type = $1'];
    const params: any[] = [criteria.type];
    let idx = 2;

    if (criteria.reservation_id) {
      conditions.push(`reservation_id::text = $${idx++}::text`);
      params.push(criteria.reservation_id);
    }
    if (criteria.room_id) {
      conditions.push(`room_id::text = $${idx++}::text`);
      params.push(criteria.room_id);
    }
    if (criteria.damage_id) {
      conditions.push(`damage_id::text = $${idx++}::text`);
      params.push(criteria.damage_id);
    }

    const sql = `
      SELECT * FROM technical_tasks
      WHERE ${conditions.join(' AND ')}
      LIMIT 1;
    `;

    const res = await this.dbQuery(sql, params);
    if (res.rows.length === 0) {
      return null;
    }

    return this.mapRowToEntity(res.rows[0]);
  }

  async findAll(
    options: TechnicalTaskFilterOptions = {},
  ): Promise<{ tasks: TechnicalTaskWithDetails[]; total: number }> {
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (options.statut) {
      if (Array.isArray(options.statut)) {
        conditions.push(`t.statut = ANY($${idx++})`);
        params.push(options.statut);
      } else {
        conditions.push(`t.statut = $${idx++}`);
        params.push(options.statut);
      }
    }

    if (options.type) {
      if (Array.isArray(options.type)) {
        conditions.push(`t.type = ANY($${idx++})`);
        params.push(options.type);
      } else {
        conditions.push(`t.type = $${idx++}`);
        params.push(options.type);
      }
    }

    if (options.priorite) {
      if (Array.isArray(options.priorite)) {
        conditions.push(`t.priorite = ANY($${idx++})`);
        params.push(options.priorite);
      } else {
        conditions.push(`t.priorite = $${idx++}`);
        params.push(options.priorite);
      }
    }

    if (options.reservation_id) {
      conditions.push(`t.reservation_id = $${idx++}`);
      params.push(options.reservation_id);
    }

    if (options.room_id) {
      conditions.push(`t.room_id = $${idx++}`);
      params.push(options.room_id);
    }

    if (options.assigne_a_user_id) {
      conditions.push(`t.assigne_a_user_id = $${idx++}`);
      params.push(options.assigne_a_user_id);
    }

    if (options.search) {
      conditions.push(
        `(t.titre ILIKE $${idx} OR t.description ILIKE $${idx} OR t.rapport ILIKE $${idx})`,
      );
      params.push(`%${options.search}%`);
      idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countSql = `
      SELECT COUNT(*) AS total
      FROM technical_tasks t
      ${whereClause};
    `;

    const countRes = await this.dbQuery(countSql, params);
    const total = parseInt(countRes.rows[0]?.total || '0', 10);

    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;

    const dataParams = [...params, limit, offset];
    const dataSql = `
      SELECT
        t.*,
        r.reference AS res_reference,
        r.titre_evenement AS res_titre_evenement,
        r.statut AS res_statut,
        rm.nom AS room_nom,
        rm.code AS room_code,
        up.nom AS assignee_nom,
        up.prenom AS assignee_prenom,
        u.email AS assignee_email
      FROM technical_tasks t
      LEFT JOIN reservations r ON t.reservation_id = r.id
      LEFT JOIN rooms rm ON t.room_id = rm.id
      LEFT JOIN users u ON t.assigne_a_user_id = u.id
      LEFT JOIN user_profiles up ON up.user_id = u.id
      ${whereClause}
      ORDER BY
        CASE t.priorite
          WHEN 'URGENTE' THEN 1
          WHEN 'HAUTE' THEN 2
          WHEN 'NORMALE' THEN 3
          WHEN 'BASSE' THEN 4
          ELSE 5
        END ASC,
        t.date_echeance ASC NULLS LAST,
        t.created_at DESC
      LIMIT $${idx++} OFFSET $${idx++};
    `;

    const dataRes = await this.dbQuery(dataSql, dataParams);
    const tasks = dataRes.rows.map(row => this.mapRowToWithDetails(row));

    return { tasks, total };
  }

  async update(id: string, data: UpdateTechnicalTaskInput): Promise<TechnicalTaskEntity | null> {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (data.titre !== undefined) {
      updates.push(`titre = $${idx++}`);
      params.push(data.titre);
    }
    if (data.description !== undefined) {
      updates.push(`description = $${idx++}`);
      params.push(data.description);
    }
    if (data.type !== undefined) {
      updates.push(`type = $${idx++}`);
      params.push(data.type);
    }
    if (data.priorite !== undefined) {
      updates.push(`priorite = $${idx++}`);
      params.push(data.priorite);
    }
    if (data.statut !== undefined) {
      updates.push(`statut = $${idx++}`);
      params.push(data.statut);
    }
    if (data.assigne_a_user_id !== undefined) {
      updates.push(`assigne_a_user_id = $${idx++}`);
      params.push(data.assigne_a_user_id);
    }
    if (data.date_echeance !== undefined) {
      updates.push(`date_echeance = $${idx++}`);
      params.push(data.date_echeance ? new Date(data.date_echeance).toISOString() : null);
    }
    if (data.date_cloture !== undefined) {
      updates.push(`date_cloture = $${idx++}`);
      params.push(data.date_cloture ? new Date(data.date_cloture).toISOString() : null);
    }
    if (data.rapport !== undefined) {
      updates.push(`rapport = $${idx++}`);
      params.push(data.rapport);
    }
    if (data.reservation_id !== undefined) {
      updates.push(`reservation_id = $${idx++}`);
      params.push(data.reservation_id);
    }
    if (data.room_id !== undefined) {
      updates.push(`room_id = $${idx++}`);
      params.push(data.room_id);
    }
    if (data.damage_id !== undefined) {
      updates.push(`damage_id = $${idx++}`);
      params.push(data.damage_id);
    }

    if (updates.length === 0) {
      const current = await this.findById(id);
      return current;
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    params.push(id);

    const sql = `
      UPDATE technical_tasks
      SET ${updates.join(', ')}
      WHERE id = $${idx}
      RETURNING *;
    `;

    const res = await this.dbQuery(sql, params);
    if (res.rows.length === 0) {
      return null;
    }

    return this.mapRowToEntity(res.rows[0]);
  }

  async delete(id: string): Promise<boolean> {
    const res = await this.dbQuery('DELETE FROM technical_tasks WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }
}

export const technicalTasksRepository = new TechnicalTasksRepository();
