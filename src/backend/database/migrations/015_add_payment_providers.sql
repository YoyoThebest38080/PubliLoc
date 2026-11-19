-- =============================================================================
-- Migration 015 : Extension du catalogue des prestataires de paiement
-- Insertion des nouveaux prestataires : PAYPAL, STRIPE, PAYPLUG, ADYEN, MOLLIE
-- Conformité : Table payment_providers (Migration 005) — inactifs par défaut
-- =============================================================================

BEGIN;

INSERT INTO payment_providers (code, libelle, actif, configuration) VALUES
    ('PAYPAL', 'PayPal', FALSE, '{}'::jsonb),
    ('STRIPE', 'Stripe', FALSE, '{}'::jsonb),
    ('PAYPLUG', 'Payplug', FALSE, '{}'::jsonb),
    ('ADYEN', 'Adyen', FALSE, '{}'::jsonb),
    ('MOLLIE', 'Mollie', FALSE, '{}'::jsonb)
ON CONFLICT (code) DO NOTHING;

COMMIT;
