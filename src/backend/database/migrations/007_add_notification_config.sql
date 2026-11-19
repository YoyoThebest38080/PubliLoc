-- =============================================================================
-- PubliLoc — Migration 007 : Configuration des Notifications Automatiques
-- 
-- Conception, Architecture & Réalisation : LTechnologie & Conseil
-- Table cible : commune_config (singleton id = 1)
-- Objectif : Stockage pérenne du fournisseur actif et des paramètres de notification
-- =============================================================================

BEGIN;

-- 1. Ajout de la colonne pour le fournisseur actif de notification (défaut : 'log')
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS notification_provider VARCHAR(50) NOT NULL DEFAULT 'log';

-- 2. Ajout de la colonne pour la configuration technique du fournisseur (JSONB)
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS notification_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Métadonnées documentaires du schéma
COMMENT ON COLUMN commune_config.notification_provider IS 'Fournisseur actif pour l''envoi des notifications (ex: log, smtp, etc.).';
COMMENT ON COLUMN commune_config.notification_config IS 'Configuration technique souple du fournisseur de notification au format JSONB.';

COMMIT;
