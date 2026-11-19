/**
 * =============================================================================
 * Tests Unitaires : InvoicesService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Création réussie conditionnée au statut VALIDEE de la réservation
 * - Rejet explicite si la réservation n'est pas VALIDEE (ex: EN_ATTENTE_INSTRUCTION, REFUSEE)
 * - Rejet si les montants financiers sont incohérents (HT + TVA != TTC)
 * - Rejet si date_echeance <= date_emission
 * - Isolation stricte des accès : un citoyen ne consulte que ses factures
 * - Accès complet pour le gestionnaire / administrateur
 * - Annulation d'une facture (et rejet si déjà annulée)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { InvoicesService } from '../../src/backend/modules/invoices/invoices.service';
import {
  IInvoicesRepository,
  InvoiceWithDetails,
  CreateInvoiceDto,
  INVOICE_STATUSES,
  INVOICE_TYPES,
} from '../../src/backend/modules/invoices/invoices.types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../src/backend/errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('InvoicesService Unit Tests', () => {
  const citizenUser: JwtUserPayload = {
    sub: 'user-uuid-citoyen-1',
    email: 'citoyen1@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const otherCitizenUser: JwtUserPayload = {
    sub: 'user-uuid-citoyen-2',
    email: 'citoyen2@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const managerUser: JwtUserPayload = {
    sub: 'user-uuid-gestionnaire-1',
    email: 'gestionnaire@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const sampleInvoice: InvoiceWithDetails = {
    id: 'fac-uuid-1',
    reservation_id: 'res-uuid-1',
    type_facture: INVOICE_TYPES.SOLDE,
    reference: 'FAC-2026-000001',
    document_id: null,
    montant_ht_centimes: 10000,
    montant_tva_centimes: 2000,
    montant_ttc_centimes: 12000,
    statut: INVOICE_STATUSES.EMISE,
    date_emission: '2026-09-15',
    date_echeance: '2026-10-15',
    date_paiement: null,
    created_at: new Date('2026-09-15T10:00:00Z'),
    updated_at: new Date('2026-09-15T10:00:00Z'),
    reservation_reference: 'RES-2026-000001',
    reservation_titre_evenement: 'Assemblée Générale',
    reservation_user_id: citizenUser.sub,
    reservation_statut: 'VALIDEE',
    user_email: citizenUser.email,
    user_prenom: 'Jean',
    user_nom: 'Dupont',
    user_organisation_nom: null,
  };

  const createMockRepo = (overrides?: Partial<IInvoicesRepository>): IInvoicesRepository => ({
    createInvoice: async (data: CreateInvoiceDto) => ({
      ...sampleInvoice,
      reservation_id: data.reservationId,
      type_facture: data.typeFacture,
      montant_ht_centimes: data.montantHtCentimes,
      montant_tva_centimes: data.montantTvaCentimes,
      montant_ttc_centimes: data.montantTtcCentimes,
      date_emission: data.dateEmission || '2026-09-15',
      date_echeance: data.dateEcheance,
    }),
    getInvoiceById: async (id: string) => {
      if (id === sampleInvoice.id) return { ...sampleInvoice };
      return null;
    },
    getInvoicesByReservationId: async (reservationId: string) => [sampleInvoice],
    getInvoicesByUserId: async (userId: string) => {
      if (userId === citizenUser.sub) return [{ ...sampleInvoice }];
      return [];
    },
    getAllInvoices: async () => [{ ...sampleInvoice }],
    updateInvoiceStatus: async (id: string, statut) => ({
      ...sampleInvoice,
      id,
      statut,
      updated_at: new Date(),
    }),
    ...overrides,
  });

  describe('1. Création de facture (createInvoice)', () => {
    it('doit créer avec succès une facture pour une réservation au statut VALIDEE', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => ({
        id: 'res-uuid-1',
        reference: 'RES-2026-000001',
        statut: 'VALIDEE',
        user_id: citizenUser.sub,
      });

      const service = new InvoicesService(mockRepo, mockFindReservation);

      const invoice = await service.createInvoice(
        {
          reservationId: 'res-uuid-1',
          typeFacture: INVOICE_TYPES.SOLDE,
          montantHtCentimes: 10000,
          montantTvaCentimes: 2000,
          montantTtcCentimes: 12000,
          dateEmission: '2026-09-15',
          dateEcheance: '2026-10-15',
        },
        managerUser
      );

      assert.strictEqual(invoice.reference, 'FAC-2026-000001');
      assert.strictEqual(invoice.statut, INVOICE_STATUSES.EMISE);
      assert.strictEqual(invoice.montant_ttc_centimes, 12000);
    });

    it('doit rejeter la création si la réservation est introuvable (NotFoundError)', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => null;

      const service = new InvoicesService(mockRepo, mockFindReservation);

      await assert.rejects(
        async () => {
          await service.createInvoice(
            {
              reservationId: 'res-inconnue',
              typeFacture: INVOICE_TYPES.SOLDE,
              montantHtCentimes: 10000,
              montantTvaCentimes: 2000,
              montantTtcCentimes: 12000,
              dateEmission: '2026-09-15',
              dateEcheance: '2026-10-15',
            },
            managerUser
          );
        },
        (err: any) => {
          assert(err instanceof NotFoundError);
          assert(err.message.includes("n'existe pas"));
          return true;
        }
      );
    });

    it('doit rejeter la création si la réservation n\'est pas au statut VALIDEE', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => ({
        id: 'res-uuid-1',
        reference: 'RES-2026-000001',
        statut: 'EN_ATTENTE_INSTRUCTION',
        user_id: citizenUser.sub,
      });

      const service = new InvoicesService(mockRepo, mockFindReservation);

      await assert.rejects(
        async () => {
          await service.createInvoice(
            {
              reservationId: 'res-uuid-1',
              typeFacture: INVOICE_TYPES.ACOMPTE,
              montantHtCentimes: 5000,
              montantTvaCentimes: 1000,
              montantTtcCentimes: 6000,
              dateEmission: '2026-09-15',
              dateEcheance: '2026-10-15',
            },
            managerUser
          );
        },
        (err: any) => {
          assert(err instanceof BadRequestError);
          assert(err.message.includes('EN_ATTENTE_INSTRUCTION'));
          assert(err.message.includes('VALIDEE'));
          return true;
        }
      );
    });

    it('doit rejeter la création si HT + TVA != TTC (incohérence financière)', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => ({
        id: 'res-uuid-1',
        reference: 'RES-2026-000001',
        statut: 'VALIDEE',
        user_id: citizenUser.sub,
      });

      const service = new InvoicesService(mockRepo, mockFindReservation);

      await assert.rejects(
        async () => {
          await service.createInvoice(
            {
              reservationId: 'res-uuid-1',
              typeFacture: INVOICE_TYPES.SOLDE,
              montantHtCentimes: 10000,
              montantTvaCentimes: 2000,
              montantTtcCentimes: 15000, // Incohérent : 10000 + 2000 = 12000 != 15000
              dateEmission: '2026-09-15',
              dateEcheance: '2026-10-15',
            },
            managerUser
          );
        },
        (err: any) => {
          assert(err instanceof BadRequestError);
          assert(err.message.includes('Incohérence des montants'));
          return true;
        }
      );
    });

    it('doit accepter une différence de 1 centime due aux arrondis de TVA', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => ({
        id: 'res-uuid-1',
        reference: 'RES-2026-000001',
        statut: 'VALIDEE',
        user_id: citizenUser.sub,
      });

      const service = new InvoicesService(mockRepo, mockFindReservation);

      const invoice = await service.createInvoice(
        {
          reservationId: 'res-uuid-1',
          typeFacture: INVOICE_TYPES.SOLDE,
          montantHtCentimes: 10000,
          montantTvaCentimes: 2000,
          montantTtcCentimes: 12001, // 1 centime de différence toléré
          dateEmission: '2026-09-15',
          dateEcheance: '2026-10-15',
        },
        managerUser
      );

      assert.strictEqual(invoice.montant_ttc_centimes, 12001);
    });

    it('doit rejeter si la date d\'échéance est antérieure ou égale à la date d\'émission', async () => {
      const mockRepo = createMockRepo();
      const mockFindReservation = async () => ({
        id: 'res-uuid-1',
        reference: 'RES-2026-000001',
        statut: 'VALIDEE',
        user_id: citizenUser.sub,
      });

      const service = new InvoicesService(mockRepo, mockFindReservation);

      await assert.rejects(
        async () => {
          await service.createInvoice(
            {
              reservationId: 'res-uuid-1',
              typeFacture: INVOICE_TYPES.SOLDE,
              montantHtCentimes: 10000,
              montantTvaCentimes: 2000,
              montantTtcCentimes: 12000,
              dateEmission: '2026-09-15',
              dateEcheance: '2026-09-10', // Antérieure !
            },
            managerUser
          );
        },
        (err: any) => {
          assert(err instanceof BadRequestError);
          assert(err.message.includes('postérieure'));
          return true;
        }
      );
    });
  });

  describe('2. Consultation des factures (getInvoices & getInvoiceById)', () => {
    it('un CITOYEN ne consulte que ses propres factures', async () => {
      let queriedUserId = '';
      const mockRepo = createMockRepo({
        getInvoicesByUserId: async (userId: string) => {
          queriedUserId = userId;
          return [sampleInvoice];
        },
        getAllInvoices: async () => {
          throw new Error('Ne doit pas être appelé pour un citoyen');
        },
      });

      const service = new InvoicesService(mockRepo);
      const list = await service.getInvoices(citizenUser);

      assert.strictEqual(queriedUserId, citizenUser.sub);
      assert.strictEqual(list.length, 1);
    });

    it('un GESTIONNAIRE a un accès complet à l\'ensemble des factures', async () => {
      let getAllCalled = false;
      const mockRepo = createMockRepo({
        getAllInvoices: async () => {
          getAllCalled = true;
          return [sampleInvoice];
        },
      });

      const service = new InvoicesService(mockRepo);
      const list = await service.getInvoices(managerUser);

      assert.strictEqual(getAllCalled, true);
      assert.strictEqual(list.length, 1);
    });

    it('un CITOYEN peut consulter sa facture par son identifiant', async () => {
      const mockRepo = createMockRepo();
      const service = new InvoicesService(mockRepo);

      const invoice = await service.getInvoiceById(sampleInvoice.id, citizenUser);
      assert.strictEqual(invoice.id, sampleInvoice.id);
    });

    it('un CITOYEN tiers reçoit un 403 Forbidden lorsqu\'il tente d\'accéder à la facture d\'un autre usager', async () => {
      const mockRepo = createMockRepo();
      const service = new InvoicesService(mockRepo);

      await assert.rejects(
        async () => {
          await service.getInvoiceById(sampleInvoice.id, otherCitizenUser);
        },
        (err: any) => {
          assert(err instanceof ForbiddenError);
          assert(err.statusCode === 403);
          assert(err.message.includes('Accès refusé'));
          return true;
        }
      );
    });

    it('un GESTIONNAIRE peut consulter la facture de n\'importe quel usager', async () => {
      const mockRepo = createMockRepo();
      const service = new InvoicesService(mockRepo);

      const invoice = await service.getInvoiceById(sampleInvoice.id, managerUser);
      assert.strictEqual(invoice.id, sampleInvoice.id);
    });
  });

  describe('3. Annulation d\'une facture (annulerFacture)', () => {
    it('doit annuler avec succès une facture existante au statut EMISE', async () => {
      let updatedStatus = '';
      const mockRepo = createMockRepo({
        updateInvoiceStatus: async (id: string, statut) => {
          updatedStatus = statut;
          return {
            ...sampleInvoice,
            statut,
          };
        },
      });

      const service = new InvoicesService(mockRepo);
      const cancelled = await service.annulerFacture(sampleInvoice.id, managerUser);

      assert.strictEqual(updatedStatus, INVOICE_STATUSES.ANNULEE);
      assert.strictEqual(cancelled.statut, INVOICE_STATUSES.ANNULEE);
    });

    it('doit rejeter l\'annulation si la facture est déjà annulée', async () => {
      const mockRepo = createMockRepo({
        getInvoiceById: async () => ({
          ...sampleInvoice,
          statut: INVOICE_STATUSES.ANNULEE,
        }),
      });

      const service = new InvoicesService(mockRepo);

      await assert.rejects(
        async () => {
          await service.annulerFacture(sampleInvoice.id, managerUser);
        },
        (err: any) => {
          assert(err instanceof BadRequestError);
          assert(err.message.includes('déjà annulée'));
          return true;
        }
      );
    });
  });
});
