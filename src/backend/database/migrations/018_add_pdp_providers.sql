-- =============================================================================
-- Migration 018 : Catalogue des Plateformes de Dématérialisation Partenaires (PDP)
-- et Portail Public de Facturation (PPF / Chorus Pro)
-- =============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (IF NOT EXISTS, ON CONFLICT)
-- - Modèle calqué sur payment_providers (Migration 005 & 015)
-- - Migration sans perte de commune_config.pdp_configuration
-- =============================================================================

BEGIN;

-- 1. Création de la table catalogue des plateformes PDP
CREATE TABLE IF NOT EXISTS pdp_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    libelle VARCHAR(150) NOT NULL,
    actif BOOLEAN NOT NULL DEFAULT FALSE,
    configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE pdp_providers IS 'Catalogue des Plateformes de Dématérialisation Partenaires (PDP) et Portail Public de Facturation (Chorus Pro / PPF).';

CREATE INDEX IF NOT EXISTS idx_pdp_providers_actif ON pdp_providers(actif);

-- 2. Insertion des 7 plateformes cibles (inactives par défaut)
INSERT INTO pdp_providers (code, libelle, actif, configuration) VALUES
    ('CHORUS_PRO', 'Chorus Pro (Portail Public de Facturation / PPF)', FALSE, '{}'::jsonb),
    ('SERES', 'Seres (Docaposte - PDP n°0020)', FALSE, '{}'::jsonb),
    ('PENNYLANE', 'Pennylane', FALSE, '{}'::jsonb),
    ('TIIME', 'Tiime', FALSE, '{}'::jsonb),
    ('SELLSY', 'Sellsy', FALSE, '{}'::jsonb),
    ('INDY', 'Indy', FALSE, '{}'::jsonb),
    ('ODOO', 'Odoo', FALSE, '{}'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- 3. Migration sans perte de la configuration existante dans commune_config.pdp_configuration
DO $$
DECLARE
    curr_config JSONB;
    is_active BOOLEAN;
    target_code VARCHAR(50);
BEGIN
    SELECT pdp_configuration, facturation_electronique_active 
    INTO curr_config, is_active
    FROM commune_config 
    WHERE id = 1;

    IF curr_config IS NOT NULL AND curr_config <> '{}'::jsonb THEN
        -- Détection de la plateforme cible si spécifiée dans la configuration JSON
        IF curr_config ? 'plateforme' THEN
            target_code := UPPER(curr_config->>'plateforme');
            IF target_code = 'CHORUSPRO' THEN
                target_code := 'CHORUS_PRO';
            END IF;
        ELSE
            target_code := 'CHORUS_PRO';
        END IF;

        IF EXISTS (SELECT 1 FROM pdp_providers WHERE code = target_code) THEN
            UPDATE pdp_providers
            SET configuration = curr_config,
                actif = COALESCE(is_active, FALSE),
                updated_at = CURRENT_TIMESTAMP
            WHERE code = target_code;
        END IF;
    END IF;
END $$;

COMMIT;
