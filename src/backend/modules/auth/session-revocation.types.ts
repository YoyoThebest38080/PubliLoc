/**
 * =============================================================================
 * PubliLoc — Module Authentification : Révocation de Session (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Sécurité des sessions, invalidation anticipée & traçabilité
 * =============================================================================
 */

export const REVOCATION_REASONS = {
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGE: 'PASSWORD_CHANGE',
  ACCOUNT_DEACTIVATED: 'ACCOUNT_DEACTIVATED',
  RGPD_ANONYMISATION: 'RGPD_ANONYMISATION',
  ADMIN_FORCE_LOGOUT: 'ADMIN_FORCE_LOGOUT',
} as const;

export type RevocationReason = (typeof REVOCATION_REASONS)[keyof typeof REVOCATION_REASONS];

export const REVOCATION_TYPES = {
  TOKEN: 'TOKEN',
  USER_ALL_SESSIONS: 'USER_ALL_SESSIONS',
} as const;

export type RevocationType = (typeof REVOCATION_TYPES)[keyof typeof REVOCATION_TYPES];

export interface AuthRevocationRecord {
  id: string;
  token_id: string | null;
  token_hash: string | null;
  user_id: string;
  revocation_type: RevocationType;
  reason: string;
  revoked_at: Date;
  expires_at: Date;
  created_at: Date;
}
