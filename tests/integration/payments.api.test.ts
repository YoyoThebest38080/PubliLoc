/**
 * =============================================================================
 * Tests d'Intégration API : Module Payments (Enregistrement des règlements)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Périmètre de test :
 * 1. Création de paiement (POST /api/payments) :
 *    - Authentification et RBAC : 401 si anonyme, 403 si CITOYEN, 201 si GESTIONNAIRE
 *    - Enregistrement partiel : la facture reste au statut EMISE
 *    - Rejet explicite si le montant excède le solde restant dû (400)
 *    - Enregistrement du solde : passage automatique de la facture à PAYEE et date_paiement renseignée
 *    - Rejet sur une facture déjà PAYEE ou ANNULEE (400)
 *    - Rejet si montant <= 0
 * 2. Consultation et Isolation d'accès (GET /api/payments) :
 *    - Un usager CITOYEN peut consulter les règlements de ses propres factures
 *    - Un usager CITOYEN est rejeté avec 403 s'il tente d'accéder aux règlements d'un tiers
 *    - Un gestionnaire/administrateur peut consulter tous les règlements ou filtrer par facture
 * 3. Consultation par identifiant (GET /api/payments/:id)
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
} from '../../src/backend/modules/payments/payments.types';
import { POST as postPaymentRoute, GET as getPaymentsRoute } from '../../app/api/payments/route';
import { GET as getPaymentByIdRoute } from '../../app/api/payments/[id]/route';

describe('Payments API Integration Tests', () => {
  const testRunId = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const createdPaymentIds: string[] = [];
  const createdInvoiceIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdUserIds: string[] = [];

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyen1UserId: string;
  let citoyen1Token: string;

  let citoyen2UserId: string;
  let citoyen2Token: string;

  let resCitoyen1Id: string;
  let resCitoyen2Id: string;

  let invoice1EmiseId: string;
  let invoice2PayeeId: string;
  let invoice3AnnuleeId: string;
  let invoice4Citoyen2Id: string;

  before(async () => {
    // 1. Création utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`gest-pay-${testRunId}@publiloc.fr`, USER_ROLES.GESTIONNAIRE]
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: `gest-pay-${testRunId}@publiloc.fr`,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 2. Création Citoyen 1
    const cit1Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`cit1-pay-${testRunId}@publiloc.fr`, USER_ROLES.CITOYEN]
    );
    citoyen1UserId = cit1Res.rows[0].id;
    createdUserIds.push(citoyen1UserId);
    citoyen1Token = authService.generateToken({
      sub: citoyen1UserId,
      email: `cit1-pay-${testRunId}@publiloc.fr`,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Dupont', 'Alice', '0601020304', '1 rue de Paris', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen1UserId]
    );

    // 3. Création Citoyen 2
    const cit2Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`cit2-pay-${testRunId}@publiloc.fr`, USER_ROLES.CITOYEN]
    );
    citoyen2UserId = cit2Res.rows[0].id;
    createdUserIds.push(citoyen2UserId);
    citoyen2Token = authService.generateToken({
      sub: citoyen2UserId,
      email: `cit2-pay-${testRunId}@publiloc.fr`,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Durand', 'Paul', '0605060708', '5 avenue Victor Hugo', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen2UserId]
    );

    // 4. Réservations
    const res1 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Concert Citoyen 1', 'SPECTACLE', 'VALIDEE', 10000)
       RETURNING id;`,
      [citoyen1UserId, `RES-P1-${testRunId}`]
    );
    resCitoyen1Id = res1.rows[0].id;
    createdReservationIds.push(resCitoyen1Id);

    const res2 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Stage Citoyen 2', 'REUNION', 'VALIDEE', 8000)
       RETURNING id;`,
      [citoyen2UserId, `RES-P2-${testRunId}`]
    );
    resCitoyen2Id = res2.rows[0].id;
    createdReservationIds.push(resCitoyen2Id);

    // 5. Facture 1 : EMISE pour Citoyen 1 (montant = 10000 cts / 100 €)
    const inv1 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance
       ) VALUES ($1, 'SOLDE', $2, 8333, 1667, 10000, 'EMISE', '2026-09-15', '2026-10-15')
       RETURNING id;`,
      [resCitoyen1Id, `FAC-P1-${testRunId}`]
    );
    invoice1EmiseId = inv1.rows[0].id;
    createdInvoiceIds.push(invoice1EmiseId);

    // 6. Facture 2 : Déjà PAYEE pour Citoyen 1
    const inv2 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance, date_paiement
       ) VALUES ($1, 'ACOMPTE', $2, 4167, 833, 5000, 'PAYEE', '2026-09-01', '2026-09-30', '2026-09-10 14:00:00+02')
       RETURNING id;`,
      [resCitoyen1Id, `FAC-P2-${testRunId}`]
    );
    invoice2PayeeId = inv2.rows[0].id;
    createdInvoiceIds.push(invoice2PayeeId);

    // 7. Facture 3 : ANNULEE pour Citoyen 1
    const inv3 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance
       ) VALUES ($1, 'SOLDE', $2, 2500, 500, 3000, 'ANNULEE', '2026-09-01', '2026-09-30')
       RETURNING id;`,
      [resCitoyen1Id, `FAC-P3-${testRunId}`]
    );
    invoice3AnnuleeId = inv3.rows[0].id;
    createdInvoiceIds.push(invoice3AnnuleeId);

    // 8. Facture 4 : EMISE pour Citoyen 2
    const inv4 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance
       ) VALUES ($1, 'SOLDE', $2, 6667, 1333, 8000, 'EMISE', '2026-09-15', '2026-10-15')
       RETURNING id;`,
      [resCitoyen2Id, `FAC-P4-${testRunId}`]
    );
    invoice4Citoyen2Id = inv4.rows[0].id;
    createdInvoiceIds.push(invoice4Citoyen2Id);
  });

  after(async () => {
    // Nettoyage en respectant l'ordre des contraintes de clés étrangères
    if (createdPaymentIds.length > 0) {
      await query(`DELETE FROM payments WHERE id = ANY($1::uuid[]);`, [createdPaymentIds]);
    }
    if (createdInvoiceIds.length > 0) {
      await query(`DELETE FROM payments WHERE invoice_id = ANY($1::uuid[]);`, [createdInvoiceIds]);
      await query(`DELETE FROM invoices WHERE id = ANY($1::uuid[]);`, [createdInvoiceIds]);
    }
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [createdReservationIds]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }
    await closePool();
  });

  describe('1. Création de paiement (POST /api/payments)', () => {
    it('doit refuser l\'enregistrement si l\'utilisateur n\'est pas authentifié (401)', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice1EmiseId,
          type: PAYMENT_TYPES.ACOMPTE,
          moyenPaiement: PAYMENT_METHODS.VIREMENT,
          montantCentimes: 4000,
        }),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('doit refuser l\'enregistrement à un utilisateur de rôle CITOYEN (403)', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          invoiceId: invoice1EmiseId,
          type: PAYMENT_TYPES.ACOMPTE,
          moyenPaiement: PAYMENT_METHODS.VIREMENT,
          montantCentimes: 4000,
        }),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('doit enregistrer un paiement partiel avec succès (201) et laisser la facture à EMISE', async () => {
      const payload = {
        invoiceId: invoice1EmiseId,
        type: PAYMENT_TYPES.ACOMPTE,
        moyenPaiement: PAYMENT_METHODS.VIREMENT,
        referenceTransaction: `VIR-${testRunId}-01`,
        montantCentimes: 4000,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.id);
      createdPaymentIds.push(json.data.id);

      assert.strictEqual(json.data.invoice_id, invoice1EmiseId);
      assert.strictEqual(json.data.montant_centimes, 4000);
      assert.strictEqual(json.data.type, PAYMENT_TYPES.ACOMPTE);
      assert.strictEqual(json.data.moyen_paiement, PAYMENT_METHODS.VIREMENT);
      assert.strictEqual(json.data.statut, 'VALIDE');

      // Vérification en base de données : la facture doit rester à EMISE
      const dbInvoice = await query<{ statut: string; date_paiement: string | null }>(
        `SELECT statut, date_paiement FROM invoices WHERE id = $1;`,
        [invoice1EmiseId]
      );
      assert.strictEqual(dbInvoice.rows[0].statut, 'EMISE');
      assert.strictEqual(dbInvoice.rows[0].date_paiement, null);
    });

    it('doit rejeter un paiement qui excède le solde restant dû (400)', async () => {
      // Facture de 10000 cts, 4000 cts déjà payés -> solde restant = 6000 cts
      // Tentative d'enregistrement de 6500 cts
      const payload = {
        invoiceId: invoice1EmiseId,
        type: PAYMENT_TYPES.SOLDE,
        moyenPaiement: PAYMENT_METHODS.CARTE_BANCAIRE,
        montantCentimes: 6500,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /excède le solde restant dû/);
    });

    it('doit enregistrer le solde et faire passer automatiquement la facture à PAYEE avec date_paiement (201)', async () => {
      // Paiement du solde exact restant : 6000 cts
      const payload = {
        invoiceId: invoice1EmiseId,
        type: PAYMENT_TYPES.SOLDE,
        moyenPaiement: PAYMENT_METHODS.CARTE_BANCAIRE,
        referenceTransaction: `CB-${testRunId}-SOLDE`,
        montantCentimes: 6000,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      createdPaymentIds.push(json.data.id);

      assert.strictEqual(json.data.montant_centimes, 6000);
      assert.strictEqual(json.data.type, PAYMENT_TYPES.SOLDE);

      // Vérification en base de données : la facture doit maintenant être PAYEE avec date_paiement
      const dbInvoice = await query<{ statut: string; date_paiement: string | null }>(
        `SELECT statut, date_paiement FROM invoices WHERE id = $1;`,
        [invoice1EmiseId]
      );
      assert.strictEqual(dbInvoice.rows[0].statut, 'PAYEE');
      assert.ok(dbInvoice.rows[0].date_paiement !== null);
    });

    it('doit rejeter l\'enregistrement d\'un paiement sur une facture déjà PAYEE (400)', async () => {
      const payload = {
        invoiceId: invoice2PayeeId,
        type: PAYMENT_TYPES.SOLDE,
        moyenPaiement: PAYMENT_METHODS.CHEQUE,
        montantCentimes: 1000,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /déjà intégralement réglée/);
    });

    it('doit rejeter l\'enregistrement d\'un paiement sur une facture ANNULEE (400)', async () => {
      const payload = {
        invoiceId: invoice3AnnuleeId,
        type: PAYMENT_TYPES.ACOMPTE,
        moyenPaiement: PAYMENT_METHODS.ESPECES,
        montantCentimes: 1000,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /est annulée/);
    });

    it('doit rejeter un paiement avec un montant égal à 0 ou négatif (400 ou 422)', async () => {
      const payload = {
        invoiceId: invoice4Citoyen2Id,
        type: PAYMENT_TYPES.ACOMPTE,
        moyenPaiement: PAYMENT_METHODS.ESPECES,
        montantCentimes: 0,
      };

      const req = new NextRequest('http://localhost:3000/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postPaymentRoute(req);
      assert.ok([400, 422].includes(res.status));
    });
  });

  describe('2. Consultation et Isolation d\'accès (GET /api/payments)', () => {
    it('un usager citoyen peut consulter les règlements de sa propre facture (200)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/payments?invoiceId=${invoice1EmiseId}`,
        {
          headers: { Authorization: `Bearer ${citoyen1Token}` },
        }
      );

      const res = await getPaymentsRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));
      assert.strictEqual(json.data.length, 2); // Les 2 paiements (4000 et 6000)
      assert.strictEqual(json.data[0].invoice_id, invoice1EmiseId);
    });

    it('un usager citoyen est interdit de consulter les règlements d\'une facture d\'un tiers (403)', async () => {
      // Citoyen 2 essaie de consulter les paiements de la facture de Citoyen 1
      const req = new NextRequest(
        `http://localhost:3000/api/payments?invoiceId=${invoice1EmiseId}`,
        {
          headers: { Authorization: `Bearer ${citoyen2Token}` },
        }
      );

      const res = await getPaymentsRoute(req);
      assert.strictEqual(res.status, 403);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /Accès refusé/);
    });

    it('un usager citoyen sans invoiceId reçoit une erreur 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments', {
        headers: { Authorization: `Bearer ${citoyen1Token}` },
      });

      const res = await getPaymentsRoute(req);
      assert.strictEqual(res.status, 400);
    });

    it('un gestionnaire peut consulter la liste des règlements d\'une facture ou tous les règlements', async () => {
      // Filtré par facture
      const reqByInvoice = new NextRequest(
        `http://localhost:3000/api/payments?invoiceId=${invoice1EmiseId}`,
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        }
      );
      const resByInvoice = await getPaymentsRoute(reqByInvoice);
      assert.strictEqual(resByInvoice.status, 200);

      // Sans filtre
      const reqAll = new NextRequest('http://localhost:3000/api/payments', {
        headers: { Authorization: `Bearer ${gestionnaireToken}` },
      });
      const resAll = await getPaymentsRoute(reqAll);
      assert.strictEqual(resAll.status, 200);
      const jsonAll = await resAll.json();
      assert.ok(jsonAll.data.length >= 2);
    });
  });

  describe('3. Consultation par identifiant (GET /api/payments/:id)', () => {
    it('un usager citoyen peut consulter le détail de son propre règlement (200)', async () => {
      const paymentId = createdPaymentIds[0];
      const req = new NextRequest(`http://localhost:3000/api/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${citoyen1Token}` },
      });

      const res = await getPaymentByIdRoute(req, {
        params: Promise.resolve({ id: paymentId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, paymentId);
    });

    it('un usager citoyen est rejeté (403) s\'il tente de consulter le règlement d\'un tiers', async () => {
      const paymentId = createdPaymentIds[0]; // Appartient à Citoyen 1
      const req = new NextRequest(`http://localhost:3000/api/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${citoyen2Token}` },
      });

      const res = await getPaymentByIdRoute(req, {
        params: Promise.resolve({ id: paymentId }),
      });
      assert.strictEqual(res.status, 403);
    });
  });
});
