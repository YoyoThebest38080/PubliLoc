/**
 * =============================================================================
 * Tests d'Intégration API : Module Télépaiement PayFiP (DGFiP)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Périmètre de test :
 * 1. Création de titre PayFiP (POST /api/payments/payfip/initiate) :
 *    - 401 si non authentifié
 *    - 403 si CITOYEN tiers
 *    - 400 si facture PAYEE ou ANNULEE
 *    - 201 avec idOp et URL de redirection PayFiP pour le titulaire
 * 2. Confirmation asynchrone IPN (POST /api/payments/payfip/notification) :
 *    - 401 si jeton manquant ou invalide (contrôle d'authenticité)
 *    - 200 en cas de succès (code 'P') : transaction CONFIRME, enregistrement du règlement
 *      dans la table `payments` et passage automatique de la facture à PAYEE
 *    - Idempotence garantie sur les réémissions de notification
 * 3. Gestion des échecs et annulations :
 *    - Rejet bancaire ('R') ou abandon usager ('A') : transaction REFUSE / ANNULE
 *    - Préservation stricte de l'état de la facture (EMISE) avec réitération possible
 * 4. Consultation du statut de transaction (GET /api/payments/payfip/status) :
 *    - 401 si anonyme, 403 si tiers, 200 si titulaire
 * 5. Non-régression sur l'enregistrement manuel de paiement (POST /api/payments)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import {
  PAYMENT_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from '../../src/backend/modules/payments/payments.types';
import { POST as initiateRoute } from '../../app/api/payments/payfip/initiate/route';
import { POST as notificationRoute } from '../../app/api/payments/payfip/notification/route';
import { GET as statusRoute } from '../../app/api/payments/payfip/status/route';
import { POST as postManualPaymentRoute } from '../../app/api/payments/route';
import { payfipService } from '../../src/backend/modules/payments/payfip.service';
import { payfipClient } from '../../src/backend/modules/payments/payfip.client';
import {
  IPayfipClient,
  PayfipCreerPaiementParams,
  PayfipCreerPaiementResult,
  PayfipDetailPaiementParams,
  PayfipDetailPaiementResult,
} from '../../src/backend/modules/payments/payfip.types';

class FakePayfipClient implements IPayfipClient {
  public operations: Map<string, { resultat: string; refdet: string; montant: number }> = new Map();
  private counter = 1;

  async creerPaiementSecurise(
    params: PayfipCreerPaiementParams
  ): Promise<PayfipCreerPaiementResult> {
    const idOp = `OP-DGFIP-TEST-${Date.now()}-${this.counter++}`;
    this.operations.set(idOp, {
      resultat: 'P',
      refdet: params.refdet,
      montant: params.montant,
    });
    return {
      idOp,
      redirectUrl: `https://tipi.budget.gouv.fr/tpa/paiementws.web?idop=${encodeURIComponent(idOp)}`,
    };
  }

  async recupererDetailPaiementSecurise(
    params: PayfipDetailPaiementParams
  ): Promise<PayfipDetailPaiementResult> {
    const op = this.operations.get(params.idOp);
    return {
      idOp: params.idOp,
      resultat: op ? op.resultat : 'P',
      montant: op ? op.montant : 25000,
      refdet: op ? op.refdet : 'REF-DETTE',
      numcli: params.numcli || '123456',
    };
  }
}

describe('PayFiP Online Payment API Integration Tests', () => {
  const testRunId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyen1UserId: string;
  let citoyen1Token: string;

  let citoyen2UserId: string;
  let citoyen2Token: string;

  let resCitoyen1Id: string;
  let resCitoyen2Id: string;

  let invoicePayable1Id: string;
  let invoicePayable2Id: string;
  let invoicePayeeId: string;
  let invoiceAnnuleeId: string;

  let originalPaiementEnLigneActif: boolean;
  let originalPayfipActif: boolean;
  let originalPayfipConfig: Record<string, unknown>;

  let fakeClient: FakePayfipClient;
  const createdUserIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdInvoiceIds: string[] = [];
  const createdPaymentIds: string[] = [];
  const createdTransactionIds: string[] = [];

  before(async () => {
    // 0. Injection du faux client technique PayFiP
    fakeClient = new FakePayfipClient();
    payfipService.setClient(fakeClient);

    // 1. Sauvegarde et activation des configurations requises
    const cfgRes = await query<{ paiement_en_ligne_actif: boolean }>(
      'SELECT paiement_en_ligne_actif FROM commune_config WHERE id = 1;'
    );
    originalPaiementEnLigneActif = cfgRes.rows[0]?.paiement_en_ligne_actif ?? false;

    await query(
      'UPDATE commune_config SET paiement_en_ligne_actif = TRUE WHERE id = 1;'
    );

    const provRes = await query<{
      actif: boolean;
      configuration: Record<string, unknown>;
    }>("SELECT actif, configuration FROM payment_providers WHERE code = 'PAYFIP';");
    originalPayfipActif = provRes.rows[0]?.actif ?? false;
    originalPayfipConfig = provRes.rows[0]?.configuration ?? {};

    await query(
      `UPDATE payment_providers
       SET actif = TRUE,
           configuration = jsonb_build_object(
             'mode', 'TEST',
             'numcli', '123456',
             'saisie', 'T',
             'url_notification', '/api/payments/payfip/notification',
             'url_retour', '/paiement/payfip/retour',
             'secret_token', 'payfip_test_secret_token_123'
           )
       WHERE code = 'PAYFIP';`
    );

    // 2. Utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`gest-payfip-${testRunId}@publiloc.fr`, USER_ROLES.GESTIONNAIRE]
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: `gest-payfip-${testRunId}@publiloc.fr`,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 3. Citoyen 1 (Titulaire)
    const cit1Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`cit1-payfip-${testRunId}@publiloc.fr`, USER_ROLES.CITOYEN]
    );
    citoyen1UserId = cit1Res.rows[0].id;
    createdUserIds.push(citoyen1UserId);
    citoyen1Token = authService.generateToken({
      sub: citoyen1UserId,
      email: `cit1-payfip-${testRunId}@publiloc.fr`,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 4. Citoyen 2 (Tiers)
    const cit2Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`cit2-payfip-${testRunId}@publiloc.fr`, USER_ROLES.CITOYEN]
    );
    citoyen2UserId = cit2Res.rows[0].id;
    createdUserIds.push(citoyen2UserId);
    citoyen2Token = authService.generateToken({
      sub: citoyen2UserId,
      email: `cit2-payfip-${testRunId}@publiloc.fr`,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 5. Réservations
    const res1 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Mariage Citoyen 1', 'MARIAGE', 'VALIDEE', 25000)
       RETURNING id;`,
      [citoyen1UserId, `RES-PF1-${testRunId}`]
    );
    resCitoyen1Id = res1.rows[0].id;
    createdReservationIds.push(resCitoyen1Id);

    const res2 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Anniversaire Citoyen 2', 'REUNION', 'VALIDEE', 10000)
       RETURNING id;`,
      [citoyen2UserId, `RES-PF2-${testRunId}`]
    );
    resCitoyen2Id = res2.rows[0].id;
    createdReservationIds.push(resCitoyen2Id);

    // 6. Factures
    // 6.1 Facture payable 1 (Citoyen 1 - 250,00 €)
    const inv1 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance
      ) VALUES ($1, 'SOLDE', $2, 20833, 4167, 25000, 'EMISE', CURRENT_DATE, CURRENT_DATE + 30)
      RETURNING id;`,
      [resCitoyen1Id, `FAC-PF1-${testRunId}`]
    );
    invoicePayable1Id = inv1.rows[0].id;
    createdInvoiceIds.push(invoicePayable1Id);

    // 6.2 Facture payable 2 (Citoyen 1 - 100,00 € pour test refus)
    const inv2 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance
      ) VALUES ($1, 'SOLDE', $2, 8333, 1667, 10000, 'EMISE', CURRENT_DATE, CURRENT_DATE + 30)
      RETURNING id;`,
      [resCitoyen1Id, `FAC-PF2-${testRunId}`]
    );
    invoicePayable2Id = inv2.rows[0].id;
    createdInvoiceIds.push(invoicePayable2Id);

    // 6.3 Facture PAYEE
    const inv3 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance, date_paiement
      ) VALUES ($1, 'SOLDE', $2, 10000, 2000, 12000, 'PAYEE', CURRENT_DATE, CURRENT_DATE + 30, CURRENT_TIMESTAMP)
      RETURNING id;`,
      [resCitoyen1Id, `FAC-PF3-${testRunId}`]
    );
    invoicePayeeId = inv3.rows[0].id;
    createdInvoiceIds.push(invoicePayeeId);

    // 6.4 Facture ANNULEE
    const inv4 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance
      ) VALUES ($1, 'SOLDE', $2, 10000, 2000, 12000, 'ANNULEE', CURRENT_DATE, CURRENT_DATE + 30)
      RETURNING id;`,
      [resCitoyen1Id, `FAC-PF4-${testRunId}`]
    );
    invoiceAnnuleeId = inv4.rows[0].id;
    createdInvoiceIds.push(invoiceAnnuleeId);
  });

  after(async () => {
    // Nettoyage des données de test
    if (createdTransactionIds.length > 0) {
      await query(
        `DELETE FROM payfip_transactions WHERE id = ANY($1::uuid[]);`,
        [createdTransactionIds]
      );
    }
    if (createdPaymentIds.length > 0) {
      await query(`DELETE FROM payments WHERE id = ANY($1::uuid[]);`, [
        createdPaymentIds,
      ]);
    }
    if (createdInvoiceIds.length > 0) {
      await query(
        `DELETE FROM payfip_transactions WHERE invoice_id = ANY($1::uuid[]);`,
        [createdInvoiceIds]
      );
      await query(
        `DELETE FROM payments WHERE invoice_id = ANY($1::uuid[]);`,
        [createdInvoiceIds]
      );
      await query(`DELETE FROM invoices WHERE id = ANY($1::uuid[]);`, [
        createdInvoiceIds,
      ]);
    }
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [
        createdUserIds,
      ]);
    }

    // Restauration des configurations
    await query(
      'UPDATE commune_config SET paiement_en_ligne_actif = $1 WHERE id = 1;',
      [originalPaiementEnLigneActif]
    );
    await query(
      'UPDATE payment_providers SET actif = $1, configuration = $2 WHERE code = $3;',
      [originalPayfipActif, JSON.stringify(originalPayfipConfig), 'PAYFIP']
    );

    // Restauration du client PayFiP réel
    payfipService.setClient(payfipClient);

    await closePool();
  });

  // ---------------------------------------------------------------------------
  // 1. INITIATION D'UN PAIEMENT PAYFIP (POST /api/payments/payfip/initiate)
  // ---------------------------------------------------------------------------
  describe('1. Initiation du paiement PayFiP (POST /api/payments/payfip/initiate)', () => {
    it('1.1 Devrait rejeter avec 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_id: invoicePayable1Id }),
      });

      const res = await initiateRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('1.2 Devrait rejeter avec 403 si un citoyen tiers tente d’initier le paiement', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen2Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable1Id }),
      });

      const res = await initiateRoute(req);
      assert.strictEqual(res.status, 403);
      const body = await res.json();
      const errMsg = body.error?.message || body.message || '';
      assert.ok(errMsg.includes('pas le titulaire'));
    });

    it('1.3 Devrait rejeter avec 400 si la facture est déjà PAYEE', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayeeId }),
      });

      const res = await initiateRoute(req);
      assert.strictEqual(res.status, 400);
      const body = await res.json();
      const errMsg = body.error?.message || body.message || '';
      assert.ok(errMsg.includes('déjà intégralement réglée'));
    });

    it('1.4 Devrait rejeter avec 400 si la facture est ANNULEE', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoiceAnnuleeId }),
      });

      const res = await initiateRoute(req);
      assert.strictEqual(res.status, 400);
      const body = await res.json();
      const errMsg = body.error?.message || body.message || '';
      assert.ok(errMsg.includes('annulée'));
    });

    it('1.5 Devrait créer le titre PayFiP avec 201 pour le citoyen titulaire', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          invoice_id: invoicePayable1Id,
          return_url: 'https://publiloc.fr/paiement/payfip/retour',
        }),
      });

      const res = await initiateRoute(req);
      assert.strictEqual(res.status, 201);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.ok(body.data.idOp, "Un identifiant d'opération idOp doit être retourné");
      assert.ok(body.data.redirectUrl.includes('idop='), "L'URL de redirection doit contenir idop");
      assert.strictEqual(body.data.montantCentimes, 25000);

      // Vérification en base dans payfip_transactions
      const txRes = await query<{
        id: string;
        id_op: string;
        statut: string;
        montant_centimes: number;
      }>('SELECT * FROM payfip_transactions WHERE id_op = $1;', [body.data.idOp]);

      assert.strictEqual(txRes.rows.length, 1);
      assert.strictEqual(txRes.rows[0].statut, 'INITIALISE');
      assert.strictEqual(txRes.rows[0].montant_centimes, 25000);
      createdTransactionIds.push(txRes.rows[0].id);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. CONFIRMATION ASYNCHRONE IPN (POST /api/payments/payfip/notification)
  // ---------------------------------------------------------------------------
  describe('2. Confirmation asynchrone IPN (POST /api/payments/payfip/notification)', () => {
    let transactionIdOp: string;

    before(async () => {
      // Initiation préalable pour obtenir un idOp
      const req = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable1Id }),
      });
      const res = await initiateRoute(req);
      const body = await res.json();
      transactionIdOp = body.data.idOp;
    });

    it('2.1 Devrait rejeter avec 401 si le jeton de sécurité est manquant ou invalide', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/notification?idop=${transactionIdOp}&resultat=P&token=faux_token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idop: transactionIdOp, resultat: 'P' }),
        }
      );

      const res = await notificationRoute(req);
      assert.strictEqual(res.status, 401);
      const body = await res.json();
      const errMsg = body.error?.message || body.message || '';
      assert.ok(errMsg.includes('jeton de sécurité'));
    });

    it('2.2 Devrait confirmer le paiement avec succès (P), créer le règlement et solder la facture', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/notification?idop=${transactionIdOp}&resultat=P&token=payfip_test_secret_token_123`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idop: transactionIdOp,
            resultat: 'P',
            token: 'payfip_test_secret_token_123',
          }),
        }
      );

      const res = await notificationRoute(req);
      assert.strictEqual(res.status, 200);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'CONFIRME');
      assert.ok(body.data.paymentId, 'Un paymentId doit être retourné');
      createdPaymentIds.push(body.data.paymentId);

      // Vérification dans la table payments
      const payRes = await query<{
        id: string;
        moyen_paiement: string;
        statut: string;
        montant_centimes: number;
        reference_transaction: string;
      }>('SELECT * FROM payments WHERE id = $1;', [body.data.paymentId]);

      assert.strictEqual(payRes.rows.length, 1);
      assert.strictEqual(payRes.rows[0].moyen_paiement, PAYMENT_METHODS.PAYFIP);
      assert.strictEqual(payRes.rows[0].statut, PAYMENT_STATUSES.VALIDE);
      assert.strictEqual(payRes.rows[0].montant_centimes, 25000);
      assert.strictEqual(payRes.rows[0].reference_transaction, transactionIdOp);

      // Vérification du statut de la facture : passée à PAYEE avec date_paiement
      const invRes = await query<{
        statut: string;
        date_paiement: Date | null;
      }>('SELECT statut, date_paiement FROM invoices WHERE id = $1;', [
        invoicePayable1Id,
      ]);

      assert.strictEqual(invRes.rows[0].statut, 'PAYEE');
      assert.ok(invRes.rows[0].date_paiement !== null, 'La date_paiement doit être renseignée');
    });

    it('2.3 Devrait être idempotent lors d’une seconde notification identique', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/notification?idop=${transactionIdOp}&resultat=P&token=payfip_test_secret_token_123`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idop: transactionIdOp,
            resultat: 'P',
            token: 'payfip_test_secret_token_123',
          }),
        }
      );

      const res = await notificationRoute(req);
      assert.strictEqual(res.status, 200);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'CONFIRME');
      assert.strictEqual(body.data.alreadyProcessed, true);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. GESTION DES ÉCHECS ET ABANDONS (REFUS / ANNULATION)
  // ---------------------------------------------------------------------------
  describe('3. Gestion des échecs et annulations PayFiP', () => {
    it('3.1 Un paiement refusé (code R) passe la transaction à REFUSE et laisse la facture disponible', async () => {
      // 1. Initiation
      const initReq = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable2Id }),
      });
      const initRes = await initiateRoute(initReq);
      const initBody = await initRes.json();
      const failIdOp = initBody.data.idOp;

      // Configuration du faux client pour retourner 'R' lors de l'interrogation
      fakeClient.operations.set(failIdOp, {
        resultat: 'R',
        refdet: 'FAC-PF2',
        montant: 10000,
      });

      // 2. Notification de refus bancaire
      const notifReq = new NextRequest(
        `http://localhost:3000/api/payments/payfip/notification?idop=${failIdOp}&resultat=R&token=payfip_test_secret_token_123`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idop: failIdOp,
            resultat: 'R',
            token: 'payfip_test_secret_token_123',
          }),
        }
      );

      const notifRes = await notificationRoute(notifReq);
      assert.strictEqual(notifRes.status, 200);
      const notifBody = await notifRes.json();

      assert.strictEqual(notifBody.data.statut, 'REFUSE');

      // 3. Vérification que la facture reste au statut EMISE (non payée, non corrompue)
      const invCheck = await query<{ statut: string }>(
        'SELECT statut FROM invoices WHERE id = $1;',
        [invoicePayable2Id]
      );
      assert.strictEqual(invCheck.rows[0].statut, 'EMISE');

      // 4. Vérification qu'une nouvelle tentative est possible sur cette facture
      const retryReq = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable2Id }),
      });
      const retryRes = await initiateRoute(retryReq);
      assert.strictEqual(retryRes.status, 201);
      const retryBody = await retryRes.json();
      assert.notStrictEqual(retryBody.data.idOp, failIdOp);
    });

    it('3.2 Un abandon usager (code A) passe la transaction à ANNULE', async () => {
      // 1. Initiation
      const initReq = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable2Id }),
      });
      const initRes = await initiateRoute(initReq);
      const initBody = await initRes.json();
      const cancelIdOp = initBody.data.idOp;

      // Configuration du faux client pour retourner 'A' lors de l'interrogation
      fakeClient.operations.set(cancelIdOp, {
        resultat: 'A',
        refdet: 'FAC-PF2',
        montant: 10000,
      });

      // 2. Notification d'annulation usager
      const notifReq = new NextRequest(
        `http://localhost:3000/api/payments/payfip/notification?idop=${cancelIdOp}&resultat=A&token=payfip_test_secret_token_123`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idop: cancelIdOp,
            resultat: 'A',
            token: 'payfip_test_secret_token_123',
          }),
        }
      );

      const notifRes = await notificationRoute(notifReq);
      assert.strictEqual(notifRes.status, 200);
      const notifBody = await notifRes.json();
      assert.strictEqual(notifBody.data.statut, 'ANNULE');
    });
  });

  // ---------------------------------------------------------------------------
  // 4. CONSULTATION DU STATUT (GET /api/payments/payfip/status)
  // ---------------------------------------------------------------------------
  describe('4. Consultation du statut de transaction PayFiP', () => {
    let testIdOp: string;

    before(async () => {
      const initReq = new NextRequest('http://localhost:3000/api/payments/payfip/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ invoice_id: invoicePayable2Id }),
      });
      const initRes = await initiateRoute(initReq);
      const initBody = await initRes.json();
      testIdOp = initBody.data.idOp;

      // Laisser le résultat vide pour que la transaction reste à l'état INITIALISE
      fakeClient.operations.set(testIdOp, {
        resultat: '',
        refdet: 'FAC-PF2',
        montant: 10000,
      });
    });

    it('4.1 Devrait rejeter avec 401 si non authentifié', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/status?idOp=${testIdOp}`
      );
      const res = await statusRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('4.2 Devrait rejeter avec 403 si un citoyen tiers consulte la transaction', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/status?idOp=${testIdOp}`,
        {
          headers: { Authorization: `Bearer ${citoyen2Token}` },
        }
      );
      const res = await statusRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('4.3 Devrait retourner le statut avec 200 pour le citoyen titulaire', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments/payfip/status?idOp=${testIdOp}`,
        {
          headers: { Authorization: `Bearer ${citoyen1Token}` },
        }
      );
      const res = await statusRoute(req);
      assert.strictEqual(res.status, 200);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.idOp, testIdOp);
      assert.strictEqual(body.data.statut, 'INITIALISE');
      assert.strictEqual(body.data.invoiceId, invoicePayable2Id);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. NON-RÉGRESSION SUR L'ENREGISTREMENT MANUEL (POST /api/payments)
  // ---------------------------------------------------------------------------
  describe('5. Non-régression sur l’enregistrement manuel de règlements', () => {
    it('5.1 Un gestionnaire peut toujours enregistrer un règlement manuel par chèque ou virement', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          invoiceId: invoicePayable2Id,
          type: PAYMENT_TYPES.SOLDE,
          moyenPaiement: PAYMENT_METHODS.CHEQUE,
          montantCentimes: 10000,
          referenceTransaction: 'CHQ-MANUEL-12345',
        }),
      });

      const res = await postManualPaymentRoute(req);
      assert.strictEqual(res.status, 201);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.moyen_paiement, PAYMENT_METHODS.CHEQUE);
      assert.strictEqual(body.data.statut, PAYMENT_STATUSES.VALIDE);
      createdPaymentIds.push(body.data.id);

      // Facture passe à PAYEE
      const invCheck = await query<{ statut: string }>(
        'SELECT statut FROM invoices WHERE id = $1;',
        [invoicePayable2Id]
      );
      assert.strictEqual(invCheck.rows[0].statut, 'PAYEE');
    });
  });
});
