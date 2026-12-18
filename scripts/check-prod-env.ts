/**
 * =============================================================================
 * PubliLoc — Contrôle de configuration d'environnement de production
 *
 * Exécuté via : npm run check:prod-env
 * Vérifie la présence, le format et la robustesse minimale des variables
 * requises avant démarrage en production, sans JAMAIS afficher les secrets.
 * =============================================================================
 */

export interface ProdEnvCheckResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  checkedVars: string[];
}

const PLACEHOLDER_EXACT_VALUES = new Set([
  'change_me',
  'change_me_in_production',
  'changeme',
  'publiloc_test_password',
  'my_app_url',
  'my_gemini_api_key',
  'secret',
  'password',
  'postgres',
  'root',
  'test',
  'demo',
  'example',
  'exemple',
  'placeholder',
  'your_secret_here',
  'replace_me',
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  '0123456789abcdef0123456789abcdef',
]);

function isKnownPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();

  if (PLACEHOLDER_EXACT_VALUES.has(lower)) {
    return true;
  }

  if (trimmed.startsWith('MY_') || lower.includes('change_me') || lower.includes('replace_me')) {
    return true;
  }

  // Rejette les chaînes composées d'un seul caractère répété (ex: 0000... ou aaaa...)
  if (trimmed.length >= 8 && /^(.)\1+$/.test(trimmed)) {
    return true;
  }

  return false;
}

function isValidEncryptionKeyFormat(rawKey: string): boolean {
  const trimmed = rawKey.trim();
  if (!trimmed) return false;

  // 1. 64 caractères hexadécimaux (32 octets)
  if (trimmed.length === 64 && /^[0-9a-fA-F]+$/.test(trimmed)) {
    return true;
  }

  // 2. Chaîne base64 décodant exactement vers 32 octets
  if (/^[A-Za-z0-9+/=]+$/.test(trimmed)) {
    const b64 = Buffer.from(trimmed, 'base64');
    if (b64.length === 32) {
      return true;
    }
  }

  // 3. Chaîne UTF-8 brute mesurant exactement 32 octets
  if (Buffer.from(trimmed, 'utf8').length === 32) {
    return true;
  }

  return false;
}

function parsePositivePort(raw: string | undefined): number | null {
  if (!raw || raw.trim() === '') return null;
  if (!/^\d+$/.test(raw.trim())) return Number.NaN;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (parsed < 1 || parsed > 65535) return Number.NaN;
  return parsed;
}

function isLocalhostUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1';
}

