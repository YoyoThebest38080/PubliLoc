-- Migration 023 : Suivi des transmissions et statuts Chorus Pro (Facturation Électronique)
-- Date de création : 2026-10-05
-- Conception, Architecture & Réalisation : LTechnologie & Conseil

-- 1. Ajout des colonnes de suivi direct sur la table invoices
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS chorus_pro_statut VARCHAR(50) DEFAULT NULL;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS chorus_pro_identifiant VARCHAR(100) DEFAULT NULL;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS chorus_pro_depot_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Table d'historique et de traçabilité des transmissions Chorus Pro
CREATE TABLE IF NOT EXISTS chorus_pro_transmissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    numero_facture VARCHAR(50) NOT NULL,
    identifiant_facture_cpp VARCHAR(100),
    statut VARCHAR(50) NOT NULL DEFAULT 'EN_ATTENTE'
        CHECK (statut IN (
            'EN_ATTENTE',
            'DEPOSEE',
            'ACHEMINEE',
            'MISE_A_DISPOSITION',
            'SUSPENDUE',
            'REJETEE',
            'REFUSEE',
            'VALIDEE',
            'MANDATEE',
            'PAYEE',
            'ECHEC_EMISSION'
        )),
    motif_rejet TEXT,
    code_retour_chorus VARCHAR(50),
    xml_facturx TEXT,
    reponse_brute JSONB,
    transmis_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    date_depot TIMESTAMPTZ,
    derniere_synchro_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Index de performance
CREATE INDEX IF NOT EXISTS idx_chorus_transmissions_invoice ON chorus_pro_transmissions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_chorus_transmissions_statut ON chorus_pro_transmissions(statut);
CREATE INDEX IF NOT EXISTS idx_invoices_chorus_statut ON invoices(chorus_pro_statut);
