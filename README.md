<!--
  =============================================================================
  Projet : PubliLoc — Gestion et Réservation de Salles & Équipements
  Auteur & Réalisation : LTechnologie & Conseil
  Conformité : Cahier des Charges (CDC) — Section 9
  =============================================================================
-->

# PubliLoc — Plateforme de Gestion et Réservation de Salles & Matériels

> **PubliLoc** est une solution logicielle complète, moderne et sécurisée de gestion et de réservation d'équipements, de salles municipales et de matériels, conçue spécifiquement pour répondre aux exigences réglementaires et opérationnelles des collectivités territoriales (mairies, communautés de communes, métropoles et établissements publics).

Réalisé par **LTechnologie & Conseil**, le projet concilie une expérience usager fluide et accessible (guichet citoyen dématérialisé) avec un outillage métier exhaustif pour les gestionnaires communaux et administrateurs (instruction des demandes, facturation, régie, signatures électroniques, états des lieux contradictoires et personnalisation graphique).

---

## Sommaire

1. [Périmètre Fonctionnel & Modules Métier](#1-périmètre-fonctionnel--modules-métier)
2. [Principes d'Architecture & Robustesse Technique](#2-principes-darchitecture--robustesse-technique)
3. [Arborescence du Projet](#3-arborescence-du-projet)
4. [Prérequis Système](#4-prérequis-système)
5. [Base de Données PostgreSQL & Migrations](#5-base-de-données-postgresql--migrations)
6. [Comptes de Démonstration & Recette (Seed)](#6-comptes-de-démonstration--recette-seed)
7. [Variables d'Environnement](#7-variables-denvironnement)
8. [Tâches Planifiées & Rappels Automatiques (J-7)](#8-tâches-planifiées--rappels-automatiques-j-7)
9. [Commandes de Qualité, Tests & Déploiement](#9-commandes-de-qualité-tests--déploiement)
10. [Guide d'Extension Backend](#10-guide-dextension-backend)
11. [Mention Légale & Signature (CDC — Section 9)](#11-mention-légale--signature-cdc--section-9)

---

## 1. Périmètre Fonctionnel & Modules Métier

PubliLoc couvre l'intégralité du cycle de vie des réservations et de l'administration du domaine public :

### A. Gestion du Patrimoine Communal (Salles & Matériels)

- **Catalogue des Espaces & Salles** : Fiches détaillées, localisation géographique, jauges maximales (debout / assis), règles d'usage, photos et inventaire des équipements fixes.
- **Contrainte Anti-Chevauchement GiST** : Contrôle mathématique de non-conflit sur les créneaux horaires au niveau PostgreSQL via l'extension `btree_gist`, interdisant physiquement toute double réservation sur un même espace.
- **Inventaire du Matériel Physique** : Gestion de stocks quantitatifs, immobilisation automatique lors des réservations validées, traçabilité des maintenances avec contrôle strict de plafond de stock.

### B. Grille Tarifaire Dynamique & Saisons

- **Moteur de Tarification Multi-Critères** : Modulation selon la saisonnalité (haute saison, basse saison, période estivale), le profil usager (particulier résident, association locale, entreprise extérieure, etc.) et l'unité temporelle (horaire, demi-journée, journée, forfait week-end).
- **Intégrité Fiscale** : Calcul automatique et cohérence certifiée du montant HT, du taux de TVA légal et du montant TTC en centimes d'euros, avec dates d'effet et d'expiration.

### C. Moteur de Réservation & Instruction

- **Workflow d'Instruction à 6 Statuts** : `EN_ATTENTE` ➔ `EN_COURS_INSTRUCTION` ➔ `VALIDEE` (ou `REFUSEE` avec motif motivé) ➔ `CLOTUREE` (ou `ANNULEE`).
- **Génération Sécurisée de Référence** : Numérotation séquentielle certifiée `RES-AAAA-XXXXXX` via séquence PostgreSQL native.
- **Calendrier Public Interactif** : Consultation temps réel des disponibilités et des créneaux par salle.

### D. Facturation, Régie & Cautions

- **Numérotation Réglementaire des Factures** : Séquence comptable continue et inaltérable `FAC-AAAA-XXXXXX`.
- **Paiements en Ligne & Prestataires** : Prise en charge modulaire de **PayFiP** (DGFiP / TIPI pour les finances publiques) et **Stripe** pour les règlements par carte bancaire.
- **Gestion des Acomptes & Soldes** : Suivi des échéances et délivrance immédiate de reçus d'acquittement officiels.
- **Gestion Complète des Cautions** : Enregistrement du dépôt (chèque, virement, empreinte bancaire), restitution ou encaissement partiel/total avec contrôle strict de plafond de retenue.
- **Modèle de Facture Personnalisable** : Mentions légales, SIRET, logo communal et pied de page configurables par l'administrateur.

### E. Gestion Électronique des Documents (GED) & Stockage Cloud

- **Dépôt des Pièces Justificatives** : Attestations d'assurance responsabilité civile, statuts d'association, pièces d'identité, justificatifs de domicile.
- **Contrôle Strict de Sécurité** : Filtrage sur types MIME autorisés (PDF, PNG, JPEG), vérification des octets magiques (_magic bytes_) et plafonnement de taille.
- **Abstraction Multi-Fournisseurs** :
  - **Stockage Local** sur système de fichiers avec proxy applicatif sécurisé.
  - **Google Cloud Storage (GCS)** avec génération d'URLs signées temporaires pour un hébergement cloud scalable.

### F. Signatures Électroniques des Conventions

- **Génération Automatique de la Convention PDF** : Document contractuel reprenant l'ensemble des clauses, créneaux, tarifs et cautions.
- **Parcours d'Émargement Numérique** : Signature électronique traçable avec horodatage, empreinte cryptographique SHA-256, adresse IP, user-agent et validation par code OTP (courriel/SMS) ou validation formelle d'autorité par le gestionnaire.

### G. États des Lieux Contradictoires (Entrée / Sortie)

- **Application Mobile / Tablette Terrain** : Outil conçu pour les agents communaux lors de la remise et de la restitution des clés.
- **Inventaire Détaillé & Relevé des Compteurs** : Évaluation pièce par pièce, état du mobilier, propreté, relevés d'index eau, électricité et gaz.
- **Dépôt de Photos Contradictoires** : Téléversement instantané de clichés datés avant et après l'événement.
- **Double Signature Conjointement Opposable** : Émargement numérique contradictoire (agent communal et usager demandeur).
- **Automatisation Post-Événement** : Génération du procès-verbal contradictoire PDF et déclenchement direct de la restitution ou retenue de caution.

### H. Tâches Planifiées & Rappels Automatiques (J-7)

- **Endpoint Externe Dédié** : `POST /api/cron/rappels-j7` pilotable par un ordonnanceur externe (Cloud Scheduler, cron système, EventBridge).
- **Sécurité par Jeton Partagé** : Authentification stricte via `CRON_SECRET` vérifiée en temps constant (`timingSafeEqual`).
- **Garantie d'Idempotence** : Marquage atomique en base (`rappel_j7_envoye_at`) garantissant qu'aucun usager ne reçoit de rappel en doublon.

### I. Personnalisation Visuelle & Thèmes Institutionnels

- **16 Thèmes Municipaux & Régionaux** : Palettes pré-intégrées (L'Isle-d'Abeau, République Officielle, Océan, Forêt, Lavande, etc.).
- **Créateur de Thèmes Personnalisés** : Interface d'administration pour composer et appliquer une charte graphique sur-mesure persistée en base avec journal d'audit.

### J. Sécurité, Rôles RBAC & Conformité RGPD

- **3 Niveaux d'Accès Stricts (RBAC)** : `CITOYEN`, `GESTIONNAIRE`, `ADMINISTRATEUR`.
- **Protection Cryptographique** : Hachage de mots de passe par Argon2id / bcrypt, jetons de session JWT sécurisés en cookies `HttpOnly; SameSite=Lax; Secure`.
- **Portabilité RGPD** : Endpoint d'exportation intégrale des données personnelles au format JSON pour les usagers demandeurs.
- **Audit Trail Exhaustif** : Journalisation immuable de chaque action sensible (connexions, modifications tarifaires, décisions d'instruction, états des lieux).

---

## 2. Principes d'Architecture & Robustesse Technique

L'architecture logicielle de PubliLoc est structurée selon les meilleurs standards du génie logiciel :

- **Séparation stricte Frontend / Backend** :
  - **Frontend (Next.js 15 App Router / React 19)** : Composants UI accessibles, formulaires validés côté client, transitions fluides via `motion`, client HTTP unifié avec propagation automatique des identifiants de corrélation.
  - **Backend (Node.js 3-tiers modulaire)** : Découpage systématique de chaque domaine fonctionnel en **Contrôleur** (HTTP, validation Zod, codes HTTP standards), **Service** (règles métier, transactions, logique applicative) et **Repository** (requêtes SQL paramétrées).
- **PostgreSQL Transactionnel Résilient** :
  - Pool de connexions optimisé (`pg.Pool`) avec gestion automatique des déconnexions, `idleTimeoutMillis`, `connectionTimeoutMillis` et fermeture propre (_graceful shutdown_).
  - Aucune dépendance à un ORM lourd : requêtes SQL pures, hautement optimisées et typées, protégées contre toute injection SQL via paramètres positionnels `$1, $2, ...`.
- **Observabilité & Sécurité par Conception** :
  - Middleware d'injection et d'extraction de Correlation ID (`x-correlation-id`).
  - Logger structuré JSON avec masquage automatique des secrets et informations confidentielles (`password`, `token`, `secret`, `authorization`).
  - Rate limiting à fenêtre glissante pour prémunir les routes sensibles (authentification, création de compte, cron).
- **Gestion Centralisée des Erreurs** :
  - Hiérarchie d'erreurs standardisée : `AppError`, `ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `DatabaseError`.
  - Format de réponse JSON uniforme : `{ success: false, error: { code, message, correlationId, timestamp } }`.

---

## 3. Arborescence du Projet

```text
├── .editorconfig                                  # Conventions d'édition multi-éditeurs
├── .env.example                                   # Modèle exhaustif des variables d'environnement
├── .eslintrc.json                                 # Configuration ESLint 9
├── .github/
│   └── workflows/
│       └── ci.yml                                 # Pipeline CI/CD GitHub Actions
├── .nvmrc                                         # Version Node.js recommandée (>=20.0.0)
├── .prettierignore                                # Exclusions Prettier
├── .prettierrc.json                               # Règles de formatage Prettier
├── README.md                                      # Documentation complète du projet
├── app/                                           # Pages et routes Next.js (App Router)
│   ├── admin/                                     # Back-office d'administration
│   │   ├── facturation/                           # Configuration de la facturation & mentions
│   │   ├── notifications/                         # Configuration des courriels & SMTP
│   │   ├── page.tsx                               # Tableau de bord d'administration
│   │   └── themes/                                # Gestionnaire de thèmes et personnalisation
│   ├── api/                                       # Endpoints d'API HTTP REST
│   │   ├── admin/                                 # API d'administration et audits
│   │   ├── auth/                                  # API de connexion, inscription, renouvellement
│   │   ├── billing-config/                        # API de configuration de facturation
│   │   ├── cron/rappels-j7/                       # Endpoint cron sécurisé des rappels J-7
│   │   ├── documents/                             # API GED (dépôt, consultation, validation)
│   │   ├── equipment/                             # API gestion du matériel et inventaire
│   │   ├── etats-des-lieux/                       # API des états des lieux contradictoires
│   │   ├── health/                                # API sonde de santé système
│   │   ├── invoice-template/                      # API modèle de facture
│   │   ├── invoices/                              # API de facturation
│   │   ├── notification-config/                   # API de configuration des notifications
│   │   ├── payment-providers/                     # API de configuration des passerelles de paiement
│   │   ├── payments/                              # API de gestion des paiements & reçus
│   │   ├── reservations/                          # API de réservation et instruction
│   │   ├── rooms/                                 # API catalogue des salles et créneaux
│   │   ├── tariffs/                               # API grille tarifaire et saisons
│   │   ├── theme/                                 # API thèmes actifs et personnalisés
│   │   └── users/export-rgpd/                     # API d'export de données personnelles RGPD
│   ├── calendrier/                                # Page calendrier public des disponibilités
│   ├── connexion/                                 # Page d'authentification usagers & agents
│   ├── gestionnaire/                              # Espace métier pour agents communaux
│   │   ├── materiel/                              # Gestion des stocks et immobilisations
│   │   ├── reservations/                          # Instruction des demandes de réservation
│   │   ├── salles/                                # Administration des fiches salles
│   │   └── tarifs/                                # Configuration de la grille tarifaire
│   ├── globals.css                                # Styles globaux Tailwind CSS v4
│   ├── inscription/                               # Page de création de compte citoyen
│   ├── layout.tsx                                 # Layout racine React avec injection de thème
│   ├── mes-reservations/                          # Espace usager : suivi, paiement, signature
│   ├── mon-compte/                                # Espace usager : profil, pièces, export RGPD
│   ├── not-found.tsx                              # Page 404 stylisée
│   ├── page.tsx                                   # Page d'accueil portail PubliLoc
│   └── salles/                                    # Catalogue public interactif des salles
├── metadata.json                                  # Métadonnées applicatives AI Studio
├── package.json                                   # Dépendances npm et scripts de construction
├── src/
│   ├── backend/
│   │   ├── config/                                # Validation et typage des configurations Zod
│   │   ├── database/                              # Couche de persistance PostgreSQL
│   │   │   ├── migrations/                        # 11 fichiers SQL transactionnels ordonnés
│   │   │   │   ├── 001_initial_schema.sql
│   │   │   │   ├── 002_add_must_change_password.sql
│   │   │   │   ├── 003_add_reservation_reference_sequence.sql
│   │   │   │   ├── 004_add_invoice_reference_sequence.sql
│   │   │   │   ├── 005_add_billing_payment_config.sql
│   │   │   │   ├── 006_add_validation_formelle_method.sql
│   │   │   │   ├── 007_add_notification_config.sql
│   │   │   │   ├── 008_add_new_themes.sql
│   │   │   │   ├── 009_sync_themes_and_custom_support.sql
│   │   │   │   ├── 010_add_etats_des_lieux.sql
│   │   │   │   └── 011_add_rappel_j7_envoye_at.sql
│   │   │   ├── pool.ts                            # Gestionnaire du pool pg.Pool
│   │   │   └── scripts/                           # Scripts utilitaires d'amorçage et migration
│   │   │       ├── run-migrations.ts              # Exécuteur transactionnel des migrations SQL
│   │   │       ├── seed-demo-accounts.ts          # Amorçage des comptes de test (CITOYEN/AGENT/ADMIN)
│   │   │       ├── seed-demo-reservations.ts      # Jeux de données pour scénarios de recette
│   │   │       ├── teardown-demo-accounts.ts      # Nettoyage des données de test
│   │   │       └── test-integrity.ts              # Validation d'intégrité de la base de données
│   │   ├── errors/                                # Hiérarchie des erreurs et codes HTTP
│   │   ├── middlewares/                           # Middlewares Next.js (Auth, RateLimit, Erreurs)
│   │   ├── modules/                               # 18 modules métier découplés (Controller/Service/Repo)
│   │   │   ├── admin/
│   │   │   ├── auth/
│   │   │   ├── billing-config/
│   │   │   ├── cron/                              # Traitement des rappels J-7
│   │   │   ├── documents/                         # Gestion électronique des documents
│   │   │   ├── equipment/                         # Matériel et stocks
│   │   │   ├── etats-des-lieux/                   # États des lieux d'entrée et de sortie
│   │   │   ├── health/                            # Diagnostic et sonde de santé
│   │   │   ├── invoice-template/                  # Modèles de factures
│   │   │   ├── invoices/                          # Factures et régie
│   │   │   ├── notification-config/               # Paramétrage notifications
│   │   │   ├── payment-providers/                 # Passerelles PayFiP / Stripe
│   │   │   ├── payments/                          # Encaissements et reçus
│   │   │   ├── reservations/                      # Cycle de réservation et instruction
│   │   │   ├── rooms/                             # Salles et créneaux
│   │   │   ├── signatures/                        # Signatures électroniques et conventions
│   │   │   ├── tariffs/                           # Grille tarifaire et saisons
│   │   │   └── theme/                             # Thèmes institutionnels et personnalisés
│   │   ├── services/                              # Services d'infrastructure réutilisables
│   │   │   ├── cache/                             # Cache en mémoire / Redis
│   │   │   ├── notifications/                     # Notifications courriels (SMTP / Log)
│   │   │   ├── queue/                             # Files asynchrones (Memory / BullMQ)
│   │   │   └── storage/                           # Abstraction de stockage GED (Local / GCS)
│   │   └── utils/                                 # Logger structuré JSON et utilitaires
│   └── frontend/
│       ├── components/                            # Composants React modulaires (Header, Formulaires)
│       ├── hooks/                                 # Hooks React personnalisés
│       └── services/                              # Client API typé avec Correlation ID
├── tests/
│   ├── e2e/                                       # Scénarios de tests de bout en bout
│   ├── integration/                               # 15 suites de tests d'intégration d'API
│   └── unit/                                      # 37 suites de tests unitaires (593 tests)
└── tsconfig.json                                  # Configuration TypeScript stricte
```

---

## 4. Prérequis Système

- **Node.js** : version **v20.x** ou **v22.x** LTS (conforme au fichier `.nvmrc`).
- **npm** : version 10+.
- **PostgreSQL** : version 14 ou supérieure avec l'extension `btree_gist` activée.

---

## 5. Base de Données PostgreSQL & Migrations

La persistance repose sur un schéma PostgreSQL normalisé comprenant **31 tables métier**, des index GiST anti-collision, des clés étrangères en cascade contrôlée et des contraintes d'unicité strictes.

### Exécution des migrations transactionnelles

PubliLoc dispose d'un gestionnaire de migration transactionnel avec table technique `schema_migrations` :

```bash
# Applique séquentiellement toutes les migrations non encore exécutées
npm run migrate
```

Ce script réalise automatiquement :

1. La vérification de la disponibilité de la base de données (`pingDatabase()`).
2. La création de la table de suivi `schema_migrations` avec calcul d'empreinte SHA-256 (garantissant l'idempotence stricte).
3. L'exécution dans une transaction unique de chaque script SQL en attente (de `001_initial_schema.sql` à `011_add_rappel_j7_envoye_at.sql`).
4. Le contrôle d'intégrité final et la vérification des contraintes clés.

Pour vérifier l'intégrité de la structure et des relations :

```bash
npm run test:integrity
```

---

## 6. Comptes de Démonstration & Recette (Seed)

Pour faciliter les recettes fonctionnelles et démonstrations, un script d'amorçage idempotent permet de provisionner immédiatement 3 comptes types correspondant aux 3 rôles de l'application :

```bash
# Initialise les 3 comptes de démonstration et des réservations d'exemple
npm run seed:demo
```

### Identifiants des comptes de démonstration

| Rôle               | Adresse Courriel            | Mot de passe        | Profil & Droits                                                                                  |
| :----------------- | :-------------------------- | :------------------ | :----------------------------------------------------------------------------------------------- |
| **CITOYEN**        | `camille.vial@gmail.com`    | `Demo2026!PubliLoc` | Usager résident, dossier complet, accès au portail citoyen et réservations                       |
| **GESTIONNAIRE**   | `agent.fetes@mairie-ida.fr` | `Demo2026!PubliLoc` | Agent municipal du service fêtes & cérémonies, instruction, gestion des salles, matériel, tarifs |
| **ADMINISTRATEUR** | `admin.dsi@mairie-ida.fr`   | `Demo2026!PubliLoc` | Administrateur DSI, gestion des thèmes, configuration facturation, notifications, audits         |

Pour réinitialiser ou nettoyer les comptes et données de test :

```bash
npm run teardown:demo
```

---

## 7. Variables d'Environnement

Un fichier `.env.example` documenté est fourni à la racine. Pour initialiser votre environnement local :

```bash
cp .env.example .env.local
```

### Récapitulatif des variables de configuration

| Catégorie            | Variable                   | Obligatoire   | Valeur par défaut       | Description                                                             |
| :------------------- | :------------------------- | :------------ | :---------------------- | :---------------------------------------------------------------------- |
| **Application**      | `NODE_ENV`                 | Non           | `development`           | Environnement (`development`, `test`, `production`)                     |
|                      | `APP_NAME`                 | Non           | `PubliLoc`              | Nom affiché de l'instance communale                                     |
|                      | `APP_PORT`                 | Non           | `3000`                  | Port d'écoute du serveur HTTP                                           |
|                      | `APP_URL`                  | Recommandé    | `http://localhost:3000` | URL publique de l'application                                           |
| **PostgreSQL**       | `PGHOST`                   | Oui           | `localhost`             | Hôte du serveur de base de données                                      |
|                      | `PGPORT`                   | Oui           | `5432`                  | Port de connexion PostgreSQL                                            |
|                      | `PGDATABASE`               | Oui           | `publiloc`              | Nom de la base de données                                               |
|                      | `PGUSER`                   | Oui           | `publiloc_user`         | Utilisateur PostgreSQL                                                  |
|                      | `PGPASSWORD`               | Oui           | —                       | Mot de passe d'accès PostgreSQL                                         |
|                      | `PGSSL`                    | Non           | `false`                 | Activation de la couche SSL (`true`/`false`)                            |
|                      | `PGPOOL_MAX`               | Non           | `10`                    | Nombre maximum de connexions dans le pool                               |
|                      | `PG_CONNECTION_TIMEOUT_MS` | Non           | `10000`                 | Délai maximum de connexion (ms)                                         |
| **Authentification** | `JWT_SECRET`               | Oui           | —                       | Clé secrète de signature des jetons de session JWT (min. 32 caractères) |
|                      | `JWT_EXPIRES_IN`           | Non           | `7d`                    | Durée de validité des jetons de session                                 |
| **Tâches Cron**      | `CRON_SECRET`              | Oui (en prod) | —                       | Jeton secret partagé pour authentifier les appels à `/api/cron/*`       |
| **Stockage GED**     | `STORAGE_PROVIDER`         | Non           | `local`                 | Fournisseur de stockage (`local` ou `gcs`)                              |
|                      | `LOCAL_STORAGE_DIR`        | Si local      | `./storage/documents`   | Répertoire sur disque pour les pièces justificatives                    |
|                      | `GCS_BUCKET_NAME`          | Si gcs        | —                       | Nom du bucket Google Cloud Storage                                      |
|                      | `GCS_PROJECT_ID`           | Si gcs        | —                       | Identifiant du projet Google Cloud                                      |
| **Notifications**    | `NOTIFICATION_PROVIDER`    | Non           | `log`                   | Mode d'envoi des courriels (`log` ou `smtp`)                            |
|                      | `SMTP_HOST`                | Si smtp       | —                       | Hôte du serveur SMTP de la collectivité                                 |
|                      | `SMTP_PORT`                | Si smtp       | `587`                   | Port d'écoute SMTP (ex: 587, 465)                                       |
|                      | `SMTP_USER`                | Si smtp       | —                       | Nom d'utilisateur d'authentification SMTP                               |
|                      | `SMTP_PASS`                | Si smtp       | —                       | Mot de passe SMTP                                                       |
|                      | `SMTP_FROM`                | Si smtp       | `contact@publiloc.fr`   | Adresse d'expédition des notifications                                  |
| **Sécurité**         | `RATE_LIMIT_WINDOW_MS`     | Non           | `60000`                 | Fenêtre de limitation de débit (ms)                                     |
|                      | `RATE_LIMIT_MAX_REQUESTS`  | Non           | `100`                   | Nombre maximum de requêtes par fenêtre                                  |
| **Logs**             | `LOG_LEVEL`                | Non           | `info`                  | Niveau de verbosité (`debug`, `info`, `warn`, `error`)                  |
|                      | `LOG_FORMAT`               | Non           | `json`                  | Format de sortie des logs (`json` ou `pretty`)                          |
| **Cache & Queues**   | `REDIS_ENABLED`            | Non           | `false`                 | Activation de Redis pour le cache                                       |
|                      | `QUEUE_ENABLED`            | Non           | `false`                 | Activation des files d'attente asynchrones                              |

---

## 8. Tâches Planifiées & Rappels Automatiques (J-7)

Conformément aux principes d'architecture cloud et de portabilité, PubliLoc ne dépend d'aucun processus persistant en tâche de fond dans Node.js. Les rappels automatisés aux usagers (ex. rappel 7 jours avant le début d'une réservation validée) s'appuient sur un endpoint HTTP dédié :

- **Méthode & URL** : `POST /api/cron/rappels-j7`
- **Sécurité** : Authentification requise par jeton secret partagé (`CRON_SECRET`), transmis au choix via :
  - `Authorization: Bearer <CRON_SECRET>`
  - `X-Cron-Secret: <CRON_SECRET>`
- **Idempotence native** : Marquage de la colonne `rappel_j7_envoye_at` dans `reservations`. Même en cas d'exécutions multiples par jour, chaque réservation n'est notifiée qu'une seule fois.

### Options de planification en production

1. **Service Cloud managé (Recommandé sur Cloud Run / AWS / Vercel)** :
   - **Google Cloud Scheduler** : Créer une tâche cron quotidienne (ex. 07h00 du matin) ciblant `https://<votre-domaine>/api/cron/rappels-j7` avec la méthode `POST` et l'en-tête `Authorization: Bearer <CRON_SECRET>`.
   - **AWS EventBridge / Lambda** : Déclencheur HTTPS régulier avec le secret configuré.
2. **Ordonnanceur système Linux (`crontab`)** :
   ```bash
   # Exécution quotidienne à 07h00 du matin
   0 7 * * * curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://publiloc.votre-commune.fr/api/cron/rappels-j7 > /dev/null 2>&1
   ```
3. **Déclenchement manuel ou de test** :
   ```bash
   curl -i -X POST \
     -H "Authorization: Bearer $CRON_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"referenceDate": "2026-09-21"}' \
     http://localhost:3000/api/cron/rappels-j7
   ```

---

## 9. Commandes de Qualité, Tests & Déploiement

Le projet dispose d'une suite de vérifications automatisées garantissant l'intégrité du code, des types TypeScript et des règles de gestion :

| Commande                 | Objectif                                                                                       |
| :----------------------- | :--------------------------------------------------------------------------------------------- |
| `npm run dev`            | Lance le serveur de développement Next.js (port 3000)                                          |
| `npm run build`          | Compile l'application en mode production optimisé                                              |
| `npm run start`          | Démarre le serveur Node.js en mode production                                                  |
| `npm run test`           | Exécute l'intégralité des **593 tests unitaires et d'intégration**                             |
| `npm run test:integrity` | Valide l'intégrité de la base de données PostgreSQL                                            |
| `npm run test:e2e`       | Exécute le scénario complet de bout en bout (réservation, convention, signature, acquittement) |
| `npm run typecheck`      | Contrôle strict des types TypeScript sans émission de fichiers (`tsc --noEmit`)                |
| `npm run lint`           | Analyse statique du code via ESLint 9                                                          |
| `npm run lint:fix`       | Correction automatique des avertissements ESLint                                               |
| `npm run format`         | Formate l'ensemble des fichiers selon les règles Prettier                                      |
| `npm run format:check`   | Vérifie la conformité du formatage de l'arborescence                                           |
| `npm run migrate`        | Applique les 11 migrations de base de données de manière transactionnelle                      |
| `npm run seed:demo`      | Initialise les 3 comptes de démonstration et des réservations de test                          |
| `npm run teardown:demo`  | Supprime les comptes de test et réinitialise les jeux de données                               |

### Test d'Intégration Manuel PayFiP (Sandbox DGFiP)

Pour valider le flux complet contre l'environnement de test officiel de la DGFiP (hors CI) :

1. **Activer le prestataire PayFiP** en base ou via l'interface d'administration :
   - Mode : `TEST`
   - `numcli` de test : `999999` (ou numéro client bac à sable fourni par votre trésorerie DGFiP)
   - `saisie` : `T` (titre) ou `W` (web service régie)
   - `url_notification` : `https://<votre-domaine-ou-tunnel>/api/payments/payfip/notification` (< 250 caractères)
   - `url_retour` : `https://<votre-domaine-ou-tunnel>/paiement/payfip/retour`
   - `secret_token` : Jeton d'authentification partagé pour la notification serveur

2. **Émettre une initiation de test** :

   ```bash
   curl -X POST http://localhost:3000/api/payments/payfip/initiate \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <TOKEN_JWT_CITOYEN>" \
     -d '{"invoice_id": "<UUID_FACTURE>"}'
   ```

   PayFiP contacte l'endpoint SOAP test `https://tipi.budget.gouv.fr/tpa/services/securite`, délivre un `idOp` officiel et renvoie l'URL de redirection `https://tipi.budget.gouv.fr/tpa/paiementws.web?idop=<idOp>`.

3. **Simuler ou exécuter la notification de résultat** :
   La DGFiP notifie `POST /api/payments/payfip/notification?idop=<idOp>&token=<secret_token>`. PubliLoc interroge alors systématiquement le web service DGFiP via `recupererDetailPaiementSecurise` pour obtenir le résultat bancaire certifié (code `P`, `V`, `R`, `A`) et mettre à jour la facture de façon atomique.

### Test d'Intégration Manuel Chorus Pro (Sandbox PISTE)

Pour valider la transmission réelle contre l'environnement de qualification officiel PISTE / Chorus Pro :

1. **Création des accès de test sur le portail PISTE** (`https://sandbox-oauth.piste.gouv.fr`) :
   - Créer une application de test rattachée à l'API **Factures** (`/cpro/factures/v1/soumettre`, `/cpro/factures/v1/consulter`), **Structures** et **Utilisateurs**.
   - Récupérer le `clientId` et le `clientSecret` OAuth2 PISTE.
   - Créer un compte technique sur l'espace Chorus Pro Sandbox rattaché à votre structure de test (SIRET de test AIFE, ex: `21380193100018` ou SIRET sandbox fourni par l'AIFE).

2. **Configurer Chorus Pro dans l'Administration PubliLoc** (`/admin/facturation`, section Plateformes PDP) :
   - Environnement : `sandbox`
   - Client ID & Client Secret PISTE
   - Identifiant & Mot de passe du compte technique Chorus Pro
   - SIRET de la structure émettrice
   - PubliLoc interroge automatiquement l'annuaire Chorus Pro (`/cpro/structures/v1/rechercher` et `/cpro/utilisateurs/v1/monCompte/recuperer/rattachements`) pour résoudre `idStructureCPP` et `idUtilisateurCourant`.

3. **Émettre une facture test** :

   ```bash
   curl -X POST http://localhost:3000/api/invoices/<UUID_FACTURE>/chorus-pro/transmit \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <TOKEN_GESTIONNAIRE>" \
     -d '{"destinataire_siret": "21380193100018"}'
   ```

   La facture est soumise avec succès, un identifiant `CPP-...` réel est retourné et le flux Factur-X XML EN 16931 est archivé.

4. **Acquitter la validation en conditions réelles** :
   Dans l'interface `/admin/facturation`, cliquer sur « Attester de la validation en conditions réelles ». Cette action lève l'avertissement et consigne une entrée immuable dans `audit_logs` (`UPDATE_PDP_PROVIDER` avec `validationEnConditionsReelles: true`).

---

## 10. Guide d'Extension Backend

Pour préserver l'homogénéité et la maintenabilité du code, tout nouveau domaine fonctionnel doit respecter le modèle 3-tiers :

1. **Création du répertoire du module** dans `src/backend/modules/<module-name>/` :
   - `<module-name>.types.ts` : Types TypeScript stricts, énumérations, DTOs de requête et réponse.
   - `<module-name>.schemas.ts` : Schémas Zod de validation des corps de requête et paramètres d'URL.
   - `<module-name>.repository.ts` : Couche d'accès aux données via les requêtes paramétrées du pool PostgreSQL (`query`).
   - `<module-name>.service.ts` : Logique métier, calculs, orchestration des transactions et règles d'intégrité.
   - `<module-name>.controller.ts` : Contrôleur HTTP réceptionnant la requête, extrayant le Correlation ID, validant les entrées Zod et retournant la réponse JSON standardisée.
2. **Exposition de la route HTTP** dans `app/api/<module-name>/route.ts` en déléguant au contrôleur.
3. **Tests obligatoires** : Créer le fichier `tests/unit/<module-name>.service.test.ts` et la suite d'intégration associée dans `tests/integration/`.

---

## 11. Mention Légale & Signature (CDC — Section 9)

Conformément à la **Section 9 du Cahier des Charges (CDC)**, le projet **PubliLoc** a été conçu, architecturé et développé par :

- **Conception & Réalisation** : **LTechnologie & Conseil**
- **Cadre d'Exécution** : Collectivités territoriales & Établissements publics
- **Droits réservés** : © 2026 LTechnologie & Conseil — Tous droits réservés.