export function validateProdEnv(
  envMap: Record<string, string | undefined> = process.env,
): ProdEnvCheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const checkedVars: string[] = [
    'NODE_ENV',
    'APP_URL',
    'PGHOST',
    'PGPORT',
    'PGDATABASE',
    'PGUSER',
    'PGPASSWORD',
    'PGSSL',
    'JWT_SECRET',
    'APP_ENCRYPTION_KEY',
    'CRON_SECRET',
    'STORAGE_PROVIDER',
  ];

  // 1. NODE_ENV
  const nodeEnv = (envMap.NODE_ENV || '').trim();
  if (nodeEnv !== 'production') {
    errors.push('NODE_ENV : doit valoir exactement "production".');
  }

  // 2. APP_URL / NEXT_PUBLIC_APP_URL
  const rawAppUrl = (envMap.APP_URL || envMap.NEXT_PUBLIC_APP_URL || '').trim();
  if (!rawAppUrl) {
    errors.push('APP_URL (ou NEXT_PUBLIC_APP_URL) : obligatoire en production.');
  } else if (isKnownPlaceholder(rawAppUrl)) {
    errors.push("APP_URL : valeur d'exemple (.env.example) refusée en production.");
  } else {
    try {
      const parsedUrl = new URL(rawAppUrl);
      if (parsedUrl.protocol !== 'https:') {
        errors.push('APP_URL : le schéma HTTPS est obligatoire en production.');
      }
      if (isLocalhostUrl(parsedUrl)) {
        errors.push(
          'APP_URL : les adresses locales (localhost / 127.0.0.1) sont interdites en production.',
        );
      }
    } catch {
      errors.push("APP_URL : format d'URL invalide.");
    }
  }

  // 3. Base de données PostgreSQL
  const pgHost = (envMap.PGHOST || envMap.SQL_HOST || '').trim();
  if (!pgHost) {
    errors.push('PGHOST (ou SQL_HOST) : obligatoire en production.');
  }

  const pgPort = parsePositivePort(envMap.PGPORT);
  if (pgPort !== null && Number.isNaN(pgPort)) {
    errors.push('PGPORT : doit être un numéro de port valide (1 à 65535).');
  }

  const pgDatabase = (envMap.PGDATABASE || envMap.SQL_DB_NAME || '').trim();
  if (!pgDatabase) {
    errors.push('PGDATABASE (ou SQL_DB_NAME) : obligatoire en production.');
  }

  const pgUser = (envMap.PGUSER || envMap.SQL_USER || '').trim();
  if (!pgUser) {
    errors.push('PGUSER (ou SQL_USER) : obligatoire en production.');
  }

  const pgPassword = (envMap.PGPASSWORD || envMap.SQL_PASSWORD || '').trim();
  if (!pgPassword) {
    errors.push('PGPASSWORD (ou SQL_PASSWORD) : obligatoire en production.');
  } else if (isKnownPlaceholder(pgPassword)) {
    errors.push("PGPASSWORD : mot de passe par défaut ou d'exemple refusé en production.");
  } else if (pgPassword.length < 12) {
    errors.push('PGPASSWORD : longueur insuffisante (minimum 12 caractères requis en production).');
  }

  const isUnixSocket = pgHost.startsWith('/');
  const pgSsl = (envMap.PGSSL || '').trim().toLowerCase();
  if (!isUnixSocket && pgSsl !== 'true' && pgSsl !== '1') {
    errors.push(
      'PGSSL : doit être activé ("true" ou "1") pour toute connexion TCP PostgreSQL en production.',
    );
  }

  // 4. JWT_SECRET
  const jwtSecret = (envMap.JWT_SECRET || '').trim();
  if (!jwtSecret) {
    errors.push('JWT_SECRET : obligatoire en production.');
  } else if (isKnownPlaceholder(jwtSecret)) {
    errors.push("JWT_SECRET : valeur d'exemple ou triviale refusée en production.");
  } else if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET : doit comporter au moins 32 caractères.');
  }

  // 5. APP_ENCRYPTION_KEY
  const encryptionKey = (envMap.APP_ENCRYPTION_KEY || '').trim();
  if (!encryptionKey) {
    errors.push('APP_ENCRYPTION_KEY : obligatoire en production.');
  } else if (isKnownPlaceholder(encryptionKey)) {
    errors.push("APP_ENCRYPTION_KEY : valeur d'exemple ou triviale refusée en production.");
  } else if (!isValidEncryptionKeyFormat(encryptionKey)) {
    errors.push(
      'APP_ENCRYPTION_KEY : format invalide (32 octets requis : 64 caractères hexadécimaux, base64 de 32 octets ou 32 octets UTF-8).',
    );
  }

  // 6. CRON_SECRET
  const cronSecret = (envMap.CRON_SECRET || '').trim();
  if (!cronSecret) {
    errors.push('CRON_SECRET : obligatoire en production pour sécuriser /api/cron/*.');
  } else if (isKnownPlaceholder(cronSecret)) {
    errors.push("CRON_SECRET : valeur d'exemple ou triviale refusée en production.");
  } else if (cronSecret.length < 24) {
    errors.push('CRON_SECRET : doit comporter au moins 24 caractères.');
  }

  // 7. Stockage de documents
  const storageProvider = (envMap.STORAGE_PROVIDER || '').trim().toLowerCase();
  if (!storageProvider) {
    errors.push(
      'STORAGE_PROVIDER : doit être explicitement défini ("local" ou "gcs") en production.',
    );
  } else if (storageProvider === 'local') {
    checkedVars.push('LOCAL_STORAGE_DIR');
    const localDir = (envMap.LOCAL_STORAGE_DIR || '').trim();
    if (!localDir) {
      errors.push('LOCAL_STORAGE_DIR : obligatoire lorsque STORAGE_PROVIDER vaut "local".');
    } else if (!localDir.startsWith('/')) {
      warnings.push(
        'LOCAL_STORAGE_DIR : un chemin absolu vers un volume persistant est recommandé en production.',
      );
    }
  } else if (storageProvider === 'gcs') {
    checkedVars.push('GCS_BUCKET_NAME', 'GCS_PROJECT_ID');
    const bucketName = (envMap.GCS_BUCKET_NAME || '').trim();
    const projectId = (envMap.GCS_PROJECT_ID || '').trim();
    if (!bucketName || isKnownPlaceholder(bucketName)) {
      errors.push(
        'GCS_BUCKET_NAME : obligatoire (et non factice) lorsque STORAGE_PROVIDER vaut "gcs".',
      );
    }
    if (!projectId || isKnownPlaceholder(projectId)) {
      errors.push(
        'GCS_PROJECT_ID : obligatoire (et non factice) lorsque STORAGE_PROVIDER vaut "gcs".',
      );
    }
  } else {
    errors.push('STORAGE_PROVIDER : valeur non supportée (attendu : "local" ou "gcs").');
  }

  // 8. Variables optionnelles si activées / renseignées
  if (envMap.APP_PORT !== undefined && envMap.APP_PORT.trim() !== '') {
    checkedVars.push('APP_PORT');
    const appPort = parsePositivePort(envMap.APP_PORT);
    if (appPort !== null && Number.isNaN(appPort)) {
      errors.push('APP_PORT : doit être un numéro de port valide (1 à 65535).');
    }
  }

  const redisEnabled = (envMap.REDIS_ENABLED || '').trim().toLowerCase();
  if (redisEnabled === 'true' || redisEnabled === '1') {
    checkedVars.push('REDIS_HOST', 'REDIS_PORT');
    if (!(envMap.REDIS_HOST || '').trim()) {
      errors.push('REDIS_HOST : obligatoire lorsque REDIS_ENABLED est activé.');
    }
    const redisPort = parsePositivePort(envMap.REDIS_PORT);
    if (redisPort !== null && Number.isNaN(redisPort)) {
      errors.push('REDIS_PORT : doit être un numéro de port valide (1 à 65535).');
    }
  }

  if (envMap.CLAMAV_PORT !== undefined && envMap.CLAMAV_PORT.trim() !== '') {
    checkedVars.push('CLAMAV_PORT');
    const clamPort = parsePositivePort(envMap.CLAMAV_PORT);
    if (clamPort !== null && Number.isNaN(clamPort)) {
      errors.push('CLAMAV_PORT : doit être un numéro de port valide (1 à 65535).');
    }
  }

  if (envMap.GEMINI_API_KEY && isKnownPlaceholder(envMap.GEMINI_API_KEY)) {
    checkedVars.push('GEMINI_API_KEY');
    errors.push(
      "GEMINI_API_KEY : valeur d'exemple (.env.example) refusée si la variable est définie.",
    );
  }

  const enableQuickLogin = (envMap.ENABLE_QUICK_LOGIN || '').trim().toLowerCase();
  if (enableQuickLogin === 'true' || enableQuickLogin === '1') {
    checkedVars.push('ENABLE_QUICK_LOGIN');
    errors.push('ENABLE_QUICK_LOGIN : doit être absent ou valoir "false" en production.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    checkedVars,
  };
}

export function formatProdEnvReport(result: ProdEnvCheckResult): string {
  const lines: string[] = [];

  if (result.valid) {
    lines.push(
      `[OK] Contrôle de configuration production réussi (${result.checkedVars.length} variables vérifiées, aucun secret affiché).`,
    );
  } else {
    lines.push(
      `[ERREUR] Échec du contrôle de configuration production (${result.errors.length} anomalie(s)) :`,
    );
    for (const err of result.errors) {
      lines.push(`  - ${err}`);
    }
  }

  if (result.warnings.length > 0) {
    lines.push('Avertissements :');
    for (const warn of result.warnings) {
      lines.push(`  - ${warn}`);
    }
  }

  return lines.join('\n');
}

if (process.argv[1] && process.argv[1].endsWith('check-prod-env.ts')) {
  const result = validateProdEnv(process.env);
  const report = formatProdEnvReport(result);

  if (!result.valid) {
    console.error(report);
    process.exit(1);
  } else {
    console.log(report);
    process.exit(0);
  }
}
