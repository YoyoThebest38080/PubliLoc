-- ============================================================================
-- Migration 001: Schema Initial PubliLoc (Modèle Définitif Corrigé)
-- Système de Gestion et Réservation des Salles et Équipements Municipaux
-- ============================================================================
-- NOTE IMPORTANTE : Ce script est préparé et validé conceptuellement.
-- IL N'EST PAS EXÉCUTÉ TANT QUE L'ACCORD FORMEL N'EST PAS DONNÉ.
-- Extensions requises :
--   - pgcrypto : pour les clés primaires UUID v4 (gen_random_uuid())
--   - btree_gist : pour la contrainte d'exclusion EXCLUDE USING gist (room_id WITH =, plage WITH &&)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ----------------------------------------------------------------------------
-- 1. RÔLES ET UTILISATEURS (RGPD & Authentification)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS roles (
    id VARCHAR(50) PRIMARY KEY,
    libelle VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO roles (id, libelle, description) VALUES
    ('CITOYEN', 'Usager particulier ou représentant d''association/entreprise', 'Peut faire des demandes de réservation et consulter ses dossiers'),
    ('GESTIONNAIRE', 'Agent municipal / Service Fêtes et Cérémonies', 'Instruit, valide ou refuse les réservations, gère les plannings et états des lieux'),
    ('ADMINISTRATEUR', 'Administrateur système / DGS', 'Accès complet, configuration générale, gestion des thèmes et des tarifs')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255),
    franceconnect_sub VARCHAR(255) UNIQUE,
    role_id VARCHAR(50) NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIF' CHECK (statut IN ('ACTIF', 'INACTIF', 'SUSPENDU', 'ANONYMISE')),
    consent_rgpd_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    consent_rgpd_version VARCHAR(20) NOT NULL DEFAULT 'v1.0',
    last_login_at TIMESTAMPTZ,
    anonymized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_franceconnect_sub ON users(franceconnect_sub);

