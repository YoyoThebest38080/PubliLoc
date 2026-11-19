import { query } from '../../database/pool';
import { logger } from '../../utils/logger';
import { DbTheme } from '../../database/types/schema.types';

export interface ThemeAuditLogParams {
  action: string;
  entiteType: string;
  entiteId: string;
  userId?: string | null;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface IThemeRepository {
  getActiveThemeId(): Promise<string | null>;
  setActiveThemeId(
    themeId: string,
    updatedByUserId?: string | null
  ): Promise<{ active_theme_id: string; updated_at?: string } | null>;
  recordAuditLog(params: ThemeAuditLogParams): Promise<void>;
  getAllThemes(): Promise<DbTheme[]>;
  getThemeById(id: string): Promise<DbTheme | null>;
  createTheme(theme: {
    id: string;
    nom: string;
    description?: string | null;
    is_high_contrast?: boolean;
    is_default?: boolean;
    is_institutionnel?: boolean;
    variables_css: Record<string, unknown>;
  }): Promise<DbTheme>;
  updateTheme(
    id: string,
    updates: {
      nom?: string;
      description?: string | null;
      is_high_contrast?: boolean;
      variables_css?: Record<string, unknown>;
    }
  ): Promise<DbTheme | null>;
  deleteTheme(id: string): Promise<boolean>;
}

export class ThemeRepository implements IThemeRepository {
  /**
   * Retrieves active theme ID from PostgreSQL commune_config table.
   * Gracefully returns null if the query fails or no configuration row exists.
   */
  async getActiveThemeId(): Promise<string | null> {
    try {
      const res = await query<{ active_theme_id: string }>(
        'SELECT active_theme_id FROM commune_config WHERE id = 1'
      );
      return res.rows[0]?.active_theme_id ?? null;
    } catch (err: unknown) {
      logger.warn('Error querying commune_config for active theme in PostgreSQL', {
        context: 'ThemeRepository',
        error: err instanceof Error ? err : new Error(String(err)),
      });
      return null;
    }
  }

  /**
   * Updates active theme ID in commune_config (row id = 1).
   */
  async setActiveThemeId(
    themeId: string,
    updatedByUserId?: string | null
  ): Promise<{ active_theme_id: string; updated_at?: string } | null> {
    const res = await query<{ active_theme_id: string; updated_at: string }>(
      `UPDATE commune_config
       SET active_theme_id = $1,
           updated_by_user_id = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = 1
       RETURNING active_theme_id, updated_at;`,
      [themeId, updatedByUserId || null]
    );
    return res.rows[0] ?? null;
  }

  /**
   * Records an audit log entry in audit_logs table.
   */
  async recordAuditLog(params: ThemeAuditLogParams): Promise<void> {
    await query(
      `INSERT INTO audit_logs (
         action, entite_type, entite_id, user_id, details, ip_address, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        params.action,
        params.entiteType,
        params.entiteId,
        params.userId || null,
        JSON.stringify(params.details),
        params.ipAddress || '127.0.0.1',
        params.userAgent || 'PubliLoc API',
      ]
    );
  }

  /**
   * Retrieves all themes from database.
   */
  async getAllThemes(): Promise<DbTheme[]> {
    const res = await query<DbTheme>(
      `SELECT id, nom, description, is_high_contrast, is_default, is_institutionnel, variables_css, created_at
       FROM themes
       ORDER BY is_institutionnel DESC, is_default DESC, created_at ASC, nom ASC`
    );
    return res.rows;
  }

  /**
   * Retrieves a theme by its unique identifier.
   */
  async getThemeById(id: string): Promise<DbTheme | null> {
    const res = await query<DbTheme>(
      `SELECT id, nom, description, is_high_contrast, is_default, is_institutionnel, variables_css, created_at
       FROM themes
       WHERE id = $1`,
      [id]
    );
    return res.rows[0] ?? null;
  }

  /**
   * Creates a new custom theme in database.
   */
  async createTheme(theme: {
    id: string;
    nom: string;
    description?: string | null;
    is_high_contrast?: boolean;
    is_default?: boolean;
    is_institutionnel?: boolean;
    variables_css: Record<string, unknown>;
  }): Promise<DbTheme> {
    const res = await query<DbTheme>(
      `INSERT INTO themes (
         id, nom, description, is_high_contrast, is_default, is_institutionnel, variables_css
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, nom, description, is_high_contrast, is_default, is_institutionnel, variables_css, created_at;`,
      [
        theme.id,
        theme.nom,
        theme.description || null,
        Boolean(theme.is_high_contrast),
        Boolean(theme.is_default),
        Boolean(theme.is_institutionnel),
        JSON.stringify(theme.variables_css),
      ]
    );
    return res.rows[0];
  }

  /**
   * Updates an existing theme.
   */
  async updateTheme(
    id: string,
    updates: {
      nom?: string;
      description?: string | null;
      is_high_contrast?: boolean;
      variables_css?: Record<string, unknown>;
    }
  ): Promise<DbTheme | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (updates.nom !== undefined) {
      fields.push(`nom = $${idx++}`);
      values.push(updates.nom);
    }
    if (updates.description !== undefined) {
      fields.push(`description = $${idx++}`);
      values.push(updates.description);
    }
    if (updates.is_high_contrast !== undefined) {
      fields.push(`is_high_contrast = $${idx++}`);
      values.push(updates.is_high_contrast);
    }
    if (updates.variables_css !== undefined) {
      fields.push(`variables_css = $${idx++}`);
      values.push(JSON.stringify(updates.variables_css));
    }

    if (fields.length === 0) {
      return this.getThemeById(id);
    }

    values.push(id);
    const res = await query<DbTheme>(
      `UPDATE themes
       SET ${fields.join(', ')}
       WHERE id = $${idx}
       RETURNING id, nom, description, is_high_contrast, is_default, is_institutionnel, variables_css, created_at;`,
      values
    );
    return res.rows[0] ?? null;
  }

  /**
   * Deletes a theme from database.
   */
  async deleteTheme(id: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM themes WHERE id = $1`,
      [id]
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export const themeRepository = new ThemeRepository();
