/**
 * =============================================================================
 * Tests Unitaires : PaymentsService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Enregistrement réussi d'un paiement partiel (facture reste EMISE)
 * - Enregistrement du solde faisant passer la facture à PAYEE et renseignant date_paiement
 * - Rejet explicite d'un paiement dépassant le montant total dû
 * - Rejet sur une facture déjà PAYEE ou ANNULEE
 * - Rejet si montant_centimes <= 0
 * - Isolation stricte des accès : un usager citoyen n'accède qu'aux paiements de ses factures
 * - Accès complet pour le gestionnaire et l'administrateur
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { PaymentsService } from '../../src/backend/modules/payments/payments.service';
import {
  IPaymentsRepository,
  PaymentWithDetails,
  CreatePaymentDto,
  PAYMENT_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  InvoiceSummaryForPayment,
  PaymentQueryFilters,
} from '../../src/backend/modules/payments/payments.types';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../src/backend/errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('PaymentsService Unit Tests', () => {
  const citizenUser1: JwtUserPayload = {
    sub: 'user-uuid-citoyen-1',
    email: 'citoyen1@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const citizenUser2: JwtUserPayload = {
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

  const defaultInvoice: InvoiceSummaryForPayment = {
    id: 'fac-uuid-1',
    reference: 'FAC-2026-000001',
    montant_ttc_centimes: 12000,
    statut: 'EMISE',
    reservation_id: 'res-uuid-1',
    reservation_reference: 'RES-2026-000001',
    reservation_user_id: citizenUser1.sub,
  };

  const samplePayment: PaymentWithDetails = {
    id: 'pay-uuid-1',
    invoice_id: defaultInvoice.id,
    type: PAYMENT_TYPES.ACOMPTE,
    moyen_paiement: PAYMENT_METHODS.VIREMENT,
    reference_transaction: 'VIR-TEST-001',
    montant_centimes: 4000,
    date_paiement: new Date('2026-09-15T10:00:00Z'),
    statut: PAYMENT_STATUSES.VALIDE,
    enregistre_par_user_id: managerUser.sub,
    created_at: new Date('2026-09-15T10:00:00Z'),
    invoice_reference: defaultInvoice.reference,
    invoice_statut: 'EMISE',
    invoice_montant_ttc_centimes: 12000,
    invoice_date_echeance: '2026-10-15',
    reservation_id: defaultInvoice.reservation_id,
    reservation_reference: defaultInvoice.reservation_reference,
    reservation_titre_evenement: 'Mariage Martin',
    reservation_user_id: citizenUser1.sub,
    user_email: citizenUser1.email,
    user_nom: 'Martin',
    user_prenom: 'Claire',
    enregistre_par_email: managerUser.email,
  };

  const createMockRepo = (overrides?: {
    invoice?: InvoiceSummaryForPayment | null;
    sumValide?: number;
    payment?: PaymentWithDetails;
    paymentsList?: PaymentWithDetails[];
  }): IPaymentsRepository => {
    let currentInvoice =
      overrides?.invoice !== undefined ? overrides.invoice : { ...defaultInvoice };
    let currentSum = overrides?.sumValide ?? 0;

    return {
      getInvoiceSummaryForPayment: async (invoiceId: string) => {
        if (currentInvoice && currentInvoice.id === invoiceId) {
          return currentInvoice;
        }
        return null;
      },
      getSumValidePaymentsByInvoiceId: async () => currentSum,
      createPaymentTransaction: async (data: CreatePaymentDto, enregistreParUserId: string) => {
        const newTotal = currentSum + data.montantCentimes;
        const willBePaid =
          (data.type === PAYMENT_TYPES.ACOMPTE || data.type === PAYMENT_TYPES.SOLDE) &&
          newTotal >= (currentInvoice?.montant_ttc_centimes ?? 0);

        if (willBePaid && currentInvoice) {
          currentInvoice.statut = 'PAYEE';
        }
        currentSum = newTotal;

        return {
          ...samplePayment,
          id: `pay-uuid-${Date.now()}`,
          invoice_id: data.invoiceId,
          type: data.type,
          moyen_paiement: data.moyenPaiement,
          reference_transaction: data.referenceTransaction || null,
          montant_centimes: data.montantCentimes,
          enregistre_par_user_id: enregistreParUserId,
          invoice_statut: currentInvoice?.statut || 'EMISE',
        };
      },
      getPaymentsByInvoiceId: async (invoiceId: string) => {
        if (overrides?.paymentsList) return overrides.paymentsList;
        return [samplePayment];
      },
      getPaymentById: async (id: string) => {
        if (overrides?.payment) return overrides.payment;
        if (id === samplePayment.id) return samplePayment;
        return null;
      },
      getAllPayments: async () => {
        if (overrides?.paymentsList) return overrides.paymentsList;
        return [samplePayment];
      },
    };
  };

  describe('1. Enregistrement des paiements (createPayment)', () => {
    it('doit enregistrer un paiement partiel avec succès (la facture reste au statut EMISE)', async () => {
      const mockRepo = createMockRepo({ sumValide: 0 });
      const service = new PaymentsService(mockRepo);

      const result = await service.createPayment(
        {
          invoiceId: defaultInvoice.id,
          type: PAYMENT_TYPES.ACOMPTE,
          moyenPaiement: PAYMENT_METHODS.VIREMENT,
          montantCentimes: 4000,
          referenceTransaction: 'VIR-PARTIEL-001',
        },
        managerUser,
      );

      assert.strictEqual(result.montant_centimes, 4000);
      assert.strictEqual(result.type, PAYMENT_TYPES.ACOMPTE);
      assert.strictEqual(result.invoice_statut, 'EMISE');
    });

    it("doit faire basculer la facture à PAYEE lors de l'enregistrement du solde", async () => {
      // 4000 cts déjà payés sur 12000 cts. Le solde est de 8000 cts.
      const mockRepo = createMockRepo({ sumValide: 4000 });
      const service = new PaymentsService(mockRepo);

      const result = await service.createPayment(
        {
          invoiceId: defaultInvoice.id,
          type: PAYMENT_TYPES.SOLDE,
          moyenPaiement: PAYMENT_METHODS.CARTE_BANCAIRE,
          montantCentimes: 8000,
          referenceTransaction: 'CB-SOLDE-123',
        },
        managerUser,
      );

      assert.strictEqual(result.montant_centimes, 8000);
      assert.strictEqual(result.type, PAYMENT_TYPES.SOLDE);
      assert.strictEqual(result.invoice_statut, 'PAYEE');
    });

    it('doit rejeter un paiement dont le montant ferait dépasser le total dû de la facture', async () => {
      // 4000 cts déjà payés sur 12000 cts. Reste dû = 8000 cts. Tentative de paiement à 9000 cts.
      const mockRepo = createMockRepo({ sumValide: 4000 });
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createPayment(
            {
              invoiceId: defaultInvoice.id,
              type: PAYMENT_TYPES.SOLDE,
              moyenPaiement: PAYMENT_METHODS.CARTE_BANCAIRE,
              montantCentimes: 9000,
            },
            managerUser,
          );
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.match(err.message, /excède le solde restant dû/);
          return true;
        },
      );
    });

    it('doit rejeter un paiement sur une facture déjà PAYEE', async () => {
      const mockRepo = createMockRepo({
        invoice: { ...defaultInvoice, statut: 'PAYEE' },
      });
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createPayment(
            {
              invoiceId: defaultInvoice.id,
              type: PAYMENT_TYPES.SOLDE,
              moyenPaiement: PAYMENT_METHODS.CHEQUE,
              montantCentimes: 1000,
            },
            managerUser,
          );
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.match(err.message, /déjà intégralement réglée/);
          return true;
        },
      );
    });

    it('doit rejeter un paiement sur une facture ANNULEE', async () => {
      const mockRepo = createMockRepo({
        invoice: { ...defaultInvoice, statut: 'ANNULEE' },
      });
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createPayment(
            {
              invoiceId: defaultInvoice.id,
              type: PAYMENT_TYPES.ACOMPTE,
              moyenPaiement: PAYMENT_METHODS.ESPECES,
              montantCentimes: 1000,
            },
            managerUser,
          );
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.match(err.message, /est annulée/);
          return true;
        },
      );
    });

    it('doit rejeter un paiement dont le montant est inférieur ou égal à 0', async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createPayment(
            {
              invoiceId: defaultInvoice.id,
              type: PAYMENT_TYPES.ACOMPTE,
              moyenPaiement: PAYMENT_METHODS.ESPECES,
              montantCentimes: 0,
            },
            managerUser,
          );
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.match(err.message, /strictement supérieur à 0/);
          return true;
        },
      );
    });

    it("doit lever NotFoundError si la facture demandée n'existe pas", async () => {
      const mockRepo = createMockRepo({ invoice: null });
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createPayment(
            {
              invoiceId: '00000000-0000-0000-0000-000000000000',
              type: PAYMENT_TYPES.ACOMPTE,
              moyenPaiement: PAYMENT_METHODS.VIREMENT,
              montantCentimes: 5000,
            },
            managerUser,
          );
        },
        (err: any) => {
          assert.ok(err instanceof NotFoundError);
          return true;
        },
      );
    });
  });

  describe("2. Consultation et Isolation d'accès (getPayments)", () => {
    it('un usager citoyen peut consulter les paiements de sa propre facture', async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      const payments = await service.getPayments(citizenUser1, {
        invoiceId: defaultInvoice.id,
      });

      assert.ok(Array.isArray(payments));
      assert.strictEqual(payments.length, 1);
      assert.strictEqual(payments[0].invoice_id, defaultInvoice.id);
    });

    it("un usager citoyen est rejeté avec 403 s'il tente de consulter les paiements d'une facture tierce", async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.getPayments(citizenUser2, {
            invoiceId: defaultInvoice.id,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ForbiddenError);
          assert.match(err.message, /Accès refusé/);
          return true;
        },
      );
    });

    it("un usager citoyen reçoit une BadRequestError s'il ne précise pas invoiceId", async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      await assert.rejects(
        async () => {
          await service.getPayments(citizenUser1, {});
        },
        (err: any) => {
          assert.ok(err instanceof BadRequestError);
          assert.match(err.message, /invoiceId.*requis/);
          return true;
        },
      );
    });

    it("un gestionnaire peut consulter les paiements d'une facture ou la liste complète", async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      const byInvoice = await service.getPayments(managerUser, {
        invoiceId: defaultInvoice.id,
      });
      assert.ok(Array.isArray(byInvoice));

      const all = await service.getPayments(managerUser);
      assert.ok(Array.isArray(all));
    });

    it('contrôle de propriété sur getPaymentById : citoyen propriétaire autorisé, citoyen tiers rejeté 403', async () => {
      const mockRepo = createMockRepo();
      const service = new PaymentsService(mockRepo);

      // Titulaire autorisé
      const paymentOwner = await service.getPaymentById(samplePayment.id, citizenUser1);
      assert.strictEqual(paymentOwner.id, samplePayment.id);

      // Tiers rejeté (403)
      await assert.rejects(
        async () => {
          await service.getPaymentById(samplePayment.id, citizenUser2);
        },
        (err: any) => {
          assert.ok(err instanceof ForbiddenError);
          return true;
        },
      );
    });
  });
});
