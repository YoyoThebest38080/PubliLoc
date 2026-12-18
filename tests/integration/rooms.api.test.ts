/**
 * =============================================================================
 * Tests d'Intégration API : Module Salles (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Isolation stricte de la lecture publique (les salles inactives ne fuient jamais)
 * - Contrôle d'accès RBAC strict (401 non authentifié, 403 citoyen, 200/201 gestionnaire)
 * - Désactivation effective (soft delete, disparition du catalogue public, 404 sur détail public)
 * - Gestion atomique des photos (ajout, bascule photo principale unique)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { GET as getRoomsRoute, POST as postRoomRoute } from '../../app/api/rooms/route';
import {
  GET as getRoomByIdRoute,
  PATCH as patchRoomRoute,
  DELETE as deleteRoomRoute,
} from '../../app/api/rooms/[id]/route';
import {
  GET as getPhotosRoute,
  POST as postPhotoRoute,
} from '../../app/api/rooms/[id]/photos/route';
import { DELETE as deletePhotoRoute } from '../../app/api/rooms/[id]/photos/[photoId]/route';
import { POST as setPrimaryPhotoRoute } from '../../app/api/rooms/[id]/photos/[photoId]/primary/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Rooms API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestionnaireEmail = `gest.rooms.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.rooms.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  let activeRoomId: string;
  let inactiveRoomId: string;
  const createdRoomIds: string[] = [];
  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Création d'un gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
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

    // 2. Création d'un citoyen
    const citoyenRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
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

    // 3. Création d'une salle active de test
    const activeRes = await query<{ id: string }>(
      `INSERT INTO rooms (
        code, nom, description, adresse, surface_m2, capacite_assise, capacite_debout, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       RETURNING id;`,
      [
        `TEST_ACT_${testRunId}`,
        `Salle Active ${testRunId}`,
        'Salle active pour tests d’intégration',
        '10 rue de la République',
        180,
        100,
        150,
      ],
    );
    activeRoomId = activeRes.rows[0].id;
    createdRoomIds.push(activeRoomId);

    // 4. Création d'une salle inactive de test
    const inactiveRes = await query<{ id: string }>(
      `INSERT INTO rooms (
        code, nom, description, adresse, surface_m2, capacite_assise, capacite_debout, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
       RETURNING id;`,
      [
        `TEST_INACT_${testRunId}`,
        `Salle Inactive ${testRunId}`,
        'Salle inactive pour tests d’isolation',
        '20 rue des Fleurs',
        120,
        60,
        90,
      ],
    );
    inactiveRoomId = inactiveRes.rows[0].id;
    createdRoomIds.push(inactiveRoomId);
  });

  after(async () => {
    // Nettoyage complet des données créées
    if (createdRoomIds.length > 0) {
      await query(`DELETE FROM rooms WHERE id = ANY($1::uuid[])`, [createdRoomIds]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await closePool();
  });

  // ===========================================================================
  // 1. ISOLATION DE LA LECTURE PUBLIQUE
  // ===========================================================================
  describe('1. Isolation de la lecture publique', () => {
    it('GET /api/rooms : doit lister la salle active et masquer la salle inactive pour le public', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms');
      const res = await getRoomsRoute(req);

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));

      const codes = json.data.map((r: { code: string }) => r.code);
      assert.ok(
        codes.includes(`TEST_ACT_${testRunId}`),
        'La salle active doit figurer dans le résultat public',
      );
      assert.ok(
        !codes.includes(`TEST_INACT_${testRunId}`),
        'La salle inactive NE DOIT PAS figurer dans le résultat public',
      );
    });

    it('GET /api/rooms/:id : doit retourner 200 pour la salle active', async () => {
      const req = new NextRequest(`http://localhost:3000/api/rooms/${activeRoomId}`);
      const res = await getRoomByIdRoute(req, { params: Promise.resolve({ id: activeRoomId }) });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, activeRoomId);
      assert.strictEqual(json.data.actif, true);
    });

    it('GET /api/rooms/:id : doit retourner 404 (NotFoundError) pour la salle inactive auprès du public', async () => {
      const req = new NextRequest(`http://localhost:3000/api/rooms/${inactiveRoomId}`);
      const res = await getRoomByIdRoute(req, { params: Promise.resolve({ id: inactiveRoomId }) });

      assert.strictEqual(res.status, 404);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /inactive/i);
    });

    it('GET /api/rooms/:id : un gestionnaire authentifié peut consulter une salle inactive', async () => {
      const req = new NextRequest(`http://localhost:3000/api/rooms/${inactiveRoomId}`, {
        headers: {
          authorization: `Bearer ${gestionnaireToken}`,
        },
      });
      const res = await getRoomByIdRoute(req, { params: Promise.resolve({ id: inactiveRoomId }) });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, inactiveRoomId);
      assert.strictEqual(json.data.actif, false);
    });
  });

  // ===========================================================================
  // 2. PROTECTION RBAC DES ROUTES D’ÉCRITURE
  // ===========================================================================
  describe('2. Protection RBAC des routes d’écriture', () => {
    it('POST /api/rooms : doit refuser avec 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: `UNAUTH_${testRunId}`,
          nom: 'Salle Non Authentifiée',
          adresse: '1 rue Test',
          surface_m2: 50,
          capacite_assise: 30,
        }),
      });

      const res = await postRoomRoute(req);
      assert.strictEqual(res.status, 401);
      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('POST /api/rooms : doit refuser avec 403 si rôle CITOYEN', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          code: `CIT_${testRunId}`,
          nom: 'Salle Citoyen',
          adresse: '1 rue Test',
          surface_m2: 50,
          capacite_assise: 30,
        }),
      });

      const res = await postRoomRoute(req);
      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('POST /api/rooms : doit autoriser et créer la salle avec statut 201 si rôle GESTIONNAIRE', async () => {
      const newRoomCode = `CREAT_${testRunId}`;
      const req = new NextRequest('http://localhost:3000/api/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          code: newRoomCode,
          nom: 'Nouvelle Salle des Fêtes',
          description: 'Créée par test gestionnaire',
          adresse: 'Place de l’Hôtel de Ville',
          surface_m2: 220,
          capacite_assise: 120,
          capacite_debout: 180,
          cuisine_equipee: true,
        }),
      });

      const res = await postRoomRoute(req);
      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.code, newRoomCode);
      assert.strictEqual(json.data.cuisine_equipee, true);
      assert.strictEqual(json.data.surface_m2, 220);

      createdRoomIds.push(json.data.id);
    });

    it('PATCH /api/rooms/:id : doit refuser un citoyen (403) et autoriser un gestionnaire (200)', async () => {
      // Tentative citoyen
      const citoyenReq = new NextRequest(`http://localhost:3000/api/rooms/${activeRoomId}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ nom: 'Tentative Modification Citoyen' }),
      });
      const citoyenRes = await patchRoomRoute(citoyenReq, {
        params: Promise.resolve({ id: activeRoomId }),
      });
      assert.strictEqual(citoyenRes.status, 403);

      // Modification autorisée gestionnaire
      const gestReq = new NextRequest(`http://localhost:3000/api/rooms/${activeRoomId}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          nom: `Salle Modifiée Par Gestionnaire ${testRunId}`,
          capacite_assise: 115,
        }),
      });
      const gestRes = await patchRoomRoute(gestReq, {
        params: Promise.resolve({ id: activeRoomId }),
      });
      assert.strictEqual(gestRes.status, 200);
      const gestJson = await gestRes.json();
      assert.strictEqual(gestJson.success, true);
      assert.strictEqual(gestJson.data.nom, `Salle Modifiée Par Gestionnaire ${testRunId}`);
      assert.strictEqual(gestJson.data.capacite_assise, 115);
    });
  });

  // ===========================================================================
  // 3. DÉSACTIVATION EFFECTIVE (SOFT DELETE)
  // ===========================================================================
  describe('3. Désactivation effective (soft delete)', () => {
    let roomToDeactivateId: string;

    before(async () => {
      const res = await query<{ id: string }>(
        `INSERT INTO rooms (
          code, nom, description, adresse, surface_m2, capacite_assise, capacite_debout, actif
         ) VALUES ($1, 'Salle À Désactiver', 'Description', '5 avenue test', 100, 50, 80, TRUE)
         RETURNING id;`,
        [`TO_DEACT_${testRunId}`],
      );
      roomToDeactivateId = res.rows[0].id;
      createdRoomIds.push(roomToDeactivateId);
    });

    it('DELETE /api/rooms/:id : doit désactiver la salle sans suppression physique', async () => {
      const deleteReq = new NextRequest(`http://localhost:3000/api/rooms/${roomToDeactivateId}`, {
        method: 'DELETE',
        headers: {
          authorization: `Bearer ${gestionnaireToken}`,
        },
      });

      const deleteRes = await deleteRoomRoute(deleteReq, {
        params: Promise.resolve({ id: roomToDeactivateId }),
      });
      assert.strictEqual(deleteRes.status, 200);
      const deleteJson = await deleteRes.json();
      assert.strictEqual(deleteJson.success, true);
      assert.strictEqual(deleteJson.data.actif, false);

      // Vérification en base : l'enregistrement existe toujours avec actif = false
      const checkDb = await query<{ actif: boolean }>(`SELECT actif FROM rooms WHERE id = $1`, [
        roomToDeactivateId,
      ]);
      assert.strictEqual(checkDb.rows.length, 1);
      assert.strictEqual(checkDb.rows[0].actif, false);

      // Vérification API publique : l'accès au détail renvoie 404
      const publicReq = new NextRequest(`http://localhost:3000/api/rooms/${roomToDeactivateId}`);
      const publicRes = await getRoomByIdRoute(publicReq, {
        params: Promise.resolve({ id: roomToDeactivateId }),
      });
      assert.strictEqual(publicRes.status, 404);
    });
  });

  // ===========================================================================
  // 4. GESTION DES PHOTOS
  // ===========================================================================
  describe('4. Gestion des photos (ajout, principale atomique, suppression)', () => {
    let photo1Id: string;
    let photo2Id: string;

    it('POST /api/rooms/:id/photos : ajoute une première photo', async () => {
      const req = new NextRequest(`http://localhost:3000/api/rooms/${activeRoomId}/photos`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          storage_uri: 'https://storage.publiloc.local/photos/salle-vue-1.jpg',
          nom_fichier: 'salle-vue-1.jpg',
          mime_type: 'image/jpeg',
          legende: 'Vue de face',
          is_principale: true,
          ordre: 0,
        }),
      });

      const res = await postPhotoRoute(req, { params: Promise.resolve({ id: activeRoomId }) });
      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.legende, 'Vue de face');
      assert.strictEqual(json.data.is_principale, true);

      photo1Id = json.data.id;
    });

    it('POST /api/rooms/:id/photos : ajoute une deuxième photo marquée principale et bascule atomiquement', async () => {
      const req = new NextRequest(`http://localhost:3000/api/rooms/${activeRoomId}/photos`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          storage_uri: 'https://storage.publiloc.local/photos/salle-vue-2.jpg',
          nom_fichier: 'salle-vue-2.jpg',
          mime_type: 'image/jpeg',
          legende: 'Vue intérieure',
          is_principale: true,
          ordre: 1,
        }),
      });

      const res = await postPhotoRoute(req, { params: Promise.resolve({ id: activeRoomId }) });
      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.is_principale, true);

      photo2Id = json.data.id;

      // Vérification : la photo 1 ne doit plus être principale
      const photosRes = await query<{ id: string; is_principale: boolean }>(
        `SELECT id, is_principale FROM room_photos WHERE room_id = $1 ORDER BY ordre ASC`,
        [activeRoomId],
      );

      const p1 = photosRes.rows.find(p => p.id === photo1Id);
      const p2 = photosRes.rows.find(p => p.id === photo2Id);

      assert.strictEqual(
        p1?.is_principale,
        false,
        'La photo 1 doit avoir été basculée à is_principale = false',
      );
      assert.strictEqual(p2?.is_principale, true, 'La photo 2 doit être la seule photo principale');
    });

    it('POST /api/rooms/:id/photos/:photoId/primary : rebascule la photo 1 en principale', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/rooms/${activeRoomId}/photos/${photo1Id}/primary`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${gestionnaireToken}`,
          },
        },
      );

      const res = await setPrimaryPhotoRoute(req, {
        params: Promise.resolve({ id: activeRoomId, photoId: photo1Id }),
      });
      assert.strictEqual(res.status, 200);

      const photosRes = await query<{ id: string; is_principale: boolean }>(
        `SELECT id, is_principale FROM room_photos WHERE room_id = $1`,
        [activeRoomId],
      );

      const p1 = photosRes.rows.find(p => p.id === photo1Id);
      const p2 = photosRes.rows.find(p => p.id === photo2Id);

      assert.strictEqual(p1?.is_principale, true);
      assert.strictEqual(p2?.is_principale, false);
    });

    it('DELETE /api/rooms/:id/photos/:photoId : supprime la photo 2', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/rooms/${activeRoomId}/photos/${photo2Id}`,
        {
          method: 'DELETE',
          headers: {
            authorization: `Bearer ${gestionnaireToken}`,
          },
        },
      );

      const res = await deletePhotoRoute(req, {
        params: Promise.resolve({ id: activeRoomId, photoId: photo2Id }),
      });
      assert.strictEqual(res.status, 200);

      const check = await query(`SELECT id FROM room_photos WHERE id = $1`, [photo2Id]);
      assert.strictEqual(check.rows.length, 0);
    });
  });
});
