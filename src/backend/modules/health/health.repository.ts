import { pingDatabase, query } from '../../database/pool';

export interface DatabaseHealthResult {
  ok: boolean;
  latencyMs?: number;
  tablesAccessible?: boolean;
  error?: string;
}

export interface IHealthRepository {
  checkDatabaseHealth(): Promise<DatabaseHealthResult>;
}

export class HealthRepository implements IHealthRepository {
  async checkDatabaseHealth(): Promise<DatabaseHealthResult> {
    const ping = await pingDatabase();
    if (!ping.ok) {
      return { ok: false, error: ping.error };
    }

    try {
      // Check accessibility of critical configuration table
      await query('SELECT 1 FROM commune_config WHERE id = 1');
      return { ok: true, latencyMs: ping.latencyMs, tablesAccessible: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        ok: true,
        latencyMs: ping.latencyMs,
        tablesAccessible: false,
        error: `Table commune_config inaccessible: ${errorMsg}`,
      };
    }
  }
}

export const healthRepository = new HealthRepository();
