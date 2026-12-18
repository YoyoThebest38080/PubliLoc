# PubliLoc — Dossier de Mise en Production (DSI / Exploitation)

Ce document décrit les prérequis, la séquence de déploiement, la stratégie de sauvegarde/restauration, les procédures de retour arrière et les contrôles de sécurité applicables avant l'ouverture en production de l'application **PubliLoc**.

---

## 1. Variables d'environnement obligatoires en production

Toutes les valeurs ci-dessous sont des **exemples fictifs**. Aucun secret réel ne doit figurer dans le dépôt Git (`git`) ni dans les journaux applicatifs.

Exécutez `npm run check:prod-env` avant le démarrage pour vérifier automatiquement la présence, le format et l'absence de valeurs d'exemple issues de `.env.example` (sans jamais afficher les secrets).

### 1.1 Variables validées au démarrage et par `check:prod-env`

| Variable             | Rôle                                                    | Criticité                 | Format / Exemple fictif                                                                  | Remarques exploitation                                                                                                                                                  |
| :------------------- | :------------------------------------------------------ | :------------------------ | :--------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`           | Mode d'exécution Next.js / Node                         | **Critique**              | `production`                                                                             | Conditionne les cookies `Secure`, `PGSSL rejectUnauthorized` et la désactivation du repli test JWT.                                                                     |
| `APP_URL`            | URL publique canonique (retours PayFiP, liens)          | **Critique**              | `https://salles.commune-exemple.fr`                                                      | HTTPS obligatoire en production. `NEXT_PUBLIC_APP_URL` est utilisé en repli si `APP_URL` est absent.                                                                    |
| `PGHOST`             | Hôte PostgreSQL ou socket Unix                          | **Critique**              | `pg-prod.interne.local` ou `/cloudsql/projet:region:instance`                            | Aussi lu via repli `SQL_HOST`.                                                                                                                                          |
| `PGPORT`             | Port TCP PostgreSQL                                     | **Élevée**                | `5432`                                                                                   | Ignoré si `PGHOST` est un socket Unix.                                                                                                                                  |
| `PGDATABASE`         | Nom de la base PostgreSQL                               | **Critique**              | `publiloc_prod`                                                                          | Aussi lu via repli `SQL_DB_NAME`.                                                                                                                                       |
| `PGUSER`             | Rôle applicatif PostgreSQL                              | **Critique**              | `publiloc_app`                                                                           | Principe du moindre privilège recommandé hors phase de migration.                                                                                                       |
| `PGPASSWORD`         | Mot de passe PostgreSQL                                 | **Critique**              | `Fictif-Pg-Str0ng!2026` (≥ 12 car.)                                                      | **Attention** : `env.config.ts` contient un défaut applicatif de dev ; en production une vraie valeur forte est impérative.                                             |
| `PGSSL`              | Activation TLS vers PostgreSQL                          | **Critique**              | `true`                                                                                   | Obligatoire (`true` / `1`) si connexion TCP (hors socket Unix `/...`). Avec `NODE_ENV=production`, `rejectUnauthorized=true`.                                           |
| `JWT_SECRET`         | Clé de signature HMAC des sessions JWT                  | **Critique**              | Chaîne aléatoire ≥ 32 caractères (`openssl rand -hex 32`)                                | Ne doit jamais être partagée avec d'autres environnements.                                                                                                              |
| `APP_ENCRYPTION_KEY` | Clé maîtresse AES-256-GCM (secrets SMTP, paiement, PDP) | **Critique**              | 64 caractères hexadécimaux (`openssl rand -hex 32`), base64 32 octets ou 32 octets UTF-8 | **Perte irréversible** : sans cette clé, les secrets `enc:v1:` en base ne peuvent plus être déchiffrés. Sauvegarder dans un coffre-fort dédié (Vault / Secret Manager). |
| `CRON_SECRET`        | Jeton partagé d'authentification des tâches cron HTTP   | **Critique**              | Jeton aléatoire ≥ 24 caractères (`openssl rand -hex 32`)                                 | Requis sur `POST /api/cron/rappels-j7` et `POST /api/cron/rgpd-anonymisation`. Sans lui, les crons renvoient `401`.                                                     |
| `STORAGE_PROVIDER`   | Adaptateur de stockage des pièces et PDF                | **Critique**              | `gcs` ou `local`                                                                         | Éviter la valeur vide en production (sinon repli silencieux vers `local`).                                                                                              |
| `LOCAL_STORAGE_DIR`  | Répertoire persistant si `STORAGE_PROVIDER=local`       | **Critique** (si `local`) | `/var/lib/publiloc/documents`                                                            | Doit pointer vers un volume persistant monté et sauvegardé.                                                                                                             |
| `GCS_BUCKET_NAME`    | Bucket Google Cloud Storage si `STORAGE_PROVIDER=gcs`   | **Critique** (si `gcs`)   | `commune-exemple-publiloc-docs-prod`                                                     | Requiert les identifiants ADC / compte de service IAM adaptés.                                                                                                          |
| `GCS_PROJECT_ID`     | Projet GCP associé au bucket GCS                        | **Critique** (si `gcs`)   | `commune-exemple-prod`                                                                   | Requis avec `STORAGE_PROVIDER=gcs`.                                                                                                                                     |

