/**
 * =============================================================================
 * Tests d'Intégration API : Administration & Provisioning (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Sécurité RBAC stricte & Traçabilité audit_logs
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { POST as adminUsersRoute } from '../../app/api/admin/users/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Admin Users API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.test.${testRunId}@publiloc.fr`;
  const gestionnaireEmail = `gest.test.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.test.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;
  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Création d'un administrateur réel en base pour satisfaire la contrainte FK sur audit_logs(user_id)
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

    // 2. Création d'un gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [gestionnaireEmail, USER_ROLES.GESTIONNAIRE],
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: gestionnaireEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 3. Création d'un citoyen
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
    // Nettoyage complet des données de test
    for (const id of createdUserIds) {
      await query('DELETE FROM audit_logs WHERE entite_id = $1', [id]);
      await query('DELETE FROM audit_logs WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM users WHERE id = $1::uuid', [id]);
    }
    await closePool();
  });

  it('POST /api/admin/users : should reject unauthenticated requests with 401', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: `agent.${testRunId}@publiloc.fr`,
        role: 'GESTIONNAIRE',
        nom: 'Dupont',
        prenom: 'Jean',
        service: 'Direction des Festivités',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 401);
  });

  it('POST /api/admin/users : should reject CITOYEN caller with 403 Forbidden', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${citoyenToken}`,
      },
      body: JSON.stringify({
        email: `agent.${testRunId}@publiloc.fr`,
        role: 'GESTIONNAIRE',
        nom: 'Dupont',
        prenom: 'Jean',
        service: 'Direction des Festivités',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  it('POST /api/admin/users : should reject GESTIONNAIRE caller with 403 Forbidden', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestionnaireToken}`,
      },
      body: JSON.stringify({
        email: `agent.${testRunId}@publiloc.fr`,
        role: 'GESTIONNAIRE',
        nom: 'Dupont',
        prenom: 'Jean',
        service: 'Direction des Festivités',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  it('POST /api/admin/users : should reject creation when role is CITOYEN with 422 Unprocessable Content', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        email: `invalid.role.${testRunId}@publiloc.fr`,
        role: 'CITOYEN',
        nom: 'Dupont',
        prenom: 'Jean',
        service: 'Service Municipal',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 422);
    const body = (await res.json()) as { error: { code: string } };
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('POST /api/admin/users : should successfully create a GESTIONNAIRE by an authenticated ADMINISTRATEUR and log to audit_logs', async () => {
    const targetEmail = `agent.gestionnaire.${testRunId}@publiloc.fr`;
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminToken}`,
        'x-correlation-id': `corr-admin-test-${testRunId}`,
        'user-agent': 'PubliLoc-Integration-Test-Runner',
      },
      body: JSON.stringify({
        email: targetEmail,
        role: 'GESTIONNAIRE',
        nom: 'Bertrand',
        prenom: 'Guillaume',
        service: 'Service des Salles Polyvalentes et des Fêtes',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 201);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        user: {
          id: string;
          email: string;
          roleId: string;
          statut: string;
          mustChangePassword: boolean;
          nom: string;
          prenom: string;
          service: string;
          createdAt: string;
        };
        temporaryPassword: string;
        instructions: string;
      };
    };

    assert.strictEqual(body.success, true);
    assert.ok(body.data.user.id);
    createdUserIds.push(body.data.user.id);

    // 1. Vérification du payload de réponse
    assert.strictEqual(body.data.user.email, targetEmail);
    assert.strictEqual(body.data.user.roleId, 'GESTIONNAIRE');
    assert.strictEqual(body.data.user.statut, 'ACTIF');
    assert.strictEqual(body.data.user.mustChangePassword, true);
    assert.strictEqual(body.data.user.nom, 'Bertrand');
    assert.strictEqual(body.data.user.prenom, 'Guillaume');
    assert.strictEqual(body.data.user.service, 'Service des Salles Polyvalentes et des Fêtes');
    assert.ok(body.data.temporaryPassword);
    assert.strictEqual(body.data.temporaryPassword.length, 16);

    // 2. Vérification de la persistance en base de données PostgreSQL
    const dbUserRes = await query<{
      id: string;
      email: string;
      password_hash: string;
      role_id: string;
      statut: string;
      must_change_password: boolean;
    }>(
      `SELECT id, email, password_hash, role_id, statut, must_change_password
       FROM users WHERE id = $1;`,
      [body.data.user.id],
    );

    assert.strictEqual(dbUserRes.rows.length, 1);
    const dbUser = dbUserRes.rows[0];
    assert.strictEqual(dbUser.email, targetEmail);
    assert.strictEqual(dbUser.role_id, 'GESTIONNAIRE');
    assert.strictEqual(dbUser.statut, 'ACTIF');
    assert.strictEqual(dbUser.must_change_password, true);

    // Le mot de passe haché en base doit concorder avec le mot de passe temporaire en clair retourné
    const passwordMatches = await bcrypt.compare(body.data.temporaryPassword, dbUser.password_hash);
    assert.strictEqual(
      passwordMatches,
      true,
      'Le hash bcrypt en base doit valider le mot de passe temporaire',
    );

    // 3. Vérification de l'entrée dans la table audit_logs
    const auditRes = await query<{
      id: string;
      correlation_id: string;
      user_id: string;
      action: string;
      entite_type: string;
      entite_id: string;
      details: {
        role: string;
        roleAttribué: string;
        compteCreeId: string;
        email: string;
        agent: { nom: string; prenom: string; service: string };
        mustChangePassword: boolean;
      };
      created_at: Date;
    }>(
      `SELECT id, correlation_id, user_id, action, entite_type, entite_id, details, created_at
       FROM audit_logs
       WHERE entite_id = $1
       ORDER BY created_at DESC
       LIMIT 1;`,
      [body.data.user.id],
    );

    assert.strictEqual(auditRes.rows.length, 1, 'Une entrée doit être créée dans audit_logs');
    const auditLog = auditRes.rows[0];

    assert.strictEqual(
      auditLog.user_id,
      adminUserId,
      "L'administrateur émetteur doit être journalisé",
    );
    assert.strictEqual(auditLog.action, 'ACTION_ADMIN');
    assert.strictEqual(auditLog.entite_type, 'UTILISATEUR');
    assert.strictEqual(
      auditLog.entite_id,
      body.data.user.id,
      "L'identifiant du compte créé doit correspondre",
    );
    assert.strictEqual(auditLog.details.roleAttribué, 'GESTIONNAIRE');
    assert.strictEqual(auditLog.details.compteCreeId, body.data.user.id);
    assert.strictEqual(
      auditLog.details.agent.service,
      'Service des Salles Polyvalentes et des Fêtes',
    );
    assert.strictEqual(auditLog.details.mustChangePassword, true);
    assert.ok(auditLog.created_at instanceof Date || typeof auditLog.created_at === 'string');
  });

  it('POST /api/admin/users : should successfully create an ADMINISTRATEUR by an authenticated ADMINISTRATEUR', async () => {
    const targetEmail = `second.admin.${testRunId}@publiloc.fr`;
    const req = new NextRequest('http://localhost:3000/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        email: targetEmail,
        role: 'ADMINISTRATEUR',
        nom: 'Girard',
        prenom: 'Élodie',
        service: 'Direction des Systèmes d’Information',
      }),
    });

    const res = await adminUsersRoute(req);
    assert.strictEqual(res.status, 201);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        user: { id: string; roleId: string; mustChangePassword: boolean };
        temporaryPassword: string;
      };
    };

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.roleId, 'ADMINISTRATEUR');
    assert.strictEqual(body.data.user.mustChangePassword, true);
    createdUserIds.push(body.data.user.id);
  });
});
