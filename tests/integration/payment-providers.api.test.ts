/**
 * =============================================================================
 * Tests d'Intégration API : Prestataires de Paiement (/api/payment-providers)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Liste et lecture (GET) strictement réservées à ADMINISTRATEUR
 * - Activation réussie (PATCH) avec configuration renseignée
 * - Rejet de l'activation (PATCH) avec configuration vide
 * - Rejet à 403 pour un GESTIONNAIRE et un CITOYEN
 * - Traçabilité réglementaire dans audit_logs
 * - Restauration garantie de l'état de la table payment_providers
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import { GET as getPaymentProvidersRoute } from '../../app/api/payment-providers/route';
import {
  GET as getPaymentProviderByIdRoute,
  PATCH as patchPaymentProviderRoute,
} from '../../app/api/payment-providers/[id]/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { PaymentProviderEntity } from '../../src/backend/modules/payment-providers/payment-providers.types';
import { decryptSecret, isEncrypted } from '../../src/backend/utils/encryption';

describe('Payment Providers API Integration Tests (/api/payment-providers)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.providers.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.providers.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.providers.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];
  let originalProviders: PaymentProviderEntity[] = [];
  let payfipProviderId: string;
  const originalEncryptionKey = process.env.APP_ENCRYPTION_KEY;

  before(async () => {
    process.env.APP_ENCRYPTION_KEY =
      process.env.APP_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    // 1. Sauvegarde de l'état initial des prestataires
    const providersRes = await query<PaymentProviderEntity>(
      'SELECT * FROM payment_providers ORDER BY code ASC;',
    );
    originalProviders = providersRes.rows.map(r => ({ ...r }));

    const payfip = originalProviders.find(p => p.code === 'PAYFIP');
    assert.ok(payfip, 'Le prestataire PAYFIP doit exister dans la base');
    payfipProviderId = payfip.id;

    // 2. Création de l'utilisateur ADMINISTRATEUR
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

    // 3. Création de l'utilisateur GESTIONNAIRE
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

    // 4. Création de l'utilisateur CITOYEN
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
    // Restauration de l'état initial des prestataires
    for (const provider of originalProviders) {
      await query(
        `UPDATE payment_providers
         SET actif = $1,
             configuration = $2,
             updated_at = $3
         WHERE id = $4;`,
        [provider.actif, JSON.stringify(provider.configuration), provider.updated_at, provider.id],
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
  // TESTS GET /api/payment-providers
  // ---------------------------------------------------------------------------
  it('GET /api/payment-providers : liste réussie pour un ADMINISTRATEUR', async () => {
    const req = new NextRequest('http://localhost:3000/api/payment-providers', {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-correlation-id': 'test-get-providers-cid',
      },
    });

    const res = await getPaymentProvidersRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 2);

    const payfip = body.data.find((p: { code: string }) => p.code === 'PAYFIP');
    assert.ok(payfip);
    assert.strictEqual(payfip.libelle, 'PayFiP (Direction Générale des Finances Publiques)');
    assert.strictEqual(typeof payfip.actif, 'boolean');
    assert.ok(typeof payfip.configuration === 'object');
  });

  it('GET /api/payment-providers : rejet à 403 pour un GESTIONNAIRE (protection des secrets techniques)', async () => {
    const req = new NextRequest('http://localhost:3000/api/payment-providers', {
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
      },
    });

    const res = await getPaymentProvidersRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Accès refusé/);
  });

  it('GET /api/payment-providers : rejet à 403 pour un usager CITOYEN', async () => {
    const req = new NextRequest('http://localhost:3000/api/payment-providers', {
      headers: {
        Authorization: `Bearer ${citoyenToken}`,
      },
    });

    const res = await getPaymentProvidersRoute(req);
    assert.strictEqual(res.status, 403);
  });

  it('GET /api/payment-providers : rejet à 401 si non authentifié', async () => {
    const req = new NextRequest('http://localhost:3000/api/payment-providers');

    const res = await getPaymentProvidersRoute(req);
    assert.strictEqual(res.status, 401);
  });

  // ---------------------------------------------------------------------------
  // TESTS GET /api/payment-providers/:id
  // ---------------------------------------------------------------------------
  it('GET /api/payment-providers/:id : consultation détaillée réussie pour un ADMINISTRATEUR', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });

    const res = await getPaymentProviderByIdRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, payfipProviderId);
    assert.strictEqual(body.data.code, 'PAYFIP');
  });

  // ---------------------------------------------------------------------------
  // TESTS PATCH /api/payment-providers/:id
  // ---------------------------------------------------------------------------
  it('PATCH /api/payment-providers/:id : rejet de l’activation avec configuration vide ({})', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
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

    const res = await patchPaymentProviderRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });

    assert.strictEqual(res.status, 400);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'BAD_REQUEST');
    assert.match(
      body.error.message,
      /L'activation du prestataire de paiement .* est impossible avec une configuration vide/,
    );
  });

  it('PATCH /api/payment-providers/:id : activation réussie avec configuration renseignée et traçabilité audit_logs', async () => {
    const validTechnicalConfig = {
      mode: 'TEST',
      numcli: '999888',
      saisie: 'T',
      url_notification: 'https://mairie-ida.fr/api/webhooks/payfip',
    };

    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: validTechnicalConfig,
      }),
    });

    const res = await patchPaymentProviderRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });

    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, payfipProviderId);
    assert.strictEqual(body.data.actif, true);
    assert.deepStrictEqual(body.data.configuration, validTechnicalConfig);

    // Vérification en base de données
    const dbRes = await query<PaymentProviderEntity>(
      'SELECT * FROM payment_providers WHERE id = $1;',
      [payfipProviderId],
    );
    assert.strictEqual(dbRes.rows[0].actif, true);
    assert.strictEqual(dbRes.rows[0].configuration.numcli, '999888');

    // Vérification de la traçabilité dans audit_logs
    const auditRes = await query<{ action: string; entite_type: string; entite_id: string }>(
      `SELECT action, entite_type, entite_id, details
       FROM audit_logs
       WHERE user_id = $1 AND entite_id = $2
       ORDER BY created_at DESC
       LIMIT 1;`,
      [adminUserId, payfipProviderId],
    );
    assert.strictEqual(auditRes.rows.length, 1);
    assert.strictEqual(auditRes.rows[0].action, 'ACTION_ADMIN');
    assert.strictEqual(auditRes.rows[0].entite_type, 'CONFIGURATION');
    assert.strictEqual(auditRes.rows[0].entite_id, payfipProviderId);
  });

  it('PATCH /api/payment-providers/:id : rejet à 403 pour un GESTIONNAIRE', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${gestionnaireToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: false,
      }),
    });

    const res = await patchPaymentProviderRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });

    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Accès refusé/);
  });

  it('PATCH /api/payment-providers/:id : rejet à 403 pour un usager CITOYEN', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${citoyenToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: false,
      }),
    });

    const res = await patchPaymentProviderRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });

    assert.strictEqual(res.status, 403);
  });

  it('PATCH /api/payment-providers/:id : rejet de la modification de champs non autorisés comme le code', async () => {
    const req = new NextRequest(`http://localhost:3000/api/payment-providers/${payfipProviderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: 'PAYFIP_RENAMED',
      }),
    });

    const res = await patchPaymentProviderRoute(req, {
      params: Promise.resolve({ id: payfipProviderId }),
    });

    assert.strictEqual(res.status, 422);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('PATCH puis GET : masquage des secrets sensibles (••••••••) et préservation lors de réémission', async () => {
    // Récupération de Stripe
    const stripeRes = await query<PaymentProviderEntity>(
      "SELECT * FROM payment_providers WHERE code = 'STRIPE';",
    );
    assert.ok(stripeRes.rows.length > 0, 'Le prestataire STRIPE doit exister');
    const stripeId = stripeRes.rows[0].id;

    const realSecretKey = 'sk_test_super_secret_stripe_api_key_456';
    const realWebhookSecret = 'whsec_stripe_super_secret_webhook_123';

    // 1. Mise à jour de Stripe avec clés réelles
    const patchReq = new NextRequest(`http://localhost:3000/api/payment-providers/${stripeId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        actif: true,
        configuration: {
          mode: 'test',
          publishableKey: 'pk_test_stripe_pub_123',
          secretKey: realSecretKey,
          webhookSecret: realWebhookSecret,
        },
      }),
    });

    const patchRes = await patchPaymentProviderRoute(patchReq, {
      params: Promise.resolve({ id: stripeId }),
    });
    assert.strictEqual(patchRes.status, 200);

    const patchBody = await patchRes.json();
    assert.strictEqual(patchBody.success, true);
    // Vérification du masquage dans le retour de l'API
    assert.strictEqual(patchBody.data.configuration.secretKey, '••••••••');
    assert.strictEqual(patchBody.data.configuration.webhookSecret, '••••••••');
    assert.strictEqual(patchBody.data.configuration.publishableKey, 'pk_test_stripe_pub_123');

    // Vérification en base : les secrets réels sont chiffrés au repos (enc:v1:) et déchiffrables
    const dbRes1 = await query<PaymentProviderEntity>(
      'SELECT configuration FROM payment_providers WHERE id = $1;',
      [stripeId],
    );
    const dbSecretKey1 = dbRes1.rows[0].configuration.secretKey as string;
    const dbWebhookSecret1 = dbRes1.rows[0].configuration.webhookSecret as string;
    assert.ok(isEncrypted(dbSecretKey1), 'secretKey en base doit être chiffré (enc:v1:)');
    assert.ok(isEncrypted(dbWebhookSecret1), 'webhookSecret en base doit être chiffré (enc:v1:)');
    assert.notStrictEqual(dbSecretKey1, realSecretKey);
    assert.notStrictEqual(dbWebhookSecret1, realWebhookSecret);
    assert.strictEqual(decryptSecret(dbSecretKey1), realSecretKey);
    assert.strictEqual(decryptSecret(dbWebhookSecret1), realWebhookSecret);
    // Champs non secrets lisibles en JSONB
    assert.strictEqual(dbRes1.rows[0].configuration.mode, 'test');
    assert.strictEqual(dbRes1.rows[0].configuration.publishableKey, 'pk_test_stripe_pub_123');

    // 2. GET /api/payment-providers/:id masque également les secrets
    const getReq = new NextRequest(`http://localhost:3000/api/payment-providers/${stripeId}`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });
    const getRes = await getPaymentProviderByIdRoute(getReq, {
      params: Promise.resolve({ id: stripeId }),
    });
    assert.strictEqual(getRes.status, 200);
    const getBody = await getRes.json();
    assert.strictEqual(getBody.data.configuration.secretKey, '••••••••');
    assert.strictEqual(getBody.data.configuration.webhookSecret, '••••••••');

    // 3. Réémission avec le masque '••••••••' et modification d'un autre champ
    const patchPreserveReq = new NextRequest(
      `http://localhost:3000/api/payment-providers/${stripeId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          configuration: {
            mode: 'test',
            publishableKey: 'pk_test_stripe_pub_MODIFIED_456',
            secretKey: '••••••••',
            webhookSecret: '••••••••',
          },
        }),
      },
    );
    const patchPreserveRes = await patchPaymentProviderRoute(patchPreserveReq, {
      params: Promise.resolve({ id: stripeId }),
    });
    assert.strictEqual(patchPreserveRes.status, 200);

    // Vérification en base : les secrets chiffrés d'origine ont été conservés intacts
    const dbRes2 = await query<PaymentProviderEntity>(
      'SELECT configuration FROM payment_providers WHERE id = $1;',
      [stripeId],
    );
    assert.strictEqual(dbRes2.rows[0].configuration.secretKey, dbSecretKey1);
    assert.strictEqual(dbRes2.rows[0].configuration.webhookSecret, dbWebhookSecret1);
    assert.strictEqual(
      decryptSecret(dbRes2.rows[0].configuration.secretKey as string),
      realSecretKey,
    );
    assert.strictEqual(
      decryptSecret(dbRes2.rows[0].configuration.webhookSecret as string),
      realWebhookSecret,
    );
    assert.strictEqual(
      dbRes2.rows[0].configuration.publishableKey,
      'pk_test_stripe_pub_MODIFIED_456',
    );
  });
});
