/**
 * =============================================================================
 * PubliLoc — Module Cache Tuiles OpenStreetMap (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Persistance des métadonnées du cache cartographique dans osm_tile_cache.
 * =============================================================================
 */

import { query } from '../../database/pool';
import { logger } from '../../utils/logger';
import {
  TileCacheEntry,
  CreateTileCacheInput,
  TileCacheStats,
} from './tiles.types';

export interface ITileCacheRepository {
  findByCoordinates(z: number, x: number, y: number): Promise<TileCacheEntry | null>;
  save(entry: CreateTileCacheInput): Promise<TileCacheEntry>;
  deleteByCoordinates(z: number, x: number, y: number): Promise<void>;
  deleteAll(): Promise<TileCacheEntry[]>;
  getStats(): Promise<TileCacheStats>;
}

export class TileCacheRepository implements ITileCacheRepository {
  // Mémoire cache de secours si PostgreSQL n'est pas accessible en environnement de test
  private memoryFallback: Map<string, TileCacheEntry> = new Map();

  constructor(private dbQuery: typeof query = query) {}

  private getCoordKey(z: number, x: number, y: number): string {
    return `${z}/${x}/${y}`;
  }

  private mapRowToEntry(row: any): TileCacheEntry {
    return {
      z: Number(row.z),
      x: Number(row.x),
      y: Number(row.y),
      storage_uri: row.storage_uri,
      taille_octets: Number(row.taille_octets),
      checksum_sha256: row.checksum_sha256 ?? null,
      cached_at: new Date(row.cached_at),
    };
  }

  async findByCoordinates(z: number, x: number, y: number): Promise<TileCacheEntry | null> {
    try {
      const sql = `
        SELECT z, x, y, storage_uri, taille_octets, checksum_sha256, cached_at
        FROM osm_tile_cache
        WHERE z = $1 AND x = $2 AND y = $3
        LIMIT 1;
      `;
      const res = await this.dbQuery<any>(sql, [z, x, y]);
      if (res.rows.length > 0) {
        return this.mapRowToEntry(res.rows[0]);
      }
      return null;
    } catch (err: unknown) {
      logger.debug('Recherche en base impossible, utilisation du cache mémoire de secours', {
        context: 'TileCacheRepository.findByCoordinates',
        meta: { z, x, y, error: err instanceof Error ? err.message : String(err) },
      });
      const key = this.getCoordKey(z, x, y);
      return this.memoryFallback.get(key) ?? null;
    }
  }

  async save(entry: CreateTileCacheInput): Promise<TileCacheEntry> {
    const cachedAt = entry.cached_at ?? new Date();
    try {
      const sql = `
        INSERT INTO osm_tile_cache (
          z, x, y, storage_uri, taille_octets, checksum_sha256, cached_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7
        )
        ON CONFLICT (z, x, y) DO UPDATE SET
          storage_uri = EXCLUDED.storage_uri,
          taille_octets = EXCLUDED.taille_octets,
          checksum_sha256 = EXCLUDED.checksum_sha256,
          cached_at = EXCLUDED.cached_at
        RETURNING *;
      `;
      const res = await this.dbQuery<any>(sql, [
        entry.z,
        entry.x,
        entry.y,
        entry.storage_uri,
        entry.taille_octets,
        entry.checksum_sha256 ?? null,
        cachedAt,
      ]);

      const saved = this.mapRowToEntry(res.rows[0]);
      this.memoryFallback.set(this.getCoordKey(entry.z, entry.x, entry.y), saved);
      return saved;
    } catch (err: unknown) {
      logger.debug('Écriture en base impossible, enregistrement en mémoire de secours', {
        context: 'TileCacheRepository.save',
        meta: { entry, error: err instanceof Error ? err.message : String(err) },
      });
      const saved: TileCacheEntry = {
        z: entry.z,
        x: entry.x,
        y: entry.y,
        storage_uri: entry.storage_uri,
        taille_octets: entry.taille_octets,
        checksum_sha256: entry.checksum_sha256 ?? null,
        cached_at: cachedAt,
      };
      this.memoryFallback.set(this.getCoordKey(entry.z, entry.x, entry.y), saved);
      return saved;
    }
  }

  async deleteByCoordinates(z: number, x: number, y: number): Promise<void> {
    const key = this.getCoordKey(z, x, y);
    this.memoryFallback.delete(key);
    try {
      await this.dbQuery('DELETE FROM osm_tile_cache WHERE z = $1 AND x = $2 AND y = $3', [
        z,
        x,
        y,
      ]);
    } catch (err: unknown) {
      logger.debug('Suppression en base impossible', {
        context: 'TileCacheRepository.deleteByCoordinates',
        meta: { z, x, y, error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  async deleteAll(): Promise<TileCacheEntry[]> {
    const memoryEntries = Array.from(this.memoryFallback.values());
    this.memoryFallback.clear();

    try {
      const res = await this.dbQuery<any>(
        'DELETE FROM osm_tile_cache RETURNING z, x, y, storage_uri, taille_octets, checksum_sha256, cached_at;'
      );
      if (res.rows.length > 0) {
        return res.rows.map((row: any) => this.mapRowToEntry(row));
      }
      return memoryEntries;
    } catch (err: unknown) {
      logger.debug('Purge en base impossible, purge mémoire de secours', {
        context: 'TileCacheRepository.deleteAll',
        meta: { error: err instanceof Error ? err.message : String(err) },
      });
      return memoryEntries;
    }
  }

  async getStats(): Promise<TileCacheStats> {
    try {
      const sql = `
        SELECT 
          COUNT(*)::int AS total_tiles,
          COALESCE(SUM(taille_octets), 0)::bigint AS total_size_bytes,
          MIN(cached_at) AS oldest_cached_at,
          MAX(cached_at) AS newest_cached_at
        FROM osm_tile_cache;
      `;
      const res = await this.dbQuery<any>(sql);
      const row = res.rows[0];
      return {
        totalTiles: Number(row?.total_tiles || 0),
        totalSizeBytes: Number(row?.total_size_bytes || 0),
        oldestCachedAt: row?.oldest_cached_at ? new Date(row.oldest_cached_at) : null,
        newestCachedAt: row?.newest_cached_at ? new Date(row.newest_cached_at) : null,
      };
    } catch (err: unknown) {
      logger.debug('Statistiques en base impossibles, calcul sur mémoire de secours', {
        context: 'TileCacheRepository.getStats',
        meta: { error: err instanceof Error ? err.message : String(err) },
      });
      const entries = Array.from(this.memoryFallback.values());
      const totalTiles = entries.length;
      const totalSizeBytes = entries.reduce((acc, e) => acc + e.taille_octets, 0);
      let oldestCachedAt: Date | null = null;
      let newestCachedAt: Date | null = null;

      for (const e of entries) {
        if (!oldestCachedAt || e.cached_at < oldestCachedAt) oldestCachedAt = e.cached_at;
        if (!newestCachedAt || e.cached_at > newestCachedAt) newestCachedAt = e.cached_at;
      }

      return {
        totalTiles,
        totalSizeBytes,
        oldestCachedAt,
        newestCachedAt,
      };
    }
  }
}

export const tileCacheRepository = new TileCacheRepository();
