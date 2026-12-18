/**
 * =============================================================================
 * Tests d'Intégration API : Révocation des Sessions JWT (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Invalidation anticipée & Sécurité RBAC
 *
 * Scénarios couverts :
 * 1. Déconnexion explicite (POST /api/auth/logout) : token révoqué rejeté avec HTTP 401
 * 2. Changement de mot de passe (POST /api/auth/change-password) : ancien token révoqué, nouveau token accepté
 * 3. Anonymisation RGPD : toutes les sessions actives de l'usager anonymisé sont révoquées
 * 4. Révocation administrative (POST /api/admin/users/[id]/revoke-sessions) :
 *    - Contrôle RBAC strict (401 si anonyme, 403 si CITOYEN ou GESTIONNAIRE, 200 si ADMINISTRATEUR)
 *    - Invalidation effective de toutes les sessions actives de l'usager ciblé
 *    - Traçabilité complète dans la table audit_logs (ACTION_ADMIN / ADMIN_FORCE_LOGOUT)
 * 5. Rejet d'un token révoqué malgré une signature cryptographique par ailleurs valide
 * 6. Purge automatique des entrées de révocation expirées
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { POST as loginRoute } from '../../app/api/auth/login/route';
import { POST as logoutRoute } from '../../app/api/auth/logout/route';
import { POST as changePasswordRoute } from '../../app/api/auth/change-password/route';
import { GET as meRoute } from '../../app/api/auth/me/route';
import { POST as revokeSessionsRoute } from '../../app/api/admin/users/[id]/revoke-sessions/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { sessionRevocationService } from '../../src/backend/modules/auth/session-revocation.service';
import { rgpdService } from '../../src/backend/modules/rgpd/rgpd.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Session Revocation API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);

  const adminEmail = `admin.revoc.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.revoc.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.revoc.${testRunId}@publiloc.fr`;
  const targetUserEmail = `target.revoc.${testRunId}@publiloc.fr`;
  const rgpdUserEmail = `rgpd.revoc.${testRunId}@publiloc.fr`;

  const commonPassword = 'Password123!Robust';

  let adminUserId: string;
  let adminToken: string;
  let gestUserId: string;
  let gestToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;
  let targetUserId: string;
  let targetToken: string;
  let rgpdUserId: string;

  const createdUserIds: string[] = [];

  before(async () => {
    const passwordHash = await bcrypt.hash(commonPassword, 10);

    // 1. Administrateur
    const adminRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [adminEmail, passwordHash, USER_ROLES.ADMINISTRATEUR],
    );
    adminUserId = adminRes.rows[0].id;
    createdUserIds.push(adminUserId);
    adminToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    // 2. Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [gestEmail, passwordHash, USER_ROLES.GESTIONNAIRE],
    );
    gestUserId = gestRes.rows[0].id;
    createdUserIds.push(gestUserId);
    gestToken = authService.generateToken({
      sub: gestUserId,
      email: gestEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 3. Citoyen standard
    const citoyenRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, passwordHash, USER_ROLES.CITOYEN],
    );
    citoyenUserId = citoyenRes.rows[0].id;
    createdUserIds.push(citoyenUserId);
    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 4. Utilisateur cible pour tests de révocation forcée
    const targetRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [targetUserEmail, passwordHash, USER_ROLES.CITOYEN],
    );
    targetUserId = targetRes.rows[0].id;
    createdUserIds.push(targetUserId);
    targetToken = authService.generateToken({
      sub: targetUserId,
      email: targetUserEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 5. Utilisateur inactif depuis 10 ans pour test d'anonymisation RGPD
    const tenYearsAgo = new Date();
    tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10);

    const rgpdRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, last_login_at, created_at, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, $3, 'ACTIF', $4, $4, $4, 'v1.0')
       RETURNING id;`,
      [rgpdUserEmail, passwordHash, USER_ROLES.CITOYEN, tenYearsAgo],
    );
    rgpdUserId = rgpdRes.rows[0].id;
    createdUserIds.push(rgpdUserId);

    await query(
      `INSERT INTO user_profiles (user_id, profile_type, nom, prenom, telephone, adresse_ligne1, code_postal, ville)
       VALUES ($1, 'PARTICULIER_RESIDENT', 'RgpdNom', 'RgpdPrenom', '0600000000', '1 Rue du Test', '38080', 'L Isle d Abeau');`,
      [rgpdUserId],
    );

    // Initialiser le cache de révocation
    await sessionRevocationService.syncFromDb();
  });

  after(async () => {
    // Nettoyage complet des données de test
    for (const id of createdUserIds) {
      await query('DELETE FROM auth_revocations WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM audit_logs WHERE entite_id = $1', [id]);
      await query('DELETE FROM audit_logs WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM user_profiles WHERE user_id = $1::uuid', [id]);
      await query('DELETE FROM users WHERE id = $1::uuid', [id]);
    }
    await closePool();
  });

  it('1. Déconnexion explicite : POST /api/auth/logout révoque le jeton qui est ensuite rejeté à 401', async () => {
    // A. Émission d'un token propre pour ce test
    const loginReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: citoyenEmail,
        password: commonPassword,
      }),
    });
    const loginRes = await loginRoute(loginReq);
    assert.strictEqual(loginRes.status, 200);
    const loginData = (await loginRes.json()) as { data: { token: string } };
    const sessionToken = loginData.data.token;

    // B. Vérification que le token permet d'accéder à /api/auth/me
    const meReqBefore = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    const meResBefore = await meRoute(meReqBefore);
    assert.strictEqual(meResBefore.status, 200);

    // C. Déconnexion explicite avec ce token
    const logoutReq = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    const logoutRes = await logoutRoute(logoutReq);
    assert.strictEqual(logoutRes.status, 200);

    // D. Nouvelle tentative d'accès avec le même token → Rejet strict avec HTTP 401
    const meReqAfter = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    const meResAfter = await meRoute(meReqAfter);
    assert.strictEqual(meResAfter.status, 401, 'Un jeton déconnecté doit être rejeté à 401');

    const errorBody = (await meResAfter.json()) as { error: { message: string } };
    assert.match(errorBody.error.message, /Session révoquée/i);
  });

  it('2. Changement de mot de passe : POST /api/auth/change-password révoque l’ancien token', async () => {
    const newPassword = 'NewSecretPassword2026!';

    // A. Connexion pour obtenir un token initial T1
    const loginReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: citoyenEmail,
        password: commonPassword,
      }),
    });
    const loginRes = await loginRoute(loginReq);
    const loginData = (await loginRes.json()) as { data: { token: string } };
    const oldToken = loginData.data.token;

    // B. Changement de mot de passe avec T1
    const changeReq = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${oldToken}`,
      },
      body: JSON.stringify({
        currentPassword: commonPassword,
        newPassword,
      }),
    });
    const changeRes = await changePasswordRoute(changeReq);
    assert.strictEqual(changeRes.status, 200);
    const changeData = (await changeRes.json()) as { data: { token: string } };
    const newToken = changeData.data.token;

    // C. L'ancien token T1 doit être rejeté à 401
    const meWithOld = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${oldToken}` },
    });
    const meOldRes = await meRoute(meWithOld);
    assert.strictEqual(meOldRes.status, 401, 'L’ancien jeton doit être rejeté à 401');

    // D. Le nouveau token T2 doit fonctionner
    const meWithNew = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${newToken}` },
    });
    const meNewRes = await meRoute(meWithNew);
    assert.strictEqual(meNewRes.status, 200, 'Le nouveau jeton doit être accepté');

    // Remettre le mot de passe commun pour la suite des tests
    const resetReq = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${newToken}`,
      },
      body: JSON.stringify({
        currentPassword: newPassword,
        newPassword: commonPassword,
      }),
    });
    await changePasswordRoute(resetReq);
  });

  it('3. Anonymisation RGPD : toutes les sessions actives de l’usager sont révoquées', async () => {
    // A. Émission d'un token actif pour l'usager éligible RGPD
    const rgpdToken = authService.generateToken({
      sub: rgpdUserId,
      email: rgpdUserEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // B. Vérification que le token est valide avant anonymisation
    const meBefore = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${rgpdToken}` },
    });
    const meBeforeRes = await meRoute(meBefore);
    assert.strictEqual(meBeforeRes.status, 200);

    // C. Exécution de l'anonymisation RGPD
    const anonymisationResult = await rgpdService.runAnonymisation({
      mode: 'MANUEL',
      adminUserId,
    });

    const isAnonymized = anonymisationResult.details.some(
      d => d.userId === rgpdUserId && d.success,
    );
    assert.strictEqual(isAnonymized, true, 'L’usager doit être anonymisé');

    // D. Le jeton doit être immédiatement révoqué et rejeté à 401
    const meAfter = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${rgpdToken}` },
    });
    const meAfterRes = await meRoute(meAfter);
    assert.strictEqual(meAfterRes.status, 401, 'Le jeton d’un usager anonymisé doit être rejeté');
  });

  it('4. Révocation administrative : contrôle RBAC et déconnexion forcée', async () => {
    // A. Contrôle RBAC : Rejet à 401 si appel non authentifié
    const unauthReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${targetUserId}/revoke-sessions`,
      {
        method: 'POST',
      },
    );
    const unauthRes = await revokeSessionsRoute(unauthReq, {
      params: Promise.resolve({ id: targetUserId }),
    });
    assert.strictEqual(unauthRes.status, 401);

    // B. Contrôle RBAC : Rejet à 403 si appelé par un CITOYEN
    const activeCitoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;
    const citoyenReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${targetUserId}/revoke-sessions`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${activeCitoyenToken}` },
      },
    );
    const citoyenRes = await revokeSessionsRoute(citoyenReq, {
      params: Promise.resolve({ id: targetUserId }),
    });
    assert.strictEqual(citoyenRes.status, 403);

    // C. Contrôle RBAC : Rejet à 403 si appelé par un GESTIONNAIRE
    const gestReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${targetUserId}/revoke-sessions`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${gestToken}` },
      },
    );
    const gestRes = await revokeSessionsRoute(gestReq, {
      params: Promise.resolve({ id: targetUserId }),
    });
    assert.strictEqual(gestRes.status, 403);

    // D. Vérification que la session de targetUserId est active
    const meBefore = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${targetToken}` },
    });
    const meBeforeRes = await meRoute(meBefore);
    assert.strictEqual(meBeforeRes.status, 200);

    // E. Déconnexion forcée par un ADMINISTRATEUR → HTTP 200
    const adminReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${targetUserId}/revoke-sessions`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${adminToken}`,
          'x-correlation-id': `corr-admin-force-${testRunId}`,
        },
      },
    );
    const adminRes = await revokeSessionsRoute(adminReq, {
      params: Promise.resolve({ id: targetUserId }),
    });
    assert.strictEqual(adminRes.status, 200);

    // F. La session active de l'utilisateur ciblé est immédiatement révoquée → 401
    const meAfter = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${targetToken}` },
    });
    const meAfterRes = await meRoute(meAfter);
    assert.strictEqual(
      meAfterRes.status,
      401,
      'Toutes les sessions de l’usager doivent être invalidées',
    );

    // G. Vérification de la traçabilité dans la table audit_logs
    const auditRes = await query<{
      user_id: string;
      action: string;
      entite_type: string;
      entite_id: string;
      details: { action: string; targetUserId: string };
    }>(
      `SELECT user_id, action, entite_type, entite_id, details
       FROM audit_logs
       WHERE entite_id = $1 AND details->>'action' = 'ADMIN_FORCE_LOGOUT'
       ORDER BY created_at DESC
       LIMIT 1;`,
      [targetUserId],
    );

    assert.strictEqual(
      auditRes.rows.length,
      1,
      'L’action de déconnexion forcée doit être inscrite dans audit_logs',
    );
    assert.strictEqual(auditRes.rows[0].user_id, adminUserId);
    assert.strictEqual(auditRes.rows[0].action, 'ACTION_ADMIN');
    assert.strictEqual(auditRes.rows[0].entite_type, 'UTILISATEUR');
    assert.strictEqual(auditRes.rows[0].entite_id, targetUserId);
    assert.strictEqual(auditRes.rows[0].details.action, 'ADMIN_FORCE_LOGOUT');
  });

  it('5. Rejet d’un jeton révoqué malgré une signature cryptographiquement valide', async () => {
    // Création d'un token valide signé avec env.JWT_SECRET
    const validSignedToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    // Révocation explicite
    await sessionRevocationService.revokeToken(validSignedToken, 'LOGOUT');

    // Tentative de vérification
    assert.throws(() => {
      authService.verifyToken(validSignedToken);
    }, /Session révoquée : ce jeton a été invalidé/);
  });

  it('6. Purge automatique des entrées expirées en base', async () => {
    const expiredTokenId = `expired-${Math.random().toString(36).substring(2, 8)}`;
    const activeTokenId = `active-${Math.random().toString(36).substring(2, 8)}`;

    // Inscription en base d'une entrée expirée (1 heure dans le passé)
    await query(
      `INSERT INTO auth_revocations (token_id, user_id, revocation_type, reason, revoked_at, expires_at)
       VALUES ($1, $2, 'TOKEN', 'LOGOUT', CURRENT_TIMESTAMP - INTERVAL '2 hours', CURRENT_TIMESTAMP - INTERVAL '1 hour');`,
      [expiredTokenId, adminUserId],
    );

    // Inscription en base d'une entrée active (1 jour dans le futur)
    await query(
      `INSERT INTO auth_revocations (token_id, user_id, revocation_type, reason, revoked_at, expires_at)
       VALUES ($1, $2, 'TOKEN', 'LOGOUT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 day');`,
      [activeTokenId, adminUserId],
    );

    const { purgedCount } = await sessionRevocationService.purgeExpiredRevocations();
    assert.ok(purgedCount >= 1, 'Au moins une entrée expirée doit être purgée');

    // Vérification que l'entrée expirée n'existe plus en base
    const checkExpired = await query(
      `SELECT COUNT(*) as count FROM auth_revocations WHERE token_id = $1`,
      [expiredTokenId],
    );
    assert.strictEqual(parseInt(checkExpired.rows[0].count, 10), 0);

    // Vérification que l'entrée active existe toujours
    const checkActive = await query(
      `SELECT COUNT(*) as count FROM auth_revocations WHERE token_id = $1`,
      [activeTokenId],
    );
    assert.strictEqual(parseInt(checkActive.rows[0].count, 10), 1);

    // Nettoyage de l'entrée active de test
    await query(`DELETE FROM auth_revocations WHERE token_id = $1`, [activeTokenId]);
  });
});