### 1.2 Variables optionnelles ou spécialisées

| Variable                                                         | Rôle                                         | Criticité | Exemple fictif / Défaut        | Remarques                                                                                                                               |
| :--------------------------------------------------------------- | :------------------------------------------- | :-------- | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_PORT`                                                       | Port HTTP d'écoute du serveur Next.js        | Moyenne   | `3000`                         | Aligné avec le reverse proxy (Nginx / Traefik / Cloud Run).                                                                             |
| `JWT_EXPIRES_IN`                                                 | Durée de vie des jetons JWT                  | Moyenne   | `7d`                           | Format accepté par `jsonwebtoken`.                                                                                                      |
| `CLAMAV_HOST` / `CLAMAV_PORT` / `CLAMAV_TIMEOUT_MS`              | Démon antivirus `clamd` (analyse des dépôts) | Élevée    | `127.0.0.1` / `3310` / `10000` | Le scanner applique une politique **fail-closed** : si `clamd` est joignable mais KO lors d'un scan actif, le téléversement est refusé. |
| `REDIS_ENABLED` / `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | Cache Redis optionnel                        | Faible    | `false` / `127.0.0.1` / `6379` | Repli in-memory si `false`.                                                                                                             |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS`               | Limitation de débit API                      | Moyenne   | `60000` / `100`                | À compléter par un WAF / rate-limit au niveau du reverse proxy.                                                                         |
| `LOG_LEVEL` / `LOG_FORMAT`                                       | Journalisation structurée JSON               | Moyenne   | `info` / `json`                | Format `json` recommandé pour collecte SIEM / Loki / Cloud Logging.                                                                     |

> **Audit architectural** : les variables `APP_ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `STORAGE_PROVIDER`, `LOCAL_STORAGE_DIR`, `GCS_BUCKET_NAME`, `GCS_PROJECT_ID`, `CLAMAV_*` et les alias `SQL_*` sont lues directement via `process.env` dans leurs modules respectifs et ne passent pas par le schéma Zod `env.config.ts`. C'est précisément pour combler cet angle mort que le script `npm run check:prod-env` est exécuté avant démarrage.

---

## 2. Ordre de déploiement

Respecter impérativement cette séquence à chaque livraison en production :

1. **Vérification de la configuration d'environnement cible** :

   ```bash
   npm run check:prod-env
   ```

   En cas de code de retour non nul, **interrompre le déploiement**.

2. **Sauvegarde préalable (base PostgreSQL + stockage documentaire)** :
   Réaliser un cliché complet avant toute modification du schéma (voir section 4).

3. **Application des migrations SQL (en avant uniquement)** :

   ```bash
   npm run migrate
   ```

   Exécute séquentiellement les migrations `001` à `023` (suivies dans la table `schema_migrations`, chacune dans une transaction SQL).
   Si une évolution concerne des secrets existants non chiffrés (déploiement initial post-chiffrement), exécuter de manière idempotente après `migrate` :

   ```bash
   npx tsx src/backend/database/scripts/migrate-smtp-password-encryption.ts
   npx tsx src/backend/database/scripts/migrate-providers-encryption.ts
   ```

4. **Build et démarrage / bascule applicative (Blue/Green ou Rolling)** :

   ```bash
   npm run build
   npm run start
   ```

