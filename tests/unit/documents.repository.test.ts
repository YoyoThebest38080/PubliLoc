/**
 * =============================================================================
 * Tests Unitaires : DocumentsRepository
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des requêtes SQL et du mapping :
 * - Création de documents
 * - Récupération par ID et par référence
 * - Listing avec filtres (type, uploader, statut, recherche)
 * - Mise à jour du statut de vérification
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { DocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import { CreateDocumentInput } from '../../src/backend/modules/documents/documents.types';

describe('DocumentsRepository Unit Tests', () => {
  const sampleRow = {
    id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    reference: 'DOC-2026-TEST',
    type: 'CONVENTION',
    nom_fichier: 'convention.pdf',
    mime_type: 'application/pdf',
    taille_octets: '102400',
    checksum_sha256: 'abc123sha256',
    storage_uri: 'https://storage.publiloc.fr/docs/convention.pdf',
    statut_verification: 'NON_VERIFIE',
    metadata: { note: 'test' },
    uploader_user_id: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
    created_at: '2026-01-15T10:00:00.000Z',
    updated_at: '2026-01-15T10:00:00.000Z',
  };

  it('should insert document and return mapped entity', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const input: CreateDocumentInput = {
      reference: 'DOC-2026-TEST',
      type: 'CONVENTION',
      nom_fichier: 'convention.pdf',
      mime_type: 'application/pdf',
      taille_octets: 102400,
      storage_uri: 'https://storage.publiloc.fr/docs/convention.pdf',
      uploader_user_id: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
    };

    const entity = await repo.create(input);

    assert(capturedSql.includes('INSERT INTO documents'));
    assert.strictEqual(capturedParams[0], 'DOC-2026-TEST');
    assert.strictEqual(capturedParams[1], 'CONVENTION');
    assert.strictEqual(entity.id, sampleRow.id);
    assert.strictEqual(entity.taille_octets, 102400);
    assert.strictEqual(entity.statut_verification, 'NON_VERIFIE');
  });

  it('should find document by id and map row correctly', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const entity = await repo.findById(sampleRow.id);

    assert(capturedSql.includes('SELECT * FROM documents WHERE id = $1'));
    assert.deepStrictEqual(capturedParams, [sampleRow.id]);
    assert.strictEqual(entity?.id, sampleRow.id);
  });

  it('should return null when document is not found by id', async () => {
    const mockQuery = async () => ({ rows: [] }) as any;
    const repo = new DocumentsRepository(mockQuery as any);
    const entity = await repo.findById('non-existent-uuid');

    assert.strictEqual(entity, null);
  });

  it('should find document by reference', async () => {
    let capturedParams: unknown[] = [];

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const entity = await repo.findByReference('DOC-2026-TEST');

    assert.deepStrictEqual(capturedParams, ['DOC-2026-TEST']);
    assert.strictEqual(entity?.reference, 'DOC-2026-TEST');
  });

  it('should apply all filters in findAll query', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const results = await repo.findAll({
      type: 'CONVENTION',
      uploader_user_id: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
      statut_verification: 'NON_VERIFIE',
      search: 'convention',
    });

    assert(capturedSql.includes('type = $1'));
    assert(capturedSql.includes('uploader_user_id = $2'));
    assert(capturedSql.includes('statut_verification = $3'));
    assert(capturedSql.includes('nom_fichier ILIKE $4'));
    assert.strictEqual(capturedParams.length, 4);
    assert.strictEqual(results.length, 1);
  });

  it('should update verification status and return updated entity', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const updatedRow = {
      ...sampleRow,
      statut_verification: 'VALIDE',
    };

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [updatedRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const entity = await repo.updateVerificationStatus(sampleRow.id, 'VALIDE', 'Conforme');

    assert(capturedSql.includes('UPDATE documents'));
    assert.strictEqual(capturedParams[0], sampleRow.id);
    assert.strictEqual(capturedParams[1], 'VALIDE');
    assert.strictEqual(capturedParams[2], 'Conforme');
    assert.strictEqual(entity?.statut_verification, 'VALIDE');
  });

  it('should update verification status to PURGE, clearing storage_uri in SQL', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const purgedRow = {
      ...sampleRow,
      statut_verification: 'PURGE',
      storage_uri: '',
      metadata: { motif_purge: 'Demande RGPD', motif_rejet: 'Demande RGPD' },
    };

    const mockQuery = async <T>(sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [purgedRow] } as any;
    };

    const repo = new DocumentsRepository(mockQuery as any);
    const entity = await repo.updateVerificationStatus(sampleRow.id, 'PURGE', 'Demande RGPD');

    assert(capturedSql.includes('UPDATE documents'));
    assert(capturedSql.includes("CASE WHEN $2 = 'PURGE' THEN '' ELSE storage_uri END"));
    assert(capturedSql.includes('motif_purge'));
    assert.strictEqual(capturedParams[0], sampleRow.id);
    assert.strictEqual(capturedParams[1], 'PURGE');
    assert.strictEqual(capturedParams[2], 'Demande RGPD');
    assert.strictEqual(entity?.statut_verification, 'PURGE');
    assert.strictEqual(entity?.storage_uri, '');
  });
});
