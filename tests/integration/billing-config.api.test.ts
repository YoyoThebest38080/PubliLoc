/**
 * =============================================================================
 * Tests d'Intégration API : Configuration Facturation & Paiement (/api/billing-config)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Lecture (GET) et modification (PATCH) strictement réservées à ADMINISTRATEUR
 * - Rejet à 403 pour les rôles GESTIONNAIRE et CITOYEN
 * - Rejet à 401 si non authentifié
 * - Rejet à 400 si facturation_electronique_active = true avec pdp_configuration vide
 * - Succès avec warning si paiement_en_ligne_actif = false et suivi_paiements_actif = false
 * - Traçabilité réglementaire dans audit_logs (ACTION_ADMIN / CONFIGURATION)
 * - Restauration garantie de l'état initial de commune_config (id = 1)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  GET as getBillingConfigRoute,
  PATCH as patchBillingConfigRoute,
} from '../../app/api/billing-config/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { BillingConfigEntity } from '../../src/backend/modules/billing-config/billing-config.types';

describe('Billing Config API Integration Tests (/api/billing-config)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.billing.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.billing.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.billing.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];
  let originalConfig: BillingConfigEntity;

  before(async () => {
    // 1. Sauvegarde de l'état initial de commune_config (id = 1)
    const initialRes = await query<BillingConfigEntity>(
      `SELECT 
         id, 
         paiement_en_ligne_actif, 
         suivi_paiements_actif, 
         facturation_electronique_active, 
         pdp_configuration, 
         updated_at, 
         updated_by_user_id 
       FROM commune_config 
       WHERE id = 1;`
    );
    assert.ok(initialRes.rows[0], 'La ligne commune_config (id = 1) doit exister');
    originalConfig = { ...initialRes.rows[0] };

    // 2. Création de l'utilisateur ADMINISTRATEUR
    const adminRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [adminEmail, USER_ROLES.ADMINISTRATEUR]
    );
    adminUserId = adminRes.rows[0].id;
    createdUserIds.push(adminUserId);
    adminToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    // 3. Création de l'utilisateur GESTIONNAIRE
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [gestEmail, USER_ROLES.GESTIONNAIRE]
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: gestEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 4. Création de l'utilisateur CITOYEN
    const citoyenRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN]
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
    // 1. Restauration exacte de commune_config (id = 1)
    if (originalConfig) {
      await query(
        `UPDATE commune_config
         SET paiement_en_ligne_actif = $1,
             suivi_paiements_actif = $2,
             facturation_electronique_active = $3,
             pdp_configuration = $4,
             updated_by_user_id = $5
         WHERE id = 1;`,
        [
          originalConfig.paiement_en_ligne_actif,
          originalConfig.suivi_paiements_actif,
          originalConfig.facturation_electronique_active,
          JSON.stringify(originalConfig.pdp_configuration || {}),
          originalConfig.updated_by_user_id || null,
        ]
      );
    }

    // 2. Suppression des utilisateurs de test
    if (createdUserIds.length > 0) {
      await query(
        `DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[]);`,
        [createdUserIds]
      );
      await query(
        `DELETE FROM users WHERE id = ANY($1::uuid[]);`,
        [createdUserIds]
      );
    }

    await closePool();
  });

  // ===========================================================================
  // TESTS : GET /api/billing-config
  // ===========================================================================

  it('GET /api/billing-config : 200 Succès pour un ADMINISTRATEUR', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });

    const res = await getBillingConfigRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data);
    assert.strictEqual(typeof body.data.paiement_en_ligne_actif, 'boolean');
    assert.strictEqual(typeof body.data.suivi_paiements_actif, 'boolean');
    assert.strictEqual(typeof body.data.facturation_electronique_active, 'boolean');
    assert.ok(typeof body.data.pdp_configuration === 'object');
  });

  it('GET /api/billing-config : 403 Rejet pour un GESTIONNAIRE', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
      },
    });

    const res = await getBillingConfigRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('GET /api/billing-config : 403 Rejet pour un CITOYEN', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${citoyenToken}`,
      },
    });

    const res = await getBillingConfigRoute(req);
    assert.strictEqual(res.status, 403);
  });

  it('GET /api/billing-config : 401 Rejet sans authentification', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'GET',
    });

    const res = await getBillingConfigRoute(req);
    assert.strictEqual(res.status, 401);
  });

  // ===========================================================================
  // TESTS : PATCH /api/billing-config
  // ===========================================================================

  it('PATCH /api/billing-config : 403 Rejet pour un GESTIONNAIRE', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${gestionnaireToken}`,
      },
      body: JSON.stringify({
        paiement_en_ligne_actif: true,
      }),
    });

    const res = await patchBillingConfigRoute(req);
    assert.strictEqual(res.status, 403);
  });

  it('PATCH /api/billing-config : 422 Rejet de validation avec corps vide ({})', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({}),
    });

    const res = await patchBillingConfigRoute(req);
    assert.strictEqual(res.status, 422);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('PATCH /api/billing-config : 400 Rejet de facturation_electronique_active si pdp_configuration est vide', async () => {
    // S'assurer que pdp_configuration est vide d'abord
    await query(
      `UPDATE commune_config SET pdp_configuration = '{}'::jsonb, facturation_electronique_active = false WHERE id = 1;`
    );

    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        facturation_electronique_active: true,
      }),
    });

    const res = await patchBillingConfigRoute(req);
    assert.strictEqual(res.status, 400);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(
      body.error?.message || '',
      /activation de la facturation électronique est impossible avec une configuration PDP vide/i
    );
  });

  it('PATCH /api/billing-config : 200 Succès de mise à jour avec facturation_electronique_active et pdp_configuration', async () => {
    const pdpPayload = {
      plateforme: 'CHORUS_PRO',
      siretPdp: '12345678901234',
      cleApi: 'SEC-API-2026',
    };

    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        facturation_electronique_active: true,
        pdp_configuration: pdpPayload,
      }),
    });

    const res = await patchBillingConfigRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.facturation_electronique_active, true);
    assert.deepStrictEqual(body.data.pdp_configuration, pdpPayload);
    assert.strictEqual(body.warning, undefined);
  });

  it('PATCH /api/billing-config : 200 Succès avec avertissement (warning) quand paiement et suivi sont tous deux inactifs', async () => {
    const req = new NextRequest('http://localhost:3000/api/billing-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        paiement_en_ligne_actif: false,
        suivi_paiements_actif: false,
      }),
    });

    const res = await patchBillingConfigRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.paiement_en_ligne_actif, false);
    assert.strictEqual(body.data.suivi_paiements_actif, false);
    assert.ok(body.warning, 'Le corps de réponse JSON doit inclure un avertissement');
    assert.match(body.warning, /aucune traçabilité des paiements ne sera alors assurée/i);
  });

  it('Vérification Traçabilité : l’action administrative est enregistrée dans audit_logs', async () => {
    const auditRes = await query<{
      action: string;
      entite_type: string;
      entite_id: string;
      user_id: string;
      details: Record<string, unknown>;
    }>(
      `SELECT action, entite_type, entite_id, user_id, details
       FROM audit_logs
       WHERE action = 'ACTION_ADMIN' AND entite_type = 'CONFIGURATION' AND entite_id = '1'
       ORDER BY created_at DESC
       LIMIT 1;`
    );

    assert.ok(auditRes.rows.length > 0, 'Une entrée dans audit_logs doit avoir été enregistrée');
    const log = auditRes.rows[0];
    assert.strictEqual(log.action, 'ACTION_ADMIN');
    assert.strictEqual(log.entite_type, 'CONFIGURATION');
    assert.strictEqual(log.entite_id, '1');
    assert.strictEqual(log.user_id, adminUserId);
    assert.strictEqual(log.details.action, 'UPDATE_BILLING_CONFIG');
  });
});
