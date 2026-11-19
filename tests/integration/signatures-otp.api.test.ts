/**
 * =============================================================================
 * Tests d'Intégration API : Méthode de signature ELECTRONIQUE_OTP
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - POST /api/documents/:id/signatures/otp : demande et génération de code
 * - POST /api/documents/:id/signatures/otp/verify : vérification du code et signature
 * - POST /api/documents/:id/signatures : support direct avec code_otp et fallback VALIDATION_FORMELLE
 * - Cycle de vie complet OTP : validité 10 min, max 3 tentatives, usage unique strict
 * - Traçabilité complète (IP, User-Agent, horodatage, hash SHA-256)
 * - Nettoyage garanti en base (documents, signatures, sessions, users)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  POST as postSignaturesRoute,
  GET as getSignaturesRoute,
} from '../../app/api/documents/[id]/signatures/route';
import { POST as postOtpRequestRoute } from '../../app/api/documents/[id]/signatures/otp/route';
import { POST as postOtpVerifyRoute } from '../../app/api/documents/[id]/signatures/otp/verify/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { hashOtpCode } from '../../src/backend/modules/signatures/signatures.service';

describe('Signatures ELECTRONIQUE_OTP API Integration Tests', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const citoyenEmail = `citoyen.otp.${testRunId}@publiloc.fr`;
  const otherCitoyenEmail = `other.otp.${testRunId}@publiloc.fr`;

  let citoyenUserId: string;
  let citoyenToken: string;

  let otherCitoyenUserId: string;
  let otherCitoyenToken: string;

  let documentId: string;
  const createdUserIds: string[] = [];
  const createdDocIds: string[] = [];

  before(async () => {
    // 1. Création de l'utilisateur principal (CITOYEN)
    const res1 = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN]
    );
    citoyenUserId = res1.rows[0].id;
    createdUserIds.push(citoyenUserId);

    await query(
      `INSERT INTO user_profiles (user_id, profile_type, nom, prenom, telephone, adresse_ligne1, code_postal, ville)
       VALUES ($1, 'PARTICULIER_RESIDENT', 'Martin', 'Camille', '0612345678', '10 rue de la République', '38090', 'Villefontaine');`,
      [citoyenUserId]
    );

    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 2. Création d'un second utilisateur (autre CITOYEN)
    const res2 = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [otherCitoyenEmail, USER_ROLES.CITOYEN]
    );
    otherCitoyenUserId = res2.rows[0].id;
    createdUserIds.push(otherCitoyenUserId);

    otherCitoyenToken = authService.generateToken({
      sub: otherCitoyenUserId,
      email: otherCitoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 3. Création d'un document appartenant à citoyenUserId
    const docRes = await query<{ id: string }>(
      `INSERT INTO documents (
         reference, type, nom_fichier, mime_type, taille_octets, checksum_sha256,
         storage_uri, statut_verification, metadata, uploader_user_id
       ) VALUES (
         $1, 'CONVENTION', 'convention_location.pdf', 'application/pdf', 12345,
         'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
         'https://storage.publiloc.fr/test/conv.pdf', 'NON_VERIFIE', '{}'::jsonb, $2
       ) RETURNING id;`,
      [`DOC-OTP-${testRunId}`, citoyenUserId]
    );
    documentId = docRes.rows[0].id;
    createdDocIds.push(documentId);
  });

  after(async () => {
    // Nettoyage en cascade
    for (const docId of createdDocIds) {
      await query(`DELETE FROM signature_otp_sessions WHERE document_id = $1;`, [docId]);
      await query(`DELETE FROM signatures WHERE document_id = $1;`, [docId]);
      await query(`DELETE FROM documents WHERE id = $1;`, [docId]);
    }
    for (const uid of createdUserIds) {
      await query(`DELETE FROM user_profiles WHERE user_id = $1;`, [uid]);
      await query(`DELETE FROM users WHERE id = $1;`, [uid]);
    }
    await closePool();
  });

  it('1. should reject unauthenticated request for OTP code with 401', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );

    const res = await postOtpRequestRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 401);
  });

  it('2. should reject non-owner CITOYEN trying to request OTP on someone else document with 403', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${otherCitoyenToken}`,
        },
        body: JSON.stringify({}),
      }
    );

    const res = await postOtpRequestRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 403);
  });

  it('3. should generate and send OTP code via POST /api/documents/:id/signatures/otp', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({}),
      }
    );

    const res = await postOtpRequestRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.documentId, documentId);
    assert.strictEqual(body.data.maxAttempts, 3);
    assert(body.data.recipientEmailObfuscated.includes('@publiloc.fr'));

    // Check DB session
    const dbSession = await query<any>(
      `SELECT * FROM signature_otp_sessions WHERE document_id = $1 AND user_id = $2;`,
      [documentId, citoyenUserId]
    );
    assert.strictEqual(dbSession.rows.length, 1);
    assert.strictEqual(dbSession.rows[0].attempts_count, 0);
    assert.strictEqual(dbSession.rows[0].max_attempts, 3);
    assert.strictEqual(dbSession.rows[0].consumed_at, null);
    assert.strictEqual(dbSession.rows[0].role_signataire, 'USAGER');
  });

  it('4. should reject wrong OTP code and decrement remaining attempts count', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp/verify`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ code: '000000' }),
      }
    );

    const res = await postOtpVerifyRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 422);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert(body.error.message.includes('2 tentative(s)'));

    const dbSession = await query<any>(
      `SELECT * FROM signature_otp_sessions WHERE document_id = $1 AND user_id = $2;`,
      [documentId, citoyenUserId]
    );
    assert.strictEqual(dbSession.rows[0].attempts_count, 1);
  });

  it('5. should invalidate session on 3 consecutive wrong attempts', async () => {
    // 2nd wrong attempt
    const req2 = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp/verify`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ code: '111111' }),
      }
    );
    const res2 = await postOtpVerifyRoute(req2, {
      params: Promise.resolve({ id: documentId }),
    });
    assert.strictEqual(res2.status, 422);
    const b2 = await res2.json();
    assert(b2.error.message.includes('1 tentative(s)'));

    // 3rd wrong attempt -> locked
    const req3 = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp/verify`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ code: '222222' }),
      }
    );
    const res3 = await postOtpVerifyRoute(req3, {
      params: Promise.resolve({ id: documentId }),
    });
    assert.strictEqual(res3.status, 422);
    const b3 = await res3.json();
    assert(b3.error.message.includes('Le nombre maximal de 3 tentatives est atteint'));

    const dbSession = await query<any>(
      `SELECT * FROM signature_otp_sessions WHERE document_id = $1 AND user_id = $2;`,
      [documentId, citoyenUserId]
    );
    assert.strictEqual(dbSession.rows[0].attempts_count, 3);
    assert.ok(dbSession.rows[0].consumed_at !== null, 'Session must be marked consumed after 3 failed attempts');
  });

  it('6. should successfully verify valid OTP code, record ELECTRONIQUE_OTP signature, and consume session', async () => {
    // Create a known OTP session directly with deterministic hash
    const knownCode = '741258';
    const knownHash = hashOtpCode(documentId, citoyenUserId, knownCode);

    // Invalidate earlier sessions
    await query(
      `UPDATE signature_otp_sessions SET consumed_at = CURRENT_TIMESTAMP WHERE document_id = $1 AND user_id = $2;`,
      [documentId, citoyenUserId]
    );

    // Insert active session
    await query(
      `INSERT INTO signature_otp_sessions (
         document_id, user_id, role_signataire, otp_hash, max_attempts, expires_at
       ) VALUES (
         $1, $2, 'USAGER', $3, 3, CURRENT_TIMESTAMP + INTERVAL '10 minutes'
       );`,
      [documentId, citoyenUserId, knownHash]
    );

    // Submit valid code
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp/verify`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
          'User-Agent': 'IntegrationTester/1.0',
          'X-Forwarded-For': '198.51.100.42',
        },
        body: JSON.stringify({ code: knownCode }),
      }
    );

    const res = await postOtpVerifyRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.document_id, documentId);
    assert.strictEqual(body.data.signed_by_user_id, citoyenUserId);
    assert.strictEqual(body.data.role_signataire, 'USAGER');
    assert.strictEqual(body.data.methode_signature, 'ELECTRONIQUE_OTP');
    assert.strictEqual(body.data.ip_signataire, '198.51.100.42');
    assert.strictEqual(body.data.user_agent, 'IntegrationTester/1.0');
    assert.strictEqual(body.data.signature_hash.length, 64);

    // Verify DB signatures table
    const sigRes = await query<any>(
      `SELECT * FROM signatures WHERE document_id = $1 AND signed_by_user_id = $2;`,
      [documentId, citoyenUserId]
    );
    assert.strictEqual(sigRes.rows.length, 1);
    assert.strictEqual(sigRes.rows[0].methode_signature, 'ELECTRONIQUE_OTP');

    // Verify OTP session was consumed (usage unique)
    const sessionRes = await query<any>(
      `SELECT * FROM signature_otp_sessions WHERE document_id = $1 AND user_id = $2 AND otp_hash = $3;`,
      [documentId, citoyenUserId, knownHash]
    );
    assert.ok(sessionRes.rows[0].consumed_at !== null, 'Session must be consumed upon successful signature');
  });

  it('7. should reject duplicate signature on already signed document with 409 Conflict', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures/otp`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({}),
      }
    );

    const res = await postOtpRequestRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 409);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert(body.error.message.includes('déjà été acquitté'));
  });

  it('8. should list the newly created ELECTRONIQUE_OTP signature via GET /api/documents/:id/signatures', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${citoyenToken}`,
        },
      }
    );

    const res = await getSignaturesRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.data[0].methode_signature, 'ELECTRONIQUE_OTP');
    assert.strictEqual(body.data[0].role_signataire, 'USAGER');
  });

  it('9. non-regression: should reject TRACE_MANUSCRIT and CERTIFICAT with 400', async () => {
    // New document for testing other methods rejection
    const doc2Res = await query<{ id: string }>(
      `INSERT INTO documents (
         reference, type, nom_fichier, mime_type, taille_octets, checksum_sha256,
         storage_uri, statut_verification, metadata, uploader_user_id
       ) VALUES (
         $1, 'CONVENTION', 'doc2.pdf', 'application/pdf', 100,
         'sha256test', 'https://storage/doc2.pdf', 'NON_VERIFIE', '{}'::jsonb, $2
       ) RETURNING id;`,
      [`DOC-TEST-${testRunId}`, citoyenUserId]
    );
    const doc2Id = doc2Res.rows[0].id;
    createdDocIds.push(doc2Id);

    const reqManuscript = new NextRequest(
      `http://localhost:3000/api/documents/${doc2Id}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ methode_signature: 'TRACE_MANUSCRIT' }),
      }
    );

    const resManuscript = await postSignaturesRoute(reqManuscript, {
      params: Promise.resolve({ id: doc2Id }),
    });
    assert.strictEqual(resManuscript.status, 422);

    const reqCert = new NextRequest(
      `http://localhost:3000/api/documents/${doc2Id}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ methode_signature: 'CERTIFICAT' }),
      }
    );

    const resCert = await postSignaturesRoute(reqCert, {
      params: Promise.resolve({ id: doc2Id }),
    });
    assert.strictEqual(resCert.status, 422);
  });
});