-- ----------------------------------------------------------------------------
-- 2. GESTION CENTRALISÉE DES DOCUMENTS ET DES SIGNATURES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(100) UNIQUE,
    type VARCHAR(50) NOT NULL CHECK (type IN (
        'CONVENTION',
        'FACTURE',
        'DEVIS',
        'ETAT_DES_LIEUX',
        'ATTESTATION_ASSURANCE',
        'JUSTIFICATIF_DOMICILE',
        'REGLEMENT_INTERIEUR',
        'PHOTO_SALLE',
        'PHOTO_ETAT_DES_LIEUX',
        'AUTRE_ADMINISTRATIF'
    )),
    nom_fichier VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    taille_octets BIGINT NOT NULL CHECK (taille_octets > 0),
    checksum_sha256 VARCHAR(64),
    storage_uri VARCHAR(500) NOT NULL,
    statut_verification VARCHAR(30) NOT NULL DEFAULT 'NON_VERIFIE' CHECK (statut_verification IN ('NON_VERIFIE', 'VALIDE', 'REJETE', 'PURGE')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    uploader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(type);
CREATE INDEX IF NOT EXISTS idx_documents_uploader ON documents(uploader_user_id);

CREATE TABLE IF NOT EXISTS signatures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    signed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role_signataire VARCHAR(30) NOT NULL CHECK (role_signataire IN ('USAGER', 'ELU_MAIRE', 'GESTIONNAIRE')),
    date_signature TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip_signataire VARCHAR(45) NOT NULL,
    user_agent TEXT,
    methode_signature VARCHAR(50) NOT NULL DEFAULT 'ELECTRONIQUE_OTP' CHECK (methode_signature IN ('ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT', 'CERTIFICAT')),
    signature_hash VARCHAR(255) NOT NULL,
    certificat_reference VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_signatures_document_id ON signatures(document_id);
CREATE INDEX IF NOT EXISTS idx_signatures_user_id ON signatures(signed_by_user_id);

-- Profils utilisateurs avec lien relationnel direct vers justificatif de domicile
CREATE TABLE IF NOT EXISTS user_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_type VARCHAR(50) NOT NULL CHECK (profile_type IN (
        'PARTICULIER_RESIDENT',
        'PARTICULIER_EXTERIEUR',
        'ASSOCIATION_COMMUNALE',
        'ASSOCIATION_EXTERIEURE',
        'ENTREPRISE'
    )),
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    organisation_nom VARCHAR(150),
    numero_siret VARCHAR(14),
    telephone VARCHAR(25) NOT NULL,
    adresse_ligne1 VARCHAR(255) NOT NULL,
    adresse_ligne2 VARCHAR(255),
    code_postal VARCHAR(10) NOT NULL,
    ville VARCHAR(100) NOT NULL,
    justificatif_domicile_valide BOOLEAN NOT NULL DEFAULT FALSE,
    justificatif_domicile_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    justificatif_domicile_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_profile_type ON user_profiles(profile_type);
CREATE INDEX IF NOT EXISTS idx_user_profiles_nom_prenom ON user_profiles(nom, prenom);

-- ----------------------------------------------------------------------------
-- 3. SALLES / LOCAUX MUNICIPAUX ET PHOTOS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    nom VARCHAR(150) NOT NULL,
    description TEXT,
    adresse VARCHAR(255) NOT NULL,
    code_postal VARCHAR(10) NOT NULL DEFAULT '38080',
    ville VARCHAR(100) NOT NULL DEFAULT 'L''Isle-d''Abeau',
    capacite_debout INT NOT NULL DEFAULT 0 CHECK (capacite_debout >= 0),
    capacite_assise INT NOT NULL DEFAULT 0 CHECK (capacite_assise >= 0),
    surface_m2 NUMERIC(8,2) NOT NULL DEFAULT 0.00 CHECK (surface_m2 >= 0),
    acces_pmr BOOLEAN NOT NULL DEFAULT TRUE,
    cuisine_equipee BOOLEAN NOT NULL DEFAULT FALSE,
    climatisation BOOLEAN NOT NULL DEFAULT FALSE,
    parking BOOLEAN NOT NULL DEFAULT TRUE,
    sono_video BOOLEAN NOT NULL DEFAULT FALSE,
    reglement_interieur_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
CREATE INDEX IF NOT EXISTS idx_rooms_capacite ON rooms(capacite_assise);
CREATE INDEX IF NOT EXISTS idx_rooms_actif ON rooms(actif);

CREATE TABLE IF NOT EXISTS room_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
    ordre INT NOT NULL DEFAULT 0,
    legende VARCHAR(255),
    is_principale BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_room_photos_room ON room_photos(room_id, ordre);

-- ----------------------------------------------------------------------------
-- 4. ÉQUIPEMENTS & GESTION DES MAINTENANCES (STOCK PHYSIQUE STRICT)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS equipment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    nom VARCHAR(150) NOT NULL,
    description TEXT,
    categorie VARCHAR(50) NOT NULL CHECK (categorie IN ('MOBILIER', 'AUDIOVISUEL', 'CUISINE', 'SCENIQUE', 'AUTRE')),
    quantite_stock INT NOT NULL CHECK (quantite_stock >= 0),
    default_room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    caution_unitaire_centimes INT NOT NULL DEFAULT 0 CHECK (caution_unitaire_centimes >= 0),
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_equipment_categorie ON equipment(categorie);
CREATE INDEX IF NOT EXISTS idx_equipment_actif ON equipment(actif);

-- Suivi des équipements immobilisés pour panne, casse ou maintenance
CREATE TABLE IF NOT EXISTS equipment_maintenances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id UUID NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    quantite INT NOT NULL CHECK (quantite > 0),
    date_debut TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    date_fin TIMESTAMPTZ,
    motif TEXT NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'EN_COURS' CHECK (statut IN ('EN_COURS', 'RESOLUE', 'REFORME_DEFINITIVE')),
    enregistre_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_maintenance_dates CHECK (date_fin IS NULL OR date_fin >= date_debut)
);

CREATE INDEX IF NOT EXISTS idx_equip_maint_equipment ON equipment_maintenances(equipment_id, statut);

-- Trigger pour empêcher qu'une maintenance n'immobilise plus que le stock physique total
CREATE OR REPLACE FUNCTION check_equipment_maintenance_stock_limit()
RETURNS trigger AS $$
DECLARE
    v_stock INT;
BEGIN
    SELECT quantite_stock INTO v_stock FROM equipment WHERE id = NEW.equipment_id;
    IF NEW.quantite > v_stock THEN
        RAISE EXCEPTION 'Impossible d''immobiliser % unités : le stock physique total est de % unités', NEW.quantite, v_stock;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_equip_maint_limit ON equipment_maintenances;
