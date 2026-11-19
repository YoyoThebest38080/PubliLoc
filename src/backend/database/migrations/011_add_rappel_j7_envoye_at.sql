-- =============================================================================
-- Migration 011 : Ajout du champ de traçabilité rappel_j7_envoye_at
--
-- PubliLoc — Architecture & Réalisation : LTechnologie & Conseil
-- Permet de tracer l'envoi du rappel automatique à J-7 et de garantir
-- l'idempotence stricte des notifications même en cas de déclenchements multiples.
-- =============================================================================

ALTER TABLE reservations
ADD COLUMN IF NOT EXISTS rappel_j7_envoye_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_reservations_rappel_j7
ON reservations (rappel_j7_envoye_at)
WHERE (statut = 'VALIDEE');
