/**
 * =============================================================================
 * PubliLoc — Module Cache Tuiles OpenStreetMap (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Modélisation du cache de tuiles cartographiques avec persistance IDocumentStorage.
 * =============================================================================
 */

export interface TileCacheEntry {
  z: number;
  x: number;
  y: number;
  storage_uri: string;
  taille_octets: number;
  checksum_sha256: string | null;
  cached_at: Date;
}

export interface CreateTileCacheInput {
  z: number;
  x: number;
  y: number;
  storage_uri: string;
  taille_octets: number;
  checksum_sha256?: string | null;
  cached_at?: Date;
}

export interface TileCacheStats {
  totalTiles: number;
  totalSizeBytes: number;
  oldestCachedAt: Date | null;
  newestCachedAt: Date | null;
}

export interface TileResult {
  buffer: Buffer;
  mimeType: string;
  fromCache: boolean;
  cachedAt: Date;
}

export interface PurgeResult {
  purgedCount: number;
  freedBytes: number;
}
