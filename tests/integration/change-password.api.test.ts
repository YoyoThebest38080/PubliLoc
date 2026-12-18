/**
 * =============================================================================
 * Tests d'Intégration API : Blocage d'accès et Changement de mot de passe
 *
 * Scénario complet testé :
 * 1. Création / Provisioning d'un compte avec must_change_password = true
 * 2. Connexion (POST /api/auth/login) → Obtention d'un JWT à portée limitée (PASSWORD_CHANGE_ONLY)
 * 3. Tentative d'accès à une route protégée (GET /api/auth/me) → Rejet strict avec HTTP 403 Forbidden
 * 4. Changement de mot de passe (POST /api/auth/change-password) → Succès, mise à jour du hash, must_change_password = false
 * 5. Nouveau JWT à portée complète retourné
 * 6. Accès normal restauré sur les routes protégées (GET /api/auth/me renvoie 200 OK)
 * 7. Nouvelle connexion avec le nouveau mot de passe → 200 OK, JWT complet
 * 8. L'ancien mot de passe temporaire est immédiatement révoqué
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { POST as loginRoute } from '../../app/api/auth/login/route';
import { POST as changePasswordRoute } from '../../app/api/auth/change-password/route';
import { GET as meRoute } from '../../app/api/auth/me/route';
import { POST as adminUsersRoute } from '../../app/api/admin/users/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Change Password & Access Restriction Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.pwdtest.${testRunId}@publiloc.fr`;
  const provisionedAgentEmail = `agent.provisioned.${testRunId}@publiloc.fr`;
  const tempPassword = 'TempPassword123!';
  const newRobustPassword = 'NewSecretPassword2026!';

  let adminUserId: string;
  let adminToken: string;
  let provisionedUserId: string;

  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Création d'un administrateur en base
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
      scope: 'FULL',
    }).token;

    // 2. Création d'un agent avec must_change_password = true et mot de passe temporaire haché
    const tempHash = await bcrypt.hash(tempPassword, 12);
    const agentRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, must_change_password, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', TRUE, CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [provisionedAgentEmail, tempHash, USER_ROLES.GESTIONNAIRE],
    );
    provisionedUserId = agentRes.rows[0].id;
    createdUserIds.push(provisionedUserId);
  });

  after(async () => {
    for (const id of createdUserIds) {
      await query('DELETE FROM audit_logs WHERE entite_id = $1', [id]);
      await query('DELETE FROM audit_logs WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM user_profiles WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM users WHERE id = $1::uuid', [id]);
    }
    await closePool();
  });

  let limitedScopeToken: string;
  let fullScopeToken: string;

  it('Étape 1 : Connexion du compte provisionné → émission d’un JWT à portée limitée (PASSWORD_CHANGE_ONLY)', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: provisionedAgentEmail,
        password: tempPassword,
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.mustChangePassword, true);
    assert.ok(body.data.token, 'Un jeton doit être retourné');

    limitedScopeToken = body.data.token;

    // Décodage du jeton pour vérifier son scope
    const decoded = authService.verifyToken(limitedScopeToken);
    assert.strictEqual(decoded.scope, 'PASSWORD_CHANGE_ONLY');
    assert.strictEqual(decoded.mustChangePassword, true);
  });

  it('Étape 2 : Tentative d’accès à une route protégée (GET /api/auth/me) avec le JWT limité → rejet avec 403 Forbidden', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/me', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
      },
    });

    const res = await meRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Changement de mot de passe obligatoire/i);
    assert.match(body.error.message, /\/api\/auth\/change-password/i);
  });

  it('Étape 2b : Tentative d’accès à une route admin avec le JWT limité → rejet avec 403 Forbidden', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: 'dummy@publiloc.fr',
        role: 'GESTIONNAIRE',
        nom: 'Test',
        prenom: 'Test',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 403);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Changement de mot de passe obligatoire/i);
  });

  it('Étape 3 : Tentative de changement avec un mot de passe actuel invalide → rejet 401', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: 'BadPassword!',
        newPassword: newRobustPassword,
      }),
    });

    const res = await changePasswordRoute(req);
    assert.strictEqual(res.status, 401);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Le mot de passe actuel est incorrect/i);
  });

  it('Étape 3b : Tentative de changement avec un nouveau mot de passe trop faible → rejet 422', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: tempPassword,
        newPassword: 'weak',
      }),
    });

    const res = await changePasswordRoute(req);
    assert.strictEqual(res.status, 422);

    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('Étape 3c : Tentative de changement avec un nouveau mot de passe identique à l’actuel → rejet 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: tempPassword,
        newPassword: tempPassword,
      }),
    });

    const res = await changePasswordRoute(req);
    assert.strictEqual(res.status, 400);

    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('Étape 4 : Changement de mot de passe réussi → nouveau JWT à portée complète émis', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${limitedScopeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: tempPassword,
        newPassword: newRobustPassword,
      }),
    });

    const res = await changePasswordRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.mustChangePassword, false);
    assert.ok(body.data.token, 'Un nouveau jeton doit être retourné');

    fullScopeToken = body.data.token;

    // Décodage du nouveau jeton
    const decoded = authService.verifyToken(fullScopeToken);
    assert.strictEqual(decoded.scope, 'FULL');
    assert.strictEqual(decoded.mustChangePassword, false);

    // Vérification directe en base de données
    const dbUserRes = await query<{ must_change_password: boolean; password_hash: string }>(
      'SELECT must_change_password, password_hash FROM users WHERE id = $1',
      [provisionedUserId],
    );
    assert.strictEqual(dbUserRes.rows[0].must_change_password, false);
    const isNewHashValid = await bcrypt.compare(newRobustPassword, dbUserRes.rows[0].password_hash);
    assert.strictEqual(isNewHashValid, true);
  });

  it('Étape 5 : Accès normal restauré sur la route protégée (GET /api/auth/me) avec le nouveau JWT', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/me', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${fullScopeToken}`,
      },
    });

    const res = await meRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.email, provisionedAgentEmail);
    assert.strictEqual(body.data.mustChangePassword, false);
  });

  it('Étape 6 : Reconnexion avec le nouveau mot de passe → 200 OK avec JWT complet', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: provisionedAgentEmail,
        password: newRobustPassword,
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.mustChangePassword, false);

    const decoded = authService.verifyToken(body.data.token);
    assert.strictEqual(decoded.scope, 'FULL');
    assert.strictEqual(decoded.mustChangePassword, false);
  });

  it('Étape 7 : Tentative de reconnexion avec l’ancien mot de passe temporaire → échec 401', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: provisionedAgentEmail,
        password: tempPassword,
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 401);

    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.match(body.error.message, /Identifiants invalides/i);
  });
});
