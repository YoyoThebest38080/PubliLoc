/**
 * =============================================================================
 * PubliLoc — Module Documents & Pièces Justificatives (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table documents (001_initial_schema.sql)
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  DocumentEntity,
  DocumentFilterOptions,
  CreateDocumentInput,
} from './documents.types';

export interface IDocumentsRepository {
  create(data: CreateDocumentInput): Promise<DocumentEntity>;
  findById(id: string): Promise<DocumentEntity | null>;
  findByReference(reference: string): Promise<DocumentEntity | null>;
  findByStorageUri?(storageUri: string): Promise<DocumentEntity | null>;
  findAll(filters?: DocumentFilterOptions): Promise<DocumentEntity[]>;
  updateVerificationStatus(
    id: string,
    statut: 'VALIDE' | 'REJETE' | 'PURGE',
    motifRejet?: string | null
  ): Promise<DocumentEntity | null>;
}

export class DocumentsRepository implements IDocumentsRepository {
  constructor(private dbQuery: typeof query = query) {}

  private mapRowToEntity(row: any): DocumentEntity {
    return {
      id: row.id,
      reference: row.reference ?? null,
      type: row.type,
      nom_fichier: row.nom_fichier,
      mime_type: row.mime_type,
      taille_octets: Number(row.taille_octets),
      checksum_sha256: row.checksum_sha256 ?? null,
      storage_uri: row.storage_uri,
      statut_verification: row.statut_verification,
      metadata: typeof row.metadata === 'object' && row.metadata !== null ? row.metadata : {},
      uploader_user_id: row.uploader_user_id ?? null,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  async create(data: CreateDocumentInput): Promise<DocumentEntity> {
    const reference =
      data.reference ??
      `DOC-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const sql = `
      INSERT INTO documents (
        reference,
        type,
        nom_fichier,
        mime_type,
        taille_octets,
        checksum_sha256,
        storage_uri,
        statut_verification,
        metadata,
        uploader_user_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, 'NON_VERIFIE', $8, $9
      )
      RETURNING *;
    `;

    const res = await this.dbQuery<any>(sql, [
      reference,
      data.type,
      data.nom_fichier,
      data.mime_type,
      data.taille_octets,
      data.checksum_sha256 || null,
      data.storage_uri,
      JSON.stringify(data.metadata || {}),
      data.uploader_user_id || null,
    ]);

    return this.mapRowToEntity(res.rows[0]);
  }

  async findById(id: string): Promise<DocumentEntity | null> {
    const sql = `SELECT * FROM documents WHERE id = $1;`;
    const res = await this.dbQuery<any>(sql, [id]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findByReference(reference: string): Promise<DocumentEntity | null> {
    const sql = `SELECT * FROM documents WHERE reference = $1;`;
    const res = await this.dbQuery<any>(sql, [reference]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findByStorageUri(storageUri: string): Promise<DocumentEntity | null> {
    const sql = `SELECT * FROM documents WHERE storage_uri = $1;`;
    const res = await this.dbQuery<any>(sql, [storageUri]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findAll(filters?: DocumentFilterOptions): Promise<DocumentEntity[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (filters?.type) {
      conditions.push(`type = $${paramIndex++}`);
      params.push(filters.type);
    }

    if (filters?.uploader_user_id) {
      conditions.push(`uploader_user_id = $${paramIndex++}`);
      params.push(filters.uploader_user_id);
    }

    if (filters?.statut_verification) {
      conditions.push(`statut_verification = $${paramIndex++}`);
      params.push(filters.statut_verification);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      conditions.push(`(nom_fichier ILIKE $${paramIndex} OR reference ILIKE $${paramIndex})`);
      params.push(`%${filters.search.trim()}%`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM documents ${whereClause} ORDER BY created_at DESC;`;

    const res = await this.dbQuery<any>(sql, params);
    return res.rows.map((row) => this.mapRowToEntity(row));
  }

  async updateVerificationStatus(
    id: string,
    statut: 'VALIDE' | 'REJETE' | 'PURGE',
    motifRejet?: string | null
  ): Promise<DocumentEntity | null> {
    const sql = `
      UPDATE documents
      SET statut_verification = $2,
          storage_uri = CASE WHEN $2 = 'PURGE' THEN '' ELSE storage_uri END,
          metadata = CASE
            WHEN $2 = 'PURGE' THEN metadata || jsonb_build_object(
              'motif_purge', $3::text,
              'motif_rejet', $3::text,
              'date_purge', CURRENT_TIMESTAMP,
              'date_verification', CURRENT_TIMESTAMP
            )
            WHEN $3::text IS NOT NULL THEN metadata || jsonb_build_object('motif_rejet', $3::text, 'date_verification', CURRENT_TIMESTAMP)
            ELSE metadata || jsonb_build_object('date_verification', CURRENT_TIMESTAMP)
          END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *;
    `;

    const res = await this.dbQuery<any>(sql, [id, statut, motifRejet || null]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }
}

export const documentsRepository = new DocumentsRepository();
