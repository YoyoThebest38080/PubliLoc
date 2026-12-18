/**
 * =============================================================================
 * Tests Unitaires : ReservationsService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Rejet immédiat si profil usager incomplet
 * - Résolution tarifaire et calcul exact des totaux TTC, HT et cautions
 * - Statut initial EN_ATTENTE_INSTRUCTION
 * - Cloisonnement strict des accès (isolation citoyen vs gestionnaire)
 * =============================================================================
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import { closePool } from '../../src/backend/database/pool';
import { ReservationsService } from '../../src/backend/modules/reservations/reservations.service';
import {
  IReservationsRepository,
  CreateReservationData,
  ReservationWithDetails,
  RESERVATION_STATUSES,
} from '../../src/backend/modules/reservations/reservations.types';
import { TariffsService } from '../../src/backend/modules/tariffs/tariffs.service';
import { ITariffsRepository } from '../../src/backend/modules/tariffs/tariffs.repository';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from '../../src/backend/errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { IDocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import {
  CreateDocumentInput,
  DocumentEntity,
} from '../../src/backend/modules/documents/documents.types';

describe('ReservationsService Unit Tests', () => {
  after(async () => {
    await closePool();
  });

  const citizenUser: JwtUserPayload = {
    sub: 'user-uuid-1',
    email: 'citoyen1@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const otherCitizenUser: JwtUserPayload = {
    sub: 'user-uuid-2',
    email: 'citoyen2@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const managerUser: JwtUserPayload = {
    sub: 'manager-uuid-1',
    email: 'gest@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const sampleReservation: ReservationWithDetails = {
    id: 'res-uuid-1',
    reference: 'RES-2026-TEST01',
    user_id: citizenUser.sub,
    titre_evenement: 'Anniversaire 30 ans',
    nature_evenement: 'ANNIVERSAIRE',
    nombre_personnes_attendu: 50,
    statut: RESERVATION_STATUSES.EN_ATTENTE_INSTRUCTION,
    date_expiration_option: null,
    motif_refus: null,
    motif_annulation: null,
    montant_total_ht_centimes: 12000,
    montant_total_ttc_centimes: 14400,
    caution_totale_centimes: 60000,
    statut_paiement: 'EN_ATTENTE',
    statut_caution: 'NON_DEPOSEE',
    attestation_assurance_doc_id: null,
    date_demande: new Date('2026-06-01T10:00:00Z'),
    date_decision: null,
    decision_par_user_id: null,
    created_at: new Date('2026-06-01T10:00:00Z'),
    updated_at: new Date('2026-06-01T10:00:00Z'),
    rooms: [
      {
        id: 'room-slot-uuid-1',
        reservation_id: 'res-uuid-1',
        room_id: 'room-uuid-1',
        date_debut: new Date('2026-07-10T08:00:00Z'),
        date_fin: new Date('2026-07-10T20:00:00Z'),
        tariff_id: 'tariff-room-1',
        prix_ttc_centimes: 12000,
        caution_centimes: 50000,
        statut_creneau: 'EN_ATTENTE',
        created_at: new Date('2026-06-01T10:00:00Z'),
        room_nom: 'Salle des Fêtes',
        room_code: 'SDF_01',
      },
    ],
    equipments: [],
    demandeur: {
      email: citizenUser.email,
      nom: 'Dupont',
      prenom: 'Jean',
      telephone: '0612345678',
      profile_type: 'PARTICULIER_RESIDENT',
    },
  };

  // Mock du Repository
  function createMockRepo(overrides?: Partial<IReservationsRepository>): IReservationsRepository {
    return {
      createReservation: async (data: CreateReservationData) => {
        return {
          ...sampleReservation,
          reference: data.reference ?? 'RES-2026-000001',
          titre_evenement: data.titreEvenement,
          nature_evenement: data.natureEvenement,
          montant_total_ht_centimes: data.montantTotalHtCentimes,
          montant_total_ttc_centimes: data.montantTotalTtcCentimes,
          caution_totale_centimes: data.cautionTotaleCentimes,
        };
      },
      findById: async (id: string) => {
        if (id === sampleReservation.id) return sampleReservation;
        return null;
      },
      findByUserId: async (userId: string) => {
        if (userId === citizenUser.sub) return { items: [sampleReservation], total: 1 };
        return { items: [], total: 0 };
      },
      findAll: async () => {
        return { items: [sampleReservation], total: 1 };
      },
      validerReservation: async (id: string, gestionnaireId: string) => {
        return {
          ...sampleReservation,
          id,
          statut: RESERVATION_STATUSES.VALIDEE,
          decision_par_user_id: gestionnaireId,
          date_decision: new Date(),
          rooms: sampleReservation.rooms.map(r => ({ ...r, statut_creneau: 'CONFIRME' })),
        };
      },
      cloturerReservation: async (id: string, gestionnaireId: string) => {
        return {
          ...sampleReservation,
          id,
          statut: RESERVATION_STATUSES.TERMINEE,
          rooms: sampleReservation.rooms.map(r => ({ ...r, statut_creneau: 'CONFIRME' })),
        };
      },
      refuserReservation: async (id: string, gestionnaireId: string, motifRefus: string) => {
        return {
          ...sampleReservation,
          id,
          statut: RESERVATION_STATUSES.REFUSEE,
          motif_refus: motifRefus,
          decision_par_user_id: gestionnaireId,
          date_decision: new Date(),
          rooms: sampleReservation.rooms.map(r => ({ ...r, statut_creneau: 'ANNULE' })),
        };
      },
      annulerReservation: async (id: string, userId: string, motifAnnulation?: string | null) => {
        if (id !== sampleReservation.id) {
          throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
        }
        if (sampleReservation.user_id !== userId) {
          throw new ForbiddenError(
            "Vous n'êtes pas autorisé à annuler cette réservation car vous n'en êtes pas le propriétaire.",
          );
        }
        if (
          sampleReservation.statut !== RESERVATION_STATUSES.EN_ATTENTE_INSTRUCTION &&
          sampleReservation.statut !== RESERVATION_STATUSES.VALIDEE
        ) {
          throw new BadRequestError(
            `Impossible d'annuler cette réservation : son statut actuel est "${sampleReservation.statut}".`,
          );
        }
        return {
          ...sampleReservation,
          id,
          statut: RESERVATION_STATUSES.ANNULEE_USAGER,
          motif_annulation: motifAnnulation || null,
          date_decision: new Date(),
          rooms: sampleReservation.rooms.map(r => ({ ...r, statut_creneau: 'ANNULE' })),
        };
      },
      getPaidReservationsByPeriod: async () => [],
      ...overrides,
    };
  }

  // Mock du DocumentsRepository
  function createMockDocumentsRepo(
    overrides?: Partial<IDocumentsRepository>,
  ): IDocumentsRepository {
    const docs: DocumentEntity[] = [];
    return {
      create: async (data: CreateDocumentInput) => {
        const doc: DocumentEntity = {
          id: `doc-uuid-${docs.length + 1}`,
          reference: data.reference ?? null,
          type: data.type,
          nom_fichier: data.nom_fichier,
          mime_type: data.mime_type,
          taille_octets: data.taille_octets,
          checksum_sha256: data.checksum_sha256 ?? null,
          storage_uri: data.storage_uri,
          statut_verification: 'NON_VERIFIE',
          metadata: data.metadata ?? {},
          uploader_user_id: data.uploader_user_id ?? null,
          created_at: new Date(),
          updated_at: new Date(),
        };
        docs.push(doc);
        return doc;
      },
      findById: async (id: string) => docs.find(d => d.id === id) ?? null,
      findByReference: async (ref: string) => docs.find(d => d.reference === ref) ?? null,
      findAll: async () => [...docs],
      updateVerificationStatus: async (id: string, statut: 'VALIDE' | 'REJETE') => {
        const doc = docs.find(d => d.id === id);
        if (doc) doc.statut_verification = statut;
        return doc ?? null;
      },
      ...overrides,
    };
  }

  // Mock du TariffsService
  function createMockTariffsService(overrides?: Partial<TariffsService>): TariffsService {
    const mockRepo: ITariffsRepository = {} as any;
    const service = new TariffsService(mockRepo);

    service.resolveRoomTariff = async () => ({
      id: 'tariff-room-1',
      room_id: 'room-uuid-1',
      user_profile_type: 'PARTICULIER_RESIDENT',
      season_id: null,
      unite_tarification: 'JOURNEE',
      prix_ht_centimes: 10000,
      taux_tva: 20,
      prix_ttc_centimes: 12000,
      caution_centimes: 50000,
      date_effet: '2026-01-01',
      date_expiration: null,
      actif: true,
      created_at: new Date(),
      season_code: null,
      season_libelle: null,
    });

    service.resolveEquipmentTariff = async () => ({
      id: 'tariff-eq-1',
      equipment_id: 'eq-uuid-1',
      user_profile_type: 'PARTICULIER_RESIDENT',
      season_id: null,
      unite_tarification: 'UNITE_JOUR',
      prix_ht_centimes: 2000,
      taux_tva: 20,
      prix_ttc_centimes: 2400,
      caution_unitaire_centimes: 10000,
      date_effet: '2026-01-01',
      date_expiration: null,
      actif: true,
      created_at: new Date(),
      season_code: null,
      season_libelle: null,
    });

    if (overrides) {
      Object.assign(service, overrides);
    }

    return service;
  }

  describe('Isolation des accès (Consultation par ID)', () => {
    it('permet au propriétaire citoyen de consulter sa propre réservation', async () => {
      const service = new ReservationsService(createMockRepo(), createMockTariffsService());
      const res = await service.getReservationById('res-uuid-1', citizenUser);
      assert.strictEqual(res.id, 'res-uuid-1');
      assert.strictEqual(res.user_id, citizenUser.sub);
    });

    it('rejette un autre citoyen tentant de consulter la réservation (403 Forbidden)', async () => {
      const service = new ReservationsService(createMockRepo(), createMockTariffsService());
      await assert.rejects(
        async () => {
          await service.getReservationById('res-uuid-1', otherCitizenUser);
        },
        (err: any) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('permet à un gestionnaire de consulter n’importe quelle réservation (200 OK)', async () => {
      const service = new ReservationsService(createMockRepo(), createMockTariffsService());
      const res = await service.getReservationById('res-uuid-1', managerUser);
      assert.strictEqual(res.id, 'res-uuid-1');
    });

    it('lève une erreur 404 si la réservation n’existe pas', async () => {
      const service = new ReservationsService(createMockRepo(), createMockTariffsService());
      await assert.rejects(
        async () => {
          await service.getReservationById('inconnu-uuid', citizenUser);
        },
        (err: any) => {
          assert.ok(err instanceof NotFoundError);
          assert.strictEqual(err.statusCode, 404);
          return true;
        },
      );
    });
  });

  describe('Création et calcul financier', () => {
    it('calcule correctement les montants TTC, HT et caution à partir des tarifs résolus', async () => {
      let capturedData: CreateReservationData | null = null;
      const mockRepo = createMockRepo({
        createReservation: async (data: CreateReservationData) => {
          capturedData = data;
          return {
            ...sampleReservation,
            montant_total_ht_centimes: data.montantTotalHtCentimes,
            montant_total_ttc_centimes: data.montantTotalTtcCentimes,
            caution_totale_centimes: data.cautionTotaleCentimes,
          };
        },
      });

      const tariffsServiceMock = createMockTariffsService();
      const service = new ReservationsService(mockRepo, tariffsServiceMock);

      // Simule un profil complet
      service.checkUserProfileCompleteness = async () => ({
        user_id: citizenUser.sub,
        profile_type: 'PARTICULIER_RESIDENT',
        nom: 'Dupont',
        prenom: 'Jean',
        telephone: '0612345678',
        adresse_ligne1: '10 rue Principale',
        adresse_ligne2: null,
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        organisation_nom: null,
        numero_siret: null,
        justificatif_domicile_valide: true,
        justificatif_domicile_doc_id: null,
        justificatif_domicile_date: null,
        created_at: new Date(),
        updated_at: new Date(),
      });

      const res = await service.createReservation(citizenUser.sub, {
        titreEvenement: 'Fête de famille',
        natureEvenement: 'ANNIVERSAIRE',
        nombrePersonnesAttendu: 30,
        creneaux: [
          {
            roomId: 'room-uuid-1',
            dateDebut: '2026-08-15T09:00:00Z',
            dateFin: '2026-08-15T19:00:00Z',
            uniteTarification: 'JOURNEE',
          },
        ],
      });

      assert.ok(capturedData);
      assert.strictEqual(res.montant_total_ttc_centimes, 12000);
      assert.strictEqual(res.montant_total_ht_centimes, 10000);
      assert.strictEqual(res.caution_totale_centimes, 50000);
      assert.ok(res.reference.startsWith('RES-2026-'));
    });

    it('lève un 400 si aucun tarif n’est applicable pour la salle à la date demandée', async () => {
      const tariffsServiceMock = createMockTariffsService({
        resolveRoomTariff: async () => null,
      });

      const service = new ReservationsService(createMockRepo(), tariffsServiceMock);
      service.checkUserProfileCompleteness = async () => ({
        user_id: citizenUser.sub,
        profile_type: 'PARTICULIER_RESIDENT',
        nom: 'Dupont',
        prenom: 'Jean',
        telephone: '0612345678',
        adresse_ligne1: '10 rue Principale',
        adresse_ligne2: null,
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        organisation_nom: null,
        numero_siret: null,
        justificatif_domicile_valide: true,
        justificatif_domicile_doc_id: null,
        justificatif_domicile_date: null,
        created_at: new Date(),
        updated_at: new Date(),
      });

      await assert.rejects(
        async () => {
          await service.createReservation(citizenUser.sub, {
            titreEvenement: 'Soirée',
            natureEvenement: 'FESTIVITE',
            creneaux: [
              {
                roomId: 'room-uuid-1',
                dateDebut: '2026-08-15T09:00:00Z',
                dateFin: '2026-08-15T19:00:00Z',
              },
            ],
          });
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.ok(err.message.includes('Aucun tarif applicable'));
          return true;
        },
      );
    });

    it('traduit les conflits de créneau en ConflictError (409)', async () => {
      const mockRepo = createMockRepo({
        createReservation: async () => {
          throw new ConflictError('Le créneau demandé pour la salle est déjà réservé.');
        },
      });

      const service = new ReservationsService(mockRepo, createMockTariffsService());
      service.checkUserProfileCompleteness = async () => ({
        user_id: citizenUser.sub,
        profile_type: 'PARTICULIER_RESIDENT',
        nom: 'Dupont',
        prenom: 'Jean',
        telephone: '0612345678',
        adresse_ligne1: '10 rue Principale',
        adresse_ligne2: null,
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        organisation_nom: null,
        numero_siret: null,
        justificatif_domicile_valide: true,
        justificatif_domicile_doc_id: null,
        justificatif_domicile_date: null,
        created_at: new Date(),
        updated_at: new Date(),
      });

      await assert.rejects(
        async () => {
          await service.createReservation(citizenUser.sub, {
            titreEvenement: 'Soirée',
            natureEvenement: 'FESTIVITE',
            creneaux: [
              {
                roomId: 'room-uuid-1',
                dateDebut: '2026-08-15T09:00:00Z',
                dateFin: '2026-08-15T19:00:00Z',
              },
            ],
          });
        },
        (err: any) => {
          assert.ok(err instanceof ConflictError);
          assert.strictEqual(err.statusCode, 409);
          return true;
        },
      );
    });
  });

  describe('validerReservation', () => {
    it('valide une réservation en attente d’instruction par un gestionnaire et crée le document de convention', async () => {
      const mockRepo = createMockRepo();
      const mockTariffs = createMockTariffsService();
      const mockDocs = createMockDocumentsRepo();
      const service = new ReservationsService(mockRepo, mockTariffs, mockDocs);

      const result = await service.validerReservation('res-uuid-1', managerUser);

      assert.strictEqual(result.statut, RESERVATION_STATUSES.VALIDEE);
      assert.strictEqual(result.decision_par_user_id, managerUser.sub);
      assert.strictEqual(result.rooms[0].statut_creneau, 'CONFIRME');

      const docs = await mockDocs.findAll();
      assert.strictEqual(docs.length, 1);
      assert.strictEqual(docs[0].type, 'CONVENTION');
      assert.strictEqual(docs[0].reference, `CONV-${sampleReservation.reference}`);
      assert.strictEqual(docs[0].uploader_user_id, sampleReservation.user_id);
      assert.strictEqual(docs[0].metadata.reservation_id, sampleReservation.id);
      assert.strictEqual(docs[0].metadata.reservation_reference, sampleReservation.reference);
      assert.ok(docs[0].checksum_sha256 && docs[0].checksum_sha256.length === 64);
      assert.ok(docs[0].storage_uri && docs[0].storage_uri.startsWith('local://'));
      assert.ok(docs[0].taille_octets > 1000);
    });

    it('n’engendre aucun doublon de document si la réservation est déjà validée', async () => {
      let docCreateCalls = 0;
      const mockRepo = createMockRepo({
        validerReservation: async () => {
          throw new BadRequestError(
            'Impossible d\'instruire cette réservation : son statut actuel est "VALIDEE". Seules les réservations au statut EN_ATTENTE_INSTRUCTION peuvent être validées.',
          );
        },
      });
      const mockTariffs = createMockTariffsService();
      const mockDocs = createMockDocumentsRepo({
        create: async () => {
          docCreateCalls++;
          return {} as any;
        },
      });
      const service = new ReservationsService(mockRepo, mockTariffs, mockDocs);

      await assert.rejects(
        async () => {
          await service.validerReservation('res-uuid-1', managerUser);
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.ok(err.message.includes('VALIDEE'));
          return true;
        },
      );

      assert.strictEqual(docCreateCalls, 0);
    });

    it('ne recrée pas de document si une convention avec la même référence existe déjà', async () => {
      let docCreateCalls = 0;
      const mockRepo = createMockRepo();
      const mockTariffs = createMockTariffsService();
      const existingDoc: DocumentEntity = {
        id: 'existing-doc-uuid',
        reference: `CONV-${sampleReservation.reference}`,
        type: 'CONVENTION',
        nom_fichier: `convention_${sampleReservation.reference.toLowerCase()}.pdf`,
        mime_type: 'application/pdf',
        taille_octets: 1024,
        checksum_sha256: null,
        storage_uri: `local://documents/conventions/${sampleReservation.reference}.pdf`,
        statut_verification: 'NON_VERIFIE',
        metadata: { reservation_id: sampleReservation.id },
        uploader_user_id: sampleReservation.user_id,
        created_at: new Date(),
        updated_at: new Date(),
      };
      const mockDocs = createMockDocumentsRepo({
        findByReference: async (ref: string) => {
          if (ref === `CONV-${sampleReservation.reference}`) return existingDoc;
          return null;
        },
        create: async () => {
          docCreateCalls++;
          return existingDoc;
        },
      });
      const service = new ReservationsService(mockRepo, mockTariffs, mockDocs);

      const result = await service.validerReservation('res-uuid-1', managerUser);
      assert.strictEqual(result.statut, RESERVATION_STATUSES.VALIDEE);
      assert.strictEqual(docCreateCalls, 0);
    });

    it('expédie un courriel de confirmation au demandeur lors de la validation', async () => {
      const mockRepo = createMockRepo();
      const mockTariffs = createMockTariffsService();
      const mockDocs = createMockDocumentsRepo();

      let sentMessage: any = null;
      const mockSender = {
        providerName: 'mock-mail',
        send: async (msg: any) => {
          sentMessage = msg;
          return {
            success: true,
            messageId: 'mock-msg-123',
            timestamp: new Date().toISOString(),
            provider: 'mock-mail',
          };
        },
      };

      const service = new ReservationsService(
        mockRepo,
        mockTariffs,
        mockDocs,
        undefined,
        async () => mockSender as any,
      );

      const result = await service.validerReservation('res-uuid-1', managerUser);

      assert.strictEqual(result.statut, RESERVATION_STATUSES.VALIDEE);
      assert.ok(sentMessage !== null);
      assert.strictEqual(sentMessage.to, citizenUser.email);
      assert.ok(sentMessage.subject.includes(sampleReservation.reference));
      assert.ok(sentMessage.text.includes(sampleReservation.reference));
      assert.ok(sentMessage.text.includes(sampleReservation.titre_evenement));
      assert.ok(sentMessage.html && sentMessage.html.includes(sampleReservation.reference));
    });

    it('conserve la validation avec succès si l’envoi du courriel de notification échoue (comportement non-bloquant)', async () => {
      const mockRepo = createMockRepo();
      const mockTariffs = createMockTariffsService();
      const mockDocs = createMockDocumentsRepo();

      const failingSender = {
        providerName: 'broken-mail',
        send: async () => {
          throw new Error('Panne réseau SMTP ou passerelle indisponible');
        },
      };

      const service = new ReservationsService(
        mockRepo,
        mockTariffs,
        mockDocs,
        undefined,
        async () => failingSender as any,
      );

      // Ne doit PAS lever d'erreur : l'échec d'envoi est non-bloquant
      const result = await service.validerReservation('res-uuid-1', managerUser);

      assert.strictEqual(result.statut, RESERVATION_STATUSES.VALIDEE);
      assert.strictEqual(result.decision_par_user_id, managerUser.sub);
    });
  });

  describe('refuserReservation', () => {
    it('refuse une réservation en attente d’instruction avec un motif obligatoire', async () => {
      const mockRepo = createMockRepo();
      const mockTariffs = createMockTariffsService();
      const service = new ReservationsService(mockRepo, mockTariffs);

      const motif = 'Dossier incomplet et créneau indisponible';
      const result = await service.refuserReservation('res-uuid-1', managerUser, motif);

      assert.strictEqual(result.statut, RESERVATION_STATUSES.REFUSEE);
      assert.strictEqual(result.motif_refus, motif);
      assert.strictEqual(result.decision_par_user_id, managerUser.sub);
      assert.strictEqual(result.rooms[0].statut_creneau, 'ANNULE');
    });
  });

  describe('annulerReservation', () => {
    it('annule avec succès une réservation EN_ATTENTE_INSTRUCTION par son propriétaire', async () => {
      const mockRepo = createMockRepo();
      const service = new ReservationsService(mockRepo, createMockTariffsService());

      const result = await service.annulerReservation(
        'res-uuid-1',
        citizenUser,
        'Contretemps de planning',
      );

      assert.strictEqual(result.statut, RESERVATION_STATUSES.ANNULEE_USAGER);
      assert.strictEqual(result.motif_annulation, 'Contretemps de planning');
      assert.strictEqual(result.rooms[0].statut_creneau, 'ANNULE');
    });

    it('annule avec succès une réservation VALIDEE par son propriétaire sans motif', async () => {
      const mockRepo = createMockRepo({
        findById: async () => ({
          ...sampleReservation,
          statut: RESERVATION_STATUSES.VALIDEE,
        }),
      });
      const service = new ReservationsService(mockRepo, createMockTariffsService());

      const result = await service.annulerReservation('res-uuid-1', citizenUser);

      assert.strictEqual(result.statut, RESERVATION_STATUSES.ANNULEE_USAGER);
      assert.strictEqual(result.motif_annulation, null);
      assert.strictEqual(result.rooms[0].statut_creneau, 'ANNULE');
    });

    it('rejette avec ForbiddenError (403) si l’appelant n’est pas le propriétaire', async () => {
      const mockRepo = createMockRepo();
      const service = new ReservationsService(mockRepo, createMockTariffsService());

      await assert.rejects(
        async () => {
          await service.annulerReservation('res-uuid-1', otherCitizenUser);
        },
        (err: any) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('rejette avec BadRequestError (400) si le statut n’est pas éligible', async () => {
      const mockRepo = createMockRepo({
        annulerReservation: async () => {
          throw new BadRequestError('Statut non éligible');
        },
      });
      const service = new ReservationsService(mockRepo, createMockTariffsService());

      await assert.rejects(
        async () => {
          await service.annulerReservation('res-uuid-1', citizenUser);
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.strictEqual(err.statusCode, 400);
          return true;
        },
      );
    });
  });

  describe('Évolution : Réservations récurrentes & Séries', () => {
    function setupServiceWithValidProfile(mockRepo: IReservationsRepository) {
      const tariffsServiceMock = createMockTariffsService();
      const service = new ReservationsService(mockRepo, tariffsServiceMock);
      service.checkUserProfileCompleteness = async () => ({
        user_id: citizenUser.sub,
        profile_type: 'PARTICULIER_RESIDENT',
        nom: 'Dupont',
        prenom: 'Jean',
        telephone: '0612345678',
        adresse_ligne1: '10 rue Principale',
        adresse_ligne2: null,
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        organisation_nom: null,
        numero_siret: null,
        justificatif_domicile_valide: true,
        justificatif_domicile_doc_id: null,
        justificatif_domicile_date: null,
        created_at: new Date(),
        updated_at: new Date(),
      });
      return service;
    }

    it('génère avec succès une série sans conflit (hebdomadaire, 4 occurrences)', async () => {
      const createdReservations: CreateReservationData[] = [];
      const mockRepo = createMockRepo({
        createReservation: async (data: CreateReservationData) => {
          createdReservations.push(data);
          return {
            ...sampleReservation,
            id: `res-series-${data.occurrenceIndex}`,
            reference: `RES-2026-SER${data.occurrenceIndex}`,
            serie_id: data.serieId ?? null,
            rooms: data.rooms.map((r, i) => ({
              ...sampleReservation.rooms[0],
              id: `room-slot-${i}`,
              date_debut: r.dateDebut,
              date_fin: r.dateFin,
            })),
          };
        },
        createReservationSeries: async data => {
          return {
            id: 'series-uuid-1',
            reference: 'SER-2026-000001',
            user_id: data.userId,
            titre: data.titre,
            nature_evenement: data.natureEvenement,
            nombre_personnes_attendu: data.nombrePersonnesAttendu ?? null,
            frequence: data.frequence,
            intervalle: data.intervalle,
            date_debut_serie: data.dateDebutSerie,
            date_fin_serie: data.dateFinSerie ?? null,
            occurrences_demandees: data.occurrencesDemandees ?? null,
            occurrences_creees: 0,
            statut_serie: 'EN_ATTENTE_INSTRUCTION',
            decision_par_user_id: null,
            date_decision: null,
            motif_refus: null,
            motif_annulation: null,
            created_at: new Date(),
            updated_at: new Date(),
          };
        },
      });

      const service = setupServiceWithValidProfile(mockRepo);

      const result: any = await service.createReservation(citizenUser.sub, {
        titreEvenement: 'Cours régulier de gymnastique',
        natureEvenement: 'REUNION',
        nombrePersonnesAttendu: 25,
        creneaux: [
          {
            roomId: 'room-uuid-1',
            dateDebut: '2026-10-01T18:00:00Z',
            dateFin: '2026-10-01T20:00:00Z',
            uniteTarification: 'JOURNEE',
          },
        ],
        recurrence: {
          frequence: 'HEBDOMADAIRE',
          intervalle: 1,
          nombreOccurrences: 4,
          modeConflit: 'IGNORER_CONFLITS',
        },
      });

      assert.strictEqual(result.isSeries, true);
      assert.strictEqual(result.serie.id, 'series-uuid-1');
      assert.strictEqual(result.totalDemandees, 4);
      assert.strictEqual(result.occurrencesCreees.length, 4);
      assert.strictEqual(result.occurrencesEnConflit.length, 0);
      assert.strictEqual(createdReservations.length, 4);

      // Vérifie l'espacement de 7 jours entre occurrences
      assert.strictEqual(createdReservations[0].occurrenceIndex, 1);
      assert.strictEqual(
        createdReservations[0].rooms[0].dateDebut.toISOString(),
        '2026-10-01T18:00:00.000Z',
      );
      assert.strictEqual(createdReservations[1].occurrenceIndex, 2);
      assert.strictEqual(
        createdReservations[1].rooms[0].dateDebut.toISOString(),
        '2026-10-08T18:00:00.000Z',
      );
      assert.strictEqual(createdReservations[2].occurrenceIndex, 3);
      assert.strictEqual(
        createdReservations[2].rooms[0].dateDebut.toISOString(),
        '2026-10-15T18:00:00.000Z',
      );
      assert.strictEqual(createdReservations[3].occurrenceIndex, 4);
      assert.strictEqual(
        createdReservations[3].rooms[0].dateDebut.toISOString(),
        '2026-10-22T18:00:00.000Z',
      );
    });

    it('gère les conflits partiels en mode IGNORER_CONFLITS (crée les occurrences disponibles et signale les conflits)', async () => {
      const createdReservations: CreateReservationData[] = [];
      const mockRepo = createMockRepo({
        createReservation: async (data: CreateReservationData) => {
          // L'occurrence 2 tombe sur un créneau en conflit
          if (data.occurrenceIndex === 2) {
            throw new ConflictError('La salle est déjà réservée sur ce créneau');
          }
          createdReservations.push(data);
          return {
            ...sampleReservation,
            id: `res-series-${data.occurrenceIndex}`,
            reference: `RES-2026-SER${data.occurrenceIndex}`,
            serie_id: data.serieId ?? null,
            rooms: data.rooms.map((r, i) => ({
              ...sampleReservation.rooms[0],
              id: `room-slot-${i}`,
              date_debut: r.dateDebut,
              date_fin: r.dateFin,
            })),
          };
        },
        createReservationSeries: async data => ({
          id: 'series-uuid-2',
          reference: 'SER-2026-000002',
          user_id: data.userId,
          titre: data.titre,
          nature_evenement: data.natureEvenement,
          nombre_personnes_attendu: data.nombrePersonnesAttendu ?? null,
          frequence: data.frequence,
          intervalle: data.intervalle,
          date_debut_serie: data.dateDebutSerie,
          date_fin_serie: data.dateFinSerie ?? null,
          occurrences_demandees: data.occurrencesDemandees ?? null,
          occurrences_creees: 0,
          statut_serie: 'EN_ATTENTE_INSTRUCTION',
          decision_par_user_id: null,
          date_decision: null,
          motif_refus: null,
          motif_annulation: null,
          created_at: new Date(),
          updated_at: new Date(),
        }),
      });

      const service = setupServiceWithValidProfile(mockRepo);

      const result: any = await service.createReservation(citizenUser.sub, {
        titreEvenement: 'Atelier associatif',
        natureEvenement: 'REUNION',
        creneaux: [
          {
            roomId: 'room-uuid-1',
            dateDebut: '2026-11-05T14:00:00Z',
            dateFin: '2026-11-05T16:00:00Z',
            uniteTarification: 'JOURNEE',
          },
        ],
        recurrence: {
          frequence: 'HEBDOMADAIRE',
          intervalle: 1,
          nombreOccurrences: 3,
          modeConflit: 'IGNORER_CONFLITS',
        },
      });

      assert.strictEqual(result.isSeries, true);
      assert.strictEqual(result.totalDemandees, 3);
      assert.strictEqual(result.occurrencesCreees.length, 2); // Occurrences 1 et 3
      assert.strictEqual(result.occurrencesEnConflit.length, 1); // Occurrence 2
      assert.strictEqual(result.occurrencesEnConflit[0].occurrenceIndex, 2);
      assert.ok(result.occurrencesEnConflit[0].motif.includes('déjà réservée'));
    });

    it('interrompt la série et lève un ConflictError en mode TOUT_OU_RIEN si une occurrence est en conflit', async () => {
      const mockRepo = createMockRepo({
        createReservation: async (data: CreateReservationData) => {
          if (data.occurrenceIndex === 2) {
            throw new ConflictError('Créneau déjà occupé');
          }
          return {
            ...sampleReservation,
            id: `res-${data.occurrenceIndex}`,
          };
        },
        createReservationSeries: async data => ({
          id: 'series-uuid-3',
          reference: 'SER-2026-000003',
          user_id: data.userId,
          titre: data.titre,
          nature_evenement: data.natureEvenement,
          nombre_personnes_attendu: null,
          frequence: data.frequence,
          intervalle: 1,
          date_debut_serie: data.dateDebutSerie,
          date_fin_serie: null,
          occurrences_demandees: 3,
          occurrences_creees: 0,
          statut_serie: 'EN_ATTENTE_INSTRUCTION',
          decision_par_user_id: null,
          date_decision: null,
          motif_refus: null,
          motif_annulation: null,
          created_at: new Date(),
          updated_at: new Date(),
        }),
      });

      const service = setupServiceWithValidProfile(mockRepo);

      await assert.rejects(
        async () => {
          await service.createReservation(citizenUser.sub, {
            titreEvenement: 'Séance tout ou rien',
            natureEvenement: 'AUTRE',
            creneaux: [
              {
                roomId: 'room-uuid-1',
                dateDebut: '2026-11-05T14:00:00Z',
                dateFin: '2026-11-05T16:00:00Z',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              nombreOccurrences: 3,
              modeConflit: 'TOUT_OU_RIEN',
            },
          });
        },
        (err: any) => {
          assert.ok(err instanceof ConflictError);
          assert.strictEqual(err.statusCode, 409);
          assert.ok(err.message.includes('tout-ou-rien'));
          return true;
        },
      );
    });

    it('gère l’annulation d’une occurrence isolée versus l’annulation de la série complète', async () => {
      let singleCancelledId: string | null = null;
      let seriesCancelledId: string | null = null;

      const mockRepo = createMockRepo({
        annulerReservation: async (id, userId, motif) => {
          singleCancelledId = id;
          return {
            ...sampleReservation,
            id,
            statut: RESERVATION_STATUSES.ANNULEE_USAGER,
            motif_annulation: motif ?? 'Annulation isolée',
          };
        },
        findSeriesById: async id => ({
          id,
          reference: 'SER-2026-000001',
          user_id: citizenUser.sub,
          titre: 'Série Test',
          nature_evenement: 'REUNION',
          nombre_personnes_attendu: null,
          frequence: 'HEBDOMADAIRE',
          intervalle: 1,
          date_debut_serie: new Date('2026-10-01T10:00:00Z'),
          date_fin_serie: new Date('2026-10-22T10:00:00Z'),
          occurrences_demandees: 4,
          occurrences_creees: 4,
          statut_serie: 'EN_ATTENTE_INSTRUCTION',
          decision_par_user_id: null,
          date_decision: null,
          motif_refus: null,
          motif_annulation: null,
          created_at: new Date(),
          updated_at: new Date(),
          occurrences: [],
        }),
        annulerSerie: async (seriesId, userId, motif) => {
          seriesCancelledId = seriesId;
          return {
            serieId: seriesId,
            statutSerie: 'ANNULEE',
            occurrencesAnnuleesCount: 3,
            occurrencesConserveesCount: 1, // 1 occurrence déjà passée conservée
            details: {
              annulees: ['res-occ-2', 'res-occ-3', 'res-occ-4'],
              conservees: ['res-occ-1'],
            },
          };
        },
      });

      const service = setupServiceWithValidProfile(mockRepo);

      // 1. Annulation d'une occurrence isolée
      const singleRes = await service.annulerReservation(
        'res-uuid-1',
        citizenUser,
        'Annulation de la séance 2',
      );
      assert.strictEqual(singleCancelledId, 'res-uuid-1');
      assert.strictEqual(singleRes.statut, RESERVATION_STATUSES.ANNULEE_USAGER);

      // 2. Annulation de la série complète
      const seriesRes = await service.annulerSerie(
        'series-uuid-1',
        citizenUser,
        'Arrêt définitif de l’activité',
      );
      assert.strictEqual(seriesCancelledId, 'series-uuid-1');
      assert.strictEqual(seriesRes.statutSerie, 'ANNULEE');
      assert.strictEqual(seriesRes.occurrencesAnnuleesCount, 3);
      assert.strictEqual(seriesRes.occurrencesConserveesCount, 1);
      assert.strictEqual(seriesRes.details.conservees.length, 1);
    });

    it('garantit la non-régression absolue sur la création d’une réservation ponctuelle', async () => {
      let createdData: CreateReservationData | null = null;
      const mockRepo = createMockRepo({
        createReservation: async (data: CreateReservationData) => {
          createdData = data;
          return {
            ...sampleReservation,
            reference: 'RES-2026-PONCTUELLE',
            serie_id: null,
          };
        },
      });

      const service = setupServiceWithValidProfile(mockRepo);

      // Création sans champ recurrence
      const res = await service.createReservation(citizenUser.sub, {
        titreEvenement: 'Conférence ponctuelle',
        natureEvenement: 'REUNION',
        creneaux: [
          {
            roomId: 'room-uuid-1',
            dateDebut: '2026-10-15T09:00:00Z',
            dateFin: '2026-10-15T18:00:00Z',
          },
        ],
      });

      assert.strictEqual(res.reference, 'RES-2026-PONCTUELLE');
      assert.strictEqual(createdData!.serieId, null);
      assert.strictEqual(createdData!.occurrenceIndex, null);
      assert.strictEqual((res as any).isSeries, undefined);
    });

    it('valide une série entière et ses occurrences futures par un gestionnaire habilité', async () => {
      let validatedSeriesId: string | null = null;
      let validatedBy: string | null = null;

      const mockRepo = createMockRepo({
        findSeriesById: async id => ({
          id,
          reference: 'SER-2026-000001',
          user_id: citizenUser.sub,
          titre: 'Série Hebdomadaire',
          nature_evenement: 'REUNION',
          nombre_personnes_attendu: null,
          frequence: 'HEBDOMADAIRE',
          intervalle: 1,
          date_debut_serie: new Date('2026-10-01T10:00:00Z'),
          date_fin_serie: new Date('2026-10-22T10:00:00Z'),
          occurrences_demandees: 4,
          occurrences_creees: 4,
          statut_serie: 'EN_ATTENTE_INSTRUCTION',
          decision_par_user_id: null,
          date_decision: null,
          motif_refus: null,
          motif_annulation: null,
          created_at: new Date(),
          updated_at: new Date(),
          occurrences: [],
        }),
        validerSerie: async (seriesId, gestionnaireId) => {
          validatedSeriesId = seriesId;
          validatedBy = gestionnaireId;
          return {
            serieId: seriesId,
            statutSerie: 'VALIDEE',
            occurrencesValideesCount: 4,
            occurrencesEnConflitCount: 0,
            occurrencesValidees: [
              { id: 'occ-1', reference: 'RES-2026-000001' },
              { id: 'occ-2', reference: 'RES-2026-000002' },
              { id: 'occ-3', reference: 'RES-2026-000003' },
              { id: 'occ-4', reference: 'RES-2026-000004' },
            ],
            occurrencesEnConflit: [],
          };
        },
      });

      const service = setupServiceWithValidProfile(mockRepo);

      // Rejet si rôle citoyen
      await assert.rejects(
        async () => service.validerSerie('series-uuid-1', citizenUser),
        (err: any) => err instanceof ForbiddenError && err.statusCode === 403,
      );

      // Succès avec profil gestionnaire
      const result = await service.validerSerie('series-uuid-1', managerUser);
      assert.strictEqual(validatedSeriesId, 'series-uuid-1');
      assert.strictEqual(validatedBy, managerUser.sub);
      assert.strictEqual(result.statutSerie, 'VALIDEE');
      assert.strictEqual(result.occurrencesValideesCount, 4);
      assert.strictEqual(result.occurrencesEnConflitCount, 0);
    });

    it('refuse une série entière avec motif obligatoire par un gestionnaire habilité', async () => {
      let refusedSeriesId: string | null = null;
      let recordedMotif: string | null = null;

      const mockRepo = createMockRepo({
        findSeriesById: async id => ({
          id,
          reference: 'SER-2026-000001',
          user_id: citizenUser.sub,
          titre: 'Série Refusée',
          nature_evenement: 'REUNION',
          nombre_personnes_attendu: null,
          frequence: 'HEBDOMADAIRE',
          intervalle: 1,
          date_debut_serie: new Date('2026-10-01T10:00:00Z'),
          date_fin_serie: new Date('2026-10-22T10:00:00Z'),
          occurrences_demandees: 3,
          occurrences_creees: 3,
          statut_serie: 'EN_ATTENTE_INSTRUCTION',
          decision_par_user_id: null,
          date_decision: null,
          motif_refus: null,
          motif_annulation: null,
          created_at: new Date(),
          updated_at: new Date(),
          occurrences: [],
        }),
        refuserSerie: async (seriesId, gestionnaireId, motif) => {
          refusedSeriesId = seriesId;
          recordedMotif = motif;
          return {
            serieId: seriesId,
            statutSerie: 'REFUSEE',
            occurrencesRefuseesCount: 3,
            motifRefus: motif,
          };
        },
      });

      const service = setupServiceWithValidProfile(mockRepo);

      // Rejet si rôle citoyen
      await assert.rejects(
        async () => service.refuserSerie('series-uuid-1', citizenUser, 'Motif valide'),
        (err: any) => err instanceof ForbiddenError && err.statusCode === 403,
      );

      // Rejet si motif vide
      await assert.rejects(
        async () => service.refuserSerie('series-uuid-1', managerUser, '   '),
        (err: any) => err instanceof BadRequestError && err.statusCode === 400,
      );

      // Succès avec gestionnaire et motif motivé
      const result = await service.refuserSerie(
        'series-uuid-1',
        managerUser,
        'Indisponibilité technique de la salle sur ce créneau',
      );
      assert.strictEqual(refusedSeriesId, 'series-uuid-1');
      assert.strictEqual(recordedMotif, 'Indisponibilité technique de la salle sur ce créneau');
      assert.strictEqual(result.statutSerie, 'REFUSEE');
      assert.strictEqual(result.occurrencesRefuseesCount, 3);
    });
  });
});
