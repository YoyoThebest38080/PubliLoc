-- =============================================================================
-- PubliLoc — Migration 021 : Réservations récurrentes et séries
--
-- Conception, Architecture & Réalisation : LTechnologie & Conseil
-- Prise en charge des séries récurrentes (hebdomadaires, mensuelles)
-- avec rattachement d'occurrences individuelles et gestion fine des conflits
-- =============================================================================

-- 1. Table principale des séries de réservations
CREATE TABLE IF NOT EXISTS reservation_series (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(50) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    titre VARCHAR(255) NOT NULL,
    nature_evenement VARCHAR(100) NOT NULL DEFAULT 'REUNION',
    nombre_personnes_attendu INT,
    frequence VARCHAR(20) NOT NULL CHECK (frequence IN ('HEBDOMADAIRE', 'MENSUELLE')),
    intervalle INT NOT NULL DEFAULT 1 CHECK (intervalle >= 1),
    date_debut_serie TIMESTAMPTZ NOT NULL,
    date_fin_serie TIMESTAMPTZ NULL,
    occurrences_demandees INT NULL,
    occurrences_creees INT NOT NULL DEFAULT 0,
    statut_serie VARCHAR(30) NOT NULL DEFAULT 'EN_ATTENTE_INSTRUCTION' CHECK (
        statut_serie IN ('EN_ATTENTE_INSTRUCTION', 'VALIDEE', 'REFUSEE', 'ANNULEE', 'TERMINEE')
    ),
    decision_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    date_decision TIMESTAMPTZ NULL,
    motif_refus TEXT NULL,
    motif_annulation TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reservation_series_user ON reservation_series(user_id);
CREATE INDEX IF NOT EXISTS idx_reservation_series_statut ON reservation_series(statut_serie);
CREATE INDEX IF NOT EXISTS idx_reservation_series_dates ON reservation_series(date_debut_serie, date_fin_serie);

-- 2. Rattachement des réservations individuelles à une série
ALTER TABLE reservations
    ADD COLUMN IF NOT EXISTS serie_id UUID REFERENCES reservation_series(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS occurrence_index INT NULL CHECK (occurrence_index >= 1);

CREATE INDEX IF NOT EXISTS idx_reservations_serie_id ON reservations(serie_id);
CREATE INDEX IF NOT EXISTS idx_reservations_serie_occurrence ON reservations(serie_id, occurrence_index);

-- 3. Séquence PostgreSQL pour la référence unique incrémentale des séries (SER-YYYY-XXXXXX)
CREATE SEQUENCE IF NOT EXISTS reservation_series_reference_seq START 1;

COMMENT ON TABLE reservation_series IS 'Séries récurrentes de réservations communales (hebdomadaires ou mensuelles).';
COMMENT ON COLUMN reservations.serie_id IS 'Identifiant de la série de réservation parente le cas échéant.';
COMMENT ON COLUMN reservations.occurrence_index IS 'Numéro d’occurrence dans la série (1, 2, 3...).';
