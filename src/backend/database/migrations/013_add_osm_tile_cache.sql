-- =============================================================================
-- Migration 013 : Table dédiée pour le cache des tuiles OpenStreetMap
--
-- PubliLoc — Architecture & Réalisation : LTechnologie & Conseil
-- Stocke les métadonnées et l'horodatage de mise en cache des tuiles cartographiques.
-- Persistance physique déléguée à l'implémentation active IDocumentStorage.
-- =============================================================================

CREATE TABLE IF NOT EXISTS osm_tile_cache (
    z INT NOT NULL,
    x INT NOT NULL,
    y INT NOT NULL,
    storage_uri VARCHAR(500) NOT NULL,
    taille_octets INT NOT NULL DEFAULT 0,
    checksum_sha256 VARCHAR(64),
    cached_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (z, x, y)
);

CREATE INDEX IF NOT EXISTS idx_osm_tile_cache_cached_at
ON osm_tile_cache (cached_at);

CREATE INDEX IF NOT EXISTS idx_osm_tile_cache_storage_uri
ON osm_tile_cache (storage_uri);
