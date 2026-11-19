-- =============================================================================
-- Migration 010 : Table des états des lieux (Entrée & Sortie)
--
-- PubliLoc — Architecture & Réalisation : LTechnologie & Conseil
-- Conforme Phase 11 :
-- - Liaison stricte à reservation_id (ON DELETE RESTRICT pour traçabilité juridique)
-- - Type ENTREE ou SORTIE
-- - Date de réalisation et agent municipal assermenté (realise_par_user_id)
-- - Échelle objective d'état général (EXCELLENT, BON, SATISFAISANT, DEGRADE, MAUVAIS)
-- - Commentaires textuels complémentaires
-- - Liste structurée de dégradations en JSONB
-- - Unicité stricte (reservation_id, type) interdisant tout doublon
-- =============================================================================

CREATE TABLE IF NOT EXISTS etats_des_lieux (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    type VARCHAR(10) NOT NULL CHECK (type IN ('ENTREE', 'SORTIE')),
    date_realisation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    realise_par_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    etat_general VARCHAR(20) NOT NULL CHECK (etat_general IN ('EXCELLENT', 'BON', 'SATISFAISANT', 'DEGRADE', 'MAUVAIS')),
    commentaires TEXT,
    degradations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_etats_des_lieux_reservation_type UNIQUE (reservation_id, type),
    CONSTRAINT check_etats_des_lieux_degradations_is_array CHECK (jsonb_typeof(degradations) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_etats_des_lieux_reservation ON etats_des_lieux(reservation_id);
CREATE INDEX IF NOT EXISTS idx_etats_des_lieux_agent ON etats_des_lieux(realise_par_user_id);
CREATE INDEX IF NOT EXISTS idx_etats_des_lieux_date ON etats_des_lieux(date_realisation);
