/**
 * =============================================================================
 * PubliLoc — Module Plateformes de Dématérialisation Partenaires (PDP / PPF)
 * (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table catalogue pdp_providers (Migration 018)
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
 * Liste des champs sensibles / secrets par code de plateforme PDP.
 * Ces champs sont masqués lors de la lecture (GET), chiffrés au repos en base
 * (AES-256-GCM enc:v1:) et protégés contre toute exposition en clair ou journalisation.
 */
export const SENSITIVE_FIELDS_BY_PROVIDER: Record<string, string[]> = {
  CHORUS_PRO: [
    'clientSecret',
    'client_secret',
    'motDePasseTechnique',
    'mot_de_passe_technique',
  ],
  SERES: ['cleApi', 'cle_api'],
  PENNYLANE: ['apiKey', 'api_key'],
  TIIME: ['jetonAcces', 'jeton_acces'],
  SELLSY: ['clientSecret', 'client_secret'],
  INDY: ['jetonAcces', 'jeton_acces', 'apiKey', 'api_key'],
  ODOO: ['apiKey', 'api_key'],
};

const SENSITIVE_KEY_ALIASES: Record<string, string[]> = {
  clientSecret: ['client_secret'],
  client_secret: ['clientSecret'],
  motDePasseTechnique: ['mot_de_passe_technique'],
  mot_de_passe_technique: ['motDePasseTechnique'],
  cleApi: ['cle_api'],
  cle_api: ['cleApi'],
  apiKey: ['api_key', 'jetonAcces', 'jeton_acces'],
  api_key: ['apiKey', 'jetonAcces', 'jeton_acces'],
  jetonAcces: ['jeton_acces', 'apiKey', 'api_key'],
  jeton_acces: ['jetonAcces', 'apiKey', 'api_key'],
};

/**
 * Liste des codes de plateformes PDP dont le raccordement direct n'est pas
 * disponible pour le moment (absence d'API self-service publique documentée ou
 * raccordement partenaire non conventionné).
 *
 * Réversibilité : Pour rendre l'une de ces plateformes disponible et réactiver
 * son formulaire complet et son interrupteur d'activation, il suffit de retirer
 * son code de cette constante (ex: lors de la signature d'un accord partenaire ou
 * de l'ouverture d'une API self-service).
 */
export const UNAVAILABLE_PDP_PROVIDER_CODES: readonly string[] = [
  'SERES',
  'TIIME',
  'INDY',
];

export function isPdpProviderAvailable(code: string): boolean {
  return !UNAVAILABLE_PDP_PROVIDER_CODES.includes(code);
}

/**
 * Entité issue de la table `pdp_providers`
 */
export interface PdpProviderEntity {
  id: string; // UUID
  code: string; // VARCHAR(50) UNIQUE (ex: 'CHORUS_PRO', 'PENNYLANE', etc.)
  libelle: string; // VARCHAR(150)
  actif: boolean; // BOOLEAN
  configuration: Record<string, unknown>; // JSONB
  created_at: Date;
  updated_at: Date;
}

/**
 * DTO renvoyé par l'API (camelCase) avec secrets masqués
 */
export interface PdpProviderDto {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  disponible: boolean;
  configuration: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Entrée pour la mise à jour (PATCH /api/pdp-providers/:id)
 * Seuls 'actif' et 'configuration' sont modifiables.
 */
export interface UpdatePdpProviderInput {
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
 * Chiffre uniquement les champs sensibles d'une plateforme PDP avant écriture en base.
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
 * Déchiffre uniquement les champs sensibles d'une plateforme PDP pour
 * l'instanciation d'un client technique interne (ex: PisteChorusClient).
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
 * Restaure les valeurs secrètes existantes (chiffrées ou héritées, avec support des alias camelCase/snake_case)
 * si l'utilisateur envoie la valeur masquée (••••••••).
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
      const candidateKeys = [key, ...(SENSITIVE_KEY_ALIASES[key] || [])];
      for (const candidate of candidateKeys) {
        if (typeof existingConfig[candidate] === 'string' && existingConfig[candidate]) {
          restored[key] = existingConfig[candidate];
          break;
        }
      }
    }
  }
  return restored;
}

/**
 * Convertit une entité base de données en DTO API camelCase
 * avec masquage automatique des secrets
 */
export function mapEntityToDto(entity: PdpProviderEntity): PdpProviderDto {
  return {
    id: entity.id,
    code: entity.code,
    libelle: entity.libelle,
    actif: entity.actif,
    disponible: isPdpProviderAvailable(entity.code),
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
