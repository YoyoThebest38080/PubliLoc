-- =============================================================================
-- Migration 014 : Support et optimisation des tâches techniques (Étape 12)
--
-- PubliLoc — Architecture & Réalisation : LTechnologie & Conseil
-- - Assouplissement de la clé étrangère damage_id pour permettre le rattachement
--   direct aux constats de dégradations issus des états des lieux (JSONB / UUID)
-- - Indexation ciblée pour l'affichage filtré et les déclencheurs automatiques
-- =============================================================================

-- Assouplissement de la clé étrangère sur damage_id
ALTER TABLE technical_tasks DROP CONSTRAINT IF EXISTS technical_tasks_damage_id_fkey;

-- Indexation complémentaire pour les performances de filtrage et jointure
CREATE INDEX IF NOT EXISTS idx_tech_tasks_reservation_id ON technical_tasks(reservation_id);
CREATE INDEX IF NOT EXISTS idx_tech_tasks_room_id ON technical_tasks(room_id);
CREATE INDEX IF NOT EXISTS idx_tech_tasks_damage_id ON technical_tasks(damage_id);
CREATE INDEX IF NOT EXISTS idx_tech_tasks_type ON technical_tasks(type);
CREATE INDEX IF NOT EXISTS idx_tech_tasks_date_echeance ON technical_tasks(date_echeance);