CREATE TRIGGER trg_check_equip_maint_limit
    BEFORE INSERT OR UPDATE ON equipment_maintenances
    FOR EACH ROW
    EXECUTE FUNCTION check_equipment_maintenance_stock_limit();

-- ----------------------------------------------------------------------------
-- 5. TARIFICATION RELATIONNELLE STRICTE (SALLES vs ÉQUIPEMENTS)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tariff_seasons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    libelle VARCHAR(100) NOT NULL,
    date_debut DATE NOT NULL,
    date_fin DATE NOT NULL,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT check_season_dates CHECK (date_fin >= date_debut)
);

-- Grille tarifaire spécifique aux salles
CREATE TABLE IF NOT EXISTS room_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_profile_type VARCHAR(50) NOT NULL CHECK (user_profile_type IN (
        'PARTICULIER_RESIDENT',
        'PARTICULIER_EXTERIEUR',
        'ASSOCIATION_COMMUNALE',
        'ASSOCIATION_EXTERIEURE',
        'ENTREPRISE'
    )),
    season_id UUID REFERENCES tariff_seasons(id) ON DELETE SET NULL,
    unite_tarification VARCHAR(30) NOT NULL CHECK (unite_tarification IN (
        'HEURE',
        'DEMI_JOURNEE',
        'JOURNEE',
        'WEEKEND',
        'FORFAIT_EVENEMENT'
    )),
    prix_ht_centimes INT NOT NULL DEFAULT 0 CHECK (prix_ht_centimes >= 0),
    taux_tva NUMERIC(5,2) NOT NULL DEFAULT 20.00,
    prix_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (prix_ttc_centimes >= 0),
    caution_centimes INT NOT NULL DEFAULT 0 CHECK (caution_centimes >= 0),
    date_effet DATE NOT NULL DEFAULT CURRENT_DATE,
    date_expiration DATE,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_room_tariff_dates CHECK (date_expiration IS NULL OR date_expiration >= date_effet)
);

CREATE INDEX IF NOT EXISTS idx_room_tariffs_lookup ON room_tariffs(room_id, user_profile_type, actif);

-- Index unique partiel empêchant deux tarifs actifs contradictoires pour la même salle, profil et unité
CREATE UNIQUE INDEX IF NOT EXISTS uq_room_tariffs_no_conflict
ON room_tariffs (room_id, user_profile_type, unite_tarification, COALESCE(season_id, '00000000-0000-0000-0000-000000000000'::uuid))
WHERE (actif = TRUE);

-- Grille tarifaire spécifique aux équipements
CREATE TABLE IF NOT EXISTS equipment_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id UUID NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    user_profile_type VARCHAR(50) NOT NULL CHECK (user_profile_type IN (
        'PARTICULIER_RESIDENT',
        'PARTICULIER_EXTERIEUR',
        'ASSOCIATION_COMMUNALE',
        'ASSOCIATION_EXTERIEURE',
        'ENTREPRISE'
    )),
    season_id UUID REFERENCES tariff_seasons(id) ON DELETE SET NULL,
    unite_tarification VARCHAR(30) NOT NULL CHECK (unite_tarification IN (
        'UNITE_JOUR',
        'FORFAIT_WEEKEND',
        'FORFAIT_EVENEMENT'
    )),
    prix_ht_centimes INT NOT NULL DEFAULT 0 CHECK (prix_ht_centimes >= 0),
    taux_tva NUMERIC(5,2) NOT NULL DEFAULT 20.00,
    prix_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (prix_ttc_centimes >= 0),
    caution_unitaire_centimes INT NOT NULL DEFAULT 0 CHECK (caution_unitaire_centimes >= 0),
    date_effet DATE NOT NULL DEFAULT CURRENT_DATE,
    date_expiration DATE,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_equipment_tariff_dates CHECK (date_expiration IS NULL OR date_expiration >= date_effet)
);

CREATE INDEX IF NOT EXISTS idx_equipment_tariffs_lookup ON equipment_tariffs(equipment_id, user_profile_type, actif);

