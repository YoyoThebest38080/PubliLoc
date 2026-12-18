/**
 * =============================================================================
 * Tests Unitaires : EtatsDesLieuxService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier et contrôles d'accès :
 * - Création autorisée pour état d'entrée et de sortie
 * - Rejet des doublons pour un même couple (réservation_id, type)
 * - Rejet si la réservation n'est pas dans un statut autorisé (VALIDEE, TERMINEE)
 * - Contrôle d'accès RBAC :
 *    * Création réservée exclusivement aux GESTIONNAIRE et ADMINISTRATEUR
 *    * Rejet de création pour un CITOYEN ou utilisateur non authentifié
 *    * Lecture ouverte au propriétaire (CITOYEN) de la réservation
 *    * Rejet de lecture pour un usager non propriétaire (ForbiddenError)
 *    * Lecture ouverte sans restriction aux gestionnaires et administrateurs
 * - Mise à jour réservée aux gestionnaires et administrateurs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  EtatsDesLieuxService,
  VALID_RESERVATION_STATUSES,
} from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.service';
import { IEtatsDesLieuxRepository } from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.repository';
import {
  CreateEtatDesLieuxInput,
  EtatDesLieuxEntity,
} from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.types';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  BadRequestError,
  ValidationError,
  UnauthorizedError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES, JwtUserPayload } from '../../src/backend/modules/auth/auth.types';

describe('EtatsDesLieuxService Unit Tests', () => {
  const dummyManager: JwtUserPayload = {
    sub: 'manager-uuid-1',
    email: 'gestionnaire@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const dummyAdmin: JwtUserPayload = {
    sub: 'admin-uuid-1',
    email: 'admin@publiloc.fr',
    role: USER_ROLES.ADMINISTRATEUR,
    statut: 'ACTIF',
  };

  const dummyOwnerCitoyen: JwtUserPayload = {
    sub: 'citoyen-owner-uuid',
    email: 'proprietaire@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const dummyOtherCitoyen: JwtUserPayload = {
    sub: 'citoyen-other-uuid',
    email: 'autre.citoyen@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const sampleReservation = {
    id: 'c12ac10b-58cc-4372-a567-0e02b2c3d479',
    reference: 'RES-2026-0001',
    titre_evenement: 'Fête de quartier',
    statut: 'VALIDEE',
    user_id: dummyOwnerCitoyen.sub,
  };

  const createSampleEtat = (overrides?: Partial<EtatDesLieuxEntity>): EtatDesLieuxEntity => ({
    id: 'edl-uuid-1',
    reservation_id: sampleReservation.id,
    type: 'ENTREE',
    date_realisation: new Date('2026-09-20T08:00:00.000Z'),
    realise_par_user_id: dummyManager.sub,
    etat_general: 'BON',
    commentaires: 'Clés remises en main propre',
    degradations: [],
    created_at: new Date('2026-09-20T08:00:00.000Z'),
    updated_at: new Date('2026-09-20T08:00:00.000Z'),
    ...overrides,
  });

  describe('Constante VALID_RESERVATION_STATUSES', () => {
    it('should only contain VALIDEE and TERMINEE', () => {
      assert.deepStrictEqual([...VALID_RESERVATION_STATUSES], ['VALIDEE', 'TERMINEE']);
    });
  });

  describe('createEtatDesLieux', () => {
    it('should create an ENTREE etat des lieux successfully by a manager for a VALIDEE reservation', async () => {
      let createdData: any = null;

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationAndType: async () => null,
        create: async data => {
          createdData = data;
          return createSampleEtat({
            ...data,
            id: 'edl-entree-1',
            date_realisation: data.date_realisation ? new Date(data.date_realisation) : new Date(),
          });
        },
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const input: CreateEtatDesLieuxInput = {
        reservation_id: sampleReservation.id,
        type: 'ENTREE',
        etat_general: 'EXCELLENT',
        commentaires: 'Tout est conforme',
        degradations: [],
      };

      const result = await service.createEtatDesLieux(input, dummyManager);

      assert.strictEqual(result.id, 'edl-entree-1');
      assert.strictEqual(result.type, 'ENTREE');
      assert.strictEqual(createdData.realise_par_user_id, dummyManager.sub);
      assert.strictEqual(createdData.etat_general, 'EXCELLENT');
    });

    it('should create a SORTIE etat des lieux successfully by an administrator for a TERMINEE reservation', async () => {
      let createdData: any = null;

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => ({
          ...sampleReservation,
          statut: 'TERMINEE',
        }),
        findByReservationAndType: async () => null,
        create: async data => {
          createdData = data;
          return createSampleEtat({
            ...data,
            id: 'edl-sortie-1',
            type: 'SORTIE',
            date_realisation: data.date_realisation ? new Date(data.date_realisation) : new Date(),
          });
        },
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const input: CreateEtatDesLieuxInput = {
        reservation_id: sampleReservation.id,
        type: 'SORTIE',
        etat_general: 'SATISFAISANT',
        commentaires: 'Nettoyage sommaire effectué',
        degradations: [
          {
            id: 'deg-1',
            element: 'Chaise pliable',
            description: 'Un pied tordu',
            gravite: 'MOYENNE',
            cout_estime_centimes: 4500,
          },
        ],
      };

      const result = await service.createEtatDesLieux(input, dummyAdmin);

      assert.strictEqual(result.id, 'edl-sortie-1');
      assert.strictEqual(result.type, 'SORTIE');
      assert.strictEqual(createdData.realise_par_user_id, dummyAdmin.sub);
      assert.strictEqual(createdData.degradations.length, 1);
    });

    it('should reject creation if duplicate for same reservation and type (ConflictError)', async () => {
      const existingEtat = createSampleEtat({ type: 'ENTREE' });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationAndType: async () => existingEtat,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const input: CreateEtatDesLieuxInput = {
        reservation_id: sampleReservation.id,
        type: 'ENTREE',
        etat_general: 'BON',
      };

      await assert.rejects(
        async () => service.createEtatDesLieux(input, dummyManager),
        (err: any) => {
          assert(err instanceof ConflictError);
          assert(err.message.includes('existe déjà pour cette réservation'));
          return true;
        },
      );
    });

    it('should reject creation if reservation is not found (NotFoundError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => null,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const input: CreateEtatDesLieuxInput = {
        reservation_id: '00000000-0000-0000-0000-000000000000',
        type: 'ENTREE',
        etat_general: 'BON',
      };

      await assert.rejects(
        async () => service.createEtatDesLieux(input, dummyManager),
        (err: any) => {
          assert(err instanceof NotFoundError);
          assert(err.message.includes('introuvable'));
          return true;
        },
      );
    });

    it('should reject creation if reservation status is unauthorized (BadRequestError)', async () => {
      const unauthorizedStatuses = [
        'BROUILLON',
        'EN_ATTENTE_INSTRUCTION',
        'OPTION_TEMPORAIRE',
        'REFUSEE',
        'ANNULEE_USAGER',
        'ANNULEE_ADMIN',
        'CONFIRME',
        'CONFIRMEE',
      ];

      for (const statut of unauthorizedStatuses) {
        const mockRepo: Partial<IEtatsDesLieuxRepository> = {
          getReservationSummary: async () => ({
            ...sampleReservation,
            statut,
          }),
        };

        const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
        const input: CreateEtatDesLieuxInput = {
          reservation_id: sampleReservation.id,
          type: 'ENTREE',
          etat_general: 'BON',
        };

        await assert.rejects(
          async () => service.createEtatDesLieux(input, dummyManager),
          (err: any) => {
            assert(err instanceof BadRequestError);
            assert(
              err.message.includes(
                'ne peut être créé que pour une réservation validée ou terminée',
              ),
            );
            return true;
          },
        );
      }
    });

    it('should reject creation if user is a CITOYEN (ForbiddenError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      const input: CreateEtatDesLieuxInput = {
        reservation_id: sampleReservation.id,
        type: 'ENTREE',
        etat_general: 'BON',
      };

      await assert.rejects(
        async () => service.createEtatDesLieux(input, dummyOwnerCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('Seuls les gestionnaires et administrateurs'));
          return true;
        },
      );
    });

    it('should reject creation if user is unauthenticated (UnauthorizedError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      const input: CreateEtatDesLieuxInput = {
        reservation_id: sampleReservation.id,
        type: 'ENTREE',
        etat_general: 'BON',
      };

      await assert.rejects(
        async () => service.createEtatDesLieux(input, {} as any),
        (err: any) => {
          assert(err instanceof UnauthorizedError);
          return true;
        },
      );
    });

    it('should reject creation with invalid input payload (ValidationError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      const invalidInput: any = {
        reservation_id: 'not-a-valid-uuid',
        type: 'INCONNU',
        etat_general: 'PARFAIT',
      };

      await assert.rejects(
        async () => service.createEtatDesLieux(invalidInput, dummyManager),
        (err: any) => {
          assert(err instanceof ValidationError);
          return true;
        },
      );
    });
  });

  describe('getEtatDesLieuxById', () => {
    it('should allow read access to the reservation owner (CITOYEN)', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => sampleEtat,
        getReservationSummary: async () => sampleReservation,
        getAgentSummary: async () => ({
          id: dummyManager.sub,
          nom: 'Gestionnaire',
          prenom: 'Admin',
          email: 'gestionnaire@publiloc.fr',
        }),
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.getEtatDesLieuxById(sampleEtat.id, dummyOwnerCitoyen);

      assert.strictEqual(result.id, sampleEtat.id);
      assert.strictEqual(result.reservation?.id, sampleReservation.id);
      assert.strictEqual(result.agent?.id, dummyManager.sub);
    });

    it('should forbid read access to another CITOYEN (ForbiddenError)', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => sampleEtat,
        getReservationSummary: async () => sampleReservation,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.getEtatDesLieuxById(sampleEtat.id, dummyOtherCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('vos propres réservations'));
          return true;
        },
      );
    });

    it('should allow read access to a manager even if not the reservation owner', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => sampleEtat,
        getReservationSummary: async () => sampleReservation,
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.getEtatDesLieuxById(sampleEtat.id, dummyManager);

      assert.strictEqual(result.id, sampleEtat.id);
    });

    it('should strictly exclude cout_estime_centimes from raw response when fetched by reservation owner (CITOYEN)', async () => {
      const etatWithCosts = createSampleEtat({
        id: 'edl-uuid-costs-detail',
        degradations: [
          {
            id: 'deg-1',
            element: 'Serrure',
            description: 'Barillet forcé',
            gravite: 'CRITIQUE',
            cout_estime_centimes: 18000,
          },
        ],
      });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => etatWithCosts,
        getReservationSummary: async () => sampleReservation,
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.getEtatDesLieuxById(etatWithCosts.id, dummyOwnerCitoyen);

      assert.strictEqual(result.degradations.length, 1);
      assert.strictEqual('cout_estime_centimes' in result.degradations[0], false);
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(result.degradations[0], 'cout_estime_centimes'),
        false,
      );
      assert.strictEqual(result.degradations[0].cout_estime_centimes, undefined);
      assert.strictEqual(JSON.stringify(result).includes('cout_estime_centimes'), false);
      assert.strictEqual(JSON.stringify(result).includes('18000'), false);
    });

    it('should preserve cout_estime_centimes when fetched by a manager', async () => {
      const etatWithCosts = createSampleEtat({
        id: 'edl-uuid-costs-detail-mgr',
        degradations: [
          {
            id: 'deg-1',
            element: 'Serrure',
            description: 'Barillet forcé',
            gravite: 'CRITIQUE',
            cout_estime_centimes: 18000,
          },
        ],
      });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => etatWithCosts,
        getReservationSummary: async () => sampleReservation,
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.getEtatDesLieuxById(etatWithCosts.id, dummyManager);

      assert.strictEqual(result.degradations[0].cout_estime_centimes, 18000);
      assert.strictEqual(JSON.stringify(result).includes('cout_estime_centimes'), true);
    });

    it('should return NotFoundError when etat des lieux does not exist', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => null,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.getEtatDesLieuxById('unknown-id', dummyManager),
        (err: any) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });
  });

  describe('getEtatsDesLieuxByReservation', () => {
    it('should allow reservation owner to fetch etats des lieux list', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationId: async () => [sampleEtat],
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.getEtatsDesLieuxByReservation(
        sampleReservation.id,
        dummyOwnerCitoyen,
      );

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].id, sampleEtat.id);
    });

    it('should strictly exclude cout_estime_centimes from raw response at all levels when returned to citizen owner', async () => {
      const etatWithCosts = createSampleEtat({
        id: 'edl-uuid-costs-reservation',
        degradations: [
          {
            id: 'deg-1',
            element: 'Fenêtre',
            description: 'Vitre fissurée',
            gravite: 'ELEVEE',
            cout_estime_centimes: 35000,
          },
          {
            id: 'deg-2',
            element: 'Chaise',
            description: 'Pied tordu',
            gravite: 'FAIBLE',
            cout_estime_centimes: 5000,
          },
        ],
      });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationId: async () => [etatWithCosts],
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.getEtatsDesLieuxByReservation(
        sampleReservation.id,
        dummyOwnerCitoyen,
      );

      assert.strictEqual(results.length, 1);
      const edl = results[0];
      assert.strictEqual(edl.degradations.length, 2);

      // Vérification propriété par propriété sur chaque élément de dégradation
      for (const degradation of edl.degradations) {
        assert.strictEqual(
          Object.prototype.hasOwnProperty.call(degradation, 'cout_estime_centimes'),
          false,
          'cout_estime_centimes ne doit pas exister comme propriété',
        );
        assert.strictEqual('cout_estime_centimes' in degradation, false);
        assert.strictEqual(degradation.cout_estime_centimes, undefined);
        assert.ok(degradation.id);
        assert.ok(degradation.element);
        assert.ok(degradation.description);
        assert.ok(degradation.gravite);
      }

      // Vérification exhaustive dans le JSON brut sérialisé (aucun résidu à aucun niveau)
      const rawSerialized = JSON.stringify(results);
      assert.strictEqual(
        rawSerialized.includes('cout_estime_centimes'),
        false,
        'La réponse brute renvoyée au citoyen ne doit contenir cout_estime_centimes à aucun niveau',
      );
      assert.strictEqual(rawSerialized.includes('35000'), false);
      assert.strictEqual(rawSerialized.includes('5000'), false);
    });

    it('should preserve cout_estime_centimes when fetched by a manager or administrator', async () => {
      const etatWithCosts = createSampleEtat({
        id: 'edl-uuid-costs-reservation-mgr',
        degradations: [
          {
            id: 'deg-1',
            element: 'Fenêtre',
            description: 'Vitre fissurée',
            gravite: 'ELEVEE',
            cout_estime_centimes: 35000,
          },
        ],
      });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationId: async () => [etatWithCosts],
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.getEtatsDesLieuxByReservation(
        sampleReservation.id,
        dummyManager,
      );

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].degradations[0].cout_estime_centimes, 35000);
      assert.strictEqual(JSON.stringify(results).includes('cout_estime_centimes'), true);
      assert.strictEqual(JSON.stringify(results).includes('35000'), true);
    });

    it('should reject access to another citizen (ForbiddenError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.getEtatsDesLieuxByReservation(sampleReservation.id, dummyOtherCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should allow manager to fetch etats des lieux for any reservation', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findByReservationId: async () => [sampleEtat],
        getAgentSummary: async () => null,
        findPhotosForEtatDesLieux: async () => [],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.getEtatsDesLieuxByReservation(
        sampleReservation.id,
        dummyManager,
      );

      assert.strictEqual(results.length, 1);
    });
  });

  describe('listEtatsDesLieux', () => {
    it('should allow manager to list without reservation filter', async () => {
      const sampleEtat = createSampleEtat();
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findAll: async () => [sampleEtat],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.listEtatsDesLieux({}, dummyManager);

      assert.strictEqual(results.length, 1);
    });

    it('should forbid CITOYEN without reservation filter (ForbiddenError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.listEtatsDesLieux({}, dummyOwnerCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should strictly exclude cout_estime_centimes from raw response when listed by citizen owner', async () => {
      const etatWithCosts = createSampleEtat({
        id: 'edl-uuid-costs-list',
        degradations: [
          {
            id: 'deg-1',
            element: 'Table',
            description: 'Plateau rayé',
            gravite: 'MOYENNE',
            cout_estime_centimes: 8000,
          },
        ],
      });

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
        findAll: async () => [etatWithCosts],
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const results = await service.listEtatsDesLieux(
        { reservation_id: sampleReservation.id },
        dummyOwnerCitoyen,
      );

      assert.strictEqual(results.length, 1);
      assert.strictEqual('cout_estime_centimes' in results[0].degradations[0], false);
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(results[0].degradations[0], 'cout_estime_centimes'),
        false,
      );
      assert.strictEqual(results[0].degradations[0].cout_estime_centimes, undefined);
      assert.strictEqual(JSON.stringify(results).includes('cout_estime_centimes'), false);
      assert.strictEqual(JSON.stringify(results).includes('8000'), false);
    });

    it('should forbid CITOYEN querying a third party reservation', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        getReservationSummary: async () => sampleReservation,
      };
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () =>
          service.listEtatsDesLieux({ reservation_id: sampleReservation.id }, dummyOtherCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });
  });

  describe('updateEtatDesLieux', () => {
    it('should allow manager to update an existing etat des lieux', async () => {
      const sampleEtat = createSampleEtat();
      const updatedEtat = { ...sampleEtat, etat_general: 'DEGRADE' as const };

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => sampleEtat,
        update: async () => updatedEtat,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.updateEtatDesLieux(
        sampleEtat.id,
        { etat_general: 'DEGRADE' },
        dummyManager,
      );

      assert.strictEqual(result.etat_general, 'DEGRADE');
    });

    it('should forbid CITOYEN to update an etat des lieux (ForbiddenError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.updateEtatDesLieux('edl-1', { etat_general: 'BON' }, dummyOwnerCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should throw NotFoundError if etat des lieux to update does not exist', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => null,
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.updateEtatDesLieux('unknown-id', { etat_general: 'BON' }, dummyManager),
        (err: any) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });
  });

  describe('attachPhoto and attachPhotos (Phase 11)', () => {
    const dummyPhoto = {
      id: 'doc-photo-1',
      reference: 'DOC-2026-0001',
      nom_fichier: 'porte_cassee.jpg',
      storage_uri: '/uploads/documents/porte_cassee.jpg',
      mime_type: 'image/jpeg',
      taille_octets: 102400,
      created_at: new Date('2026-09-20T10:00:00.000Z'),
    };

    it('should attach a photo successfully when requested by a manager', async () => {
      let attachedEdlId = '';
      let attachedDocId = '';

      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => createSampleEtat(),
        attachPhoto: async (edlId, docId) => {
          attachedEdlId = edlId;
          attachedDocId = docId;
          return { ...dummyPhoto, id: docId };
        },
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const photo = await service.attachPhoto('edl-uuid-1', 'doc-photo-1', dummyManager);

      assert.strictEqual(attachedEdlId, 'edl-uuid-1');
      assert.strictEqual(attachedDocId, 'doc-photo-1');
      assert.strictEqual(photo.id, 'doc-photo-1');
      assert.strictEqual(photo.nom_fichier, 'porte_cassee.jpg');
    });

    it('should forbid CITOYEN from attaching a photo (ForbiddenError)', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => createSampleEtat(),
      };
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.attachPhoto('edl-uuid-1', 'doc-photo-1', dummyOwnerCitoyen),
        (err: any) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should throw UnauthorizedError when user is unauthenticated', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {};
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.attachPhoto('edl-uuid-1', 'doc-photo-1', null as any),
        (err: any) => {
          assert(err instanceof UnauthorizedError);
          return true;
        },
      );
    });

    it('should throw NotFoundError when etat des lieux does not exist', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => null,
      };
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.attachPhoto('non-existent-edl', 'doc-photo-1', dummyManager),
        (err: any) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });

    it('should throw NotFoundError when document does not exist', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => createSampleEtat(),
        attachPhoto: async () => null,
      };
      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);

      await assert.rejects(
        async () => service.attachPhoto('edl-uuid-1', 'non-existent-doc', dummyManager),
        (err: any) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });

    it('should handle partial failures cleanly in attachPhotos without losing successful attachments', async () => {
      const mockRepo: Partial<IEtatsDesLieuxRepository> = {
        findById: async () => createSampleEtat(),
        attachPhoto: async (_edlId, docId) => {
          if (docId === 'doc-valid-1' || docId === 'doc-valid-2') {
            return { ...dummyPhoto, id: docId };
          }
          if (docId === 'doc-missing') {
            return null;
          }
          throw new Error('Database disk error');
        },
      };

      const service = new EtatsDesLieuxService(mockRepo as IEtatsDesLieuxRepository);
      const result = await service.attachPhotos(
        'edl-uuid-1',
        ['doc-valid-1', 'doc-missing', 'doc-valid-2', 'doc-error'],
        dummyManager,
      );

      // Verify that the operation succeeded without throwing
      assert.strictEqual(result.attached.length, 2);
      assert.strictEqual(result.attached[0].id, 'doc-valid-1');
      assert.strictEqual(result.attached[1].id, 'doc-valid-2');

      // Verify failed items
      assert.strictEqual(result.failed.length, 2);
      assert.strictEqual(result.failed[0].documentId, 'doc-missing');
      assert(result.failed[0].error.includes('introuvable'));
      assert.strictEqual(result.failed[1].documentId, 'doc-error');
      assert(result.failed[1].error.includes('Database disk error'));
    });
  });
});
