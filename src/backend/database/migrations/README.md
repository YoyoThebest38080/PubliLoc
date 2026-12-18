# Migrations PostgreSQL — PubliLoc

Ce répertoire contient l'ensemble des scripts de structure et d'évolution du schéma de la base de données PostgreSQL pour l'application **PubliLoc**.

---

## 1. État Réel du Schéma : Migration Initiale Complète (`001_initial_schema.sql`)

Contrairement à l'ébauche initiale du socle, **l'intégralité du modèle de données est d'ores et déjà modélisée, exécutée et validée en base** via le script de migration initiale `001_initial_schema.sql`.

Le schéma compte exactement **28 tables relationnelles** créées par des instructions `CREATE TABLE IF NOT EXISTS`, dotées de contraintes strictes d'intégrité (clés étrangères, exclusions GiST temporelles, checks d'intervalles et de plafonds), d'index de performance et de déclencheurs fonctionnels.

### Répartition fonctionnelle des 28 tables réelles du schéma SQL :

1. **Rôles, Utilisateurs & Profils** (5 tables) :
   - `roles` : Définition des rôles applicatifs (`CITOYEN`, `GESTIONNAIRE`, `ADMINISTRATEUR`).
   - `users` : Comptes utilisateurs, identifiants, hash de mot de passe et statut d'activation.
   - `user_profiles` : Profils détaillés usagers (particulier, association, entreprise, SIREN/SIRET, coordonnées).
   - `documents` : Pièces justificatives et documents téléversés par les usagers (attestations d'assurance, statuts, RIB).
   - `signatures` : Horodatages et empreintes de signature électronique des documents et conventions.

2. **Patrimoine Communal & Salles** (2 tables) :
   - `rooms` : Salles municipales disponibles à la location (surfaces, jauges assis/debout, accessibilité PMR, statut).
   - `room_photos` : Photothèque des salles avec ordre d'affichage et sélection de l'image de couverture.

3. **Parc Matériel & Maintenance** (2 tables) :
   - `equipment` : Matériel communal mobilisable (tables, chaises, vidéo-projecteurs, sonorisation, stocks totaux et disponibles).
   - `equipment_maintenances` : Périodes d'indisponibilité pour révision ou réparation technique avec contrôle des stocks.

4. **Grilles Tarifaires & Saisonnalité** (3 tables) :
   - `tariff_seasons` : Découpage saisonnier et périodes tarifaires municipales.
   - `room_tariffs` : Grille tarifaire applicable aux salles selon le profil usager, la durée et la saison.
   - `equipment_tariffs` : Grille tarifaire des matériels et équipements selon le profil usager et la saison.

5. **Réservations & Planning** (3 tables) :
   - `reservations` : Dossiers de réservation, usager demandeur, objet de l'événement et statut global.
   - `reservation_rooms` : Créneaux horaires d'occupation de salle avec contrainte d'exclusion GiST anti-chevauchement (`CONFIRME`).
   - `reservation_equipments` : Matériel réservé par tranche horaire et quantités allouées.

6. **Engagements Juridiques, Facturation & Paiements** (4 tables) :
   - `contracts` : Conventions d'occupation temporaire du domaine public et contrats générés.
   - `invoices` : Factures d'occupation générées (montants HT, TVA, TTC, statut et échéance).
   - `payments` : Historique des paiements enregistrés (virements, régie, chèques, CB).
   - `deposits` : Cautions et dépôts de garantie avec contrôle de cohérence (`montant_retenu_centimes <= montant_depose_centimes`).

7. **États des Lieux, Dégradations & Logistique Technique** (5 tables) :
   - `inventories` : États des lieux d'entrée et de sortie avec contrainte d'unicité (`reservation_id`, `type`).
   - `inventory_items` : Relevés contradictoires détaillés élément par élément.
   - `damages` : Constats de dégradations, descriptions et chiffrage prévisionnel des réparations.
   - `damage_photos` : Pièces photographiques associées aux constats de dégradations.
   - `technical_tasks` : Tâches de préparation technique, nettoyage ou manutention confiées aux agents communaux.

8. **Configuration Territoriale, Notifications & Traçabilité** (4 tables) :
   - `themes` : Thèmes graphiques municipaux préconfigurés (charte graphique, couleurs, typographies, collectivité).
   - `commune_config` : Paramètres de l'instance locale (nom de la commune, code postal, coordonnées, thème actif).
   - `notifications` : Notifications système et alertes destinées aux utilisateurs.
   - `audit_logs` : Journalisation d'audit immuable des actions sensibles avec identifiant de corrélation.

---

### Vérification de correspondance avec `001_initial_schema.sql` :

Chacune des **28 tables** énumérées ci-dessous correspond rigoureusement à une clause `CREATE TABLE IF NOT EXISTS` présente dans `001_initial_schema.sql` :

| #   | Nom de la table SQL      | Instruction dans `001_initial_schema.sql`           |
| --- | ------------------------ | --------------------------------------------------- |
| 1   | `roles`                  | `CREATE TABLE IF NOT EXISTS roles`                  |
| 2   | `users`                  | `CREATE TABLE IF NOT EXISTS users`                  |
| 3   | `documents`              | `CREATE TABLE IF NOT EXISTS documents`              |
| 4   | `signatures`             | `CREATE TABLE IF NOT EXISTS signatures`             |
| 5   | `user_profiles`          | `CREATE TABLE IF NOT EXISTS user_profiles`          |
| 6   | `rooms`                  | `CREATE TABLE IF NOT EXISTS rooms`                  |
| 7   | `room_photos`            | `CREATE TABLE IF NOT EXISTS room_photos`            |
| 8   | `equipment`              | `CREATE TABLE IF NOT EXISTS equipment`              |
| 9   | `equipment_maintenances` | `CREATE TABLE IF NOT EXISTS equipment_maintenances` |
| 10  | `tariff_seasons`         | `CREATE TABLE IF NOT EXISTS tariff_seasons`         |
| 11  | `room_tariffs`           | `CREATE TABLE IF NOT EXISTS room_tariffs`           |
| 12  | `equipment_tariffs`      | `CREATE TABLE IF NOT EXISTS equipment_tariffs`      |
| 13  | `reservations`           | `CREATE TABLE IF NOT EXISTS reservations`           |
| 14  | `reservation_rooms`      | `CREATE TABLE IF NOT EXISTS reservation_rooms`      |
| 15  | `reservation_equipments` | `CREATE TABLE IF NOT EXISTS reservation_equipments` |
| 16  | `contracts`              | `CREATE TABLE IF NOT EXISTS contracts`              |
| 17  | `invoices`               | `CREATE TABLE IF NOT EXISTS invoices`               |
| 18  | `payments`               | `CREATE TABLE IF NOT EXISTS payments`               |
| 19  | `deposits`               | `CREATE TABLE IF NOT EXISTS deposits`               |
| 20  | `inventories`            | `CREATE TABLE IF NOT EXISTS inventories`            |
| 21  | `inventory_items`        | `CREATE TABLE IF NOT EXISTS inventory_items`        |
| 22  | `damages`                | `CREATE TABLE IF NOT EXISTS damages`                |
| 23  | `damage_photos`          | `CREATE TABLE IF NOT EXISTS damage_photos`          |
| 24  | `technical_tasks`        | `CREATE TABLE IF NOT EXISTS technical_tasks`        |
| 25  | `notifications`          | `CREATE TABLE IF NOT EXISTS notifications`          |
| 26  | `themes`                 | `CREATE TABLE IF NOT EXISTS themes`                 |
| 27  | `commune_config`         | `CREATE TABLE IF NOT EXISTS commune_config`         |
| 28  | `audit_logs`             | `CREATE TABLE IF NOT EXISTS audit_logs`             |

---

## 2. Stratégie de Migrations pour les Évolutions Futures

Pour toute modification ultérieure du schéma (ajout de colonnes, nouvelles tables, refonte de contraintes), les règles suivantes sont obligatoires :

### Règle 1 : Nommage et Versionnement Séquentiel

- Tout nouveau script de migration doit adopter le format numérique séquentiel :  
  `002_<nom_descriptif_en_snake_case>.sql` (ex: `002_add_notification_preferences.sql`).
- L'historique des migrations appliquées est tracé en base via la table dédiée `schema_migrations` ou le runner `src/backend/database/scripts/run-migrations.ts`.

### Règle 2 : Idempotence et Rejouabilité

- Tous les scripts doivent être rejouables sans erreur (`IF NOT EXISTS`, `IF EXISTS`, `DROP CONSTRAINT IF EXISTS`).
- Exemple pour une colonne :
  ```sql
  ALTER TABLE rooms ADD COLUMN IF NOT EXISTS qr_code_url VARCHAR(255);
  ```
- Exemple pour un type énuméré ou une fonction :
  ```sql
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'my_new_enum') THEN
      CREATE TYPE my_new_enum AS ENUM ('VALEUR_A', 'VALEUR_B');
    END IF;
  END $$;
  ```

### Règle 3 : Atomicité Transactionnelle (`BEGIN ... COMMIT`)

- Chaque script de migration doit être encapsulé dans une transaction unique :
  ```sql
  BEGIN;
  -- Instructions DDL / DML
  COMMIT;
  ```
- En cas d'erreur ou d'échec de contrainte, PostgreSQL annule l'intégralité des instructions (`ROLLBACK` automatique), garantissant l'absence d'états intermédiaires corrompus.

### Règle 4 : Validation Obligatoire de Non-Régression

- Après chaque nouvelle migration, la suite de tests d'intégrité transactionnelle doit impérativement être exécutée :
  ```bash
  npm run test:integrity
  ```
- Ce test vérifie que les 8 règles fondamentales du CDC (anti-chevauchement GiST, contrôle des dates, plafonds de retenue, unicité des états des lieux, etc.) restent strictement respectées.

### Règle 5 : Stratégie Expand / Contract (Évolution sans interruption)

- Lors de modifications structurelles sur des colonnes existantes :
  1. **Phase Expand** : Créer la nouvelle colonne ou table comme optionnelle (`NULL`) sans casser le code existant.
  2. **Phase Migration de données** : Synchroniser les données existantes par batch ou déclencheur.
  3. **Phase Contract** : Rendre la nouvelle colonne obligatoire (`NOT NULL`) et supprimer l'ancienne colonne après déploiement du code applicatif compatible.

---

## 3. Registre des Migrations Appliquées

| Version | Fichier                                      | Description & Objectif                                                                                                                                                                                                                              | Statut        |
| ------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `001`   | `001_initial_schema.sql`                     | Schéma initial complet : 28 tables métier relationnelles, extensions `pgcrypto` et `btree_gist`, contrainte GiST anti-chevauchement, index et déclencheurs fonctionnels.                                                                            | **Appliquée** |
| `002`   | `002_add_must_change_password.sql`           | Ajout de la colonne `must_change_password BOOLEAN NOT NULL DEFAULT FALSE` sur la table `users` pour forcer le renouvellement de mot de passe lors de la première connexion des comptes provisionnés administrativement (mots de passe temporaires). | **Appliquée** |
| `003`   | `003_add_reservation_reference_sequence.sql` | Création de la séquence PostgreSQL `reservation_reference_seq` pour la génération strictement incrémentale et sans collision des références de réservation au format `RES-YYYY-XXXXXX`.                                                             | **Appliquée** |
| `004`   | `004_add_invoice_reference_sequence.sql`     | Création de la séquence PostgreSQL `invoice_reference_seq` pour la génération strictement incrémentale et sans collision des références de factures au format `FAC-YYYY-XXXXXX`.                                                                    | **Appliquée** |
| `005`   | `005_add_billing_payment_config.sql`         | Ajout du gabarit de facturation (`invoice_template_config`), catalogue des prestataires de paiement (`payment_providers`), options de paiement et facturation électronique sur `commune_config`, et référence PDP sur `invoices`.                   | **Appliquée** |
| `006`   | `006_add_validation_formelle_method.sql`     | Élargissement de la contrainte CHECK `signatures_methode_signature_check` sur la table `signatures` pour autoriser la valeur `VALIDATION_FORMELLE` (double acquittement horodaté par clic) aux côtés des méthodes existantes.                       | **Appliquée** |
| `015`   | `015_add_payment_providers.sql`              | Extension du catalogue `payment_providers` avec 5 nouveaux prestataires : PayPal, Stripe, Payplug, Adyen et Mollie (inactifs par défaut).                                                                                                           | **Appliquée** |

### Détails de la Migration 002 (`002_add_must_change_password.sql`) :

- **Table cible** : `users`
- **Colonne ajoutée** : `must_change_password` (`BOOLEAN NOT NULL DEFAULT FALSE`)
- **Garanties** : Idempotente (`IF NOT EXISTS`), transactionnelle atomique (`BEGIN ... COMMIT`), rétrocompatible (valeur par défaut `FALSE` pour les utilisateurs existants).
- **Validation** : Intégrité validée via `npm run test:integrity` (8/8 contraintes validées sans régression).

### Détails de la Migration 003 (`003_add_reservation_reference_sequence.sql`) :

- **Objet créé** : Séquence PostgreSQL `reservation_reference_seq`
- **Paramètres** : `START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1`
- **Garanties** : Idempotente (`CREATE SEQUENCE IF NOT EXISTS`), transactionnelle atomique (`BEGIN ... COMMIT`), aucune altération de table existante.
- **Usage applicatif** : Appel transactionnel à `nextval('reservation_reference_seq')` lors de la création d'une réservation, éliminant tout risque de collision de référence.
- **Validation** : Intégrité validée via `npm run test:integrity` (8/8 contraintes validées sans régression).

### Détails de la Migration 004 (`004_add_invoice_reference_sequence.sql`) :

- **Objet créé** : Séquence PostgreSQL `invoice_reference_seq`
- **Paramètres** : `START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1`
- **Garanties** : Idempotente (`CREATE SEQUENCE IF NOT EXISTS`), transactionnelle atomique (`BEGIN ... COMMIT`), aucune altération de table existante.
- **Usage applicatif** : Appel transactionnel à `nextval('invoice_reference_seq')` lors de la création d'une facture, éliminant tout risque de collision de référence.
- **Validation** : Intégrité validée via `npm run test:integrity` (8/8 contraintes validées sans régression).

### Détails de la Migration 005 (`005_add_billing_payment_config.sql`) :

- **Objets créés & modifiés** :
  1. **Table `invoice_template_config`** : Singleton (`id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`) contenant les mentions légales et coordonnées obligatoires (`nom_entite`, `adresse_ligne1`, `code_postal`, `ville`, `siret` 14 car.), ainsi que les champs optionnels (`adresse_ligne2`, `email_contact`, `telephone_contact`, `iban_masque`, `mentions_legales_pied_page`, `logo_document_id` FK documents) et `updated_at`.
  2. **Table `payment_providers`** : Catalogue multi-lignes des prestataires de paiement (`id UUID PK`, `code VARCHAR UNIQUE`, `libelle VARCHAR`, `actif BOOLEAN DEFAULT FALSE`, `configuration JSONB`, `created_at`, `updated_at`).
  3. **Colonnes ajoutées à `commune_config`** :
     - `paiement_en_ligne_actif BOOLEAN NOT NULL DEFAULT FALSE`
     - `suivi_paiements_actif BOOLEAN NOT NULL DEFAULT TRUE`
     - `facturation_electronique_active BOOLEAN NOT NULL DEFAULT FALSE`
     - `pdp_configuration JSONB DEFAULT '{}'::jsonb`
  4. **Colonne ajoutée à `invoices`** :
     - `numero_facturation_electronique VARCHAR(100)` (nullable, applicable uniformément aux 4 types de factures `ACOMPTE`, `SOLDE`, `AVOIR`, `DOMMAGES`), indexée.
- **Garanties** : Idempotente (`IF NOT EXISTS`, `ON CONFLICT`), transactionnelle atomique (`BEGIN ... COMMIT`), non-destructive (aucun DROP, aucun RENAME), valeurs par défaut explicites conformes au statut non activé.
- **Validation** : Intégrité validée via `npm run test:integrity` (8/8 contraintes validées sans régression).

### Détails de la Migration 006 (`006_add_validation_formelle_method.sql`) :

- **Table cible** : `signatures`
- **Contrainte modifiée** : `signatures_methode_signature_check`
- **Évolution** : Suppression puis recréation à l'identique de la contrainte CHECK afin d'ajouter `'VALIDATION_FORMELLE'` à la liste autorisée : `CHECK (methode_signature IN ('ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT', 'CERTIFICAT', 'VALIDATION_FORMELLE'))`.
- **Usage métier** : Permet la traçabilité des validations formelles par double clic horodaté sans obliger au recours à un certificat qualifié ou OTP.
- **Garanties** : Idempotente (`DROP CONSTRAINT IF EXISTS` puis `ADD CONSTRAINT`), transactionnelle atomique (`BEGIN ... COMMIT`), conservation stricte du nom original de la contrainte (`signatures_methode_signature_check`), aucune modification de colonne, de table tierce ou de données préexistantes.
- **Validation** : Intégrité validée via `npm run test:integrity` (8/8 contraintes validées sans régression).
