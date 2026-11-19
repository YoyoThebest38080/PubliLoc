-- ============================================================================
-- Migration 003: Création de la séquence reservation_reference_seq
-- ============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (CREATE SEQUENCE IF NOT EXISTS)
-- - Objectif : Génération strictement incrémentale et sans collision des
--   références de dossiers de réservation au format RES-YYYY-XXXXXX
-- ============================================================================

BEGIN;

CREATE SEQUENCE IF NOT EXISTS reservation_reference_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

COMMENT ON SEQUENCE reservation_reference_seq IS 'Séquence incrémentale dédiée à la génération sans collision des références de dossiers de réservation PubliLoc (RES-YYYY-XXXXXX).';

COMMIT;
