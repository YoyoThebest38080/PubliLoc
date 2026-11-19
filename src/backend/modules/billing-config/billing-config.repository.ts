/**
 * =============================================================================
 * PubliLoc — Module Configuration Facturation & Paiement (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Ligne unique (id = 1) de commune_config (Migration 005)
 * =============================================================================
 */

import { query } from '../../database/pool';
import { BillingConfigEntity } from './billing-config.types';

export interface AuditLogParams {
  userId: string | null;
  action: string;
  entiteType: string;
  entiteId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface IBillingConfigRepository {
  getConfig(): Promise<BillingConfigEntity | null>;
  update(
    fields: {
      paiement_en_ligne_actif?: boolean;
      suivi_paiements_actif?: boolean;
      facturation_electronique_active?: boolean;
      pdp_configuration?: Record<string, unknown>;
      updated_by_user_id?: string | null;
    }
  ): Promise<BillingConfigEntity | null>;
  recordAuditLog(params: AuditLogParams): Promise<void>;
}

export class BillingConfigRepository implements IBillingConfigRepository {
  /**
   * Lit les quatre champs de facturation/paiement sur la ligne unique de commune_config (id = 1)
   */
  async getConfig(): Promise<BillingConfigEntity | null> {
    const res = await query<BillingConfigEntity>(
      `SELECT 
         id, 
         paiement_en_ligne_actif, 
         suivi_paiements_actif, 
         facturation_electronique_active, 
         pdp_configuration, 
         updated_at, 
         updated_by_user_id
       FROM commune_config 
       WHERE id = 1 
       LIMIT 1;`
    );
    return res.rows[0] || null;
  }

  /**
   * Met à jour partiellement les champs de configuration de facturation/paiement (id = 1)
   */
  async update(fields: {
    paiement_en_ligne_actif?: boolean;
    suivi_paiements_actif?: boolean;
    facturation_electronique_active?: boolean;
    pdp_configuration?: Record<string, unknown>;
    updated_by_user_id?: string | null;
  }): Promise<BillingConfigEntity | null> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (fields.paiement_en_ligne_actif !== undefined) {
      setClauses.push(`paiement_en_ligne_actif = $${paramIndex}`);
      values.push(fields.paiement_en_ligne_actif);
      paramIndex++;
    }

    if (fields.suivi_paiements_actif !== undefined) {
      setClauses.push(`suivi_paiements_actif = $${paramIndex}`);
      values.push(fields.suivi_paiements_actif);
      paramIndex++;
    }

    if (fields.facturation_electronique_active !== undefined) {
      setClauses.push(`facturation_electronique_active = $${paramIndex}`);
      values.push(fields.facturation_electronique_active);
      paramIndex++;
    }

    if (fields.pdp_configuration !== undefined) {
      setClauses.push(`pdp_configuration = $${paramIndex}`);
      values.push(JSON.stringify(fields.pdp_configuration));
      paramIndex++;
    }

    if (fields.updated_by_user_id !== undefined) {
      setClauses.push(`updated_by_user_id = $${paramIndex}`);
      values.push(fields.updated_by_user_id);
      paramIndex++;
    }

    if (setClauses.length === 0) {
      return this.getConfig();
    }

    setClauses.push('updated_at = CURRENT_TIMESTAMP');

    const sql = `
      UPDATE commune_config
      SET ${setClauses.join(', ')}
      WHERE id = 1
      RETURNING 
        id, 
        paiement_en_ligne_actif, 
        suivi_paiements_actif, 
        facturation_electronique_active, 
        pdp_configuration, 
        updated_at, 
        updated_by_user_id;
    `;

    const res = await query<BillingConfigEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Journalise l'action administrative dans la table audit_logs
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
      ]
    );
  }
}

export const billingConfigRepository = new BillingConfigRepository();
