/**
 * =============================================================================
 * PubliLoc — Module Prestataires de Paiement (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table catalogue payment_providers (Migration 005 & 015)
 * =============================================================================
 */

import {
  decryptSecret,
  encryptSecret,
  isEncrypted,
} from '../../utils/encryption';

/**
 * Valeur de masquage utilisée pour protéger les secrets en lecture
 */
export const SENSITIVE_MASK = '••••••••';

/**
 * Liste des champs sensibles / secrets par code de prestataire.
 * Ces champs sont masqués lors de la lecture (GET), chiffrés au repos en base
 * (AES-256-GCM enc:v1:) et protégés contre toute exposition en clair ou journalisation.
 */
export const SENSITIVE_FIELDS_BY_PROVIDER: Record<string, string[]> = {
  PAYPAL: ['clientSecret'],
  STRIPE: ['secretKey', 'webhookSecret'],
  PAYPLUG: ['secretKey'],
  ADYEN: ['apiKey', 'hmacKey'],
  MOLLIE: ['apiKey'],
  PAYFIP: ['secret_token', 'webhook_token'],
  VIREMENT_MANUEL: [],
};

/**
 * Entité issue de la table `payment_providers`
 */
export interface PaymentProviderEntity {
  id: string; // UUID
  code: string; // VARCHAR(50) UNIQUE (ex: 'PAYFIP', 'STRIPE', etc.)
  libelle: string; // VARCHAR(150)
  actif: boolean; // BOOLEAN
  configuration: Record<string, unknown>; // JSONB
  created_at: Date;
  updated_at: Date;
}

/**
 * DTO renvoyé par l'API (camelCase) avec secrets masqués
 */
export interface PaymentProviderDto {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  configuration: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Entrée pour la mise à jour (PATCH /api/payment-providers/:id)
 * Seuls 'actif' et 'configuration' sont modifiables.
 */
export interface UpdatePaymentProviderInput {
  actif?: boolean;
  configuration?: Record<string, unknown>;
}

/**
 * Détecte les champs sensibles fournis directement au format chiffré enc:v1: dans une requête entrante.
 */
export function findPreEncryptedSensitiveInputs(
  code: string,
  config: Record<string, unknown>
): string[] {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  const flagged: string[] = [];
  for (const key of sensitiveKeys) {
    if (isEncrypted(config?.[key])) {
      flagged.push(key);
    }
  }
  return flagged;
}

/**
 * Indique si au moins un champ sensible non vide est encore stocké en clair.
 */
export function hasUnencryptedSensitiveFields(
  code: string,
  config: Record<string, unknown>
): boolean {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  for (const key of sensitiveKeys) {
    const val = config?.[key];
    if (typeof val === 'string' && val.trim() !== '' && !isEncrypted(val)) {
      return true;
    }
  }
  return false;
}

/**
 * Chiffre uniquement les champs sensibles d'un prestataire de paiement avant écriture en base.
 * Réutilise utils/encryption.ts (AES-256-GCM, préfixe enc:v1:).
 * Les champs non secrets restent lisibles en JSONB.
 * Échoue explicitement si APP_ENCRYPTION_KEY est absente ou invalide.
 */
export function encryptSensitiveConfiguration(
  code: string,
  config: Record<string, unknown>,
  keyOverride?: string | Buffer
): Record<string, unknown> {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  const encrypted: Record<string, unknown> = { ...(config || {}) };
  for (const key of sensitiveKeys) {
    const value = encrypted[key];
    if (typeof value === 'string' && value.trim() !== '') {
      encrypted[key] = encryptSecret(value, keyOverride);
    }
  }
  return encrypted;
}

/**
 * Déchiffre uniquement les champs sensibles d'un prestataire de paiement pour
 * l'instanciation d'un client technique interne.
 * Tolère les valeurs héritées encore en clair (rétrocompatibilité avant migration).
 */
export function decryptSensitiveConfiguration(
  code: string,
  config: Record<string, unknown>,
  keyOverride?: string | Buffer
): Record<string, unknown> {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  const decrypted: Record<string, unknown> = { ...(config || {}) };
  for (const key of sensitiveKeys) {
    const value = decrypted[key];
    if (typeof value === 'string' && value.trim() !== '') {
      decrypted[key] = decryptSecret(value, keyOverride);
    }
  }
  return decrypted;
}

/**
 * Masque les valeurs des champs sensibles dans un objet de configuration.
 */
export function maskSensitiveConfiguration(
  code: string,
  config: Record<string, unknown>
): Record<string, unknown> {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  const masked: Record<string, unknown> = { ...(config || {}) };
  for (const key of sensitiveKeys) {
    if (typeof masked[key] === 'string' && (masked[key] as string).length > 0) {
      masked[key] = SENSITIVE_MASK;
    }
  }
  return masked;
}

/**
 * Restaure les valeurs secrètes existantes (chiffrées ou héritées) si l'utilisateur envoie la valeur masquée (••••••••).
 */
export function restoreSensitiveConfiguration(
  code: string,
  incomingConfig: Record<string, unknown>,
  existingConfig: Record<string, unknown>
): Record<string, unknown> {
  const sensitiveKeys = SENSITIVE_FIELDS_BY_PROVIDER[code] || [];
  const restored: Record<string, unknown> = { ...(incomingConfig || {}) };
  for (const key of sensitiveKeys) {
    if (restored[key] === SENSITIVE_MASK) {
      if (typeof existingConfig[key] === 'string' && existingConfig[key]) {
        restored[key] = existingConfig[key];
      }
    }
  }
  return restored;
}

/**
 * Convertit une entité base de données en DTO API camelCase
 * avec masquage automatique des secrets
 */
export function mapEntityToDto(entity: PaymentProviderEntity): PaymentProviderDto {
  return {
    id: entity.id,
    code: entity.code,
    libelle: entity.libelle,
    actif: entity.actif,
    configuration: maskSensitiveConfiguration(entity.code, entity.configuration),
    createdAt:
      entity.created_at instanceof Date
        ? entity.created_at.toISOString()
        : String(entity.created_at),
    updatedAt:
      entity.updated_at instanceof Date
        ? entity.updated_at.toISOString()
        : String(entity.updated_at),
  };
}
