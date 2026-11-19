/**
 * =============================================================================
 * PubliLoc — Module Authentification : Révocation de Session (Repository)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Persistance de la liste de révocation avec purge automatique
 * =============================================================================
 */

import { query } from '../../database/pool';
import { AuthRevocationRecord, RevocationType } from './session-revocation.types';

export interface InsertRevocationParams {
  tokenId?: string | null;
  tokenHash?: string | null;
  userId: string;
  revocationType: RevocationType;
  reason: string;
  expiresAt: Date;
  revokedAt?: Date;
}

export interface ISessionRevocationRepository {
  insertRevocation(params: InsertRevocationParams): Promise<AuthRevocationRecord>;
  isTokenRevokedInDb(tokenId?: string | null, tokenHash?: string | null): Promise<boolean>;
  isUserRevokedBeforeInDb(userId: string, iatDate: Date): Promise<boolean>;
  getActiveRevocations(): Promise<AuthRevocationRecord[]>;
  purgeExpired(): Promise<number>;
  countActiveRevocations(): Promise<number>;
}

export class SessionRevocationRepository implements ISessionRevocationRepository {
  async insertRevocation(params: InsertRevocationParams): Promise<AuthRevocationRecord> {
    const sql = `
      INSERT INTO auth_revocations (
        token_id,
        token_hash,
        user_id,
        revocation_type,
        reason,
        expires_at,
        revoked_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, CURRENT_TIMESTAMP))
      RETURNING *;
    `;

    const res = await query<AuthRevocationRecord>(sql, [
      params.tokenId || null,
      params.tokenHash || null,
      params.userId,
      params.revocationType,
      params.reason,
      params.expiresAt,
      params.revokedAt || null,
    ]);

    return res.rows[0];
  }

  async isTokenRevokedInDb(tokenId?: string | null, tokenHash?: string | null): Promise<boolean> {
    if (!tokenId && !tokenHash) return false;

    const conditions: string[] = ['expires_at > CURRENT_TIMESTAMP'];
    const values: unknown[] = [];
    let idx = 1;

    const idChecks: string[] = [];
    if (tokenId) {
      idChecks.push(`token_id = $${idx++}`);
      values.push(tokenId);
    }
    if (tokenHash) {
      idChecks.push(`token_hash = $${idx++}`);
      values.push(tokenHash);
    }

    conditions.push(`(${idChecks.join(' OR ')})`);

    const sql = `
      SELECT 1 FROM auth_revocations
      WHERE ${conditions.join(' AND ')}
      LIMIT 1;
    `;

    const res = await query(sql, values);
    return res.rows.length > 0;
  }

  async isUserRevokedBeforeInDb(userId: string, iatDate: Date): Promise<boolean> {
    const sql = `
      SELECT 1 FROM auth_revocations
      WHERE user_id = $1
        AND revocation_type = 'USER_ALL_SESSIONS'
        AND expires_at > CURRENT_TIMESTAMP
        AND revoked_at >= $2
      LIMIT 1;
    `;

    const res = await query(sql, [userId, iatDate]);
    return res.rows.length > 0;
  }

  async getActiveRevocations(): Promise<AuthRevocationRecord[]> {
    const sql = `
      SELECT * FROM auth_revocations
      WHERE expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at DESC;
    `;

    const res = await query<AuthRevocationRecord>(sql);
    return res.rows;
  }

  async purgeExpired(): Promise<number> {
    const sql = `
      DELETE FROM auth_revocations
      WHERE expires_at <= CURRENT_TIMESTAMP;
    `;

    const res = await query(sql);
    return res.rowCount ?? 0;
  }

  async countActiveRevocations(): Promise<number> {
    const sql = `
      SELECT COUNT(*) as count FROM auth_revocations
      WHERE expires_at > CURRENT_TIMESTAMP;
    `;

    const res = await query<{ count: string }>(sql);
    return parseInt(res.rows[0]?.count || '0', 10);
  }
}

export const sessionRevocationRepository = new SessionRevocationRepository();