5. **Vérification de santé post-déploiement** :
   ```bash
   curl -fsS https://salles.commune-exemple.fr/api/health
   ```
   Attendu : code HTTP `200`, `"status": "healthy"`, `"database": { "status": "up" }`.

---

## 3. Stratégie de retour arrière (Rollback)

Il convient de distinguer strictement ce qui est réversible à chaud de ce qui ne l'est pas :

- **Code applicatif (RÉVERSIBLE)** :
  La bascule vers le conteneur ou artefact applicatif précédent (`N-1`) est immédiatement réversible tant que le schéma de base reste rétrocompatible avec la version `N-1`.

- **Migrations SQL déjà appliquées (NON RÉVERSIBLE sans restauration)** :
  **Le projet PubliLoc ne dispose d'aucune migration descendante (`down` migrations).**
  Le moteur `src/backend/database/migrator.ts` n'exécute que des scripts montants (`001_...` à `023_...`). En cas d'échec _pendant_ une migration, la transaction SQL unitaire exécute un `ROLLBACK` automatique ; en revanche, une fois la migration commitée dans `schema_migrations`, le retour arrière structurel impose :
  1. L'arrêt du trafic applicatif (mode maintenance) ;
  2. La restauration de la sauvegarde PostgreSQL prise à l'étape 2 du déploiement (section 4) ;
  3. Le redéploiement de la version applicative `N-1` alignée avec le niveau de sauvegarde restauré.

- **Chiffrement des données** :
  Une fois des secrets ré-encodés au format `enc:v1:`, une ancienne version applicative ne sachant pas appeler `decryptSecret` ne pourrait plus les lire.

---

## 4. Sauvegarde et restauration

### 4.1 Base de données PostgreSQL

**Sauvegarde logique compressée (avant chaque déploiement + planifiée quotidiennement)** :

```bash
PGPASSWORD="$PGPASSWORD" pg_dump \
  --host="$PGHOST" \
  --port="${PGPORT:-5432}" \
  --username="$PGUSER" \
  --dbname="$PGDATABASE" \
  --format=custom \
  --no-owner \
  --file="/backups/publiloc_$(date +%Y%m%d_%H%M%S).dump"
```

