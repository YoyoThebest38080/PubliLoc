/**
 * =============================================================================
 * Tests Unitaires : Middleware Authentification & RBAC
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import {
  authenticate,
  authorize,
  extractToken,
  requireCitoyen,
  requireGestionnaire,
  requireAdministrateur,
  AUTH_COOKIE_NAME,
} from '../../src/backend/middlewares/auth.middleware';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { ForbiddenError, UnauthorizedError } from '../../src/backend/errors/app-error';

describe('Auth Middleware & RBAC Unit Tests', () => {
  const generateTestToken = (
    role: 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR',
    statut: 'ACTIF' | 'SUSPENDU' = 'ACTIF',
  ) => {
    return authService.generateToken({
      sub: 'test-user-id-123',
      email: `${role.toLowerCase()}@publiloc.fr`,
      role,
      statut,
    }).token;
  };

  describe('Token Extraction', () => {
    it('should extract token from Authorization Bearer header', () => {
      const token = 'sample-jwt-token';
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const extracted = extractToken(req);
      assert.strictEqual(extracted, token);
    });

    it('should extract token from cookie header', () => {
      const token = 'sample-jwt-token-cookie';
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          cookie: `${AUTH_COOKIE_NAME}=${token}; other_cookie=123`,
        },
      });

      const extracted = extractToken(req);
      assert.strictEqual(extracted, token);
    });

    it('should return null when neither header nor cookie is present', () => {
      const req = new NextRequest('http://localhost:3000/api/test');
      const extracted = extractToken(req);
      assert.strictEqual(extracted, null);
    });
  });

  describe('Authentication & Status Checking', () => {
    it('should throw UnauthorizedError when no token is provided', () => {
      const req = new NextRequest('http://localhost:3000/api/test');
      assert.throws(
        () => authenticate(req),
        (err: unknown) => {
          assert.ok(err instanceof UnauthorizedError);
          assert.strictEqual(err.statusCode, 401);
          return true;
        },
      );
    });

    it('should throw ForbiddenError when user account status is suspended', () => {
      const suspendedToken = generateTestToken('CITOYEN', 'SUSPENDU');
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          authorization: `Bearer ${suspendedToken}`,
        },
      });

      assert.throws(
        () => authenticate(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('should return payload when token is valid and status is ACTIF', () => {
      const validToken = generateTestToken('CITOYEN', 'ACTIF');
      const req = new NextRequest('http://localhost:3000/api/test', {
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      });

      const user = authenticate(req);
      assert.strictEqual(user.email, 'citoyen@publiloc.fr');
      assert.strictEqual(user.role, 'CITOYEN');
      assert.strictEqual(user.statut, 'ACTIF');
    });
  });

  describe('Role-Based Access Control (RBAC)', () => {
    it('should permit CITOYEN on citoyen level', () => {
      const token = generateTestToken('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        headers: { authorization: `Bearer ${token}` },
      });

      const user = requireCitoyen(req);
      assert.strictEqual(user.role, 'CITOYEN');
    });

    it('should deny CITOYEN on gestionnaire level (403 Forbidden)', () => {
      const token = generateTestToken('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/admin/reservations', {
        headers: { authorization: `Bearer ${token}` },
      });

      assert.throws(
        () => requireGestionnaire(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('should deny CITOYEN on administrateur level (403 Forbidden)', () => {
      const token = generateTestToken('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/admin/system', {
        headers: { authorization: `Bearer ${token}` },
      });

      assert.throws(
        () => requireAdministrateur(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('should permit GESTIONNAIRE on gestionnaire level', () => {
      const token = generateTestToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/planning', {
        headers: { authorization: `Bearer ${token}` },
      });

      const user = requireGestionnaire(req);
      assert.strictEqual(user.role, 'GESTIONNAIRE');
    });

    it('should deny GESTIONNAIRE on administrateur level (403 Forbidden)', () => {
      const token = generateTestToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/admin/tarifs', {
        headers: { authorization: `Bearer ${token}` },
      });

      assert.throws(
        () => requireAdministrateur(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('should permit ADMINISTRATEUR on all levels (Citoyen, Gestionnaire, Administrateur)', () => {
      const token = generateTestToken('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/anything', {
        headers: { authorization: `Bearer ${token}` },
      });

      const userCitoyenLevel = requireCitoyen(req);
      assert.strictEqual(userCitoyenLevel.role, 'ADMINISTRATEUR');

      const userGestionnaireLevel = requireGestionnaire(req);
      assert.strictEqual(userGestionnaireLevel.role, 'ADMINISTRATEUR');

      const userAdminLevel = requireAdministrateur(req);
      assert.strictEqual(userAdminLevel.role, 'ADMINISTRATEUR');
    });

    it('should work with generic authorize function with custom role list', () => {
      const token = generateTestToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/custom', {
        headers: { authorization: `Bearer ${token}` },
      });

      const user = authorize(req, ['GESTIONNAIRE', 'ADMINISTRATEUR']);
      assert.strictEqual(user.role, 'GESTIONNAIRE');
    });
  });

  describe('Scope Restriction (must_change_password)', () => {
    const generateLimitedToken = (
      role: 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR' = 'GESTIONNAIRE',
    ) => {
      return authService.generateToken({
        sub: 'limited-user-123',
        email: `${role.toLowerCase()}@publiloc.fr`,
        role,
        statut: 'ACTIF',
        scope: 'PASSWORD_CHANGE_ONLY',
        mustChangePassword: true,
      }).token;
    };

    it('should reject with 403 Forbidden when a limited scope token accesses standard authenticate()', () => {
      const token = generateLimitedToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/auth/me', {
        headers: { authorization: `Bearer ${token}` },
      });

      assert.throws(
        () => authenticate(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          assert.match(err.message, /Changement de mot de passe obligatoire/i);
          assert.match(err.message, /\/api\/auth\/change-password/i);
          return true;
        },
      );
    });

    it('should reject with 403 Forbidden on requireCitoyen, requireGestionnaire, requireAdministrateur when token has limited scope', () => {
      const adminLimitedToken = generateLimitedToken('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/admin/users', {
        headers: { authorization: `Bearer ${adminLimitedToken}` },
      });

      assert.throws(
        () => requireAdministrateur(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );

      assert.throws(
        () => requireGestionnaire(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );

      assert.throws(
        () => requireCitoyen(req),
        (err: unknown) => {
          assert.ok(err instanceof ForbiddenError);
          assert.strictEqual(err.statusCode, 403);
          return true;
        },
      );
    });

    it('should allow limited scope token when allowLimitedScope is true', () => {
      const token = generateLimitedToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/auth/change-password', {
        headers: { authorization: `Bearer ${token}` },
      });

      const payload = authenticate(req, { allowLimitedScope: true });
      assert.strictEqual(payload.sub, 'limited-user-123');
      assert.strictEqual(payload.scope, 'PASSWORD_CHANGE_ONLY');
      assert.strictEqual(payload.mustChangePassword, true);
    });
  });
});
