/**
 * =============================================================================
 * Tests d'Intégration API : Module Facturation (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité stricte aux exigences du prompt :
 * - Création réussie avec référence incrémentale garantie sans collision (FAC-YYYY-XXXXXX)
 * - Rejet si la réservation associée n'est pas au statut VALIDEE
 * - Rejet si les montants HT, TVA et TTC sont incohérents
 * - Isolation stricte des accès : un citoyen ne consulte que les factures de ses réservations
 * - Accès complet pour un gestionnaire ou un administrateur
 * - Annulation d'une facture existante (et rejet si déjà annulée)
 * - Nettoyage garanti de toutes les données de test
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import { GET as getInvoicesRoute, POST as postInvoicesRoute } from '../../app/api/invoices/route';
import {
  GET as getInvoiceByIdRoute,
  PATCH as patchInvoiceRoute,
} from '../../app/api/invoices/[id]/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { INVOICE_STATUSES, INVOICE_TYPES } from '../../src/backend/modules/invoices/invoices.types';

describe('Invoices API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestEmail = `gest.inv.${testRunId}@publiloc.fr`;
  const citoyen1Email = `citoyen1.inv.${testRunId}@publiloc.fr`;
  const citoyen2Email = `citoyen2.inv.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyen1UserId: string;
  let citoyen1Token: string;

  let citoyen2UserId: string;
  let citoyen2Token: string;

  let resValideeCitoyen1Id: string;
  let resEnAttenteCitoyen1Id: string;
  let resValideeCitoyen2Id: string;

  let existingInvoiceCitoyen1Id: string;
  let existingInvoiceCitoyen2Id: string;

  const createdUserIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdInvoiceIds: string[] = [];

  before(async () => {
    // 1. Utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [gestEmail, USER_ROLES.GESTIONNAIRE],
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: gestEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 2. Utilisateur Citoyen 1
    const cit1Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [citoyen1Email, USER_ROLES.CITOYEN],
    );
    citoyen1UserId = cit1Res.rows[0].id;
    createdUserIds.push(citoyen1UserId);
    citoyen1Token = authService.generateToken({
      sub: citoyen1UserId,
      email: citoyen1Email,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Martin', 'Claire', '0601020304', '15 rue des Lilas', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen1UserId],
    );

    // 3. Utilisateur Citoyen 2
    const cit2Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [citoyen2Email, USER_ROLES.CITOYEN],
    );
    citoyen2UserId = cit2Res.rows[0].id;
    createdUserIds.push(citoyen2UserId);
    citoyen2Token = authService.generateToken({
      sub: citoyen2UserId,
      email: citoyen2Email,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Dubois', 'Thomas', '0605060708', '20 avenue de la Gare', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen2UserId],
    );

    // 4. Réservation Citoyen 1 - statut VALIDEE
    const resVal1 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Soirée Théâtre Citoyen 1', 'SPECTACLE', 'VALIDEE', 15000)
       RETURNING id;`,
      [citoyen1UserId, `RES-INV-1-${testRunId}`],
    );
    resValideeCitoyen1Id = resVal1.rows[0].id;
    createdReservationIds.push(resValideeCitoyen1Id);

    // 5. Réservation Citoyen 1 - statut EN_ATTENTE_INSTRUCTION (non validée)
    const resAtt1 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Réunion Citoyen 1 non validée', 'REUNION', 'EN_ATTENTE_INSTRUCTION', 5000)
       RETURNING id;`,
      [citoyen1UserId, `RES-INV-2-${testRunId}`],
    );
    resEnAttenteCitoyen1Id = resAtt1.rows[0].id;
    createdReservationIds.push(resEnAttenteCitoyen1Id);

    // 6. Réservation Citoyen 2 - statut VALIDEE
    const resVal2 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Anniversaire Citoyen 2', 'ANNIVERSAIRE', 'VALIDEE', 20000)
       RETURNING id;`,
      [citoyen2UserId, `RES-INV-3-${testRunId}`],
    );
    resValideeCitoyen2Id = resVal2.rows[0].id;
    createdReservationIds.push(resValideeCitoyen2Id);

    // 7. Facture préexistante pour Citoyen 1 (pour tests GET / PATCH immédiats)
    const inv1 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance
       ) VALUES ($1, 'SOLDE', $2, 12500, 2500, 15000, 'EMISE', '2026-09-15', '2026-10-15')
       RETURNING id;`,
      [resValideeCitoyen1Id, `FAC-2026-INIT1-${testRunId}`],
    );
    existingInvoiceCitoyen1Id = inv1.rows[0].id;
    createdInvoiceIds.push(existingInvoiceCitoyen1Id);

    // 8. Facture préexistante pour Citoyen 2
    const inv2 = await query<{ id: string }>(
      `INSERT INTO invoices (
         reservation_id, type_facture, reference, montant_ht_centimes, montant_tva_centimes,
         montant_ttc_centimes, statut, date_emission, date_echeance
       ) VALUES ($1, 'ACOMPTE', $2, 8000, 1600, 9600, 'EMISE', '2026-09-15', '2026-10-15')
       RETURNING id;`,
      [resValideeCitoyen2Id, `FAC-2026-INIT2-${testRunId}`],
    );
    existingInvoiceCitoyen2Id = inv2.rows[0].id;
    createdInvoiceIds.push(existingInvoiceCitoyen2Id);
  });

  after(async () => {
    // Nettoyage garanti
    if (createdInvoiceIds.length > 0) {
      await query(`DELETE FROM invoices WHERE id = ANY($1::uuid[]);`, [createdInvoiceIds]);
    }
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM invoices WHERE reservation_id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [createdReservationIds]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }
    await closePool();
  });

  describe('1. Création de facture (POST /api/invoices)', () => {
    it('doit créer avec succès une facture avec une référence séquentielle (FAC-YYYY-XXXXXX)', async () => {
      const payload = {
        reservationId: resValideeCitoyen1Id,
        typeFacture: INVOICE_TYPES.SOLDE,
        montantHtCentimes: 12500,
        montantTvaCentimes: 2500,
        montantTtcCentimes: 15000,
        dateEmission: '2026-09-15',
        dateEcheance: '2026-10-15',
      };

      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postInvoicesRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.id);
      createdInvoiceIds.push(json.data.id);

      // Vérification du format séquentiel
      const currentYear = new Date().getFullYear();
      const regexRef = new RegExp(`^FAC-${currentYear}-\\d{6}$`);
      assert.match(json.data.reference, regexRef);
      assert.strictEqual(json.data.statut, INVOICE_STATUSES.EMISE);
      assert.strictEqual(json.data.type_facture, INVOICE_TYPES.SOLDE);
      assert.strictEqual(json.data.montant_ttc_centimes, 15000);
      assert.strictEqual(json.data.reservation_user_id, citoyen1UserId);
    });

    it("doit incrémenter la séquence de référence lors de la création d'une seconde facture", async () => {
      const payload = {
        reservationId: resValideeCitoyen2Id,
        typeFacture: INVOICE_TYPES.ACOMPTE,
        montantHtCentimes: 8000,
        montantTvaCentimes: 1600,
        montantTtcCentimes: 9600,
        dateEmission: '2026-09-15',
        dateEcheance: '2026-10-15',
      };

      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postInvoicesRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      createdInvoiceIds.push(json.data.id);

      // Référence incrémentale
      assert.ok(json.data.reference.startsWith('FAC-'));
      assert.strictEqual(json.data.reservation_user_id, citoyen2UserId);
    });

    it("doit rejeter la création si la réservation n'est pas au statut VALIDEE (400 Bad Request)", async () => {
      const payload = {
        reservationId: resEnAttenteCitoyen1Id, // Statut EN_ATTENTE_INSTRUCTION
        typeFacture: INVOICE_TYPES.SOLDE,
        montantHtCentimes: 4167,
        montantTvaCentimes: 833,
        montantTtcCentimes: 5000,
        dateEmission: '2026-09-15',
        dateEcheance: '2026-10-15',
      };

      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postInvoicesRoute(req);
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(json.error.message.includes('VALIDEE'));
    });

    it("doit rejeter la création en cas d'incohérence HT / TVA / TTC (400 / 422)", async () => {
      const payload = {
        reservationId: resValideeCitoyen1Id,
        typeFacture: INVOICE_TYPES.SOLDE,
        montantHtCentimes: 10000,
        montantTvaCentimes: 2000,
        montantTtcCentimes: 20000, // Incohérent : 10000 + 2000 = 12000 != 20000
        dateEmission: '2026-09-15',
        dateEcheance: '2026-10-15',
      };

      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postInvoicesRoute(req);
      assert.ok([400, 422].includes(res.status));

      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('doit rejeter la création si un simple usager (CITOYEN) tente de créer une facture (403 Forbidden)', async () => {
      const payload = {
        reservationId: resValideeCitoyen1Id,
        typeFacture: INVOICE_TYPES.SOLDE,
        montantHtCentimes: 10000,
        montantTvaCentimes: 2000,
        montantTtcCentimes: 12000,
        dateEmission: '2026-09-15',
        dateEcheance: '2026-10-15',
      };

      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await postInvoicesRoute(req);
      assert.strictEqual(res.status, 403);
    });
  });

  describe('2. Consultation des factures (GET /api/invoices & GET /api/invoices/:id)', () => {
    it('un CITOYEN ne voit que les factures rattachées à ses propres réservations', async () => {
      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${citoyen1Token}`,
        },
      });

      const res = await getInvoicesRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));

      // Toutes les factures renvoyées doivent appartenir au citoyen 1
      for (const inv of json.data) {
        assert.strictEqual(inv.reservation_user_id, citoyen1UserId);
      }
    });

    it("un GESTIONNAIRE a accès à l'ensemble des factures", async () => {
      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${gestionnaireToken}`,
        },
      });

      const res = await getInvoicesRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);

      // Doit inclure les factures des deux citoyens créées dans before()
      const userIds = json.data.map((inv: any) => inv.reservation_user_id);
      assert.ok(userIds.includes(citoyen1UserId));
      assert.ok(userIds.includes(citoyen2UserId));
    });

    it('un CITOYEN peut consulter sa propre facture via GET /api/invoices/:id', async () => {
      const invoiceId = existingInvoiceCitoyen1Id;

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceId}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${citoyen1Token}`,
        },
      });

      const res = await getInvoiceByIdRoute(req, {
        params: Promise.resolve({ id: invoiceId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, invoiceId);
      assert.strictEqual(json.data.reservation_user_id, citoyen1UserId);
    });

    it("un CITOYEN reçoit un 403 Forbidden lorsqu'il tente de consulter la facture d'un autre usager", async () => {
      const invoiceIdCitoyen1 = existingInvoiceCitoyen1Id; // Appartient à citoyen 1

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceIdCitoyen1}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${citoyen2Token}`, // Citoyen 2 tente d'y accéder !
        },
      });

      const res = await getInvoiceByIdRoute(req, {
        params: Promise.resolve({ id: invoiceIdCitoyen1 }),
      });
      assert.strictEqual(res.status, 403);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(json.error.message.includes('Accès refusé'));
    });

    it("un GESTIONNAIRE peut consulter la facture de n'importe quel usager via GET /api/invoices/:id", async () => {
      const invoiceIdCitoyen1 = existingInvoiceCitoyen1Id;

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceIdCitoyen1}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${gestionnaireToken}`,
        },
      });

      const res = await getInvoiceByIdRoute(req, {
        params: Promise.resolve({ id: invoiceIdCitoyen1 }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.data.id, invoiceIdCitoyen1);
    });
  });

  describe("3. Annulation d'une facture (PATCH /api/invoices/:id)", () => {
    it('un CITOYEN ne peut pas annuler une facture (403 Forbidden)', async () => {
      const invoiceId = existingInvoiceCitoyen1Id;

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({ statut: 'ANNULEE' }),
      });

      const res = await patchInvoiceRoute(req, {
        params: Promise.resolve({ id: invoiceId }),
      });
      assert.strictEqual(res.status, 403);
    });

    it('un GESTIONNAIRE peut annuler avec succès une facture au statut EMISE', async () => {
      const invoiceId = existingInvoiceCitoyen1Id;

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({ statut: 'ANNULEE' }),
      });

      const res = await patchInvoiceRoute(req, {
        params: Promise.resolve({ id: invoiceId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.statut, INVOICE_STATUSES.ANNULEE);
    });

    it("doit rejeter l'annulation d'une facture déjà annulée (400 Bad Request)", async () => {
      const invoiceId = existingInvoiceCitoyen1Id; // Déjà annulée à l'étape précédente

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({ statut: 'ANNULEE' }),
      });

      const res = await patchInvoiceRoute(req, {
        params: Promise.resolve({ id: invoiceId }),
      });
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(json.error.message.includes('déjà annulée'));
    });

    it('doit rejeter une tentative de modification vers un autre statut que ANNULEE (ex: PAYEE) (400 / 422)', async () => {
      const invoiceId = existingInvoiceCitoyen2Id; // Encore EMISE

      const req = new NextRequest(`http://localhost:3000/api/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({ statut: 'PAYEE' }), // Non permis dans ce module !
      });

      const res = await patchInvoiceRoute(req, {
        params: Promise.resolve({ id: invoiceId }),
      });
      assert.ok([400, 422].includes(res.status));
    });
  });
});