-- Index unique partiel empêchant deux tarifs actifs contradictoires pour le même équipement, profil et unité
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipment_tariffs_no_conflict
ON equipment_tariffs (equipment_id, user_profile_type, unite_tarification, COALESCE(season_id, '00000000-0000-0000-0000-000000000000'::uuid))
WHERE (actif = TRUE);

-- ----------------------------------------------------------------------------
-- 6. RÉSERVATIONS ET LIGNES D'OCCUPATION (AVEC CONTRAINTE GiST STRICTE)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(30) NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    titre_evenement VARCHAR(200) NOT NULL,
    nature_evenement VARCHAR(50) NOT NULL CHECK (nature_evenement IN ('MARIAGE', 'ANNIVERSAIRE', 'SPECTACLE', 'REUNION', 'CONGRES', 'FESTIVITE', 'AUTRE')),
    nombre_personnes_attendu INT CHECK (nombre_personnes_attendu > 0),
    statut VARCHAR(40) NOT NULL DEFAULT 'EN_ATTENTE_INSTRUCTION' CHECK (statut IN (
        'BROUILLON',
        'EN_ATTENTE_INSTRUCTION',
        'OPTION_TEMPORAIRE',
        'VALIDEE',
        'REFUSEE',
        'ANNULEE_USAGER',
        'ANNULEE_ADMIN',
        'TERMINEE'
    )),
    date_expiration_option TIMESTAMPTZ,
    motif_refus TEXT,
    motif_annulation TEXT,
    montant_total_ht_centimes INT NOT NULL DEFAULT 0 CHECK (montant_total_ht_centimes >= 0),
    montant_total_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (montant_total_ttc_centimes >= 0),
    caution_totale_centimes INT NOT NULL DEFAULT 0 CHECK (caution_totale_centimes >= 0),
    statut_paiement VARCHAR(30) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut_paiement IN ('EN_ATTENTE', 'ACOMPTE_REGLE', 'SOLDE_REGLE', 'REMBOURSE')),
    statut_caution VARCHAR(30) NOT NULL DEFAULT 'NON_DEPOSEE' CHECK (statut_caution IN ('NON_DEPOSEE', 'RECUE_VALIDE', 'RESTITUEE', 'ENCAISSEE_PARTIEL', 'ENCAISSEE_TOTAL')),
    attestation_assurance_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    date_demande TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    date_decision TIMESTAMPTZ,
    decision_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations(user_id);
CREATE INDEX IF NOT EXISTS idx_reservations_statut ON reservations(statut);
CREATE INDEX IF NOT EXISTS idx_reservations_reference ON reservations(reference);
CREATE INDEX IF NOT EXISTS idx_reservations_option_exp ON reservations(date_expiration_option) WHERE (statut = 'OPTION_TEMPORAIRE');

-- Lignes d'occupation des salles protégées contre les chevauchements
CREATE TABLE IF NOT EXISTS reservation_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    date_debut TIMESTAMPTZ NOT NULL,
    date_fin TIMESTAMPTZ NOT NULL,
    tariff_id UUID REFERENCES room_tariffs(id) ON DELETE SET NULL,
    prix_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (prix_ttc_centimes >= 0),
    caution_centimes INT NOT NULL DEFAULT 0 CHECK (caution_centimes >= 0),
    statut_creneau VARCHAR(30) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut_creneau IN ('EN_ATTENTE', 'OPTION_TEMPORAIRE', 'CONFIRME', 'ANNULE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_reservation_room_dates CHECK (date_fin > date_debut),
    -- CONTRAINTE GiST : Empêche formellement deux créneaux CONFIRME ou OPTION_TEMPORAIRE de se chevaucher
    CONSTRAINT no_overlapping_confirmed_room_reservations
    EXCLUDE USING gist (
        room_id WITH =,
        tstzrange(date_debut, date_fin, '[)') WITH &&
    ) WHERE (statut_creneau IN ('CONFIRME', 'OPTION_TEMPORAIRE'))
);

CREATE INDEX IF NOT EXISTS idx_res_rooms_room_dates ON reservation_rooms(room_id, date_debut, date_fin);
CREATE INDEX IF NOT EXISTS idx_res_rooms_reservation ON reservation_rooms(reservation_id);

