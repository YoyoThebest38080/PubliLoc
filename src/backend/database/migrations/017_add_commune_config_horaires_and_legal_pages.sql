-- =============================================================================
-- Migration 017 : Horaires d'accueil et contenus des pages légales/RGPD
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (ADD COLUMN IF NOT EXISTS)
-- =============================================================================

BEGIN;

-- 1. Ajout des colonnes pour les horaires d'accueil et permanences
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS horaires_accueil JSONB DEFAULT '[
        {"jours": "Lundi au Jeudi", "heures": "8h30 - 12h00 & 13h30 - 17h30"},
        {"jours": "Vendredi", "heures": "8h30 - 12h00 & 13h30 - 16h30"},
        {"jours": "Samedi matin", "heures": "Permanence état civil (sur RDV)"}
    ]'::jsonb;

ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS horaires_remarques TEXT DEFAULT 'Remise des clés des salles le vendredi entre 14h00 et 16h00 au service Festivités.';

-- 2. Ajout des colonnes pour les pages légales dédiées
ALTER TABLE commune_config
    ADD COLUMN IF NOT EXISTS donnees_personnelles_texte TEXT DEFAULT 'La Ville de L''Isle-d''Abeau accorde la plus haute importance à la protection et à la confidentialité de vos données à caractère personnel. En application du Règlement Général sur la Protection des Données (RGPD 2016/679) et de la loi Informatique et Libertés du 6 janvier 1978 modifiée, les informations recueillies sur le portail PubliLoc sont strictement réservées aux services municipaux pour l''instruction de vos demandes de location et la facturation.',
    ADD COLUMN IF NOT EXISTS accessibilite_texte TEXT DEFAULT 'La Ville de L''Isle-d''Abeau s''engage à rendre ses services numériques accessibles conformément à l''article 47 de la loi n° 2005-102 du 11 février 2005. À cette fin, elle applique le Référentiel Général d''Amélioration de l''Accessibilité (RGAA 4.1). La présente déclaration s''applique au portail PubliLoc.',
    ADD COLUMN IF NOT EXISTS accessibilite_statut VARCHAR(50) NOT NULL DEFAULT 'partiellement_conforme';

-- 3. Initialisation des textes par défaut s'ils sont vides ou NULL
UPDATE commune_config
SET mentions_legales_texte = COALESCE(mentions_legales_texte, 'Éditeur de la plateforme : Mairie de L''Isle-d''Abeau, 12 Rue de l''Hôtel de Ville, 38080 L''Isle-d''Abeau. SIRET : 21380193400010. Directeur de la publication : Le Maire de L''Isle-d''Abeau. Hébergement : Infrastructure sécurisée Cloud PubliLoc certifiée ISO 27001 / HDS.'),
    conditions_generales_texte = COALESCE(conditions_generales_texte, 'Les présentes conditions générales régissent l''occupation temporaire des salles et équipements municipaux de la Ville de L''Isle-d''Abeau conformément aux délibérations du Conseil Municipal.'),
    horaires_accueil = COALESCE(horaires_accueil, '[
        {"jours": "Lundi au Jeudi", "heures": "8h30 - 12h00 & 13h30 - 17h30"},
        {"jours": "Vendredi", "heures": "8h30 - 12h00 & 13h30 - 16h30"},
        {"jours": "Samedi matin", "heures": "Permanence état civil (sur RDV)"}
    ]'::jsonb),
    horaires_remarques = COALESCE(horaires_remarques, 'Remise des clés des salles le vendredi entre 14h00 et 16h00 au service Festivités.'),
    donnees_personnelles_texte = COALESCE(donnees_personnelles_texte, 'La Ville de L''Isle-d''Abeau accorde la plus haute importance à la protection et à la confidentialité de vos données à caractère personnel. En application du Règlement Général sur la Protection des Données (RGPD 2016/679) et de la loi Informatique et Libertés du 6 janvier 1978 modifiée, les informations recueillies sur le portail PubliLoc sont strictement réservées aux services municipaux pour l''instruction de vos demandes de location et la facturation.'),
    accessibilite_texte = COALESCE(accessibilite_texte, 'La Ville de L''Isle-d''Abeau s''engage à rendre ses services numériques accessibles conformément à l''article 47 de la loi n° 2005-102 du 11 février 2005. À cette fin, elle applique le Référentiel Général d''Amélioration de l''Accessibilité (RGAA 4.1). La présente déclaration s''applique au portail PubliLoc.'),
    accessibilite_statut = COALESCE(accessibilite_statut, 'partiellement_conforme')
WHERE id = 1;

COMMIT;
