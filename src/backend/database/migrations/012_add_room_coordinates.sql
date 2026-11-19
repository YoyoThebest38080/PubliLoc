-- =============================================================================
-- Migration 012 : Ajout des coordonnées géographiques (latitude, longitude) sur rooms
--
-- PubliLoc — Architecture & Réalisation : LTechnologie & Conseil
-- Permet la géolocalisation et l'affichage des salles communales sur carte OpenStreetMap.
-- =============================================================================

ALTER TABLE rooms
ADD COLUMN IF NOT EXISTS latitude NUMERIC,
ADD COLUMN IF NOT EXISTS longitude NUMERIC;

CREATE INDEX IF NOT EXISTS idx_rooms_coordinates
ON rooms (latitude, longitude)
WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
