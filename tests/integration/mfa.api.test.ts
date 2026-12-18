/**
 * =============================================================================
 * Tests d'Intégration API : Double Authentification MFA/TOTP (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Sécurisation des rôles à privilèges (GESTIONNAIRE et ADMINISTRATEUR).
 *
 * Scénarios couverts :
 * 1. Enrôlement volontaire MFA (POST /api/auth/mfa/setup, POST /api/auth/mfa/enable)
 * 2. Rejet d'accès à l'enrôlement pour les rôles non privilégiés (CITOYEN -> HTTP 403)
 * 3. Connexion en deux temps sur compte avec MFA actif :
 *    - POST /api/auth/login -> HTTP 200 avec { mfaRequired: true, mfaTicket: "..." } sans cookie de session
 *    - POST /api/auth/login/mfa -> vérification TOTP, émission du JWT complet et cookie de session
 * 4. Connexion via code de secours d'urgence et invalidation irréversible après usage (usage unique)
 * 5. Rejet immédiat de tout code invalide ou expiré (HTTP 401)
 * 6. Consultation du statut MFA (GET /api/auth/mfa/status)
 * 7. Désactivation volontaire du MFA (POST /api/auth/mfa/disable) avec confirmation du mot de passe
 * 8. Procédure administrative de réinitialisation forcée (POST /api/admin/users/[id]/mfa/reset) :
 *    - Succès pour un ADMINISTRATEUR ciblant un GESTIONNAIRE
 *    - Révocation immédiate des sessions actives du gestionnaire
 *    - Contrôle RBAC strict : 403 si appelant non admin ou tentative d'auto-réinitialisation
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { generateSync } from 'otplib';
import { POST as loginRoute } from '../../app/api/auth/login/route';
import { POST as loginMfaRoute } from '../../app/api/auth/login/mfa/route';
import { GET as mfaStatusRoute } from '../../app/api/auth/mfa/status/route';
import { POST as mfaSetupRoute } from '../../app/api/auth/mfa/setup/route';
import { POST as mfaEnableRoute } from '../../app/api/auth/mfa/enable/route';
import { POST as mfaDisableRoute } from '../../app/api/auth/mfa/disable/route';
import { POST as adminResetMfaRoute } from '../../app/api/admin/users/[id]/mfa/reset/route';
import { GET as meRoute } from '../../app/api/auth/me/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';

describe('MFA / TOTP API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);

  const adminEmail = `admin.mfa.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.mfa.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.mfa.${testRunId}@publiloc.fr`;
  const commonPassword = 'Password123!Secure';

  let adminUserId: string;
  let adminToken: string;
  let gestUserId: string;
  let gestToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];

  before(async () => {
    process.env.APP_ENCRYPTION_KEY =
      process.env.APP_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    const passwordHash = await bcrypt.hash(commonPassword, 10);

    // 1. Administrateur
    const adminRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, 'ADMINISTRATEUR', 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [adminEmail, passwordHash],
    );
    adminUserId = adminRes.rows[0].id;
    createdUserIds.push(adminUserId);

    // 2. Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, 'GESTIONNAIRE', 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [gestEmail, passwordHash],
    );
    gestUserId = gestRes.rows[0].id;
    createdUserIds.push(gestUserId);

    // 3. Citoyen
    const citoyenRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, $2, 'CITOYEN', 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, passwordHash],
    );
    citoyenUserId = citoyenRes.rows[0].id;
    createdUserIds.push(citoyenUserId);

    // Profils minimaux
    for (const uid of [adminUserId, gestUserId, citoyenUserId]) {
      await query(
        `INSERT INTO user_profiles (user_id, profile_type, nom, prenom, telephone, adresse_ligne1, code_postal, ville)
         VALUES ($1, 'PARTICULIER_RESIDENT', 'NomTest', 'PrenomTest', '0600000000', '1 rue de la Mairie', '75001', 'Paris')
         ON CONFLICT (user_id) DO NOTHING;`,
        [uid],
      );
    }

    // Tokens initiaux
    adminToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: 'ADMINISTRATEUR',
      statut: 'ACTIF',
      scope: 'FULL',
    }).token;

    gestToken = authService.generateToken({
      sub: gestUserId,
      email: gestEmail,
      role: 'GESTIONNAIRE',
      statut: 'ACTIF',
      scope: 'FULL',
    }).token;

    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: 'CITOYEN',
      statut: 'ACTIF',
      scope: 'FULL',
    }).token;
  });

  after(async () => {
    for (const uid of createdUserIds) {
      await query('DELETE FROM user_profiles WHERE user_id = $1;', [uid]);
      await query('DELETE FROM auth_revocations WHERE user_id = $1;', [uid]);
      await query('DELETE FROM audit_logs WHERE user_id = $1 OR entite_id = $1::text;', [uid]);
      await query('DELETE FROM users WHERE id = $1;', [uid]);
    }
    await closePool();
  });

  it('1. CITOYEN cannot initiate MFA setup (HTTP 403 Forbidden)', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/mfa/setup', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${citoyenToken}`,
      },
    });

    const res = await mfaSetupRoute(req);
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  let enrolledSecret: string;
  let savedBackupCodes: string[] = [];

  it('2. GESTIONNAIRE can initiate MFA setup (generates secret, QR code, otpauth URL)', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/mfa/setup', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${gestToken}`,
      },
    });

    const res = await mfaSetupRoute(req);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.secret);
    assert.ok(body.data.otpauthUrl);
    assert.ok(body.data.qrCodeDataUrl);
    assert.ok(body.data.qrCodeDataUrl.startsWith('data:image/png;base64,'));

    enrolledSecret = body.data.secret;
  });

  it('3. Rejects MFA enablement with wrong TOTP code (HTTP 400)', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/mfa/enable', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({
        secret: enrolledSecret,
        code: '000000',
      }),
    });

    const res = await mfaEnableRoute(req);
    assert.strictEqual(res.status, 400);
  });

  it('4. Successfully enables MFA with valid TOTP code and returns 8 backup codes', async () => {
    const validTotp = generateSync({ secret: enrolledSecret });

    const req = new NextRequest('http://localhost:3000/api/auth/mfa/enable', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({
        secret: enrolledSecret,
        code: validTotp,
      }),
    });

    const res = await mfaEnableRoute(req);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.backupCodes.length, 8);
    savedBackupCodes = body.data.backupCodes;

    // Vérification du statut
    const statusReq = new NextRequest('http://localhost:3000/api/auth/mfa/status', {
      headers: { authorization: `Bearer ${gestToken}` },
    });
    const statusRes = await mfaStatusRoute(statusReq);
    const statusBody = await statusRes.json();
    assert.strictEqual(statusBody.data.mfaEnabled, true);
    assert.strictEqual(statusBody.data.remainingBackupCodesCount, 8);
  });

  let mfaLoginTicket: string;

  it('5. Login with password returns MFA challenge ticket without session cookie', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: gestEmail,
        password: commonPassword,
      }),
    });

    const res = await loginRoute(req);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.data.mfaRequired, true);
    assert.ok(body.data.mfaTicket);
    assert.strictEqual(body.data.token, undefined);

    mfaLoginTicket = body.data.mfaTicket;
  });

  it('6. Complete login with valid TOTP code returns session token and sets cookie', async () => {
    const validTotp = generateSync({ secret: enrolledSecret });

    const req = new NextRequest('http://localhost:3000/api/auth/login/mfa', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mfaTicket: mfaLoginTicket,
        code: validTotp,
      }),
    });

    const res = await loginMfaRoute(req);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.data.token);
    assert.strictEqual(body.data.user.email, gestEmail);

    // Vérification de la session
    const meReq = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${body.data.token}` },
    });
    const meRes = await meRoute(meReq);
    assert.strictEqual(meRes.status, 200);
  });

  it('7. Login with backup code succeeds and invalidates the backup code for subsequent attempts', async () => {
    // Nouvelle tentative de login pour obtenir un nouveau ticket
    const loginReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: gestEmail,
        password: commonPassword,
      }),
    });
    const loginRes = await loginRoute(loginReq);
    const loginBody = await loginRes.json();
    const ticket = loginBody.data.mfaTicket;

    const usedBackupCode = savedBackupCodes[0];

    // 1ère utilisation du code de secours : Succès
    const mfaReq1 = new NextRequest('http://localhost:3000/api/auth/login/mfa', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mfaTicket: ticket,
        code: usedBackupCode,
      }),
    });
    const mfaRes1 = await loginMfaRoute(mfaReq1);
    assert.strictEqual(mfaRes1.status, 200);

    // Vérifier que le compteur de codes restants est passé à 7
    const statusReq = new NextRequest('http://localhost:3000/api/auth/mfa/status', {
      headers: { authorization: `Bearer ${gestToken}` },
    });
    const statusRes = await mfaStatusRoute(statusReq);
    const statusBody = await statusRes.json();
    assert.strictEqual(statusBody.data.remainingBackupCodesCount, 7);

    // 2ème tentative avec un nouveau ticket mais LE MÊME code de secours : Échec 401
    const loginReq2 = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: gestEmail,
        password: commonPassword,
      }),
    });
    const loginRes2 = await loginRoute(loginReq2);
    const ticket2 = (await loginRes2.json()).data.mfaTicket;

    const mfaReq2 = new NextRequest('http://localhost:3000/api/auth/login/mfa', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mfaTicket: ticket2,
        code: usedBackupCode,
      }),
    });
    const mfaRes2 = await loginMfaRoute(mfaReq2);
    assert.strictEqual(mfaRes2.status, 401);
  });

  it('8. Voluntary MFA disable requires current password verification', async () => {
    // Mauvais mot de passe -> 401
    const badReq = new NextRequest('http://localhost:3000/api/auth/mfa/disable', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword!',
      }),
    });
    const badRes = await mfaDisableRoute(badReq);
    assert.strictEqual(badRes.status, 401);

    // Bon mot de passe -> 200
    const okReq = new NextRequest('http://localhost:3000/api/auth/mfa/disable', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({
        currentPassword: commonPassword,
      }),
    });
    const okRes = await mfaDisableRoute(okReq);
    assert.strictEqual(okRes.status, 200);

    // Vérification que le MFA est désormais désactivé
    const statusReq = new NextRequest('http://localhost:3000/api/auth/mfa/status', {
      headers: { authorization: `Bearer ${gestToken}` },
    });
    const statusRes = await mfaStatusRoute(statusReq);
    assert.strictEqual((await statusRes.json()).data.mfaEnabled, false);
  });

  it('9. Administrative force reset by ADMINISTRATEUR on GESTIONNAIRE with RBAC security', async () => {
    // 1. Réactivation du MFA sur le compte gestionnaire
    const setupReq = new NextRequest('http://localhost:3000/api/auth/mfa/setup', {
      method: 'POST',
      headers: { authorization: `Bearer ${gestToken}` },
    });
    const setupRes = await mfaSetupRoute(setupReq);
    const newSecret = (await setupRes.json()).data.secret;
    const validCode = generateSync({ secret: newSecret });

    const enableReq = new NextRequest('http://localhost:3000/api/auth/mfa/enable', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({ secret: newSecret, code: validCode }),
    });
    await mfaEnableRoute(enableReq);

    // 2. Rejet si un non-administrateur tente la réinitialisation forcée (ex: CITOYEN) -> 403
    const unauthorizedReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${gestUserId}/mfa/reset`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${citoyenToken}` },
      },
    );
    const unauthorizedRes = await adminResetMfaRoute(unauthorizedReq, {
      params: Promise.resolve({ id: gestUserId }),
    });
    assert.strictEqual(unauthorizedRes.status, 403);

    // 3. Rejet si un ADMINISTRATEUR tente de réinitialiser son propre MFA par cette route -> 403
    const selfResetReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${adminUserId}/mfa/reset`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
      },
    );
    const selfResetRes = await adminResetMfaRoute(selfResetReq, {
      params: Promise.resolve({ id: adminUserId }),
    });
    assert.strictEqual(selfResetRes.status, 403);

    // 4. Succès : ADMINISTRATEUR réinitialise le MFA du GESTIONNAIRE
    const resetReq = new NextRequest(
      `http://localhost:3000/api/admin/users/${gestUserId}/mfa/reset`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
      },
    );
    const resetRes = await adminResetMfaRoute(resetReq, {
      params: Promise.resolve({ id: gestUserId }),
    });
    assert.strictEqual(resetRes.status, 200);

    // Vérifier que le statut MFA du gestionnaire est repassé à false
    const checkUser = await query<{ mfa_enabled: boolean }>(
      'SELECT mfa_enabled FROM users WHERE id = $1;',
      [gestUserId],
    );
    assert.strictEqual(checkUser.rows[0].mfa_enabled, false);

    // Vérifier que l'ancien jeton du gestionnaire a été révoqué suite au reset forcé
    const meReq = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${gestToken}` },
    });
    const meRes = await meRoute(meReq);
    assert.strictEqual(meRes.status, 401);
  });
});