-- Lignes de réservation d'équipements avec quantité
CREATE TABLE IF NOT EXISTS reservation_equipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    equipment_id UUID NOT NULL REFERENCES equipment(id) ON DELETE RESTRICT,
    quantite INT NOT NULL CHECK (quantite > 0),
    date_debut TIMESTAMPTZ NOT NULL,
    date_fin TIMESTAMPTZ NOT NULL,
    tariff_id UUID REFERENCES equipment_tariffs(id) ON DELETE SET NULL,
    prix_unitaire_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (prix_unitaire_ttc_centimes >= 0),
    prix_total_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (prix_total_ttc_centimes >= 0),
    statut_preparation VARCHAR(30) NOT NULL DEFAULT 'A_PREPARER' CHECK (statut_preparation IN ('A_PREPARER', 'PREPARE', 'RESTITUE', 'MANQUANT_OU_ENDOMMAGE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_reservation_equipment_dates CHECK (date_fin > date_debut)
);

CREATE INDEX IF NOT EXISTS idx_res_equip_equipment_dates ON reservation_equipments(equipment_id, date_debut, date_fin);
CREATE INDEX IF NOT EXISTS idx_res_equip_reservation ON reservation_equipments(reservation_id);

-- ----------------------------------------------------------------------------
-- 7. CONTRATS, FACTURES, PAIEMENTS ET CAUTIONS (RELATION STRICTE SANS REDONDANCE)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE RESTRICT,
    reference VARCHAR(50) NOT NULL UNIQUE,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'GENERE' CHECK (statut IN ('GENERE', 'SIGNE_USAGER', 'VALIDE_MAIRIE', 'CADUC')),
    date_emission TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    date_signature_usager TIMESTAMPTZ,
    signature_usager_id UUID REFERENCES signatures(id) ON DELETE SET NULL,
    date_validation_mairie TIMESTAMPTZ,
    validation_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    type_facture VARCHAR(30) NOT NULL CHECK (type_facture IN ('ACOMPTE', 'SOLDE', 'AVOIR', 'DOMMAGES')),
    reference VARCHAR(50) NOT NULL UNIQUE,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    montant_ht_centimes INT NOT NULL DEFAULT 0 CHECK (montant_ht_centimes >= 0),
    montant_tva_centimes INT NOT NULL DEFAULT 0 CHECK (montant_tva_centimes >= 0),
    montant_ttc_centimes INT NOT NULL DEFAULT 0 CHECK (montant_ttc_centimes >= 0),
    statut VARCHAR(30) NOT NULL DEFAULT 'EMISE' CHECK (statut IN ('EMISE', 'PAYEE', 'ANNULEE', 'EN_RETARD')),
    date_emission DATE NOT NULL DEFAULT CURRENT_DATE,
    date_echeance DATE NOT NULL,
    date_paiement TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_invoices_reservation ON invoices(reservation_id);
CREATE INDEX IF NOT EXISTS idx_invoices_statut ON invoices(statut);

-- Paiements appliqués strictement à une facture (autorise les paiements partiels échelonnés)
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    type VARCHAR(30) NOT NULL CHECK (type IN ('ACOMPTE', 'SOLDE', 'CAUTION_ENCAISSEMENT', 'REMBOURSEMENT')),
    moyen_paiement VARCHAR(30) NOT NULL CHECK (moyen_paiement IN ('PAYFIP', 'CARTE_BANCAIRE', 'VIREMENT', 'CHEQUE', 'ESPECES')),
    reference_transaction VARCHAR(100),
    montant_centimes INT NOT NULL CHECK (montant_centimes > 0),
    date_paiement TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    statut VARCHAR(30) NOT NULL DEFAULT 'VALIDE' CHECK (statut IN ('EN_ATTENTE', 'VALIDE', 'ECHOUE', 'ANNULE')),
    enregistre_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);