_(Si `PGSSL=true`, exporter `PGSSLMODE=require` ou `verify-full` dans la session d'exploitation.)_

**Restauration (sur incident majeur ou rollback de schéma)** :

```bash
# 1. Stopper les instances applicatives PubliLoc pour libérer les connexions
# 2. Recréer une base propre ou cibler une base de secours dédiée
PGPASSWORD="$PGPASSWORD" pg_restore \
  --host="$PGHOST" \
  --port="${PGPORT:-5432}" \
  --username="$PGUSER" \
  --dbname="$PGDATABASE" \
  --clean --if-exists --no-owner \
  "/backups/publiloc_YYYYMMDD_HHMMSS.dump"
```

### 4.2 Stockage des documents et justificatifs (`IDocumentStorage`)

- **Si `STORAGE_PROVIDER=local`** (`LOCAL_STORAGE_DIR`, ex. `/var/lib/publiloc/documents`) :
  - **Sauvegarde** :
    ```bash
    tar -czf "/backups/publiloc_docs_$(date +%Y%m%d_%H%M%S).tar.gz" -C "$LOCAL_STORAGE_DIR" .
    ```
  - **Restauration** :
    ```bash
    tar -xzf "/backups/publiloc_docs_YYYYMMDD_HHMMSS.tar.gz" -C "$LOCAL_STORAGE_DIR"
    ```

- **Si `STORAGE_PROVIDER=gcs`** (`GCS_BUCKET_NAME`) :
  - Activer le **versionnement d'objets** (_Object Versioning_) et la rétention bucket sur Google Cloud Storage.
  - **Sauvegarde miroir vers un bucket secondaire ou archive locale** :
    ```bash
    gcloud storage rsync --recursive \
      "gs://${GCS_BUCKET_NAME}" \
      "gs://${GCS_BUCKET_NAME}-backup"
    ```
  - **Restauration** :
    ```bash
    gcloud storage rsync --recursive \
      "gs://${GCS_BUCKET_NAME}-backup" \
      "gs://${GCS_BUCKET_NAME}"
    ```

> **Cohérence Base ↔ Stockage** : les métadonnées (`storage_uri`, `checksum_sha256`) sont en PostgreSQL et les binaires dans le stockage objet/disque. Synchroniser les sauvegardes nocturnes sur la même fenêtre horaire et ne jamais purger les fichiers avant la sauvegarde SQL.

---

## 5. Planification des tâches Cron et protection par `CRON_SECRET`

Deux routes HTTP `POST` exposent les traitements périodiques et sont protégées par comparaison à temps constant (`crypto.timingSafeEqual`) sur l'en-tête `Authorization: Bearer <CRON_SECRET>` ou `X-Cron-Secret: <CRON_SECRET>` :

| Tâche                                      | Route HTTP                          | Fréquence recommandée                         | Comportement si `CRON_SECRET` absent  |
| :----------------------------------------- | :---------------------------------- | :-------------------------------------------- | :------------------------------------ |
| Rappels automatiques J-7 avant réservation | `POST /api/cron/rappels-j7`         | Quotidienne (ex. `0 7 * * *`)                 | Refus systématique `401 Unauthorized` |
| Anonymisation RGPD des comptes inactifs    | `POST /api/cron/rgpd-anonymisation` | Quotidienne ou hebdomadaire (ex. `0 3 * * *`) | Refus systématique `401 Unauthorized` |

**Exemple de configuration `crontab` (ordonnanceur Linux ou Cloud Scheduler)** :

```cron
0 7 * * * curl -fsS -X POST "https://salles.commune-exemple.fr/api/cron/rappels-j7" -H "Authorization: Bearer ${CRON_SECRET}" >/dev/null
0 3 * * * curl -fsS -X POST "https://salles.commune-exemple.fr/api/cron/rgpd-anonymisation" -H "Authorization: Bearer ${CRON_SECRET}" >/dev/null
```

---

## 6. Procédure de rotation des clés (`APP_ENCRYPTION_KEY` et `JWT_SECRET`)

Cette section précise explicitement l'état actuel du code **sans masquer les limitations**.

### 6.1 Rotation de `APP_ENCRYPTION_KEY` — ⚠️ Non supportée à chaud

- **Ce qui existe aujourd'hui** : les secrets chiffrés portent un préfixe de version `enc:v1:<iv>:<tag>:<ciphertext>` (`src/backend/utils/encryption.ts`), mais `getEncryptionKey()` ne lit qu'**une seule clé active** (`process.env.APP_ENCRYPTION_KEY`).
- **Ce qui n'est PAS encore supporté** :
  - Il n'existe **aucun trousseau multi-clés** (ni variable `APP_ENCRYPTION_KEY_PREVIOUS`, ni déchiffrement par repli d'une clé `v1` vers `v2`).
  - Il n'existe **aucun script automatique de ré-chiffrement** d'une clé A vers une clé B.
- **Conséquence opérationnelle** : remplacer `APP_ENCRYPTION_KEY` directement en production provoque immédiatement une erreur `DECRYPTION_FAILED` sur le mot de passe SMTP et sur toutes les configurations `payment_providers` / `pdp_providers` déjà enregistrées.
- **Procédure manuelle actuelle en cas de rotation obligatoire (avec fenêtre de maintenance)** :
  1. Passer l'application en maintenance et sauvegarder la base de données ;
  2. Déchiffrer hors-ligne avec l'ancienne clé (ou re-saisir depuis le coffre DSI) les secrets SMTP (`commune_config.notification_config`), prestataires de paiement (`payment_providers.configuration`) et PDP (`pdp_providers.configuration`) ;
  3. Déployer la nouvelle `APP_ENCRYPTION_KEY` ;
  4. Ré-enregistrer ou re-chiffrer ces secrets avec la nouvelle clé avant réouverture du service.

### 6.2 Rotation de `JWT_SECRET` — ⚠️ Invalidations immédiates des sessions

