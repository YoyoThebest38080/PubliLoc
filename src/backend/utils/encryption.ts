/**
 * =============================================================================
 * PubliLoc — Module Chiffrement Applicatif au Repos (AES-256-GCM)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Sécurisation des secrets sensibles stockés en base de données (ex. mot de passe SMTP).
 *
 * Spécifications :
 * - Algorithme : AES-256-GCM (Chiffrement authentifié avec tag d'intégrité 128 bits)
 * - Vecteur d'initialisation (IV) : 12 octets aléatoires par chiffrement (NIST SP 800-38D)
 * - Format de persistance : enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>
 * - Clé maîtresse : Variable d'environnement APP_ENCRYPTION_KEY (32 octets / 256 bits)
 * - Tolérance aux pannes : Échec explicite, typé et journalisé sans crash silencieux
 * =============================================================================
 */

import crypto from 'crypto';
import { AppError } from '../errors/app-error';
import { HttpStatus } from '../errors/http-status';
import { logger } from './logger';

export const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
export const ENCRYPTION_PREFIX = 'enc:v1:';
export const IV_LENGTH_BYTES = 12; // 96 bits recommandé pour GCM
export const AUTH_TAG_LENGTH_BYTES = 16; // 128 bits
export const REQUIRED_KEY_LENGTH_BYTES = 32; // 256 bits pour AES-256

/**
 * Extrait et valide la clé maîtresse de chiffrement depuis l'environnement ou un paramètre.
 * Accepte les formats :
 * 1. Clé hexadécimale de 64 caractères (32 octets)
 * 2. Clé base64 représentant 32 octets
 * 3. Chaîne brute de 32 octets
 *
 * En cas d'absence ou d'invalidité : consigne un log d'erreur explicite et lève une AppError typée.
 */
export function getEncryptionKey(overrideKey?: string | Buffer): Buffer {
  if (Buffer.isBuffer(overrideKey)) {
    if (overrideKey.length !== REQUIRED_KEY_LENGTH_BYTES) {
      logger.error('Échec de chiffrement : la clé maîtresse fournie ne mesure pas 32 octets', {
        context: 'EncryptionService.getEncryptionKey',
        meta: { expectedLength: REQUIRED_KEY_LENGTH_BYTES, actualLength: overrideKey.length },
      });
      throw new AppError(
        `Clé de chiffrement invalide : 32 octets requis (reçu : ${overrideKey.length} octets).`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'ENCRYPTION_KEY_INVALID',
      );
    }
    return overrideKey;
  }

  const rawKey = (
    overrideKey !== undefined ? overrideKey : process.env.APP_ENCRYPTION_KEY || ''
  ).trim();

  if (!rawKey) {
    logger.error(
      'Échec de chiffrement : variable d’environnement APP_ENCRYPTION_KEY absente ou vide',
      {
        context: 'EncryptionService.getEncryptionKey',
        meta: { variableName: 'APP_ENCRYPTION_KEY' },
      },
    );
    throw new AppError(
      'La clé maîtresse de chiffrement applicatif (APP_ENCRYPTION_KEY) est absente ou vide.',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'ENCRYPTION_KEY_MISSING',
    );
  }

  let derivedKey: Buffer | null = null;

  // 1. Détection format Hexadécimal (64 caractères hex pour 32 octets)
  if (rawKey.length === 64 && /^[0-9a-fA-F]+$/.test(rawKey)) {
    derivedKey = Buffer.from(rawKey, 'hex');
  } else if (/^[A-Za-z0-9+/=]+$/.test(rawKey)) {
    // 2. Détection format Base64
    const b64 = Buffer.from(rawKey, 'base64');
    if (b64.length === REQUIRED_KEY_LENGTH_BYTES) {
      derivedKey = b64;
    }
  }

  // 3. Repli si chaîne UTF-8 brute mesurant exactement 32 octets
  if (!derivedKey) {
    const utf8Buf = Buffer.from(rawKey, 'utf8');
    if (utf8Buf.length === REQUIRED_KEY_LENGTH_BYTES) {
      derivedKey = utf8Buf;
    }
  }

  if (!derivedKey || derivedKey.length !== REQUIRED_KEY_LENGTH_BYTES) {
    const actualBytes = Buffer.from(rawKey, 'utf8').length;
    logger.error('Échec de chiffrement : format ou longueur de APP_ENCRYPTION_KEY non conforme', {
      context: 'EncryptionService.getEncryptionKey',
      meta: {
        expectedLengthBytes: REQUIRED_KEY_LENGTH_BYTES,
        actualLengthBytes: actualBytes,
        stringLength: rawKey.length,
      },
    });
    throw new AppError(
      `Format de clé maîtresse (APP_ENCRYPTION_KEY) invalide : 32 octets requis (fournir 64 caractères hexadécimaux, une clé base64 valide de 32 octets, ou une chaîne de 32 octets).`,
      HttpStatus.INTERNAL_SERVER_ERROR,
      'ENCRYPTION_KEY_INVALID',
    );
  }

  return derivedKey;
}