-- Dépôts de caution fins (globale, spécifique à une salle ou un équipement)
CREATE TABLE IF NOT EXISTS deposits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
    reference VARCHAR(50) NOT NULL UNIQUE,
    type_caution VARCHAR(30) NOT NULL DEFAULT 'GLOBALE' CHECK (type_caution IN ('GLOBALE', 'SALLE', 'EQUIPEMENT', 'MENAGE_ET_CLEFS')),
    type_depot VARCHAR(30) NOT NULL CHECK (type_depot IN ('CHEQUE_CAUTION', 'PRE_AUTORISATION_CB', 'VIREMENT_SEQUESTRE')),
    montant_exige_centimes INT NOT NULL CHECK (montant_exige_centimes > 0),
    montant_depose_centimes INT NOT NULL DEFAULT 0 CHECK (montant_depose_centimes >= 0),
    statut VARCHAR(30) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut IN ('EN_ATTENTE', 'RECU_VALIDE', 'RESTITUE', 'RETENU_PARTIELLEMENT', 'RETENU_TOTALEMENT')),
    montant_retenu_centimes INT NOT NULL DEFAULT 0 CHECK (montant_retenu_centimes >= 0),
    motif_retenue TEXT,
    damage_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    document_recu_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    date_reception TIMESTAMPTZ,
    date_restitution TIMESTAMPTZ,
    recu_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    restitue_par_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Empêche formellement de retenir plus que le montant réellement déposé
    CONSTRAINT check_deposit_retention_limit CHECK (montant_retenu_centimes <= montant_depose_centimes)
);

CREATE INDEX IF NOT EXISTS idx_deposits_reservation ON deposits(reservation_id);
CREATE INDEX IF NOT EXISTS idx_deposits_damage_invoice ON deposits(damage_invoice_id);

-- ----------------------------------------------------------------------------
-- 8. ÉTATS DES LIEUX, ÉLÉMENTS DE CONTRÔLE, DOMMAGES ET TÂCHES TECHNIQUES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inventories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    type VARCHAR(20) NOT NULL CHECK (type IN ('ENTRANT', 'SORTANT')),
    date_realisation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    agent_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    usager_present_nom VARCHAR(150) NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'BROUILLON' CHECK (statut IN ('BROUILLON', 'SIGNE_CONFORME', 'SIGNE_AVEC_RESERVES', 'REFUSE_PAR_USAGER')),
    signature_agent_id UUID REFERENCES signatures(id) ON DELETE SET NULL,
    signature_usager_id UUID REFERENCES signatures(id) ON DELETE SET NULL,
    observations_generales TEXT,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- CONTRAINTE D'UNICITÉ : Exactement 1 état des lieux ENTRANT et 1 SORTANT par réservation
    CONSTRAINT uq_reservation_inventory_type UNIQUE (reservation_id, type)
);

CREATE INDEX IF NOT EXISTS idx_inventories_reservation ON inventories(reservation_id);

-- Éléments de contrôle détaillés pour tablette/mobile (salle, mobilier, équipements, clés, propreté)
CREATE TABLE IF NOT EXISTS inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inventory_id UUID NOT NULL REFERENCES inventories(id) ON DELETE CASCADE,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
    element_controle VARCHAR(150) NOT NULL,
    categorie VARCHAR(50) NOT NULL CHECK (categorie IN ('SALLE', 'MOBILIER', 'EQUIPEMENT', 'SECURITE_ET_ACCES', 'PROPRETE')),
    etat VARCHAR(30) NOT NULL CHECK (etat IN ('BON_ETAT', 'ETAT_USAGE', 'MAUVAIS_ETAT', 'DEGRADE', 'ABSENT', 'NON_APPLICABLE')),
    quantite_attendue INT NOT NULL DEFAULT 1 CHECK (quantite_attendue >= 0),
    quantite_constatee INT NOT NULL DEFAULT 1 CHECK (quantite_constatee >= 0),
    observations TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_inv ON inventory_items(inventory_id);

CREATE TABLE IF NOT EXISTS damages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inventory_id UUID NOT NULL REFERENCES inventories(id) ON DELETE CASCADE,
    inventory_item_id UUID REFERENCES inventory_items(id) ON DELETE SET NULL,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
    libelle VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    gravite VARCHAR(30) NOT NULL DEFAULT 'MINEURE' CHECK (gravite IN ('MINEURE', 'MOYENNE', 'MAJEURE', 'CRITIQUE')),
    estimation_cout_centimes INT NOT NULL DEFAULT 0 CHECK (estimation_cout_centimes >= 0),
    imputer_sur_caution BOOLEAN NOT NULL DEFAULT FALSE,
    statut_reparation VARCHAR(30) NOT NULL DEFAULT 'CONSTATE' CHECK (statut_reparation IN ('CONSTATE', 'DEVIS_EN_COURS', 'REPARE', 'SANS_SUITE')),
    invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_damages_inventory ON damages(inventory_id);

