/**
 * =============================================================================
 * PubliLoc — Module Signatures : Sessions OTP (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table signature_otp_sessions (016_add_signature_otp_sessions.sql)
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  SignatureOtpSessionEntity,
  RoleSignataire,
} from './signatures.types';

export interface CreateSignatureOtpSessionInput {
  documentId: string;
  userId: string;
  roleSignataire: RoleSignataire;
  otpHash: string;
  maxAttempts: number;
  expiresAt: Date;
}

export interface ISignatureOtpRepository {
  createSession(input: CreateSignatureOtpSessionInput): Promise<SignatureOtpSessionEntity>;
  findActiveSession(documentId: string, userId: string): Promise<SignatureOtpSessionEntity | null>;
  incrementAttempts(sessionId: string): Promise<number>;
  consumeSession(sessionId: string): Promise<void>;
  invalidatePreviousSessions(documentId: string, userId: string): Promise<void>;
}

export class SignatureOtpRepository implements ISignatureOtpRepository {
  constructor(private dbQuery: typeof query = query) {}

  private mapRowToEntity(row: any): SignatureOtpSessionEntity {
    return {
      id: row.id,
      document_id: row.document_id,
      user_id: row.user_id,
      role_signataire: row.role_signataire,
      otp_hash: row.otp_hash,
      attempts_count: Number(row.attempts_count),
      max_attempts: Number(row.max_attempts),
      expires_at: new Date(row.expires_at),
      consumed_at: row.consumed_at ? new Date(row.consumed_at) : null,
      created_at: new Date(row.created_at),
    };
  }

  async createSession(input: CreateSignatureOtpSessionInput): Promise<SignatureOtpSessionEntity> {
    const sql = `
      INSERT INTO signature_otp_sessions (
        document_id,
        user_id,
        role_signataire,
        otp_hash,
        max_attempts,
        expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6
      )
      RETURNING *;
    `;

    const res = await this.dbQuery<any>(sql, [
      input.documentId,
      input.userId,
      input.roleSignataire,
      input.otpHash,
      input.maxAttempts,
      input.expiresAt.toISOString(),
    ]);

    return this.mapRowToEntity(res.rows[0]);
  }

  async findActiveSession(
    documentId: string,
    userId: string
  ): Promise<SignatureOtpSessionEntity | null> {
    const sql = `
      SELECT *
      FROM signature_otp_sessions
      WHERE document_id = $1
        AND user_id = $2
        AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1;
    `;

    const res = await this.dbQuery<any>(sql, [documentId, userId]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async incrementAttempts(sessionId: string): Promise<number> {
    const sql = `
      UPDATE signature_otp_sessions
      SET attempts_count = attempts_count + 1
      WHERE id = $1
      RETURNING attempts_count;
    `;

    const res = await this.dbQuery<{ attempts_count: number }>(sql, [sessionId]);
    return Number(res.rows[0]?.attempts_count ?? 1);
  }

  async consumeSession(sessionId: string): Promise<void> {
    const sql = `
      UPDATE signature_otp_sessions
      SET consumed_at = CURRENT_TIMESTAMP
      WHERE id = $1;
    `;

    await this.dbQuery(sql, [sessionId]);
  }

  async invalidatePreviousSessions(documentId: string, userId: string): Promise<void> {
    const sql = `
      UPDATE signature_otp_sessions
      SET consumed_at = CURRENT_TIMESTAMP
      WHERE document_id = $1
        AND user_id = $2
        AND consumed_at IS NULL;
    `;

    await this.dbQuery(sql, [documentId, userId]);
  }
}

export const signatureOtpRepository = new SignatureOtpRepository();
