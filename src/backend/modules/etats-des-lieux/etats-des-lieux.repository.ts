/**
 * =============================================================================
 * PubliLoc — Module États des Lieux (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table etats_des_lieux (010_add_etats_des_lieux.sql)
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  EtatDesLieuxEntity,
  EtatDesLieuxFilterOptions,
  CreateEtatDesLieuxInput,
  UpdateEtatDesLieuxInput,
  EtatDesLieuxType,
  EtatDesLieuxPhoto,
  DegradationItem,
} from './etats-des-lieux.types';

export interface IEtatsDesLieuxRepository {
  create(
    data: CreateEtatDesLieuxInput & { realise_par_user_id: string },
  ): Promise<EtatDesLieuxEntity>;
  findById(id: string): Promise<EtatDesLieuxEntity | null>;
  findByReservationAndType(
    reservationId: string,
    type: EtatDesLieuxType,
  ): Promise<EtatDesLieuxEntity | null>;
  findByReservationId(reservationId: string): Promise<EtatDesLieuxEntity[]>;
  findAll(filter?: EtatDesLieuxFilterOptions): Promise<EtatDesLieuxEntity[]>;
  update(id: string, data: UpdateEtatDesLieuxInput): Promise<EtatDesLieuxEntity | null>;
  getReservationSummary(reservationId: string): Promise<{
    id: string;
    reference: string;
    titre_evenement: string;
    statut: string;
    user_id: string;
  } | null>;
  getAgentSummary(
    userId: string,
  ): Promise<{ id: string; nom: string; prenom: string; email: string } | null>;
  findPhotosForEtatDesLieux(etatDesLieuxId: string): Promise<EtatDesLieuxPhoto[]>;
  attachPhoto(etatDesLieuxId: string, documentId: string): Promise<EtatDesLieuxPhoto | null>;
}

export class EtatsDesLieuxRepository implements IEtatsDesLieuxRepository {
  constructor(private dbQuery: typeof query = query) {}

  private mapRowToEntity(row: any): EtatDesLieuxEntity {
    let degradations: DegradationItem[] = [];
    if (Array.isArray(row.degradations)) {
      degradations = row.degradations;
    } else if (typeof row.degradations === 'string') {
      try {
        degradations = JSON.parse(row.degradations);
      } catch {
        degradations = [];
      }
    }

    return {
      id: row.id,
      reservation_id: row.reservation_id,
      type: row.type as EtatDesLieuxType,
      date_realisation: new Date(row.date_realisation),
      realise_par_user_id: row.realise_par_user_id,
      etat_general: row.etat_general,
      commentaires: row.commentaires ?? null,
      degradations,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  async create(
    data: CreateEtatDesLieuxInput & { realise_par_user_id: string },
  ): Promise<EtatDesLieuxEntity> {
    const degradationsJson = JSON.stringify(data.degradations || []);
    const dateRealisation = data.date_realisation ? new Date(data.date_realisation) : new Date();

    const sql = `
      INSERT INTO etats_des_lieux (
        reservation_id,
        type,
        date_realisation,
        realise_par_user_id,
        etat_general,
        commentaires,
        degradations
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      RETURNING *;
    `;

    const res = await this.dbQuery(sql, [
      data.reservation_id,
      data.type,
      dateRealisation.toISOString(),
      data.realise_par_user_id,
      data.etat_general,
      data.commentaires || null,
      degradationsJson,
    ]);

    return this.mapRowToEntity(res.rows[0]);
  }

  async findById(id: string): Promise<EtatDesLieuxEntity | null> {
    const res = await this.dbQuery('SELECT * FROM etats_des_lieux WHERE id = $1 LIMIT 1;', [id]);
    if (!res.rows[0]) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findByReservationAndType(
    reservationId: string,
    type: EtatDesLieuxType,
  ): Promise<EtatDesLieuxEntity | null> {
    const res = await this.dbQuery(
      'SELECT * FROM etats_des_lieux WHERE reservation_id = $1 AND type = $2 LIMIT 1;',
      [reservationId, type],
    );
    if (!res.rows[0]) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findByReservationId(reservationId: string): Promise<EtatDesLieuxEntity[]> {
    const res = await this.dbQuery(
      'SELECT * FROM etats_des_lieux WHERE reservation_id = $1 ORDER BY date_realisation ASC;',
      [reservationId],
    );
    return res.rows.map((row: any) => this.mapRowToEntity(row));
  }

  async findAll(filter?: EtatDesLieuxFilterOptions): Promise<EtatDesLieuxEntity[]> {
    const conditions: string[] = [];
    const values: any[] = [];

    if (filter?.reservation_id) {
      values.push(filter.reservation_id);
      conditions.push(`reservation_id = $${values.length}`);
    }

    if (filter?.type) {
      values.push(filter.type);
      conditions.push(`type = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM etats_des_lieux ${whereClause} ORDER BY date_realisation DESC;`;

    const res = await this.dbQuery(sql, values);
    return res.rows.map((row: any) => this.mapRowToEntity(row));
  }

  async update(id: string, data: UpdateEtatDesLieuxInput): Promise<EtatDesLieuxEntity | null> {
    const setClauses: string[] = ['updated_at = CURRENT_TIMESTAMP'];
    const values: any[] = [id];

    if (data.etat_general !== undefined) {
      values.push(data.etat_general);
      setClauses.push(`etat_general = $${values.length}`);
    }

    if (data.commentaires !== undefined) {
      values.push(data.commentaires);
      setClauses.push(`commentaires = $${values.length}`);
    }

    if (data.degradations !== undefined) {
      values.push(JSON.stringify(data.degradations));
      setClauses.push(`degradations = $${values.length}::jsonb`);
    }

    const sql = `
      UPDATE etats_des_lieux
      SET ${setClauses.join(', ')}
      WHERE id = $1
      RETURNING *;
    `;

    const res = await this.dbQuery(sql, values);
    if (!res.rows[0]) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async getReservationSummary(reservationId: string): Promise<{
    id: string;
    reference: string;
    titre_evenement: string;
    statut: string;
    user_id: string;
  } | null> {
    const res = await this.dbQuery(
      'SELECT id, reference, titre_evenement, statut, user_id FROM reservations WHERE id = $1 LIMIT 1;',
      [reservationId],
    );
    if (!res.rows[0]) return null;
    return {
      id: res.rows[0].id,
      reference: res.rows[0].reference,
      titre_evenement: res.rows[0].titre_evenement,
      statut: res.rows[0].statut,
      user_id: res.rows[0].user_id,
    };
  }

  async getAgentSummary(
    userId: string,
  ): Promise<{ id: string; nom: string; prenom: string; email: string } | null> {
    const res = await this.dbQuery(
      'SELECT id, nom, prenom, email FROM users WHERE id = $1 LIMIT 1;',
      [userId],
    );
    if (!res.rows[0]) return null;
    return {
      id: res.rows[0].id,
      nom: res.rows[0].nom,
      prenom: res.rows[0].prenom,
      email: res.rows[0].email,
    };
  }

  async findPhotosForEtatDesLieux(etatDesLieuxId: string): Promise<EtatDesLieuxPhoto[]> {
    const sql = `
      SELECT id, reference, nom_fichier, storage_uri, mime_type, taille_octets, created_at
      FROM documents
      WHERE type = 'PHOTO_ETAT_DES_LIEUX'
        AND (
          metadata->>'etat_des_lieux_id' = $1
          OR metadata->>'etatDesLieuxId' = $1
        )
      ORDER BY created_at ASC;
    `;
    const res = await this.dbQuery(sql, [etatDesLieuxId]);
    return res.rows.map((row: any) => ({
      id: row.id,
      reference: row.reference ?? null,
      nom_fichier: row.nom_fichier,
      storage_uri: row.storage_uri,
      mime_type: row.mime_type,
      taille_octets: Number(row.taille_octets),
      created_at: new Date(row.created_at),
    }));
  }

  async attachPhoto(etatDesLieuxId: string, documentId: string): Promise<EtatDesLieuxPhoto | null> {
    const sql = `
      UPDATE documents
      SET metadata = jsonb_set(
        COALESCE(metadata, '{}'::jsonb),
        '{etat_des_lieux_id}',
        to_jsonb($1::text)
      ),
      type = 'PHOTO_ETAT_DES_LIEUX',
      updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING id, reference, nom_fichier, storage_uri, mime_type, taille_octets, created_at;
    `;
    const res = await this.dbQuery(sql, [etatDesLieuxId, documentId]);
    if (!res.rows || res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      reference: row.reference ?? null,
      nom_fichier: row.nom_fichier,
      storage_uri: row.storage_uri,
      mime_type: row.mime_type,
      taille_octets: Number(row.taille_octets),
      created_at: new Date(row.created_at),
    };
  }
}
