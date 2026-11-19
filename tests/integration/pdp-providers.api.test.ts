/**
 * =============================================================================
 * Tests d'Intégration API : Plateformes PDP (/api/pdp-providers)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Liste et lecture (GET) strictement réservées à ADMINISTRATEUR
 * - Activation réussie (PATCH) avec configuration renseignée
 * - Rejet de l'activation (PATCH) avec configuration vide
 * - Rejet à 403 pour un GESTIONNAIRE et un CITOYEN
 * - Traçabilité réglementaire dans audit_logs
 * - Restauration garantie de l'état de la table pdp_providers
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import { GET as getPdpProvidersRoute } from '../../app/api/pdp-providers/route';
import {
  GET as getPdpProviderByIdRoute,
  PATCH as patchPdpProviderRoute,
} from '../../app/api/pdp-providers/[id]/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { PdpProviderEntity } from '../../src/backend/modules/pdp-providers/pdp-providers.types';
import {
  decryptSecret,
  isEncrypted,
} from '../../src/backend/utils/encryption';

describe('PDP Providers API Integration Tests (/api/pdp-providers)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.pdp.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.pdp.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.pdp.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];
  let originalProviders: PdpProviderEntity[] = [];
  let chorusProviderId: string;
  const originalEncryptionKey = process.env.APP_ENCRYPTION_KEY;

  before(async () => {
    process.env.APP_ENCRYPTION_KEY =
      process.env.APP_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    // 1. Sauvegarde de l'état initial des plateformes PDP
    const providersRes = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers ORDER BY code ASC;'
    );
    originalProviders = providersRes.rows.map((r) => ({ ...r }));

    const chorus = originalProviders.find((p) => p.code === 'CHORUS_PRO');
    assert.ok(chorus, 'La plateforme CHORUS_PRO doit exister dans la base');
    chorusProviderId = chorus.id;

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
    // Restauration de l'état initial des plateformes PDP
    for (const provider of originalProviders) {
      await query(
        `UPDATE pdp_providers
         SET actif = $1,
             configuration = $2,
             updated_at = $3
         WHERE id = $4;`,
        [
          provider.actif,
          JSON.stringify(provider.configuration),
          provider.updated_at,
          provider.id,
        ]
      );
    }

    // Nettoyage des logs d'audit et utilisateurs créés
    if (createdUserIds.length > 0) {
      await query('DELETE FROM audit_logs WHERE user_id = ANY($1)', [createdUserIds]);
      await query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    }

    // Restauration de APP_ENCRYPTION_KEY
    if (originalEncryptionKey !== undefined) {
      process.env.APP_ENCRYPTION_KEY = originalEncryptionKey;
    } else {
      delete process.env.APP_ENCRYPTION_KEY;
    }

    await closePool();
  });

  // ---------------------------------------------------------------------------
  // TESTS GET /api/pdp-providers
  // ---------------------------------------------------------------------------
  it('GET /api/pdp-providers : liste réussie pour un ADMINISTRATEUR (avec 7 plateformes cibles)', async () => {
    const req = new NextRequest('http://localhost:3000/api/pdp-providers', {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-correlation-id': 'test-get-pdp-cid',
      },
    });

    const res = await getPdpProvidersRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.strictEqual(body.data.length, 7);

    // Chorus Pro en première position
    assert.strictEqual(body.data[0].code, 'CHORUS_PRO');
    assert.strictEqual(
      body.data[0].libelle,
      'Chorus Pro (Portail Public de Facturation / PPF)'
    );

    const codes = body.data.map((p: { code: string }) => p.code);
    assert.ok(codes.includes('SERES'));
    assert.ok(codes.includes('PENNYLANE'));
    assert.ok(codes.includes('TIIME'));
    assert.ok(codes.includes('SELLSY'));
    assert.ok(codes.includes('INDY'));
    assert.ok(codes.includes('ODOO'));
  });

  it('GET /api/pdp-providers : rejet à 403 pour un GESTIONNAIRE (protection des secrets)', async () => {
    const req = new NextRequest('http://localhost:3000/api/pdp-providers', {
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
      },
    });

    const res = await getPdpProvidersRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Accès refusé/);
  });

  it('GET /api/pdp-providers : rejet à 403 pour un usager CITOYEN', async () => {
    const req = new NextRequest('http://localhost:3000/api/pdp-providers', {
      headers: {
        Authorization: `Bearer ${citoyenToken}`,
      },
    });

    const res = await getPdpProvidersRoute(req);
    assert.strictEqual(res.status, 403);
  });

  it('GET /api/pdp-providers : rejet à 401 si non authentifié', async () => {
    const req = new NextRequest('http://localhost:3000/api/pdp-providers');

    const res = await getPdpProvidersRoute(req);
    assert.strictEqual(res.status, 401);
  });

  // ---------------------------------------------------------------------------
  // TESTS GET /api/pdp-providers/:id
  // ---------------------------------------------------------------------------
  it('GET /api/pdp-providers/:id : consultation détaillée réussie pour un ADMINISTRATEUR', async () => {
    const req = new NextRequest(`http://localhost:3000/api/pdp-providers/${chorusProviderId}`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });

    const res = await getPdpProviderByIdRoute(req, {
      params: Promise.resolve({ id: chorusProviderId }),
    });
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, chorusProviderId);
    assert.strictEqual(body.data.code, 'CHORUS_PRO');
  });

  // ---------------------------------------------------------------------------
  // TESTS PATCH /api/pdp-providers/:id
  // ---------------------------------------------------------------------------
  it('PATCH /api/pdp-providers/:id : rejet de l’activation avec configuration vide ({})', async () => {
    const req = new NextRequest(`http://localhost:3000/api/pdp-providers/${chorusProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {},
      }),
    });

    const res = await patchPdpProviderRoute(req, {
      params: Promise.resolve({ id: chorusProviderId }),
    });

    assert.strictEqual(res.status, 400);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /L'activation de la plateforme de facturation .* est impossible avec une configuration vide/
    );
  });

  it('PATCH /api/pdp-providers/:id : activation réussie avec configuration Chorus Pro complète et traçabilité audit_logs', async () => {
    const validChorusConfig = {
      environnement: 'sandbox',
      clientId: 'piste_client_id_test_999',
      clientSecret: 'piste_client_secret_test_xyz',
      identifiantTechnique: 'TECH_TEST_CPRO',
      motDePasseTechnique: 'TECH_TEST_MDP_SECRET',
      siret: '21380193400010',
    };

    const req = new NextRequest(`http://localhost:3000/api/pdp-providers/${chorusProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: validChorusConfig,
      }),
    });

    const res = await patchPdpProviderRoute(req, {
      params: Promise.resolve({ id: chorusProviderId }),
    });

    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, chorusProviderId);
    assert.strictEqual(body.data.actif, true);
    // Secrets masqués dans la réponse API
    assert.strictEqual(body.data.configuration.clientSecret, '••••••••');
    assert.strictEqual(body.data.configuration.motDePasseTechnique, '••••••••');
    assert.strictEqual(body.data.configuration.clientId, 'piste_client_id_test_999');

    // Vérification en base de données : secrets chiffrés au repos (enc:v1:) et non secrets lisibles
    const dbRes = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [chorusProviderId]
    );
    assert.strictEqual(dbRes.rows[0].actif, true);
    const dbClientSecret = dbRes.rows[0].configuration.clientSecret as string;
    const dbMdpTech = dbRes.rows[0].configuration.motDePasseTechnique as string;
    assert.ok(isEncrypted(dbClientSecret), 'clientSecret Chorus Pro doit être chiffré (enc:v1:)');
    assert.ok(isEncrypted(dbMdpTech), 'motDePasseTechnique Chorus Pro doit être chiffré (enc:v1:)');
    assert.strictEqual(decryptSecret(dbClientSecret), 'piste_client_secret_test_xyz');
    assert.strictEqual(decryptSecret(dbMdpTech), 'TECH_TEST_MDP_SECRET');
    assert.strictEqual(dbRes.rows[0].configuration.clientId, 'piste_client_id_test_999');
    assert.strictEqual(dbRes.rows[0].configuration.siret, '21380193400010');

    // Vérification de la traçabilité dans audit_logs
    const auditRes = await query<{ action: string; entite_type: string; entite_id: string }>(
      `SELECT action, entite_type, entite_id, details
       FROM audit_logs
       WHERE user_id = $1 AND entite_id = $2
       ORDER BY created_at DESC
       LIMIT 1;`,
      [adminUserId, chorusProviderId]
    );
    assert.strictEqual(auditRes.rows.length, 1);
    assert.strictEqual(auditRes.rows[0].action, 'ACTION_ADMIN');
    assert.strictEqual(auditRes.rows[0].entite_type, 'CONFIGURATION');
    assert.strictEqual(auditRes.rows[0].entite_id, chorusProviderId);
  });

  it('PATCH /api/pdp-providers/:id : rejet à 403 pour un GESTIONNAIRE', async () => {
    const req = new NextRequest(`http://localhost:3000/api/pdp-providers/${chorusProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: false,
      }),
    });

    const res = await patchPdpProviderRoute(req, {
      params: Promise.resolve({ id: chorusProviderId }),
    });

    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Accès refusé/);
  });

  it('PATCH /api/pdp-providers/:id : rejet de la modification de champs non autorisés comme le code', async () => {
    const req = new NextRequest(`http://localhost:3000/api/pdp-providers/${chorusProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: 'CHORUS_PRO_RENAMED',
      }),
    });

    const res = await patchPdpProviderRoute(req, {
      params: Promise.resolve({ id: chorusProviderId }),
    });

    assert.strictEqual(res.status, 422);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('PATCH puis GET : masquage des secrets sensibles (••••••••) et préservation lors de réémission', async () => {
    // Récupération de Pennylane
    const pennyRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'PENNYLANE';"
    );
    assert.ok(pennyRes.rows.length > 0, 'Le prestataire PENNYLANE doit exister');
    const pennyId = pennyRes.rows[0].id;

    const realApiKey = 'penny_super_confidential_key_12345';

    // 1. Mise à jour de Pennylane avec clé réelle
    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${pennyId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          apiKey: realApiKey,
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: pennyId }),
    });
    assert.strictEqual(patchRes.status, 200);

    const patchBody = await patchRes.json();
    assert.strictEqual(patchBody.success, true);
    assert.strictEqual(patchBody.data.configuration.apiKey, '••••••••');

    // Vérification en base : chiffré enc:v1: et déchiffrable
    const dbRes1 = await query<PdpProviderEntity>(
      'SELECT configuration FROM pdp_providers WHERE id = $1;',
      [pennyId]
    );
    const dbPennyKey1 = dbRes1.rows[0].configuration.apiKey as string;
    assert.ok(isEncrypted(dbPennyKey1));
    assert.strictEqual(decryptSecret(dbPennyKey1), realApiKey);

    // 2. GET /api/pdp-providers/:id masque également
    const getReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${pennyId}`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });
    const getRes = await getPdpProviderByIdRoute(getReq, {
      params: Promise.resolve({ id: pennyId }),
    });
    assert.strictEqual(getRes.status, 200);
    const getBody = await getRes.json();
    assert.strictEqual(getBody.data.configuration.apiKey, '••••••••');

    // 3. Réémission avec le masque '••••••••'
    const patchPreserveReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${pennyId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        configuration: {
          apiKey: '••••••••',
        },
      }),
    });
    const patchPreserveRes = await patchPdpProviderRoute(patchPreserveReq, {
      params: Promise.resolve({ id: pennyId }),
    });
    assert.strictEqual(patchPreserveRes.status, 200);

    // Vérification en base : le secret chiffré est conservé intact
    const dbRes2 = await query<PdpProviderEntity>(
      'SELECT configuration FROM pdp_providers WHERE id = $1;',
      [pennyId]
    );
    assert.strictEqual(dbRes2.rows[0].configuration.apiKey, dbPennyKey1);
    assert.strictEqual(decryptSecret(dbRes2.rows[0].configuration.apiKey as string), realApiKey);
  });

  // ---------------------------------------------------------------------------
  // TESTS REJET D'ACTIVATION DES PLATEFORMES NON RACCORDABLES (SERES, TIIME, INDY)
  // ---------------------------------------------------------------------------
  it('PATCH /api/pdp-providers/:id : rejet d’activation de SERES même avec un payload valide', async () => {
    const seresRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'SERES';"
    );
    assert.ok(seresRes.rows.length > 0, 'La plateforme SERES doit exister dans la base');
    const seresId = seresRes.rows[0].id;

    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${seresId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          environnement: 'recette',
          identifiantCompte: 'SERES-DOCAPOSTE-001',
          cleApi: 'secret_key_seres_test',
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: seresId }),
    });

    assert.strictEqual(patchRes.status, 400);
    const body = await patchRes.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /L'activation de la plateforme \[Seres .*\] est impossible : cette intégration n'est pas disponible pour le moment/
    );

    // Vérification en base : SERES reste inactif
    const dbCheck = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [seresId]
    );
    assert.strictEqual(dbCheck.rows[0].actif, false);
  });

  it('PATCH /api/pdp-providers/:id : rejet d’activation de TIIME même avec un payload valide', async () => {
    const tiimeRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'TIIME';"
    );
    assert.ok(tiimeRes.rows.length > 0, 'La plateforme TIIME doit exister dans la base');
    const tiimeId = tiimeRes.rows[0].id;

    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${tiimeId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          identifiantPartenaire: 'PARTNER-TIIME-42',
          jetonAcces: 'oauth2_token_tiime_999',
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: tiimeId }),
    });

    assert.strictEqual(patchRes.status, 400);
    const body = await patchRes.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /L'activation de la plateforme \[Tiime\] est impossible : cette intégration n'est pas disponible pour le moment/
    );

    // Vérification en base : TIIME reste inactif
    const dbCheck = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [tiimeId]
    );
    assert.strictEqual(dbCheck.rows[0].actif, false);
  });

  it('PATCH /api/pdp-providers/:id : rejet d’activation de INDY même avec un payload valide', async () => {
    const indyRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'INDY';"
    );
    assert.ok(indyRes.rows.length > 0, 'La plateforme INDY doit exister dans la base');
    const indyId = indyRes.rows[0].id;

    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${indyId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          jetonAcces: 'indy_secret_token_123',
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: indyId }),
    });

    assert.strictEqual(patchRes.status, 400);
    const body = await patchRes.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /L'activation de la plateforme \[Indy\] est impossible : cette intégration n'est pas disponible pour le moment/
    );

    // Vérification en base : INDY reste inactif
    const dbCheck = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [indyId]
    );
    assert.strictEqual(dbCheck.rows[0].actif, false);
  });

  // ---------------------------------------------------------------------------
  // TESTS NON-RÉGRESSION : ACTIVATION RÉUSSIE DE SELLSY ET ODOO
  // ---------------------------------------------------------------------------
  it('PATCH /api/pdp-providers/:id : non-régression sur l’activation de SELLSY avec configuration valide', async () => {
    const sellsyRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'SELLSY';"
    );
    assert.ok(sellsyRes.rows.length > 0, 'La plateforme SELLSY doit exister dans la base');
    const sellsyId = sellsyRes.rows[0].id;

    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${sellsyId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          typeAcces: 'personnel',
          clientId: 'sellsy_client_id_456',
          clientSecret: 'sellsy_secret_super_secure',
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: sellsyId }),
    });

    assert.strictEqual(patchRes.status, 200);
    const body = await patchRes.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.actif, true);
    assert.strictEqual(body.data.configuration.clientSecret, '••••••••');
    assert.strictEqual(body.data.configuration.clientId, 'sellsy_client_id_456');

    // Vérification en base : chiffré au repos
    const dbCheck = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [sellsyId]
    );
    assert.strictEqual(dbCheck.rows[0].actif, true);
    const dbSellsySecret = dbCheck.rows[0].configuration.clientSecret as string;
    assert.ok(isEncrypted(dbSellsySecret));
    assert.strictEqual(decryptSecret(dbSellsySecret), 'sellsy_secret_super_secure');
  });

  it('PATCH /api/pdp-providers/:id : non-régression sur l’activation de ODOO avec configuration valide', async () => {
    const odooRes = await query<PdpProviderEntity>(
      "SELECT * FROM pdp_providers WHERE code = 'ODOO';"
    );
    assert.ok(odooRes.rows.length > 0, 'La plateforme ODOO doit exister dans la base');
    const odooId = odooRes.rows[0].id;

    const patchReq = new NextRequest(`http://localhost:3000/api/pdp-providers/${odooId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          urlInstance: 'https://ma-commune.odoo.com',
          database: 'commune_facturation',
          login: 'admin.facturation@ma-commune.fr',
          apiKey: 'odoo_api_key_confidential',
        },
      }),
    });

    const patchRes = await patchPdpProviderRoute(patchReq, {
      params: Promise.resolve({ id: odooId }),
    });

    assert.strictEqual(patchRes.status, 200);
    const body = await patchRes.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.actif, true);
    assert.strictEqual(body.data.configuration.apiKey, '••••••••');
    assert.strictEqual(body.data.configuration.login, 'admin.facturation@ma-commune.fr');

    // Vérification en base : chiffré au repos
    const dbCheck = await query<PdpProviderEntity>(
      'SELECT * FROM pdp_providers WHERE id = $1;',
      [odooId]
    );
    assert.strictEqual(dbCheck.rows[0].actif, true);
    const dbOdooApiKey = dbCheck.rows[0].configuration.apiKey as string;
    assert.ok(isEncrypted(dbOdooApiKey));
    assert.strictEqual(decryptSecret(dbOdooApiKey), 'odoo_api_key_confidential');
  });
});
