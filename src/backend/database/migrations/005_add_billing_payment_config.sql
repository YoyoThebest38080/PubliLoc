-- ============================================================================
-- Migration 005: Configuration facturation, prestataires de paiement et facturation électronique
-- ============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (IF NOT EXISTS, ON CONFLICT)
-- - Aucune altération destructive (aucun DROP, aucun RENAME)
--
-- Contenu :
-- 1. Table singleton invoice_template_config (gabarit officiel d'émission des factures)
-- 2. Table catalogue payment_providers (prestataires de paiement PayFiP, Virement, etc.)
-- 3. Ajout colonnes paiement & facturation électronique sur commune_config
-- 4. Ajout colonne numero_facturation_electronique sur invoices (applicable aux 4 types)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. GABARIT DE FACTURATION (LIGNE UNIQUE / SINGLETON)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoice_template_config (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    nom_entite VARCHAR(255) NOT NULL,
    adresse_ligne1 VARCHAR(255) NOT NULL,
    adresse_ligne2 VARCHAR(255),
    code_postal VARCHAR(10) NOT NULL,
    ville VARCHAR(100) NOT NULL,
    siret VARCHAR(14) NOT NULL CHECK (length(siret) = 14),
    email_contact VARCHAR(255),
    telephone_contact VARCHAR(30),
    iban_masque VARCHAR(34),
    mentions_legales_pied_page TEXT,
    logo_document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE invoice_template_config IS 'Configuration singleton du gabarit légal d''émission des factures municipales PubliLoc.';

-- Initialisation de la ligne unique du gabarit avec les coordonnées de la collectivité
INSERT INTO invoice_template_config (
    id,
    nom_entite,
    adresse_ligne1,
    code_postal,
    ville,
    siret,
    email_contact,
    telephone_contact
) VALUES (
    1,
    'Commune de L''Isle-d''Abeau',
    '12 Rue de l''Hôtel de Ville',
    '38080',
    'L''Isle-d''Abeau',
    '21380193400010',
    'contact@mairie-ida.fr',
    '04 74 18 20 00'
) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. CATALOGUE DES PRESTATAIRES DE PAIEMENT & CONFIGURATION COMMUNE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS payment_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    libelle VARCHAR(150) NOT NULL,
    actif BOOLEAN NOT NULL DEFAULT FALSE,
    configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE payment_providers IS 'Catalogue des prestataires et modalités de paiement supportés par la commune.';

CREATE INDEX IF NOT EXISTS idx_payment_providers_actif ON payment_providers(actif);

-- Pré-remplissage du catalogue avec les prestataires standard (inactifs par défaut)
INSERT INTO payment_providers (code, libelle, actif, configuration) VALUES
    ('PAYFIP', 'PayFiP (Direction Générale des Finances Publiques)', FALSE, '{}'::jsonb),
    ('VIREMENT_MANUEL', 'Virement bancaire administratif', FALSE, '{}'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- Ajout des options de paiement sur la configuration communale
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS paiement_en_ligne_actif BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS suivi_paiements_actif BOOLEAN NOT NULL DEFAULT TRUE;

-- ----------------------------------------------------------------------------
-- 3. FACTURATION ÉLECTRONIQUE (COMMUNE_CONFIG & INVOICES)
-- ----------------------------------------------------------------------------

-- Activation globale et paramétrage de connexion PDP (Plateforme de Dématérialisation Partenaire)
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS facturation_electronique_active BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS pdp_configuration JSONB DEFAULT '{}'::jsonb;

-- Numéro de transmission PDP sur les factures (applicable uniformément à ACOMPTE, SOLDE, AVOIR, DOMMAGES)
ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS numero_facturation_electronique VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_invoices_numero_facturation_electronique
    ON invoices(numero_facturation_electronique)
    WHERE numero_facturation_electronique IS NOT NULL;

COMMENT ON COLUMN invoices.numero_facturation_electronique IS 'Identifiant unique attribué par le PDP lors de la transmission en facturation électronique (nullable).';

COMMIT;
