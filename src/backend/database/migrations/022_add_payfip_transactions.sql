-- =============================================================================
-- Migration 022 : Table des transactions de télépaiement PayFiP (DGFiP)
--
-- Conception, Architecture & Réalisation : LTechnologie & Conseil
-- Conformité : Cahier des Charges TIPI / PayFiP (Direction Générale des Finances Publiques)
-- - Traçabilité des opérations de paiement en ligne (idOp, référence dette, montant)
-- - Liaison avec la facture (invoices) et l'usager (users)
-- - Statuts de cycle de vie : INITIALISE, CONFIRME, REFUSE, ANNULE
-- - Rapprochement avec le règlement effectif enregistré (payments.id)
-- =============================================================================

CREATE TABLE IF NOT EXISTS payfip_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_op VARCHAR(100) NOT NULL UNIQUE,
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reference_dette VARCHAR(100) NOT NULL,
    montant_centimes INT NOT NULL CHECK (montant_centimes > 0),
    mel_redevable VARCHAR(255),
    statut VARCHAR(30) NOT NULL DEFAULT 'INITIALISE' CHECK (statut IN ('INITIALISE', 'CONFIRME', 'REFUSE', 'ANNULE')),
    payment_id UUID REFERENCES payments(id) ON DELETE SET NULL,
    resultat_code VARCHAR(20),
    mode VARCHAR(20) NOT NULL DEFAULT 'TEST',
    redirect_url TEXT NOT NULL,
    token_securite VARCHAR(128) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ
);

COMMENT ON TABLE payfip_transactions IS 'Historique et suivi des transactions de télépaiement initiées via PayFiP (DGFiP).';
COMMENT ON COLUMN payfip_transactions.id_op IS 'Identifiant technique unique d’opération PayFiP DGFiP (idop).';
COMMENT ON COLUMN payfip_transactions.token_securite IS 'Jeton aléatoire sécurisant le retour et la notification de la transaction.';
COMMENT ON COLUMN payfip_transactions.payment_id IS 'Règlement effectif créé dans la table payments lors de la confirmation bancaire.';

CREATE INDEX IF NOT EXISTS idx_payfip_transactions_id_op ON payfip_transactions(id_op);
CREATE INDEX IF NOT EXISTS idx_payfip_transactions_invoice ON payfip_transactions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payfip_transactions_statut ON payfip_transactions(statut);
CREATE INDEX IF NOT EXISTS idx_payfip_transactions_user ON payfip_transactions(user_id);
