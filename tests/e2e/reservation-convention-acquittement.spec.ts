/**
 * =============================================================================
 * Test End-to-End (E2E) : Parcours Convention & Acquittement Formel
 * Fichier : tests/e2e/reservation-convention-acquittement.spec.ts
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 *
 * Scénario complet sans mocks exécuté sur base PostgreSQL Cloud SQL réelle :
 * 1. Création d'une réservation par un usager citoyen de test (POST /api/reservations)
 * 2. Validation de cette réservation par un gestionnaire de test (PATCH /api/reservations/:id/valider)
 * 3. Vérification de la création effective d'un document de type CONVENTION en base
 *    et existence physique sur disque du fichier PDF valide (header %PDF-1.4, xref, %%EOF)
 * 4. Téléchargement réel via GET /api/documents/:id/download et vérification stricte du checksum SHA-256
 * 5. Enregistrement d'un acquittement formel (double clic) par l'usager via POST /api/documents/:id/signatures
 * 6. Vérification via GET /api/documents/:id/signatures que l'acquittement est fidèlement restitué
 *
 * Isolation & Nettoyage :
 * - Nettoyage complet (signatures, documents, fichiers physiques sur disque, créneaux,
 *   réservations, tarifs, équipements, salles, profils, comptes utilisateurs)
 * - Exécution rejouable de manière idempotente sans laisser de traces.
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import fs from 'fs';

import { POST as postReservationRoute } from '../../app/api/reservations/route';
import { PATCH as patchValiderReservationRoute } from '../../app/api/reservations/[id]/valider/route';
import { GET as getDownloadDocumentRoute } from '../../app/api/documents/[id]/download/route';
import {
  GET as getDocumentSignaturesRoute,
  POST as postDocumentSignaturesRoute,
} from '../../app/api/documents/[id]/signatures/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { getDocumentStorage } from '../../src/backend/services/storage';

export const reservationConventionAcquittementE2ESpec = {
  name: 'E2E Reservation Convention & Formal Acquittement Spec',
  description:
    'Vérifie de bout en bout la chaîne réservation validée -> génération convention PDF -> téléchargement -> acquittement formel',
};

describe('E2E: Parcours Convention & Acquittement Formel (Base Réelle)', () => {
  const testRunId = `e2e_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  const gestEmail = `gest.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  let testRoomId: string;
  let testRoomTariffId: string;

  let reservationId: string;
  let reservationReference: string;
  let conventionDocumentId: string;
  let conventionStorageUri: string;
  let conventionChecksumExpected: string;

  const storage = getDocumentStorage();

  // Registres de nettoyage
  const createdUserIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdRoomTariffIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdDocumentIds: string[] = [];
  const physicalUrisToDelete: string[] = [];

  before(async () => {
    // 1. Création du compte Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash_e2e', $2, 'ACTIF')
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

    // 2. Création du compte Citoyen (usager demandeur)
    const citRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash_e2e', $2, 'ACTIF')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN],
    );
    citoyenUserId = citRes.rows[0].id;
    createdUserIds.push(citoyenUserId);
    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: citoyenEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // Profil usager complet (obligatoire pour soumettre une réservation)
    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Dupont', 'Jean', '04 74 18 20 00',
                 '12 rue de la Paix', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyenUserId],
    );

    // 3. Salle municipale de test
    const roomRes = await query<{ id: string }>(
      `INSERT INTO rooms (
        code, nom, description, adresse, code_postal, ville,
        capacite_assise, capacite_debout, surface_m2, actif
       ) VALUES ($1, $2, 'Salle de test E2E pour convention', '1 Place de la Mairie', '38080', 'L''Isle-d''Abeau', 120, 180, 200, TRUE)
       RETURNING id;`,
      [`ROOM_${testRunId}`, `Salle Polyvalente ${testRunId}`],
    );
    testRoomId = roomRes.rows[0].id;
    createdRoomIds.push(testRoomId);

    // Tarif associé à la salle pour les résidents
    const tariffRes = await query<{ id: string }>(
      `INSERT INTO room_tariffs (
        room_id, user_profile_type, unite_tarification,
        prix_ht_centimes, taux_tva, prix_ttc_centimes, caution_centimes,
        date_effet, actif
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'JOURNEE', 25000, 20.0, 30000, 50000, '2026-01-01', TRUE)
       RETURNING id;`,
      [testRoomId],
    );
    testRoomTariffId = tariffRes.rows[0].id;
    createdRoomTariffIds.push(testRoomTariffId);
  });

  after(async () => {
    // 1. Nettoyage des signatures enregistrées
    if (createdDocumentIds.length > 0) {
      await query(`DELETE FROM signatures WHERE document_id = ANY($1::uuid[]);`, [
        createdDocumentIds,
      ]);
    }

    // 2. Nettoyage physique des fichiers sur disque
    for (const uri of physicalUrisToDelete) {
      try {
        await storage.deleteFile(uri);
      } catch {
        // Ignoré lors du teardown
      }
    }

    // 3. Nettoyage des métadonnées de documents
    if (createdDocumentIds.length > 0) {
      await query(`DELETE FROM documents WHERE id = ANY($1::uuid[]);`, [createdDocumentIds]);
    }

    // 4. Nettoyage des réservations et créneaux
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM reservation_equipments WHERE reservation_id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
      await query(`DELETE FROM reservation_rooms WHERE reservation_id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [createdReservationIds]);
    }

    // 5. Nettoyage des tarifs et salles
    if (createdRoomTariffIds.length > 0) {
      await query(`DELETE FROM room_tariffs WHERE id = ANY($1::uuid[]);`, [createdRoomTariffIds]);
    }
    if (createdRoomIds.length > 0) {
      await query(`DELETE FROM rooms WHERE id = ANY($1::uuid[]);`, [createdRoomIds]);
    }

    // 6. Nettoyage des utilisateurs et profils
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }

    await closePool();
  });

  it('Étape 1 : Création d’une réservation par un usager citoyen authentifié (POST /api/reservations)', async () => {
    const postReq = new NextRequest('http://localhost:3000/api/reservations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${citoyenToken}`,
      },
      body: JSON.stringify({
        titreEvenement: 'Gala Annuel & Concert E2E',
        natureEvenement: 'SPECTACLE',
        nombrePersonnesAttendu: 100,
        creneaux: [
          {
            roomId: testRoomId,
            dateDebut: '2026-12-15T08:00:00Z',
            dateFin: '2026-12-15T22:00:00Z',
            uniteTarification: 'JOURNEE',
          },
        ],
      }),
    });

    const res = await postReservationRoute(postReq);
    assert.strictEqual(res.status, 201, 'La réservation doit être créée avec succès (201)');

    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.ok(json.data.id, 'Un ID de réservation doit être attribué');
    assert.ok(json.data.reference, 'Une référence de réservation doit être générée');
    assert.strictEqual(json.data.statut, 'EN_ATTENTE_INSTRUCTION');
    assert.strictEqual(json.data.montant_total_ttc_centimes, 30000);
    assert.strictEqual(json.data.caution_totale_centimes, 50000);

    reservationId = json.data.id;
    reservationReference = json.data.reference;
    createdReservationIds.push(reservationId);
  });

  it('Étape 2 : Validation de la réservation par un gestionnaire (PATCH /api/reservations/:id/valider)', async () => {
    const patchReq = new NextRequest(
      `http://localhost:3000/api/reservations/${reservationId}/valider`,
      {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${gestionnaireToken}`,
        },
      },
    );

    const res = await patchValiderReservationRoute(patchReq, {
      params: Promise.resolve({ id: reservationId }),
    });

    assert.strictEqual(res.status, 200, 'La validation doit retourner 200 OK');

    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.statut, 'VALIDEE');
    assert.strictEqual(json.data.decision_par_user_id, gestionnaireUserId);
    assert.ok(json.data.date_decision);
    assert.strictEqual(json.data.rooms[0].statut_creneau, 'CONFIRME');
  });

  it('Étape 3 : Vérification de la création du document CONVENTION et de son existence physique en tant que PDF valide', async () => {
    const expectedConvRef = `CONV-${reservationReference}`;

    // Récupération des métadonnées du document en base
    const docRes = await query<{
      id: string;
      reference: string;
      type: string;
      nom_fichier: string;
      mime_type: string;
      taille_octets: number;
      storage_uri: string;
      checksum_sha256: string;
      uploader_user_id: string;
    }>(
      `SELECT id, reference, type, nom_fichier, mime_type, taille_octets, storage_uri, checksum_sha256, uploader_user_id
       FROM documents
       WHERE reference = $1;`,
      [expectedConvRef],
    );

    assert.strictEqual(docRes.rowCount, 1, 'Un document CONVENTION doit exister en base');
    const doc = docRes.rows[0];

    conventionDocumentId = doc.id;
    createdDocumentIds.push(conventionDocumentId);
    conventionStorageUri = doc.storage_uri;
    physicalUrisToDelete.push(conventionStorageUri);
    conventionChecksumExpected = doc.checksum_sha256;

    assert.strictEqual(doc.type, 'CONVENTION');
    assert.strictEqual(doc.mime_type, 'application/pdf');
    assert.strictEqual(doc.uploader_user_id, citoyenUserId);
    assert.ok(doc.taille_octets > 1000, 'La taille du document doit être supérieure à 1 Ko');
    assert.ok(doc.storage_uri, 'Le storage_uri doit être présent');
    assert.ok(doc.checksum_sha256, 'Le checksum_sha256 doit être présent');

    // Vérification de l'existence physique du fichier
    let fileBuffer: Buffer;
    const storageAny = storage as unknown as {
      readFile?: (uri: string) => Promise<Buffer>;
      resolvePathFromUri?: (uri: string) => string;
    };

    if (typeof storageAny.readFile === 'function') {
      fileBuffer = await storageAny.readFile(doc.storage_uri);
    } else if (doc.storage_uri.startsWith('local://')) {
      const localRelPath = doc.storage_uri.replace('local://', '');
      const localAbsPath = storageAny.resolvePathFromUri
        ? storageAny.resolvePathFromUri(doc.storage_uri)
        : `./storage/documents/${localRelPath}`;
      fileBuffer = await fs.promises.readFile(localAbsPath);
    } else {
      throw new Error(`Mode de stockage inattendu pour le test: ${doc.storage_uri}`);
    }

    assert.ok(Buffer.isBuffer(fileBuffer), 'Le fichier physique doit être lu comme un Buffer');
    assert.strictEqual(
      fileBuffer.length,
      Number(doc.taille_octets),
      'La taille physique doit correspondre aux métadonnées',
    );

    // Vérification de la validité du format PDF
    const pdfStr = fileBuffer.toString('latin1');
    assert.ok(
      pdfStr.startsWith('%PDF-1.4'),
      'Le fichier doit commencer par le header PDF %PDF-1.4',
    );
    assert.ok(pdfStr.trimEnd().endsWith('%%EOF'), 'Le fichier doit se terminer par %%EOF');
    assert.ok(
      pdfStr.includes('xref'),
      'Le fichier doit comporter la table de références croisées (xref)',
    );
    assert.ok(pdfStr.includes(expectedConvRef), 'Le PDF doit contenir la référence de convention');
    assert.ok(
      pdfStr.includes(reservationReference),
      'Le PDF doit contenir la référence de réservation',
    );
    assert.ok(pdfStr.includes('Dupont'), 'Le PDF doit mentionner le nom de l usager');

    // Vérification de l'empreinte SHA-256
    const calculatedSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    assert.strictEqual(
      calculatedSha256,
      conventionChecksumExpected,
      'L empreinte SHA-256 physique doit correspondre exactement aux métadonnées',
    );
  });

  it('Étape 4 : Téléchargement effectif du document via GET /api/documents/:id/download et contrôle d’intégrité binaire', async () => {
    const downloadReq = new NextRequest(
      `http://localhost:3000/api/documents/${conventionDocumentId}/download`,
      {
        headers: {
          authorization: `Bearer ${citoyenToken}`,
        },
      },
    );

    const downloadRes = await getDownloadDocumentRoute(downloadReq, {
      params: Promise.resolve({ id: conventionDocumentId }),
    });

    assert.strictEqual(downloadRes.status, 200, 'Le téléchargement doit retourner 200 OK');
    assert.strictEqual(
      downloadRes.headers.get('content-type'),
      'application/pdf',
      'Le Content-Type doit être application/pdf',
    );

    const arrayBuffer = await downloadRes.arrayBuffer();
    const downloadedBuffer = Buffer.from(arrayBuffer);

    assert.ok(downloadedBuffer.length > 0, 'Le flux binaire téléchargé ne doit pas être vide');
    assert.strictEqual(
      downloadedBuffer.length,
      parseInt(downloadRes.headers.get('content-length') || '0', 10),
      'La taille reçue doit correspondre à Content-Length',
    );

    // Contrôle d'intégrité binaire : checksum du flux téléchargé vs checksum attendu
    const downloadedSha256 = crypto.createHash('sha256').update(downloadedBuffer).digest('hex');
    assert.strictEqual(
      downloadedSha256,
      conventionChecksumExpected,
      'Le flux binaire téléchargé doit avoir un checksum SHA-256 identique au fichier stocké',
    );
  });

  it('Étape 5 : Acquittement formel par l’usager citoyen via POST /api/documents/:id/signatures', async () => {
    const postSigReq = new NextRequest(
      `http://localhost:3000/api/documents/${conventionDocumentId}/signatures`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
          'user-agent': 'PubliLoc-E2E-Automated-Test/1.0 (X11; Linux x86_64)',
          'x-forwarded-for': '192.168.1.42',
        },
        body: JSON.stringify({
          methode_signature: 'VALIDATION_FORMELLE',
          role_signataire: 'USAGER',
        }),
      },
    );

    const sigRes = await postDocumentSignaturesRoute(postSigReq, {
      params: Promise.resolve({ id: conventionDocumentId }),
    });

    assert.strictEqual(sigRes.status, 201, 'L acquittement formel doit être créé (201 Created)');

    const sigJson = await sigRes.json();
    assert.strictEqual(sigJson.success, true);
    assert.ok(sigJson.data.id, 'Un identifiant de signature doit être retourné');
    assert.strictEqual(sigJson.data.document_id, conventionDocumentId);
    assert.strictEqual(sigJson.data.signed_by_user_id, citoyenUserId);
    assert.strictEqual(sigJson.data.role_signataire, 'USAGER');
    assert.strictEqual(sigJson.data.methode_signature, 'VALIDATION_FORMELLE');
    assert.strictEqual(sigJson.data.ip_signataire, '192.168.1.42');
    assert.ok(sigJson.data.date_signature, 'La signature doit être horodatée via date_signature');
    assert.ok(
      sigJson.data.signature_hash,
      'L empreinte de signature SHA-256 doit être enregistrée',
    );
    assert.strictEqual(typeof sigJson.data.signature_hash, 'string');
    assert.strictEqual(sigJson.data.signature_hash.length, 64);
  });

  it('Étape 6 : Consultation des signatures via GET /api/documents/:id/signatures et vérification de conformité', async () => {
    const getSigReq = new NextRequest(
      `http://localhost:3000/api/documents/${conventionDocumentId}/signatures`,
      {
        headers: {
          authorization: `Bearer ${citoyenToken}`,
        },
      },
    );

    const listRes = await getDocumentSignaturesRoute(getSigReq, {
      params: Promise.resolve({ id: conventionDocumentId }),
    });

    assert.strictEqual(listRes.status, 200, 'La consultation doit retourner 200 OK');

    const listJson = await listRes.json();
    assert.strictEqual(listJson.success, true);
    assert.strictEqual(
      listJson.meta.total,
      1,
      'Il doit y avoir exactement 1 signature enregistrée',
    );
    assert.strictEqual(listJson.data.length, 1);

    const signature = listJson.data[0];
    assert.strictEqual(signature.document_id, conventionDocumentId);
    assert.strictEqual(signature.signed_by_user_id, citoyenUserId);
    assert.strictEqual(signature.role_signataire, 'USAGER');
    assert.strictEqual(signature.methode_signature, 'VALIDATION_FORMELLE');
    assert.ok(signature.signature_hash, 'L empreinte de signature doit être présente');
    assert.strictEqual(signature.signature_hash.length, 64);

    // Vérification que le gestionnaire peut également consulter cette signature
    const gestViewReq = new NextRequest(
      `http://localhost:3000/api/documents/${conventionDocumentId}/signatures`,
      {
        headers: {
          authorization: `Bearer ${gestionnaireToken}`,
        },
      },
    );
    const gestViewRes = await getDocumentSignaturesRoute(gestViewReq, {
      params: Promise.resolve({ id: conventionDocumentId }),
    });
    assert.strictEqual(gestViewRes.status, 200);
    const gestViewJson = await gestViewRes.json();
    assert.strictEqual(gestViewJson.meta.total, 1);
  });
});
