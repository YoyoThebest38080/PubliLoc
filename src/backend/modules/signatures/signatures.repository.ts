/**
 * =============================================================================
 * PubliLoc — Module Signatures & Acquittements (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table signatures (001_initial_schema.sql & 006_add_validation_formelle_method.sql)
 * =============================================================================
 */

import { createHash } from 'node:crypto';
import { query } from '../../database/pool';
import {
  SignatureEntity,
  CreateSignatureInput,
} from './signatures.types';

export function computeSignatureHash(params: {
  documentId: string;
  userId: string;
  roleSignataire: string;
  dateSignature: Date | string;
  ipSignataire: string;
  methodeSignature?: string;
}): string {
  const dateStr =
    typeof params.dateSignature === 'string'
      ? params.dateSignature
      : params.dateSignature.toISOString();
  const method = params.methodeSignature || 'VALIDATION_FORMELLE';
  const content = `DOC:${params.documentId}|USER:${params.userId}|ROLE:${params.roleSignataire}|DATE:${dateStr}|IP:${params.ipSignataire}|METHOD:${method}`;
  return createHash('sha256').update(content).digest('hex');
}

export function computeFormalSignatureHash(params: {
  documentId: string;
  userId: string;
  roleSignataire: string;
  dateSignature: Date | string;
  ipSignataire: string;
}): string {
  return computeSignatureHash({
    ...params,
    methodeSignature: 'VALIDATION_FORMELLE',
  });
}

export interface ISignaturesRepository {
  create(data: CreateSignatureInput): Promise<SignatureEntity>;
  findById(id: string): Promise<SignatureEntity | null>;
  findByDocumentId(documentId: string): Promise<SignatureEntity[]>;
  findBySignedByUserId(userId: string): Promise<SignatureEntity[]>;
  findByDocumentAndUser(documentId: string, userId: string): Promise<SignatureEntity | null>;
  countByDocumentId(documentId: string): Promise<number>;
}

export class SignaturesRepository implements ISignaturesRepository {
  constructor(private dbQuery: typeof query = query) {}

  private mapRowToEntity(row: any): SignatureEntity {
    return {
      id: row.id,
      document_id: row.document_id,
      signed_by_user_id: row.signed_by_user_id,
      role_signataire: row.role_signataire,
      date_signature: new Date(row.date_signature),
      ip_signataire: row.ip_signataire,
      user_agent: row.user_agent ?? null,
      methode_signature: row.methode_signature,
      signature_hash: row.signature_hash,
      certificat_reference: row.certificat_reference ?? null,
      created_at: new Date(row.created_at),
      signer_email: row.signer_email ?? undefined,
      signer_nom: row.signer_nom ?? undefined,
      signer_prenom: row.signer_prenom ?? undefined,
    };
  }

  async create(data: CreateSignatureInput): Promise<SignatureEntity> {
    const now = new Date();
    const effectiveMethod = data.methode_signature || 'VALIDATION_FORMELLE';
    const signatureHash = computeSignatureHash({
      documentId: data.document_id,
      userId: data.signed_by_user_id,
      roleSignataire: data.role_signataire,
      dateSignature: now,
      ipSignataire: data.ip_signataire,
      methodeSignature: effectiveMethod,
    });

    const sql = `
      INSERT INTO signatures (
        document_id,
        signed_by_user_id,
        role_signataire,
        date_signature,
        ip_signataire,
        user_agent,
        methode_signature,
        signature_hash,
        certificat_reference
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9
      )
      RETURNING *;
    `;

    const res = await this.dbQuery<any>(sql, [
      data.document_id,
      data.signed_by_user_id,
      data.role_signataire,
      now.toISOString(),
      data.ip_signataire,
      data.user_agent || null,
      effectiveMethod,
      signatureHash,
      data.certificat_reference || null,
    ]);

    return this.mapRowToEntity(res.rows[0]);
  }

  async findById(id: string): Promise<SignatureEntity | null> {
    const sql = `
      SELECT 
        s.*,
        u.email AS signer_email,
        p.nom AS signer_nom,
        p.prenom AS signer_prenom
      FROM signatures s
      JOIN users u ON s.signed_by_user_id = u.id
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE s.id = $1;
    `;
    const res = await this.dbQuery<any>(sql, [id]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async findByDocumentId(documentId: string): Promise<SignatureEntity[]> {
    const sql = `
      SELECT 
        s.*,
        u.email AS signer_email,
        p.nom AS signer_nom,
        p.prenom AS signer_prenom
      FROM signatures s
      JOIN users u ON s.signed_by_user_id = u.id
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE s.document_id = $1
      ORDER BY s.date_signature ASC;
    `;
    const res = await this.dbQuery<any>(sql, [documentId]);
    return res.rows.map((row) => this.mapRowToEntity(row));
  }

  async findBySignedByUserId(userId: string): Promise<SignatureEntity[]> {
    const sql = `
      SELECT 
        s.*,
        u.email AS signer_email,
        p.nom AS signer_nom,
        p.prenom AS signer_prenom
      FROM signatures s
      JOIN users u ON s.signed_by_user_id = u.id
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE s.signed_by_user_id = $1
      ORDER BY s.date_signature DESC;
    `;
    const res = await this.dbQuery<any>(sql, [userId]);
    return res.rows.map((row) => this.mapRowToEntity(row));
  }

  async findByDocumentAndUser(
    documentId: string,
    userId: string
  ): Promise<SignatureEntity | null> {
    const sql = `
      SELECT * FROM signatures 
      WHERE document_id = $1 AND signed_by_user_id = $2
      LIMIT 1;
    `;
    const res = await this.dbQuery<any>(sql, [documentId, userId]);
    if (res.rows.length === 0) return null;
    return this.mapRowToEntity(res.rows[0]);
  }

  async countByDocumentId(documentId: string): Promise<number> {
    const sql = `SELECT COUNT(*)::int AS total FROM signatures WHERE document_id = $1;`;
    const res = await this.dbQuery<{ total: number }>(sql, [documentId]);
    return res.rows[0]?.total ?? 0;
  }
}

export const signaturesRepository = new SignaturesRepository();
