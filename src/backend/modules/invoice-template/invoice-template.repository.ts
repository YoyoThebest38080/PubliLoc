/**
 * =============================================================================
 * PubliLoc — Module Gabarit de Facturation (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table singleton invoice_template_config (id = 1)
 * =============================================================================
 */

import { query } from '../../database/pool';
import { InvoiceTemplateConfigEntity } from './invoice-template.types';

export interface AuditLogParams {
  userId: string | null;
  action: string;
  entiteType: string;
  entiteId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface IInvoiceTemplateRepository {
  getTemplateConfig(): Promise<InvoiceTemplateConfigEntity | null>;
  updateTemplateConfig(
    fields: Partial<Omit<InvoiceTemplateConfigEntity, 'id' | 'updated_at'>>,
  ): Promise<InvoiceTemplateConfigEntity>;
  documentExists(documentId: string): Promise<boolean>;
  recordAuditLog(params: AuditLogParams): Promise<void>;
}

export class InvoiceTemplateRepository implements IInvoiceTemplateRepository {
  /**
   * Lecture de la ligne unique du gabarit de facturation (id = 1)
   */
  async getTemplateConfig(): Promise<InvoiceTemplateConfigEntity | null> {
    const res = await query<InvoiceTemplateConfigEntity>(
      'SELECT * FROM invoice_template_config WHERE id = 1 LIMIT 1;',
    );
    return res.rows[0] || null;
  }

  /**
   * Mise à jour atomique des champs autorisés du gabarit (id = 1)
   */
  async updateTemplateConfig(
    fields: Partial<Omit<InvoiceTemplateConfigEntity, 'id' | 'updated_at'>>,
  ): Promise<InvoiceTemplateConfigEntity> {
    const entries = Object.entries(fields);

    if (entries.length === 0) {
      const current = await this.getTemplateConfig();
      if (!current) {
        throw new Error('Gabarit de facturation introuvable en base de données');
      }
      return current;
    }

    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    for (const [column, value] of entries) {
      setClauses.push(`${column} = $${paramIndex}`);
      values.push(value);
      paramIndex++;
    }

    setClauses.push('updated_at = CURRENT_TIMESTAMP');

    const sql = `
      UPDATE invoice_template_config
      SET ${setClauses.join(', ')}
      WHERE id = 1
      RETURNING *;
    `;

    const res = await query<InvoiceTemplateConfigEntity>(sql, values);
    if (!res.rows[0]) {
      throw new Error('Impossible de mettre à jour le gabarit de facturation (id = 1 introuvable)');
    }
    return res.rows[0];
  }

  /**
   * Vérifie si un document existe dans la table `documents`
   */
  async documentExists(documentId: string): Promise<boolean> {
    const res = await query<{ exists: number }>(
      'SELECT 1 AS exists FROM documents WHERE id = $1 LIMIT 1;',
      [documentId],
    );
    return res.rows.length > 0;
  }

  /**
   * Enregistre une entrée dans le journal d'audit réglementaire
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

export const invoiceTemplateRepository = new InvoiceTemplateRepository();
