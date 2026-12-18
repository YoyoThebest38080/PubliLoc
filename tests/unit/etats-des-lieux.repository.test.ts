/**
 * =============================================================================
 * Tests Unitaires : EtatsDesLieuxRepository
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des requêtes SQL et du mapping :
 * - Création d'état des lieux (entrée et sortie, avec dégradations JSONB)
 * - Recherche par ID, par couple (reservation_id, type) et par reservation_id
 * - Listing avec filtres optionnels
 * - Mise à jour partielle (état général, commentaires, dégradations)
 * - Récupération des résumés (réservation, agent)
 * - Récupération des photos justificatives associées
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { EtatsDesLieuxRepository } from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.repository';
import { CreateEtatDesLieuxInput } from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.types';

describe('EtatsDesLieuxRepository Unit Tests', () => {
  const sampleRow = {
    id: 'edl-uuid-1',
    reservation_id: 'res-uuid-1',
    type: 'ENTREE',
    date_realisation: '2026-09-20T08:00:00.000Z',
    realise_par_user_id: 'agent-uuid-1',
    etat_general: 'BON',
    commentaires: 'Rien à signaler de particulier lors de la remise des clés.',
    degradations: [
      {
        id: 'deg-1',
        element: 'Plinthe',
        description: 'Légère rayure',
        gravite: 'FAIBLE',
        cout_estime_centimes: 2500,
      },
    ],
    created_at: '2026-09-20T08:00:00.000Z',
    updated_at: '2026-09-20T08:00:00.000Z',
  };

  it('should insert an etat des lieux and return mapped entity', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const input: CreateEtatDesLieuxInput & { realise_par_user_id: string } = {
      reservation_id: 'res-uuid-1',
      type: 'ENTREE',
      etat_general: 'BON',
      commentaires: 'Rien à signaler',
      degradations: [
        {
          id: 'deg-1',
          element: 'Plinthe',
          description: 'Légère rayure',
          gravite: 'FAIBLE',
          cout_estime_centimes: 2500,
        },
      ],
      realise_par_user_id: 'agent-uuid-1',
    };

    const entity = await repo.create(input);

    assert(capturedSql.includes('INSERT INTO etats_des_lieux'));
    assert.strictEqual(capturedParams[0], 'res-uuid-1');
    assert.strictEqual(capturedParams[1], 'ENTREE');
    assert.strictEqual(capturedParams[3], 'agent-uuid-1');
    assert.strictEqual(capturedParams[4], 'BON');
    assert.strictEqual(entity.id, 'edl-uuid-1');
    assert.strictEqual(entity.type, 'ENTREE');
    assert.strictEqual(entity.etat_general, 'BON');
    assert.strictEqual(entity.degradations.length, 1);
    assert.strictEqual(entity.degradations[0].element, 'Plinthe');
  });

  it('should find etat des lieux by id', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entity = await repo.findById('edl-uuid-1');

    assert(capturedSql.includes('SELECT * FROM etats_des_lieux WHERE id = $1'));
    assert.deepStrictEqual(capturedParams, ['edl-uuid-1']);
    assert.strictEqual(entity?.id, 'edl-uuid-1');
  });

  it('should return null when etat des lieux is not found by id', async () => {
    const mockQuery = async () => ({ rows: [] }) as any;
    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entity = await repo.findById('unknown-id');

    assert.strictEqual(entity, null);
  });

  it('should find etat des lieux by reservation_id and type', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entity = await repo.findByReservationAndType('res-uuid-1', 'ENTREE');

    assert(capturedSql.includes('reservation_id = $1 AND type = $2'));
    assert.deepStrictEqual(capturedParams, ['res-uuid-1', 'ENTREE']);
    assert.strictEqual(entity?.id, 'edl-uuid-1');
  });

  it('should find all etats des lieux by reservation_id ordered chronologically', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entities = await repo.findByReservationId('res-uuid-1');

    assert(capturedSql.includes('WHERE reservation_id = $1 ORDER BY date_realisation ASC'));
    assert.deepStrictEqual(capturedParams, ['res-uuid-1']);
    assert.strictEqual(entities.length, 1);
  });

  it('should apply filters in findAll query', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [sampleRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entities = await repo.findAll({
      reservation_id: 'res-uuid-1',
      type: 'ENTREE',
    });

    assert(capturedSql.includes('reservation_id = $1'));
    assert(capturedSql.includes('type = $2'));
    assert.strictEqual(capturedParams.length, 2);
    assert.strictEqual(entities.length, 1);
  });

  it('should update etat des lieux and return updated entity', async () => {
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    const updatedRow = {
      ...sampleRow,
      etat_general: 'DEGRADE',
      commentaires: 'Dégradations constatées au départ',
    };

    const mockQuery = async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [updatedRow] } as any;
    };

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entity = await repo.update('edl-uuid-1', {
      etat_general: 'DEGRADE',
      commentaires: 'Dégradations constatées au départ',
    });

    assert(capturedSql.includes('UPDATE etats_des_lieux'));
    assert(capturedSql.includes('etat_general = $2'));
    assert(capturedSql.includes('commentaires = $3'));
    assert.strictEqual(entity?.etat_general, 'DEGRADE');
  });

  it('should return null when updating a non-existent etat des lieux', async () => {
    const mockQuery = async () => ({ rows: [] }) as any;
    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const entity = await repo.update('unknown-id', { etat_general: 'MAUVAIS' });

    assert.strictEqual(entity, null);
  });

  it('should get reservation summary', async () => {
    const mockQuery = async () =>
      ({
        rows: [
          {
            id: 'res-1',
            reference: 'RES-2026-001',
            titre_evenement: 'Mariage Martin',
            statut: 'VALIDEE',
            user_id: 'citoyen-1',
          },
        ],
      }) as any;

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const summary = await repo.getReservationSummary('res-1');

    assert.strictEqual(summary?.reference, 'RES-2026-001');
    assert.strictEqual(summary?.statut, 'VALIDEE');
    assert.strictEqual(summary?.user_id, 'citoyen-1');
  });

  it('should get agent summary', async () => {
    const mockQuery = async () =>
      ({
        rows: [
          {
            id: 'agent-1',
            nom: 'Dubois',
            prenom: 'Claire',
            email: 'claire.dubois@publiloc.fr',
          },
        ],
      }) as any;

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const agent = await repo.getAgentSummary('agent-1');

    assert.strictEqual(agent?.nom, 'Dubois');
    assert.strictEqual(agent?.prenom, 'Claire');
  });

  it('should find photos for etat des lieux', async () => {
    const mockQuery = async () =>
      ({
        rows: [
          {
            id: 'doc-photo-1',
            reference: 'PHOTO-001',
            nom_fichier: 'porte_rayee.jpg',
            storage_uri: 'gs://publiloc/photos/porte.jpg',
            mime_type: 'image/jpeg',
            taille_octets: '450200',
            created_at: '2026-09-20T08:15:00.000Z',
          },
        ],
      }) as any;

    const repo = new EtatsDesLieuxRepository(mockQuery as any);
    const photos = await repo.findPhotosForEtatDesLieux('edl-uuid-1');

    assert.strictEqual(photos.length, 1);
    assert.strictEqual(photos[0].nom_fichier, 'porte_rayee.jpg');
    assert.strictEqual(photos[0].taille_octets, 450200);
  });
});