/**
 * Indique si une chaîne est au format chiffré enc:v1:<iv>:<tag>:<ciphertext>
 */
export function isEncrypted(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return value.startsWith(ENCRYPTION_PREFIX);
}

/**
 * Chiffre une chaîne en clair avec AES-256-GCM.
 * Si la chaîne est déjà chiffrée, elle est retournée telle quelle (idempotence).
 *
 * Format retourné : enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>
 */
export function encryptSecret(plainText: string, keyOverride?: string | Buffer): string {
  if (!plainText || plainText.trim() === '') {
    return plainText;
  }

  // Idempotence : si déjà chiffré, ne pas sur-chiffrer
  if (isEncrypted(plainText)) {
    return plainText;
  }

  const key = getEncryptionKey(keyOverride);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);

  try {
    const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, key, iv);
    let ciphertext = cipher.update(plainText, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const authTag = cipher.getAuthTag();

    return `${ENCRYPTION_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext}`;
  } catch (err) {
    logger.error('Erreur inattendue lors de l’opération de chiffrement AES-256-GCM', {
      context: 'EncryptionService.encryptSecret',
      error: err instanceof Error ? err : new Error(String(err)),
    });
    throw new AppError(
      'Échec du chiffrement du secret applicatif.',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'ENCRYPTION_FAILED',
    );
  }
}

/**
 * Déchiffre une chaîne chiffrée au format enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>.
 * Rétrocompatibilité : si la chaîne n'est pas chiffrée (ex. mot de passe en clair hérité),
 * elle est retournée telle quelle pour ne jamais casser le fonctionnement des installations existantes.
 */
export function decryptSecret(cipherText: string, keyOverride?: string | Buffer): string {
  if (!cipherText || cipherText.trim() === '') {
    return cipherText;
  }

  // Rétrocompatibilité données existantes non chiffrées
  if (!isEncrypted(cipherText)) {
    return cipherText;
  }

  const payload = cipherText.slice(ENCRYPTION_PREFIX.length);
  const parts = payload.split(':');

  if (parts.length !== 3) {
    logger.error('Échec de déchiffrement : structure du jeton chiffré non conforme', {
      context: 'EncryptionService.decryptSecret',
      meta: { expectedParts: 3, actualParts: parts.length },
    });
    throw new AppError(
      'Structure du jeton chiffré invalide (format attendu : enc:v1:<iv>:<tag>:<ciphertext>).',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'DECRYPTION_MALFORMED_TOKEN',
    );
  }

  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');

  if (iv.length !== IV_LENGTH_BYTES || tag.length !== AUTH_TAG_LENGTH_BYTES) {
    logger.error('Échec de déchiffrement : taille IV ou tag d’authentification incorrecte', {
      context: 'EncryptionService.decryptSecret',
      meta: { ivBytes: iv.length, tagBytes: tag.length },
    });
    throw new AppError(
      'En-têtes de chiffrement corrompus ou invalides.',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'DECRYPTION_CORRUPTED_HEADERS',
    );
  }

  const key = getEncryptionKey(keyOverride);

  try {
    const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(dataHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    logger.error('Échec de vérification d’intégrité ou déchiffrement AES-256-GCM', {
      context: 'EncryptionService.decryptSecret',
      error: err instanceof Error ? err : new Error(String(err)),
    });
    throw new AppError(
      'Échec du déchiffrement du secret : clé incorrecte ou données altérées (échec d’intégrité GCM).',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'DECRYPTION_FAILED',
    );
  }
}

/**
 * Parcourt un objet de configuration de notification et chiffre les champs de secret (password, pass)
 * avant enregistrement en base.
 */
export function encryptNotificationConfig(
  config: Record<string, unknown>,
  keyOverride?: string | Buffer,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...config };

  if (typeof result.password === 'string' && result.password.trim() !== '') {
    result.password = encryptSecret(result.password, keyOverride);
  }

  if (typeof result.pass === 'string' && result.pass.trim() !== '') {
    // Si pass est fourni, on le normalise dans password chiffré et supprime pass
    result.password = encryptSecret(result.pass, keyOverride);
    delete result.pass;
  }

  return result;
}

/**
 * Parcourt un objet de configuration de notification et déchiffre les champs de secret (password, pass)
 * UNIQUEMENT pour l'instanciation de SmtpNotificationSender.
 */
export function decryptNotificationConfig(
  config: Record<string, unknown>,
  keyOverride?: string | Buffer,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...config };

  if (typeof result.password === 'string' && result.password.trim() !== '') {
    result.password = decryptSecret(result.password, keyOverride);
  }

  if (typeof result.pass === 'string' && result.pass.trim() !== '') {
    result.pass = decryptSecret(result.pass, keyOverride);
  }

  return result;
}
