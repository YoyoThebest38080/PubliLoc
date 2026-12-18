/**
 * =============================================================================
 * Tests d'Intégration API : Authentification & RBAC
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { describe, it, after, before } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { POST as registerRoute } from '../../app/api/auth/register/route';
import { POST as loginRoute } from '../../app/api/auth/login/route';
import { POST as logoutRoute } from '../../app/api/auth/logout/route';
import { GET as meRoute } from '../../app/api/auth/me/route';
import { query, closePool } from '../../src/backend/database/pool';
import { AUTH_COOKIE_NAME } from '../../src/backend/middlewares/auth.middleware';

describe('Auth API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testId = Math.random().toString(36).substring(2, 9);
  const testEmail = `citoyen.integration.${testId}@publiloc.fr`;
  const testPassword = 'PasswordIntegration2026!';
  let createdUserId: string | null = null;
  let sessionToken: string | null = null;

  before(async () => {
    // Nettoyage préventif
    await query('DELETE FROM users WHERE email LIKE $1', ['citoyen.integration.%@publiloc.fr']);
  });

  after(async () => {
    if (createdUserId) {
      await query('DELETE FROM users WHERE id = $1', [createdUserId]);
    }
    await closePool();
  });

  it('POST /api/auth/register : should register a new citizen user, return 201 and set HTTP-only cookie', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': `test-reg-${testId}`,
      },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
        consentRgpd: true,
      }),
    });

    const res = await registerRoute(req);
    assert.strictEqual(res.status, 201);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        token: string;
        user: {
          id: string;
          email: string;
          roleId: string;
          statut: string;
          password_hash?: unknown;
        };
      };
    };

    assert.strictEqual(body.success, true);
    assert.ok(body.data.user.id);
    assert.strictEqual(body.data.user.email, testEmail);
    assert.strictEqual(body.data.user.roleId, 'CITOYEN');
    assert.strictEqual(body.data.user.statut, 'ACTIF');
    // Vérifie qu'aucun mot de passe ni hash n'est exposé au client
    assert.strictEqual(body.data.user.password_hash, undefined);

    createdUserId = body.data.user.id;
    sessionToken = body.data.token;
    assert.ok(sessionToken);

    // Vérifie le cookie de session HTTP-Only
    const cookie = res.cookies.get(AUTH_COOKIE_NAME);
    assert.ok(cookie);
    assert.strictEqual(cookie.value, sessionToken);
    assert.strictEqual(cookie.httpOnly, true);

    // Vérification directe en base PostgreSQL
    const dbCheck = await query<{ password_hash: string; email: string; role_id: string }>(
      'SELECT password_hash, email, role_id FROM users WHERE id = $1',
      [createdUserId],
    );
    assert.strictEqual(dbCheck.rows.length, 1);
    assert.notStrictEqual(dbCheck.rows[0].password_hash, testPassword);
    assert.ok(dbCheck.rows[0].password_hash.startsWith('$2'));
  });

  it('POST /api/auth/register : should ignore explicit role "ADMINISTRATEUR" in request body and strictly assign CITOYEN role', async () => {
    const maliciousEmail = `attacker.${testId}@publiloc.fr`;
    const req = new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': `test-privesc-${testId}`,
      },
      body: JSON.stringify({
        email: maliciousEmail,
        password: 'AttackerPassword2026!',
        consentRgpd: true,
        role: 'ADMINISTRATEUR', // Tentative d'élévation de privilège
      }),
    });

    const res = await registerRoute(req);
    assert.strictEqual(res.status, 201);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        token: string;
        user: { id: string; email: string; roleId: string };
      };
    };

    assert.strictEqual(body.success, true);
    // Vérification stricte : le compte créé a le rôle CITOYEN, JAMAIS ADMINISTRATEUR
    assert.strictEqual(body.data.user.roleId, 'CITOYEN');
    assert.notStrictEqual(body.data.user.roleId, 'ADMINISTRATEUR');

    const createdAttackerId = body.data.user.id;

    // Vérification directe en base PostgreSQL Cloud SQL
    const dbCheck = await query<{ role_id: string }>('SELECT role_id FROM users WHERE id = $1', [
      createdAttackerId,
    ]);
    assert.strictEqual(dbCheck.rows.length, 1);
    assert.strictEqual(dbCheck.rows[0].role_id, 'CITOYEN');
    assert.notStrictEqual(dbCheck.rows[0].role_id, 'ADMINISTRATEUR');

    // Nettoyage après test
    await query('DELETE FROM users WHERE id = $1', [createdAttackerId]);
  });

  it('POST /api/auth/register : should return 409 Conflict if email is already registered', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: testEmail,
        password: 'AnotherPassword123!',
        consentRgpd: true,
        role: 'CITOYEN',
      }),
    });

    const res = await registerRoute(req);
    assert.strictEqual(res.status, 409);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };

    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'CONFLICT');
  });

  it('POST /api/auth/register : should return 422 Unprocessable Entity on validation error (weak password, missing RGPD)', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: 'badpassword@publiloc.fr',
        password: 'short', // Moins de 8 caractères
        consentRgpd: false,
      }),
    });

    const res = await registerRoute(req);
    assert.strictEqual(res.status, 422);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; details: unknown };
    };

    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('POST /api/auth/login : should reject invalid password with 401 Unauthorized', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: testEmail,
        password: 'WrongPassword456!',
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 401);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };

    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'UNAUTHORIZED');
  });

  it('POST /api/auth/login : should log in successfully with valid credentials and return 200', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 200);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        token: string;
        user: { id: string; email: string; roleId: string };
      };
    };

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.email, testEmail);
    assert.strictEqual(body.data.user.roleId, 'CITOYEN');
    assert.ok(body.data.token);

    const cookie = res.cookies.get(AUTH_COOKIE_NAME);
    assert.ok(cookie);
    assert.strictEqual(cookie.httpOnly, true);
  });

  it('GET /api/auth/me : should return 401 Unauthorized when not authenticated', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/me');
    const res = await meRoute(req);
    assert.strictEqual(res.status, 401);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error.code, 'UNAUTHORIZED');
  });

  it('GET /api/auth/me : should return current authenticated user data with Authorization Bearer header', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: {
        authorization: `Bearer ${sessionToken}`,
      },
    });

    const res = await meRoute(req);
    assert.strictEqual(res.status, 200);

    const body = (await res.json()) as {
      success: boolean;
      data: { id: string; email: string; roleId: string; statut: string };
    };

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, createdUserId);
    assert.strictEqual(body.data.email, testEmail);
    assert.strictEqual(body.data.roleId, 'CITOYEN');
    assert.strictEqual(body.data.statut, 'ACTIF');
  });

  it('GET /api/auth/me : should return current authenticated user data with session cookie', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=${sessionToken}`,
      },
    });

    const res = await meRoute(req);
    assert.strictEqual(res.status, 200);

    const body = (await res.json()) as {
      success: boolean;
      data: { id: string; email: string };
    };

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.id, createdUserId);
  });

  it('POST /api/auth/logout : should clear session cookie and return 200', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
    });

    const res = await logoutRoute(req);
    assert.strictEqual(res.status, 200);

    const cookie = res.cookies.get(AUTH_COOKIE_NAME);
    assert.ok(cookie);
    assert.strictEqual(cookie.value, '');
    assert.strictEqual(cookie.maxAge, 0);
  });
});