- **Ce qui existe aujourd'hui** : `AuthService.generateToken()` et `AuthService.verifyToken()` (`src/backend/modules/auth/auth.service.ts`) signent et vérifient uniquement avec `env.JWT_SECRET`. Les révocations individuelles s'appuient sur la table `auth_revocations`.
- **Ce qui n'est PAS encore supporté** :
  - **Aucune vérification multi-secrets** (pas de liste de clés précédente/courante ni d'en-tête `kid`).
- **Procédure actuelle (simple mais disruptive)** :
  1. Générer un nouveau secret aléatoire (≥ 32 caractères) ;
  2. Mettre à jour `JWT_SECRET` et redémarrer/redéployer les instances applicatives ;
  3. **Impact attendu** : tous les jetons JWT précédemment émis deviennent instantanément invalides (`401`). Les usagers et agents connectés doivent se ré-authentifier. (Planifier la rotation en dehors des heures ouvrées ou lors d'un incident de sécurité.)

---

## 7. Checklist de sécurité avant ouverture au public

Chaque ligne doit être validée avant d'ouvrir l'accès aux usagers :

|  #  | Contrôle à valider                                                        | Commande de vérification / Écran ou en-tête à inspecter                                                                                                                                                                     | Critère d'acceptation                                                                                                                                                       |
| :-: | :------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | **`NODE_ENV=production` et variables conformes**                          | `npm run check:prod-env`                                                                                                                                                                                                    | Code de sortie `0`, `[OK] Contrôle de configuration production réussi`.                                                                                                     |
|  2  | **Absence de comptes et données de démonstration**                        | `npm run teardown:demo` puis requête SQL :<br>`psql -c "SELECT email, role_id FROM users WHERE email IN ('camille.vial@gmail.com','agent.fetes@mairie-ida.fr','admin.dsi@mairie-ida.fr');"`                                 | `0 rows` retournées ; création préalable d'un compte `ADMINISTRATEUR` réel nominatif.                                                                                       |
|  3  | **Absence de données de démonstration résiduelles (salles/réservations)** | `psql -c "SELECT COUNT(*) FROM reservations;"` + back-office `/admin` (onglets Salles / Réservations)                                                                                                                       | Aucune réservation fictive ou salle de test issue de `seed-mock-data.ts`.                                                                                                   |
|  4  | **En-têtes HTTP de sécurité & CSP actifs**                                | `curl -sI https://salles.commune-exemple.fr/ \| grep -iE 'content-security-policy\|x-content-type-options\|x-frame-options\|referrer-policy'`                                                                               | Présence des en-têtes définis dans `next.config.ts` (`Content-Security-Policy` avec `object-src 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`). |
|  5  | **Cookies de session `HttpOnly` et `Secure`**                             | `curl -sI -X POST https://salles.commune-exemple.fr/api/auth/login ...` ou DevTools navigateur → _Application → Cookies_                                                                                                    | Cookie `publiloc_token` portant les attributs `HttpOnly`, `Secure` (garanti quand `NODE_ENV=production` dans `auth.controller.ts`), `SameSite=Lax`.                         |
|  6  | **Connexion PostgreSQL chiffrée (`PGSSL`)**                               | `psql "$DATABASE_URL" -c "SHOW ssl;"` ou contrôle `PGSSL=true`                                                                                                                                                              | SSL actif (`on`) avec vérification certificat en production (sauf socket Unix Cloud SQL).                                                                                   |
|  7  | **Prestataires de paiement et facturation (PDP) maîtrisés**               | `psql -c "SELECT code, actif, est_defaut, environnement FROM payment_providers; SELECT code, actif, est_defaut, environnement FROM pdp_providers;"` et écrans Administration _Paiements_ / _Facturation électronique (PDP)_ | Aucun prestataire non validé actif en production : soit `actif = false`, soit validé en `sandbox` / `qualification` avant bascule réelle ; secrets chiffrés `enc:v1:`.      |
|  8  | **Clés des prestataires chiffrées au repos**                              | `npx tsx src/backend/database/scripts/migrate-providers-encryption.ts` et contrôle JSONB en base                                                                                                                            | Aucun secret en clair (tous préfixés `enc:v1:`).                                                                                                                            |
|  9  | **Antivirus ClamAV et stockage opérationnels**                            | Vérifier connectivité démon `clamd` (`echo PING \| nc $CLAMAV_HOST $CLAMAV_PORT` → `PONG`) et test de dépôt PDF côté usager                                                                                                 | Réponse `PONG` et téléversement fonctionnel ; fichier persisté sur volume/GCS.                                                                                              |
| 10  | **Endpoint de santé et crons opérationnels**                              | `curl -fsS https://salles.commune-exemple.fr/api/health` + test `POST /api/cron/rappels-j7` sans jeton (doit renvoyer `401`)                                                                                                | `/api/health` retourne `200` (`healthy`) ; `/api/cron/*` rejette tout appel non authentifié (`401`).                                                                        |
