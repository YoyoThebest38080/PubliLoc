/**
 * =============================================================================
 * PubliLoc — Module Authentification : Révocation de Session (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Invalidation anticipée des sessions avec performance optimale O(1)
 * =============================================================================
 */

import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { logger } from '../../utils/logger';
import {
  ISessionRevocationRepository,
  sessionRevocationRepository,
} from './session-revocation.repository';
import { RevocationReason } from './session-revocation.types';
import { JwtUserPayload } from './auth.types';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export class SessionRevocationService {
  // Cache en mémoire synchrone O(1) pour garantir aucune dégradation de latence
  private revokedTokenKeys = new Set<string>();
  private revokedUserCutoffs = new Map<string, number>();
  private isInitialized = false;

  constructor(private repository: ISessionRevocationRepository = sessionRevocationRepository) {
    // Initialisation asynchrone non-bloquante au chargement
    this.syncFromDb().catch(() => {
      // Ignoré lors des étapes de pré-boot ou tests unitaires isolés
    });
  }

  /**
   * Calcule l'empreinte SHA-256 d'un jeton brut pour identification sécurisée
   */
  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token.trim()).digest('hex');
  }

  /**
   * Synchronise l'état en mémoire avec les révocations actives persistées en base
   */
  async syncFromDb(): Promise<void> {
    try {
      const activeRecords = await this.repository.getActiveRevocations();
      const now = Date.now();

      const newKeys = new Set<string>();
      const newCutoffs = new Map<string, number>();

      for (const rec of activeRecords) {
        if (new Date(rec.expires_at).getTime() <= now) {
          continue;
        }

        if (rec.token_id) {
          newKeys.add(rec.token_id);
        }
        if (rec.token_hash) {
          newKeys.add(rec.token_hash);
        }

        if (rec.revocation_type === 'USER_ALL_SESSIONS') {
          const revokedAtMs = new Date(rec.revoked_at).getTime();
          const existing = newCutoffs.get(rec.user_id) || 0;
          if (revokedAtMs > existing) {
            newCutoffs.set(rec.user_id, revokedAtMs);
          }
        }
      }

      this.revokedTokenKeys = newKeys;
      this.revokedUserCutoffs = newCutoffs;
      this.isInitialized = true;

      logger.info('Cache de révocation de session synchronisé', {
        context: 'SessionRevocationService.syncFromDb',
        meta: {
          activeRevokedTokens: newKeys.size,
          activeRevokedUsers: newCutoffs.size,
        },
      });
    } catch (err: unknown) {
      // En cas d'erreur transitoire de connexion, ne bloque pas l'exécution
      logger.warn('Impossible de synchroniser le cache de révocation depuis la base', {
        context: 'SessionRevocationService.syncFromDb',
        meta: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  /**
   * Vérifie de manière synchrone et ultra-rapide O(1) si un jeton est révoqué
   * Appelé à chaque requête authentifiée dans authService.verifyToken()
   */
  isRevoked(payload: JwtUserPayload, rawToken?: string): boolean {
    // 1. Vérification par identifiant de jeton (jti)
    if (payload.jti && this.revokedTokenKeys.has(payload.jti)) {
      return true;
    }

    // 2. Vérification par empreinte de jeton brut (fallback pour jetons sans jti explicite)
    if (rawToken) {
      const hash = this.hashToken(rawToken);
      if (this.revokedTokenKeys.has(hash)) {
        return true;
      }
    }

    // 3. Vérification de déconnexion globale de l'utilisateur (USER_ALL_SESSIONS)
    if (payload.sub && this.revokedUserCutoffs.has(payload.sub)) {
      const cutoffMs = this.revokedUserCutoffs.get(payload.sub)!;
      const tokenIssuedMs = payload.iatMs ?? (payload.iat ? payload.iat * 1000 : 0);
      if (tokenIssuedMs <= cutoffMs) {
        return true;
      }
    }

    return false;
  }

  /**
   * Révoque un jeton individuel spécifique
   * Utilisé lors de la déconnexion explicite ou invalidation de jeton
   */
  async revokeToken(
    tokenOrPayload: string | JwtUserPayload,
    reason: RevocationReason,
    correlationId?: string,
    rawTokenInput?: string,
  ): Promise<void> {
    let tokenId: string | null = null;
    let tokenHash: string | null = null;
    let userId: string = '';
    let expiresAt: Date;

    let rawToken: string | undefined = rawTokenInput;

    if (typeof tokenOrPayload === 'string') {
      rawToken = tokenOrPayload;
      tokenHash = this.hashToken(rawToken);

      try {
        const decoded = jwt.decode(rawToken) as JwtUserPayload | null;
        if (decoded && typeof decoded === 'object') {
          tokenId = decoded.jti || null;
          userId = decoded.sub || '';
          expiresAt = decoded.exp
            ? new Date(decoded.exp * 1000)
            : new Date(Date.now() + SEVEN_DAYS_MS);
        } else {
          expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
        }
      } catch {
        expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
      }
    } else {
      tokenId = tokenOrPayload.jti || null;
      userId = tokenOrPayload.sub;
      expiresAt = tokenOrPayload.exp
        ? new Date(tokenOrPayload.exp * 1000)
        : new Date(Date.now() + SEVEN_DAYS_MS);

      if (rawToken) {
        tokenHash = this.hashToken(rawToken);
      }
    }

    // Mise à jour immédiate du cache mémoire
    if (tokenId) {
      this.revokedTokenKeys.add(tokenId);
    }
    if (tokenHash) {
      this.revokedTokenKeys.add(tokenHash);
    }

    // Persistance dans la table PostgreSQL auth_revocations
    if (userId) {
      try {
        await this.repository.insertRevocation({
          tokenId,
          tokenHash,
          userId,
          revocationType: 'TOKEN',
          reason,
          expiresAt,
        });

        logger.info('Jeton JWT révoqué avec succès', {
          correlationId,
          context: 'SessionRevocationService.revokeToken',
          meta: {
            userId,
            tokenId,
            reason,
            expiresAt: expiresAt.toISOString(),
          },
        });
      } catch (err: unknown) {
        logger.error('Échec de la persistance de la révocation du jeton en base', {
          correlationId,
          context: 'SessionRevocationService.revokeToken',
          meta: { userId, tokenId, reason },
          error: err instanceof Error ? err : new Error(String(err)),
        });
      }
    }
  }

  /**
   * Invalide l'ensemble des sessions actives d'un utilisateur
   * Utilisé lors :
   * - du changement de mot de passe
   * - de la désactivation ou suspension de compte
   * - de l'anonymisation RGPD
   * - de la déconnexion forcée par un administrateur
   */
  async revokeAllUserSessions(
    userId: string,
    reason: RevocationReason,
    correlationId?: string,
  ): Promise<void> {
    const now = Date.now();
    const expiresAt = new Date(now + SEVEN_DAYS_MS);
    const revokedAt = new Date(now);

    // Mise à jour immédiate du cache mémoire
    this.revokedUserCutoffs.set(userId, now);

    try {
      await this.repository.insertRevocation({
        userId,
        revocationType: 'USER_ALL_SESSIONS',
        reason,
        expiresAt,
        revokedAt,
      });

      logger.info('Toutes les sessions de l’utilisateur ont été invalidées', {
        correlationId,
        context: 'SessionRevocationService.revokeAllUserSessions',
        meta: {
          userId,
          reason,
          revokedAt: revokedAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        },
      });
    } catch (err: unknown) {
      logger.error('Échec de la persistance de la révocation globale des sessions', {
        correlationId,
        context: 'SessionRevocationService.revokeAllUserSessions',
        meta: { userId, reason },
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }

  /**
   * Purge automatique des entrées expirées en base et nettoyage du cache en mémoire
   */
  async purgeExpiredRevocations(): Promise<{ purgedCount: number }> {
    const purgedCount = await this.repository.purgeExpired();
    await this.syncFromDb();

    logger.info('Purge des révocations de session expirées effectuée', {
      context: 'SessionRevocationService.purgeExpiredRevocations',
      meta: { purgedCount },
    });

    return { purgedCount };
  }

  /**
   * Réinitialise le cache en mémoire (pour les tests unitaires et d'isolation)
   */
  clearMemoryCache(): void {
    this.revokedTokenKeys.clear();
    this.revokedUserCutoffs.clear();
  }
}

export const sessionRevocationService = new SessionRevocationService();