CREATE TABLE IF NOT EXISTS damage_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    damage_id UUID NOT NULL REFERENCES damages(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
    type_prise VARCHAR(30) NOT NULL DEFAULT 'DETAIL_DOMMAGE' CHECK (type_prise IN ('AVANT_EVENEMENT', 'APRES_EVENEMENT', 'DETAIL_DOMMAGE')),
    legende VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_damage_photos_damage ON damage_photos(damage_id);

CREATE TABLE IF NOT EXISTS technical_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    damage_id UUID REFERENCES damages(id) ON DELETE SET NULL,
    titre VARCHAR(200) NOT NULL,
    description TEXT,
    type VARCHAR(40) NOT NULL CHECK (type IN ('NETTOYAGE', 'PREPARATION_SALLE', 'MAINTENANCE_EQUIPEMENT', 'REPARATION_DOMMAGE', 'CONTROLE_SECURITE')),
    priorite VARCHAR(20) NOT NULL DEFAULT 'NORMALE' CHECK (priorite IN ('BASSE', 'NORMALE', 'HAUTE', 'URGENTE')),
    statut VARCHAR(30) NOT NULL DEFAULT 'A_FAIRE' CHECK (statut IN ('A_FAIRE', 'EN_COURS', 'TERMINEE', 'ANNULEE')),
    assigne_a_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    date_echeance TIMESTAMPTZ,
    date_cloture TIMESTAMPTZ,
    rapport TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tech_tasks_statut ON technical_tasks(statut);
CREATE INDEX IF NOT EXISTS idx_tech_tasks_assigne ON technical_tasks(assigne_a_user_id);

-- ----------------------------------------------------------------------------
-- 9. NOTIFICATIONS (SUIVI, ÉVÉNEMENTS, STATUTS)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reservation_id UUID REFERENCES reservations(id) ON DELETE CASCADE,
    canal VARCHAR(20) NOT NULL DEFAULT 'EMAIL' CHECK (canal IN ('EMAIL', 'SMS', 'IN_APP')),
    evenement_declencheur VARCHAR(50) NOT NULL CHECK (evenement_declencheur IN (
        'DEMANDE_CREEE',
        'RESERVATION_VALIDEE',
        'RESERVATION_REFUSEE',
        'RAPPEL_PAIEMENT',
        'RAPPEL_EDL',
        'CONTRAT_A_SIGNER',
        'ANNULATION'
    )),
    destinataire VARCHAR(255) NOT NULL,
    sujet VARCHAR(255),
    contenu TEXT NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut IN ('EN_ATTENTE', 'ENVOYE', 'ECHOUE', 'DELIVRE')),
    date_envoi TIMESTAMPTZ,
    erreur_message TEXT,
    tentatives INT NOT NULL DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_statut ON notifications(statut);

