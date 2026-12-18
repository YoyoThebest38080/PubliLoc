/**
 * =============================================================================
 * Tests d'Intégration API : Gabarit de Facturation (/api/invoice-template)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Lecture réussie (GET) pour GESTIONNAIRE et ADMINISTRATEUR
 * - Modification réussie (PATCH) par un ADMINISTRATEUR
 * - Rejet à 403 d'une modification (PATCH) par un GESTIONNAIRE
 * - Rejet d'un SIRET mal formé
 * - Rejet d'un logoDocumentId inexistant
 * - Restauration garantie de l'état initial de invoice_template_config
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  GET as getInvoiceTemplateRoute,
  PATCH as patchInvoiceTemplateRoute,
} from '../../app/api/invoice-template/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { InvoiceTemplateConfigEntity } from '../../src/backend/modules/invoice-template/invoice-template.types';

describe('Invoice Template API Integration Tests (/api/invoice-template)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.template.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.template.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.template.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];
  let originalTemplateState: InvoiceTemplateConfigEntity;

  before(async () => {
    // 1. Sauvegarde de l'état initial de la configuration du gabarit (id = 1)
    const currentRes = await query<InvoiceTemplateConfigEntity>(
      'SELECT * FROM invoice_template_config WHERE id = 1 LIMIT 1;',
    );
    assert.ok(currentRes.rows[0], 'Le gabarit de facturation (id = 1) doit exister initialement');
    originalTemplateState = { ...currentRes.rows[0] };

    // 2. Création d'un utilisateur ADMINISTRATEUR
    const adminRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [adminEmail, USER_ROLES.ADMINISTRATEUR],
    );
    adminUserId = adminRes.rows[0].id;
    createdUserIds.push(adminUserId);
    adminToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    // 3. Création d'un utilisateur GESTIONNAIRE
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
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

    // 4. Création d'un utilisateur CITOYEN
    const citoyenRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN],
    );
    citoyenUserId = citoyenRes.rows[0].id;
    createdUserIds.push(citoyenUserId);
    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;
  });

  after(async () => {
    // Restauration de l'état initial du gabarit de facturation
    if (originalTemplateState) {
      await query(
        `UPDATE invoice_template_config
         SET nom_entite = $1,
             adresse_ligne1 = $2,
             adresse_ligne2 = $3,
             code_postal = $4,
             ville = $5,
             siret = $6,
             email_contact = $7,
             telephone_contact = $8,
             iban_masque = $9,
             mentions_legales_pied_page = $10,
             logo_document_id = $11,
             updated_at = $12
         WHERE id = 1;`,
        [
          originalTemplateState.nom_entite,
          originalTemplateState.adresse_ligne1,
          originalTemplateState.adresse_ligne2,
          originalTemplateState.code_postal,
          originalTemplateState.ville,
          originalTemplateState.siret,
          originalTemplateState.email_contact,
          originalTemplateState.telephone_contact,
          originalTemplateState.iban_masque,
          originalTemplateState.mentions_legales_pied_page,
          originalTemplateState.logo_document_id,
          originalTemplateState.updated_at,
        ],
      );
    }

    // Suppression des utilisateurs de test et journaux d'audit
    if (createdUserIds.length > 0) {
      await query('DELETE FROM audit_logs WHERE user_id = ANY($1)', [createdUserIds]);
      await query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    }

    await closePool();
  });

  // ---------------------------------------------------------------------------
  // TESTS GET /api/invoice-template
  // ---------------------------------------------------------------------------
  it('GET /api/invoice-template : lecture réussie pour un GESTIONNAIRE', async () => {
    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
        'x-correlation-id': 'test-read-gest-cid',
      },
    });

    const res = await getInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, 1);
    assert.ok(typeof body.data.nomEntite === 'string');
    assert.ok(typeof body.data.siret === 'string');
    assert.strictEqual(body.data.siret.length, 14);
    assert.ok(body.data.adresseLigne1);
    assert.ok(body.data.codePostal);
    assert.ok(body.data.ville);
  });

  it('GET /api/invoice-template : lecture réussie pour un ADMINISTRATEUR', async () => {
    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });

    const res = await getInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, 1);
  });

  it('GET /api/invoice-template : rejet à 401 si non authentifié', async () => {
    const req = new NextRequest('http://localhost:3000/api/invoice-template');

    const res = await getInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 401);
  });

  it('GET /api/invoice-template : rejet à 403 pour un usager CITOYEN', async () => {
    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      headers: {
        Authorization: `Bearer ${citoyenToken}`,
      },
    });

    const res = await getInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 403);
  });

  // ---------------------------------------------------------------------------
  // TESTS PATCH /api/invoice-template
  // ---------------------------------------------------------------------------
  it('PATCH /api/invoice-template : modification réussie par un ADMINISTRATEUR', async () => {
    const updatePayload = {
      nomEntite: 'Mairie de L’Isle-d’Abeau (Service Régie)',
      adresseLigne1: '12 Rue de l’Hôtel de Ville',
      adresseLigne2: 'CS 80012',
      codePostal: '38081',
      ville: 'L’Isle-d’Abeau Cedex',
      siret: '21380193400010',
      emailContact: 'regie.recettes@mairie-ida.fr',
      telephoneContact: '04 74 18 20 10',
      ibanMasque: 'FR76 1234 **** **** **** 9876',
      mentionsLegalesPiedPage: 'Régie de recettes municipale habilitée par arrêté du Maire.',
    };

    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updatePayload),
    });

    const res = await patchInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.nomEntite, 'Mairie de L’Isle-d’Abeau (Service Régie)');
    assert.strictEqual(body.data.adresseLigne2, 'CS 80012');
    assert.strictEqual(body.data.emailContact, 'regie.recettes@mairie-ida.fr');
    assert.strictEqual(body.data.ibanMasque, 'FR76 1234 **** **** **** 9876');
    assert.strictEqual(
      body.data.mentionsLegalesPiedPage,
      'Régie de recettes municipale habilitée par arrêté du Maire.',
    );

    // Vérification directe en base
    const dbCheck = await query<InvoiceTemplateConfigEntity>(
      'SELECT * FROM invoice_template_config WHERE id = 1;',
    );
    assert.strictEqual(dbCheck.rows[0].nom_entite, 'Mairie de L’Isle-d’Abeau (Service Régie)');
    assert.strictEqual(dbCheck.rows[0].email_contact, 'regie.recettes@mairie-ida.fr');
  });

  it('PATCH /api/invoice-template : rejet à 403 d’une modification par un GESTIONNAIRE', async () => {
    const updatePayload = {
      nomEntite: 'Tentative Modification Gestionnaire Non Autorisée',
    };

    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updatePayload),
    });

    const res = await patchInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Accès refusé/);
  });

  it('PATCH /api/invoice-template : rejet d’un SIRET mal formé (non conforme 14 chiffres)', async () => {
    const invalidPayloads = [
      { siret: '12345' }, // Trop court
      { siret: '2138019340001A' }, // Caractères alphanumériques
      { siret: '123456789012345' }, // 15 chiffres
    ];

    for (const payload of invalidPayloads) {
      const req = new NextRequest('http://localhost:3000/api/invoice-template', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const res = await patchInvoiceTemplateRoute(req);
      assert.strictEqual(res.status, 422);

      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
    }
  });

  it('PATCH /api/invoice-template : rejet d’un logoDocumentId inexistant dans la table documents', async () => {
    const nonExistentDocId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

    const req = new NextRequest('http://localhost:3000/api/invoice-template', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        logoDocumentId: nonExistentDocId,
      }),
    });

    const res = await patchInvoiceTemplateRoute(req);
    assert.strictEqual(res.status, 400);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /Le document spécifié pour le logo .* est introuvable\. Veuillez téléverser le document au préalable/,
    );
  });
});
