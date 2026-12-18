/**
 * =============================================================================
 * Tests Unitaires : Service de Révocation des Sessions (SessionRevocationService)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Tests de signature, invalidation anticipée et purge automatique
 * =============================================================================
 */

import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { closePool } from '../../src/backend/database/pool';
import { SessionRevocationService } from '../../src/backend/modules/auth/session-revocation.service';
import {
  ISessionRevocationRepository,
  InsertRevocationParams,
} from '../../src/backend/modules/auth/session-revocation.repository';
import { AuthRevocationRecord } from '../../src/backend/modules/auth/session-revocation.types';
import { JwtUserPayload } from '../../src/backend/modules/auth/auth.types';

describe('Unit Tests: SessionRevocationService', () => {
  let inMemoryDb: AuthRevocationRecord[];
  let mockRepo: ISessionRevocationRepository;
  let service: SessionRevocationService;

  beforeEach(() => {
    inMemoryDb = [];

    mockRepo = {
      insertRevocation: async (params: InsertRevocationParams): Promise<AuthRevocationRecord> => {
        const record: AuthRevocationRecord = {
          id: crypto.randomUUID(),
          token_id: params.tokenId || null,
          token_hash: params.tokenHash || null,
          user_id: params.userId,
          revocation_type: params.revocationType,
          reason: params.reason,
          revoked_at: params.revokedAt || new Date(),
          expires_at: params.expiresAt,
          created_at: new Date(),
        };
        inMemoryDb.push(record);
        return record;
      },
      isTokenRevokedInDb: async (
        tokenId?: string | null,
        tokenHash?: string | null,
      ): Promise<boolean> => {
        const now = Date.now();
        return inMemoryDb.some(
          r =>
            new Date(r.expires_at).getTime() > now &&
            ((tokenId && r.token_id === tokenId) || (tokenHash && r.token_hash === tokenHash)),
        );
      },
      isUserRevokedBeforeInDb: async (userId: string, iatDate: Date): Promise<boolean> => {
        const now = Date.now();
        return inMemoryDb.some(
          r =>
            r.user_id === userId &&
            r.revocation_type === 'USER_ALL_SESSIONS' &&
            new Date(r.expires_at).getTime() > now &&
            new Date(r.revoked_at).getTime() >= iatDate.getTime(),
        );
      },
      getActiveRevocations: async (): Promise<AuthRevocationRecord[]> => {
        const now = Date.now();
        return inMemoryDb.filter(r => new Date(r.expires_at).getTime() > now);
      },
      purgeExpired: async (): Promise<number> => {
        const now = Date.now();
        const initialCount = inMemoryDb.length;
        inMemoryDb = inMemoryDb.filter(r => new Date(r.expires_at).getTime() > now);
        return initialCount - inMemoryDb.length;
      },
      countActiveRevocations: async (): Promise<number> => {
        const now = Date.now();
        return inMemoryDb.filter(r => new Date(r.expires_at).getTime() > now).length;
      },
    };

    service = new SessionRevocationService(mockRepo);
  });

  it('should detect a token revoked by jti', async () => {
    const jti = crypto.randomUUID();
    const payload: JwtUserPayload = {
      sub: 'user-123',
      email: 'test@example.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
      jti,
      iat: Math.floor(Date.now() / 1000) - 60,
      exp: Math.floor(Date.now() / 1000) + 3600,
    };

    assert.strictEqual(service.isRevoked(payload), false);

    await service.revokeToken(payload, 'LOGOUT');

    assert.strictEqual(service.isRevoked(payload), true);
    assert.strictEqual(inMemoryDb.length, 1);
    assert.strictEqual(inMemoryDb[0].token_id, jti);
  });

  it('should detect a token revoked by raw token hash', async () => {
    const rawToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy.signature';
    const payload: JwtUserPayload = {
      sub: 'user-456',
      email: 'test456@example.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
      iat: Math.floor(Date.now() / 1000) - 60,
    };

    assert.strictEqual(service.isRevoked(payload, rawToken), false);

    await service.revokeToken(payload, 'LOGOUT', undefined, rawToken);

    assert.strictEqual(service.isRevoked(payload, rawToken), true);
  });

  it('should revoke all existing sessions of a user and accept subsequent new sessions', async () => {
    const userId = 'user-789';
    const oldIat = Math.floor(Date.now() / 1000) - 300; // Issued 5 minutes ago

    const oldSessionPayload: JwtUserPayload = {
      sub: userId,
      email: 'user789@example.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
      jti: crypto.randomUUID(),
      iat: oldIat,
      exp: oldIat + 7 * 86400,
    };

    assert.strictEqual(service.isRevoked(oldSessionPayload), false);

    // Invalider toutes les sessions (changement de mot de passe ou force logout)
    await service.revokeAllUserSessions(userId, 'PASSWORD_CHANGE');

    // L'ancienne session doit être immédiatement révoquée
    assert.strictEqual(service.isRevoked(oldSessionPayload), true);

    // Une nouvelle session émise 2 secondes plus tard doit être valide
    const newIat = Math.floor(Date.now() / 1000) + 2;
    const newSessionPayload: JwtUserPayload = {
      sub: userId,
      email: 'user789@example.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
      jti: crypto.randomUUID(),
      iat: newIat,
      exp: newIat + 7 * 86400,
    };

    assert.strictEqual(service.isRevoked(newSessionPayload), false);
  });

  it('should purge expired revocations from database and in-memory cache', async () => {
    const pastDate = new Date(Date.now() - 10000); // 10s in the past
    const futureDate = new Date(Date.now() + 60000); // 1m in the future

    // Inscription manuelle d'une révocation déjà expirée
    inMemoryDb.push({
      id: crypto.randomUUID(),
      token_id: 'expired-token-id',
      token_hash: null,
      user_id: 'user-expired',
      revocation_type: 'TOKEN',
      reason: 'LOGOUT',
      revoked_at: pastDate,
      expires_at: pastDate,
      created_at: pastDate,
    });

    // Inscription d'une révocation active
    inMemoryDb.push({
      id: crypto.randomUUID(),
      token_id: 'active-token-id',
      token_hash: null,
      user_id: 'user-active',
      revocation_type: 'TOKEN',
      reason: 'LOGOUT',
      revoked_at: new Date(),
      expires_at: futureDate,
      created_at: new Date(),
    });

    assert.strictEqual(inMemoryDb.length, 2);

    const { purgedCount } = await service.purgeExpiredRevocations();

    assert.strictEqual(purgedCount, 1);
    assert.strictEqual(inMemoryDb.length, 1);
    assert.strictEqual(inMemoryDb[0].token_id, 'active-token-id');

    // Vérifier l'état en mémoire
    assert.strictEqual(
      service.isRevoked({
        sub: 'user-active',
        email: '',
        role: 'CITOYEN',
        statut: 'ACTIF',
        jti: 'active-token-id',
      }),
      true,
    );
    assert.strictEqual(
      service.isRevoked({
        sub: 'user-expired',
        email: '',
        role: 'CITOYEN',
        statut: 'ACTIF',
        jti: 'expired-token-id',
      }),
      false,
    );
  });

  after(async () => {
    await closePool();
  });
});
