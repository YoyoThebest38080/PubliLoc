import { env, isProduction } from './env.config';

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password?: string;
  ssl: boolean | { rejectUnauthorized: boolean };
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

export function getDatabaseConfig(): DatabaseConfig {
  const isUnixSocket = env.PGHOST.startsWith('/');

  return {
    host: env.PGHOST,
    port: env.PGPORT,
    database: env.PGDATABASE,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    ssl: !isUnixSocket && env.PGSSL ? { rejectUnauthorized: isProduction() } : false,
    max: env.PGPOOL_MAX,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: env.PG_CONNECTION_TIMEOUT_MS,
  };
}
