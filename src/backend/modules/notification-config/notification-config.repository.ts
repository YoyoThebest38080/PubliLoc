/**
 * =============================================================================
 * PubliLoc — Module Configuration Notifications (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Ligne unique (id = 1) de commune_config (Migration 007)
 * =============================================================================
 */

import { query } from '../../database/pool';
import { NotificationConfigEntity } from './notification-config.types';

export interface NotificationAuditLogParams {
  userId: string | null;
  action: string;
  entiteType: string;
  entiteId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface INotificationConfigRepository {
  getConfig(): Promise<NotificationConfigEntity | null>;
  update(fields: {
    notification_provider?: string;
    notification_config?: Record<string, unknown>;
    updated_by_user_id?: string | null;
  }): Promise<NotificationConfigEntity | null>;
  recordAuditLog(params: NotificationAuditLogParams): Promise<void>;
}

export class NotificationConfigRepository implements INotificationConfigRepository {
  /**
   * Lit la configuration de notification sur la ligne unique de commune_config (id = 1)
   */
  async getConfig(): Promise<NotificationConfigEntity | null> {
    const res = await query<NotificationConfigEntity>(
      `SELECT 
         id, 
         notification_provider, 
         notification_config, 
         updated_at, 
         updated_by_user_id
       FROM commune_config 
       WHERE id = 1 
       LIMIT 1;`,
    );
    return res.rows[0] || null;
  }

  /**
   * Met à jour partiellement la configuration de notification (id = 1)
   */
  async update(fields: {
    notification_provider?: string;
    notification_config?: Record<string, unknown>;
    updated_by_user_id?: string | null;
  }): Promise<NotificationConfigEntity | null> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (fields.notification_provider !== undefined) {
      setClauses.push(`notification_provider = $${paramIndex}`);
      values.push(fields.notification_provider);
      paramIndex++;
    }

    if (fields.notification_config !== undefined) {
      setClauses.push(`notification_config = $${paramIndex}`);
      values.push(JSON.stringify(fields.notification_config));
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
        notification_provider, 
        notification_config, 
        updated_at, 
        updated_by_user_id;
    `;

    const res = await query<NotificationConfigEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Consigne l'opération administrative dans la table audit_logs
   */
  async recordAuditLog(params: NotificationAuditLogParams): Promise<void> {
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

export const notificationConfigRepository = new NotificationConfigRepository();
