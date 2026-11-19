/**
 * =============================================================================
 * Tests d'Intégration API : Méthode de signature TRACE_MANUSCRIT
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture complète :
 * 1. Rejet d'un appel TRACE_MANUSCRIT sans image de tracé (422)
 * 2. Rejet d'un appel TRACE_MANUSCRIT avec image invalide / trop petite (400)
 * 3. Enregistrement réussi d'une signature TRACE_MANUSCRIT avec tracé PNG valide (201)
 * 4. Contrôle de persistance en base de données :
 *    - Enregistrement de signature avec methode_signature = 'TRACE_MANUSCRIT'
 *    - Hash SHA-256 calculé et traçabilité probante (IP, User-Agent)
 *    - Document de pièce jointe rattaché dans la table documents (image PNG, metadata)
 * 5. Non-régression sur VALIDATION_FORMELLE (201) et CERTIFICAT (422 rejeté)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  POST as postSignaturesRoute,
  GET as getSignaturesRoute,
} from '../../app/api/documents/[id]/signatures/route';

import { query } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

function createDummyPngBuffer(width = 200, height = 100, totalSize = 800): Buffer {
  const buf = Buffer.alloc(totalSize);
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf[4] = 0x0d;
  buf[5] = 0x0a;
  buf[6] = 0x1a;
  buf[7] = 0x0a;

  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 4, 'ascii');

  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 6;
  buf[26] = 0;
  buf[27] = 0;
  buf[28] = 0;

  for (let i = 29; i < totalSize; i++) {
    buf[i] = (i * 37) % 256;
  }

  return buf;
}

describe('Signatures TRACE_MANUSCRIT API Integration Tests', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const citoyenEmail = `citoyen.trace.${testRunId}@publiloc.fr`;

  let citoyenUserId: string;
  let citoyenToken: string;
  let documentId: string;

  const createdUserIds: string[] = [];
  const createdDocIds: string[] = [];

  before(async () => {
    // 1. Création utilisateur de test
    const userRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN]
    );
    citoyenUserId = userRes.rows[0].id;
    createdUserIds.push(citoyenUserId);

    await query(
      `INSERT INTO user_profiles (user_id, profile_type, nom, prenom, telephone, adresse_ligne1, code_postal, ville)
       VALUES ($1, 'PARTICULIER_RESIDENT', 'Dupont', 'Marie', '0600000000', '1 place de la Mairie', '38090', 'Villefontaine');`,
      [citoyenUserId]
    );

    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 2. Création document rattaché
    const docRes = await query<{ id: string }>(
      `INSERT INTO documents (
         reference, type, nom_fichier, mime_type, taille_octets, checksum_sha256,
         storage_uri, statut_verification, metadata, uploader_user_id
       ) VALUES (
         $1, 'CONVENTION', 'convention_test_trace.pdf', 'application/pdf', 15000,
         'sha256_mock_hash_for_test', 'local://conventions/test.pdf', 'NON_VERIFIE', '{}'::jsonb, $2
       ) RETURNING id;`,
      [`DOC-TRACE-${testRunId}`, citoyenUserId]
    );
    documentId = docRes.rows[0].id;
    createdDocIds.push(documentId);
  });

  after(async () => {
    // Nettoyage en cascade
    if (createdDocIds.length > 0) {
      await query(
        `DELETE FROM signatures WHERE document_id = ANY($1::uuid[]);`,
        [createdDocIds]
      );
      await query(
        `DELETE FROM documents WHERE metadata->>'document_cible_id' = ANY($1::text[]);`,
        [createdDocIds]
      );
      await query(
        `DELETE FROM documents WHERE id = ANY($1::uuid[]);`,
        [createdDocIds]
      );
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }
  });

  it('1. devrait rejeter TRACE_MANUSCRIT si aucune image de tracé n’est fournie (422)', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          methode_signature: 'TRACE_MANUSCRIT',
        }),
      }
    );

    const res = await postSignaturesRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 422);
    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('2. devrait rejeter TRACE_MANUSCRIT si l’image est corrompue ou trop petite (422)', async () => {
    // Image trop petite (< 500 octets)
    const smallPng = createDummyPngBuffer(120, 60, 200);
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          methode_signature: 'TRACE_MANUSCRIT',
          trace_image: `data:image/png;base64,${smallPng.toString('base64')}`,
        }),
      }
    );

    const res = await postSignaturesRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 422);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert(body.error?.message?.includes('insuffisant'));
  });

  it('3. devrait enregistrer la signature TRACE_MANUSCRIT avec succès (201)', async () => {
    const validPng = createDummyPngBuffer(280, 110, 850);
    const dataUrl = `data:image/png;base64,${validPng.toString('base64')}`;

    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
          'User-Agent': 'PubliLocTablet/1.0',
          'x-forwarded-for': '192.168.1.100',
        },
        body: JSON.stringify({
          methode_signature: 'TRACE_MANUSCRIT',
          trace_image: dataUrl,
          role_signataire: 'USAGER',
        }),
      }
    );

    const res = await postSignaturesRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.methode_signature, 'TRACE_MANUSCRIT');
    assert.strictEqual(body.data.role_signataire, 'USAGER');
    assert.strictEqual(body.data.ip_signataire, '192.168.1.100');
    assert(body.data.signature_hash && body.data.signature_hash.length === 64);
    assert(body.data.certificat_reference); // UUID du document trace rattaché

    // Vérification en base de données
    const sigInDb = await query<{
      id: string;
      methode_signature: string;
      certificat_reference: string;
      signature_hash: string;
    }>(
      `SELECT id, methode_signature, certificat_reference, signature_hash
       FROM signatures
       WHERE id = $1;`,
      [body.data.id]
    );
    assert.strictEqual(sigInDb.rowCount, 1);
    assert.strictEqual(sigInDb.rows[0].methode_signature, 'TRACE_MANUSCRIT');
    assert.strictEqual(sigInDb.rows[0].signature_hash, body.data.signature_hash);

    // Vérification du document de tracé rattaché
    const traceDocId = sigInDb.rows[0].certificat_reference;
    const docInDb = await query<{
      id: string;
      mime_type: string;
      metadata: any;
    }>(
      `SELECT id, mime_type, metadata
       FROM documents
       WHERE id = $1;`,
      [traceDocId]
    );
    assert.strictEqual(docInDb.rowCount, 1);
    assert.strictEqual(docInDb.rows[0].mime_type, 'image/png');
    assert.strictEqual(docInDb.rows[0].metadata?.type_piece, 'SIGNATURE_TRACE_MANUSCRIT');
    assert.strictEqual(docInDb.rows[0].metadata?.document_cible_id, documentId);
  });

  it('4. non-régression : VALIDATION_FORMELLE fonctionne toujours (201)', async () => {
    // Création d'un second document
    const doc2Res = await query<{ id: string }>(
      `INSERT INTO documents (
         reference, type, nom_fichier, mime_type, taille_octets, checksum_sha256,
         storage_uri, statut_verification, metadata, uploader_user_id
       ) VALUES (
         $1, 'CONVENTION', 'convention_formal.pdf', 'application/pdf', 10000,
         'sha256_mock_formal', 'local://conventions/formal.pdf', 'NON_VERIFIE', '{}'::jsonb, $2
       ) RETURNING id;`,
      [`DOC-FORMAL-${testRunId}`, citoyenUserId]
    );
    const doc2Id = doc2Res.rows[0].id;
    createdDocIds.push(doc2Id);

    const req = new NextRequest(
      `http://localhost:3000/api/documents/${doc2Id}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          methode_signature: 'VALIDATION_FORMELLE',
          role_signataire: 'USAGER',
        }),
      }
    );

    const res = await postSignaturesRoute(req, {
      params: Promise.resolve({ id: doc2Id }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.methode_signature, 'VALIDATION_FORMELLE');
  });

  it('5. non-régression : CERTIFICAT reste rejetée avec 422', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/documents/${documentId}/signatures`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          methode_signature: 'CERTIFICAT',
        }),
      }
    );

    const res = await postSignaturesRoute(req, {
      params: Promise.resolve({ id: documentId }),
    });

    assert.strictEqual(res.status, 422);
  });
});
