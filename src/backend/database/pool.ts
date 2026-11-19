import { Pool, QueryResult, QueryResultRow } from 'pg';
import { getDatabaseConfig } from '../config/database.config';
import { logger } from '../utils/logger';
import { DatabaseError } from '../errors/app-error';

declare global {
  // Global cache for Next.js hot reload / serverless warm containers
  var _publilocPgPool: Pool | undefined;
}

/**
 * Returns or creates the singleton PostgreSQL Pool instance.
 * Lazy initialization ensures no eager crashes on module import.
 */
export function getPool(): Pool {
  if (!global._publilocPgPool) {
    const config = getDatabaseConfig();
    global._publilocPgPool = new Pool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
      password: config.password,
      ssl: config.ssl,
      max: config.max,
      idleTimeoutMillis: config.idleTimeoutMillis,
      connectionTimeoutMillis: config.connectionTimeoutMillis,
    });

    global._publilocPgPool.on('error', (err: Error) => {
      logger.error('Unexpected error on idle PostgreSQL client', {
        context: 'DatabasePool',
        error: err,
      });
    });

    logger.info('PostgreSQL connection pool initialized', {
      context: 'DatabasePool',
      meta: {
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        maxClients: config.max,
      },
    });
  }

  return global._publilocPgPool;
}

/**
 * Executes a parameterized SQL query safely through the pool.
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
  correlationId?: string,
): Promise<QueryResult<T>> {
  const start = Date.now();
  const pool = getPool();
  try {
    const res = await pool.query<T>(text, params);
    const duration = Date.now() - start;
    logger.debug('Executed database query', {
      correlationId,
      context: 'DatabaseQuery',
      meta: { durationMs: duration, rowCount: res.rowCount },
    });
    return res;
  } catch (error: unknown) {
    const duration = Date.now() - start;
    logger.error('Database query execution error', {
      correlationId,
      context: 'DatabaseQuery',
      meta: { durationMs: duration },
      error: error instanceof Error ? error : new Error(String(error)),
    });
    throw new DatabaseError('Failed to execute database query', { cause: error });
  }
}

/**
 * Health check probe to verify PostgreSQL connectivity.
 * Returns connection latency in milliseconds, or false if unreachable.
 */
export async function pingDatabase(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const start = Date.now();
  try {
    const pool = getPool();
    await pool.query('SELECT 1 as health_check');
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Database ping failed',
    };
  }
}

/**
 * Graceful shutdown of the database pool.
 */
export async function closePool(): Promise<void> {
  if (global._publilocPgPool) {
    await global._publilocPgPool.end();
    global._publilocPgPool = undefined;
    logger.info('PostgreSQL connection pool closed', { context: 'DatabasePool' });
  }
}
