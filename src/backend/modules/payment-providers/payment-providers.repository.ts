/**
 * =============================================================================
 * PubliLoc — Module Prestataires de Paiement (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table catalogue payment_providers (Migration 005)
 * =============================================================================
 */

import { query } from '../../database/pool';
import { PaymentProviderEntity } from './payment-providers.types';

export interface AuditLogParams {
  userId: string | null;
  action: string;
  entiteType: string;
  entiteId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface QueryableClient {
  query: typeof query;
}

export interface IPaymentProvidersRepository {
  findAll(): Promise<PaymentProviderEntity[]>;
  findById(id: string): Promise<PaymentProviderEntity | null>;
  findByCode(code: string, txClient?: QueryableClient): Promise<PaymentProviderEntity | null>;
  update(
    id: string,
    fields: { actif?: boolean; configuration?: Record<string, unknown> },
  ): Promise<PaymentProviderEntity | null>;
  recordAuditLog(params: AuditLogParams): Promise<void>;
}

export class PaymentProvidersRepository implements IPaymentProvidersRepository {
  /**
   * Retourne l'ensemble du catalogue des prestataires de paiement ordonnés par code
   */
  async findAll(): Promise<PaymentProviderEntity[]> {
    const res = await query<PaymentProviderEntity>(
      'SELECT * FROM payment_providers ORDER BY code ASC;',
    );
    return res.rows;
  }

  /**
   * Récupère un prestataire spécifique par son identifiant unique UUID
   */
  async findById(id: string): Promise<PaymentProviderEntity | null> {
    const res = await query<PaymentProviderEntity>(
      'SELECT * FROM payment_providers WHERE id = $1 LIMIT 1;',
      [id],
    );
    return res.rows[0] || null;
  }

  /**
   * Récupère un prestataire spécifique par son code catalogue (ex: 'PAYFIP')
   */
  async findByCode(
    code: string,
    txClient?: QueryableClient,
  ): Promise<PaymentProviderEntity | null> {
    const execQuery = txClient ? txClient.query.bind(txClient) : query;
    const res = await execQuery<PaymentProviderEntity>(
      'SELECT * FROM payment_providers WHERE code = $1 LIMIT 1;',
      [code],
    );
    return res.rows[0] || null;
  }

  /**
   * Met à jour l'activation et/ou la configuration d'un prestataire existant
   */
  async update(
    id: string,
    fields: { actif?: boolean; configuration?: Record<string, unknown> },
  ): Promise<PaymentProviderEntity | null> {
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
      UPDATE payment_providers
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING *;
    `;

    const res = await query<PaymentProviderEntity>(sql, values);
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

export const paymentProvidersRepository = new PaymentProvidersRepository();