-- ----------------------------------------------------------------------------
-- 10. THÈMES (DONNÉES DE RÉFÉRENCE) & CONFIGURATION COMMUNALE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS themes (
    id VARCHAR(50) PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    description TEXT,
    is_high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    variables_css JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Sécurisation contre la suppression accidentelle des 8 thèmes institutionnels officiels
CREATE OR REPLACE FUNCTION prevent_theme_deletion()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Les 8 thèmes institutionnels officiels de PubliLoc sont protégés et ne peuvent pas être supprimés.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_no_delete_themes ON themes;
CREATE TRIGGER trg_no_delete_themes
    BEFORE DELETE ON themes
    FOR EACH ROW
    EXECUTE FUNCTION prevent_theme_deletion();

-- Insertion des 8 thèmes institutionnels (le thème n°1 'lisledabeau' est la référence par défaut)
INSERT INTO themes (id, nom, description, is_high_contrast, is_default, variables_css) VALUES
    ('lisledabeau', 'L''Isle-d''Abeau (Dauphiné)', 'Identité communale officielle - Bleu institutionnel (#1e3a8a), pierre dorée et accents naturels', false, true, '{}'::jsonb),
    ('ocean', 'Azur & Littoral', 'Inspiration maritime - Nuances bleu azur et turquoise', false, false, '{}'::jsonb),
    ('terroirs', 'Terracotta & Tuiles', 'Inspiration toitures traditionnelles et briques ocres', false, false, '{}'::jsonb),
    ('moderne', 'Ardoise Métropole', 'Inspiration contemporaine - Gris ardoise et bleu nuit', false, false, '{}'::jsonb),
    ('provence', 'Vigne & Lavande', 'Inspiration provençale - Pourpre élégant et violet terroir', false, false, '{}'::jsonb),
    ('foret', 'Émeraude & Nature', 'Inspiration parcs et écologie - Vert émeraude et sauge', false, false, '{}'::jsonb),
    ('republique', 'Marianne Républicaine', 'Couleurs républicaines officielles - Bleu France et Rouge Carmin', false, false, '{}'::jsonb),
    ('contraste', 'Contraste Élevé RGAA', 'Optimisé pour l''accessibilité visuelle renforcée (ratio > 7:1)', true, false, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Configuration officielle de la collectivité territoriale (singleton avec clé étrangère stricte vers themes)
CREATE TABLE IF NOT EXISTS commune_config (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    nom_commune VARCHAR(150) NOT NULL DEFAULT 'L''Isle-d''Abeau',
    code_postal VARCHAR(10) NOT NULL DEFAULT '38080',
    siret VARCHAR(14) NOT NULL DEFAULT '21380193400010',
    adresse VARCHAR(255) NOT NULL DEFAULT '12 Rue de l''Hôtel de Ville',
    telephone VARCHAR(25) NOT NULL DEFAULT '04 74 18 20 00',
    email_contact VARCHAR(255) NOT NULL DEFAULT 'contact@mairie-ida.fr',
    logo_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    active_theme_id VARCHAR(50) NOT NULL DEFAULT 'lisledabeau' REFERENCES themes(id) ON DELETE RESTRICT,
    delai_min_reservation_jours INT NOT NULL DEFAULT 7 CHECK (delai_min_reservation_jours >= 0),
    delai_annulation_sans_frais_jours INT NOT NULL DEFAULT 15 CHECK (delai_annulation_sans_frais_jours >= 0),
    duree_validite_option_heures INT NOT NULL DEFAULT 72 CHECK (duree_validite_option_heures > 0),
    rgpd_duree_conservation_annees INT NOT NULL DEFAULT 5 CHECK (rgpd_duree_conservation_annees >= 1),
    reglement_general_doc_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    conditions_generales_texte TEXT,
    mentions_legales_texte TEXT,
    smtp_host VARCHAR(255) DEFAULT 'smtp.publiloc.local',
    smtp_port INT DEFAULT 587 CHECK (smtp_port > 0),
    smtp_user VARCHAR(255) DEFAULT 'notifications@publiloc.local',
    smtp_from_email VARCHAR(255) DEFAULT 'ne-pas-repondre@mairie-ida.fr',
    smtp_from_nom VARCHAR(150) DEFAULT 'Mairie de L''Isle-d''Abeau - PubliLoc',
    smtp_use_tls BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO commune_config (
    id, nom_commune, code_postal, siret, adresse, telephone, email_contact, active_theme_id
) VALUES (
    1, 'L''Isle-d''Abeau', '38080', '21380193400010', '12 Rue de l''Hôtel de Ville', '04 74 18 20 00', 'contact@mairie-ida.fr', 'lisledabeau'
) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 11. TRAÇABILITÉ & JOURNAL D'AUDIT (AUDIT LOGS)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    correlation_id VARCHAR(64),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ip_address VARCHAR(45),
    user_agent TEXT,
    action VARCHAR(50) NOT NULL CHECK (action IN (
        'CREATION',
        'MODIFICATION',
        'VALIDATION',
        'REFUS',
        'ANNULATION',
        'PAIEMENT',
        'SIGNATURE',
        'MODIF_CONFIG',
        'ACTION_ADMIN',
        'ANONYMISATION',
        'CONNEXION',
        'DECONNEXION'
    )),
    entite_type VARCHAR(50) NOT NULL CHECK (entite_type IN (
        'RESERVATION',
        'SALLE',
        'EQUIPEMENT',
        'CONTRAT',
        'FACTURE',
        'PAIEMENT',
        'CAUTION',
        'ETAT_DES_LIEUX',
        'DOMMAGE',
        'CONFIGURATION',
        'UTILISATEUR',
        'DOCUMENT'
    )),
    entite_id VARCHAR(100),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entite ON audit_logs(entite_type, entite_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(created_at);
