/**
 * =============================================================================
 * PubliLoc — Module Plateformes de Dématérialisation Partenaires (PDP / PPF)
 * (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table catalogue pdp_providers (Migration 018)
 * =============================================================================
 */

import { query } from '../../database/pool';
import { PdpProviderEntity } from './pdp-providers.types';

export interface AuditLogParams {
  userId: string | null;
  action: string;
  entiteType: string;
  entiteId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface IPdpProvidersRepository {
  findAll(): Promise<PdpProviderEntity[]>;
  findById(id: string): Promise<PdpProviderEntity | null>;
  findByCode(code: string): Promise<PdpProviderEntity | null>;
  findActiveProviders(): Promise<PdpProviderEntity[]>;
  update(
    id: string,
    fields: { actif?: boolean; configuration?: Record<string, unknown> },
  ): Promise<PdpProviderEntity | null>;
  recordAuditLog(params: AuditLogParams): Promise<void>;
}

export class PdpProvidersRepository implements IPdpProvidersRepository {
  /**
   * Retourne l'ensemble du catalogue des plateformes PDP ordonnées par code
   * avec CHORUS_PRO positionné en tête par convention d'importance légale
   */
  async findAll(): Promise<PdpProviderEntity[]> {
    const res = await query<PdpProviderEntity>(`
      SELECT * FROM pdp_providers 
      ORDER BY 
        CASE WHEN code = 'CHORUS_PRO' THEN 0 ELSE 1 END ASC,
        code ASC;
    `);
    return res.rows;
  }

  /**
   * Récupère une plateforme PDP spécifique par son identifiant unique UUID
   */
  async findById(id: string): Promise<PdpProviderEntity | null> {
    const res = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1 LIMIT 1;',
      [id],
    );
    return res.rows[0] || null;
  }

  /**
   * Récupère une plateforme PDP par son code (ex: 'CHORUS_PRO')
   */
  async findByCode(code: string): Promise<PdpProviderEntity | null> {
    const res = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE code = $1 LIMIT 1;',
      [code],
    );
    return res.rows[0] || null;
  }

  /**
   * Récupère la liste des plateformes PDP actuellement actives
   */
  async findActiveProviders(): Promise<PdpProviderEntity[]> {
    const res = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE actif = TRUE ORDER BY code ASC;',
    );
    return res.rows;
  }

  /**
   * Met à jour l'activation et/ou la configuration d'une plateforme PDP existante
   */
  async update(
    id: string,
    fields: { actif?: boolean; configuration?: Record<string, unknown> },
  ): Promise<PdpProviderEntity | null> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (fields.actif !== undefined) {
      setClauses.push(`actif = $${paramIndex}`);
      values.push(fields.actif);
      paramIndex++;
    }

    if (fields.configuration !== undefined) {
      setClauses.push(`configuration = $${paramIndex}`);
      values.push(JSON.stringify(fields.configuration));
      paramIndex++;
    }

    if (setClauses.length === 0) {
      return this.findById(id);
    }

    setClauses.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    const sql = `
      UPDATE pdp_providers
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING *;
    `;

    const res = await query<PdpProviderEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Journalise une action administrative dans la table audit_logs
   */
  async recordAuditLog(params: AuditLogParams): Promise<void> {
    await query(
      `INSERT INTO audit_logs (
         action, entite_type, entite_id, user_id, details, ip_address, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        params.action,
        params.entiteType,
        params.entiteId,
        params.userId,
        JSON.stringify(params.details),
        params.ipAddress || '127.0.0.1',
        params.userAgent || 'PubliLoc API',
      ],
    );
  }
}

export const pdpProvidersRepository = new PdpProvidersRepository();
