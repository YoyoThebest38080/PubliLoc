/**
 * =============================================================================
 * Tests Unitaires : SignaturesRepository
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des requêtes SQL, du calcul d'empreinte et du mapping :
 * - Calcul d'empreinte SHA-256 déterministe (computeFormalSignatureHash)
 * - Création d'un enregistrement d'acquittement formel
 * - Récupération par ID, par document_id et par (document_id, user_id)
 * - Comptage par document_id
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  SignaturesRepository,
  computeFormalSignatureHash,
} from '../../src/backend/modules/signatures/signatures.repository';
import { CreateFormalSignatureInput } from '../../src/backend/modules/signatures/signatures.types';

describe('SignaturesRepository Unit Tests', () => {
  const sampleRow = {
    id: 'b12ac10b-58cc-4372-a567-0e02b2c3d479',
    document_id: 'd47ac10b-58cc-4372-a567-0e02b2c3d479',
    signed_by_user_id: 'u47ac10b-58cc-4372-a567-0e02b2c3d479',
    role_signataire: 'USAGER',
    date_signature: '2026-09-16T10:30:00.000Z',
    ip_signataire: '192.168.1.50',
    user_agent: 'Mozilla/5.0 TestBrowser',
    methode_signature: 'VALIDATION_FORMELLE',
    signature_hash: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    certificat_reference: null,
    created_at: '2026-09-16T10:30:00.000Z',
    signer_email: 'citoyen@publiloc.fr',
    signer_nom: 'Dupont',
    signer_prenom: 'Jean',
  };

  it('should compute deterministic SHA-256 signature hash', () => {
    const hash1 = computeFormalSignatureHash({
      documentId: 'doc-1',
      userId: 'user-1',
      roleSignataire: 'USAGER',
      dateSignature: '2026-09-16T12:00:00.000Z',
      ipSignataire: '127.0.0.1',
    });

    const hash2 = computeFormalSignatureHash({
      documentId: 'doc-1',
      userId: 'user-1',
      roleSignataire: 'USAGER',
      dateSignature: new Date('2026-09-16T12:00:00.000Z'),
      ipSignataire: '127.0.0.1',
    });

    assert.strictEqual(hash1, hash2);
    assert.strictEqual(typeof hash1, 'string');
    assert.strictEqual(hash1.length, 64);
  });

  it('should insert signature and return mapped entity with computed hash', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new SignaturesRepository(mockQuery as any);
    const input: CreateFormalSignatureInput = {
      document_id: 'd47ac10b-58cc-4372-a567-0e02b2c3d479',
      signed_by_user_id: 'u47ac10b-58cc-4372-a567-0e02b2c3d479',
      role_signataire: 'USAGER',
      ip_signataire: '192.168.1.50',
      user_agent: 'Mozilla/5.0 TestBrowser',
      methode_signature: 'VALIDATION_FORMELLE',
    };

    const entity = await repo.create(input);

    assert(capturedSql.includes('INSERT INTO signatures'));
    assert.strictEqual(capturedParams[0], 'd47ac10b-58cc-4372-a567-0e02b2c3d479');
    assert.strictEqual(capturedParams[1], 'u47ac10b-58cc-4372-a567-0e02b2c3d479');
    assert.strictEqual(capturedParams[2], 'USAGER');
    assert.strictEqual(capturedParams[4], '192.168.1.50');
    assert.strictEqual(capturedParams[6], 'VALIDATION_FORMELLE');
    assert.strictEqual(typeof capturedParams[7], 'string'); // signature_hash
    assert.strictEqual((capturedParams[7] as string).length, 64);

    assert.strictEqual(entity.id, sampleRow.id);
    assert.strictEqual(entity.role_signataire, 'USAGER');
    assert.strictEqual(entity.methode_signature, 'VALIDATION_FORMELLE');
    assert.strictEqual(entity.signer_email, 'citoyen@publiloc.fr');
  });

  it('should find signature by id with joined user info', async () => {
    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      assert(sql.includes('WHERE s.id = $1'));
      assert.strictEqual(params?.[0], 'b12ac10b-58cc-4372-a567-0e02b2c3d479');
      return { rows: [sampleRow] } as any;
    };

    const repo = new SignaturesRepository(mockQuery as any);
    const entity = await repo.findById('b12ac10b-58cc-4372-a567-0e02b2c3d479');

    assert(entity !== null);
    assert.strictEqual(entity.id, sampleRow.id);
    assert.strictEqual(entity.signer_nom, 'Dupont');
  });

  it('should return null when signature is not found by id', async () => {
    const mockQuery = async <T>() => ({ rows: [] }) as any;
    const repo = new SignaturesRepository(mockQuery as any);
    const entity = await repo.findById('unknown-id');
    assert.strictEqual(entity, null);
  });

  it('should find signatures by document id ordered by date_signature', async () => {
    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      assert(sql.includes('WHERE s.document_id = $1'));
      assert.strictEqual(params?.[0], 'd47ac10b-58cc-4372-a567-0e02b2c3d479');
      return { rows: [sampleRow] } as any;
    };

    const repo = new SignaturesRepository(mockQuery as any);
    const list = await repo.findByDocumentId('d47ac10b-58cc-4372-a567-0e02b2c3d479');

    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].document_id, 'd47ac10b-58cc-4372-a567-0e02b2c3d479');
  });

  it('should find signature by document and user id', async () => {
    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      assert(sql.includes('document_id = $1 AND signed_by_user_id = $2'));
      assert.strictEqual(params?.[0], 'doc-123');
      assert.strictEqual(params?.[1], 'user-456');
      return { rows: [sampleRow] } as any;
    };

    const repo = new SignaturesRepository(mockQuery as any);
    const entity = await repo.findByDocumentAndUser('doc-123', 'user-456');

    assert(entity !== null);
    assert.strictEqual(entity.id, sampleRow.id);
  });

  it('should return null when no signature exists for document and user', async () => {
    const mockQuery = async <T>() => ({ rows: [] }) as any;
    const repo = new SignaturesRepository(mockQuery as any);
    const entity = await repo.findByDocumentAndUser('doc-123', 'user-456');
    assert.strictEqual(entity, null);
  });

  it('should count signatures by document id', async () => {
    const mockQuery = async <T>() => ({ rows: [{ total: 2 }] }) as any;
    const repo = new SignaturesRepository(mockQuery as any);
    const count = await repo.countByDocumentId('doc-123');
    assert.strictEqual(count, 2);
  });
});
