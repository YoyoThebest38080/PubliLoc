/**
 * =============================================================================
 * Tests d'Intégration API : Module Tarification (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité aux exigences strictes du prompt :
 * - Lecture publique des saisons actives et des grilles applicables par salle/matériel
 * - Filtrage par profil usager (userProfileType) et date (résolution temporelle)
 * - Création, modification et désactivation STRICTEMENT réservées aux gestionnaires (403 citoyen, 401 non auth)
 * - Respect des contraintes SQL et détection des conflits (uq_room_tariffs_no_conflict, etc.)
 * - Validation comptable HT / TVA / TTC et rejet des incohérences
 * - Nettoyage complet des données de test
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

// Routes Saisons
import {
  GET as getSeasonsRoute,
  POST as postSeasonsRoute,
} from '../../app/api/tariffs/seasons/route';
import {
  GET as getSeasonByIdRoute,
  PATCH as patchSeasonRoute,
  DELETE as deleteSeasonRoute,
} from '../../app/api/tariffs/seasons/[id]/route';

// Routes Tarifs Salles
import { POST as postRoomTariffRoute } from '../../app/api/tariffs/rooms/route';
import { GET as getRoomTariffsRoute } from '../../app/api/tariffs/rooms/[roomId]/route';
import { GET as getRoomTariffsBatchRoute } from '../../app/api/tariffs/rooms/batch/route';
import {
  GET as getRoomTariffByIdRoute,
  PATCH as patchRoomTariffRoute,
  DELETE as deleteRoomTariffRoute,
} from '../../app/api/tariffs/rooms/[roomId]/[tariffId]/route';

// Routes Tarifs Matériel
import { POST as postEquipmentTariffRoute } from '../../app/api/tariffs/equipment/route';
import { GET as getEquipmentTariffsRoute } from '../../app/api/tariffs/equipment/[equipmentId]/route';
import {
  GET as getEquipmentTariffByIdRoute,
  PATCH as patchEquipmentTariffRoute,
  DELETE as deleteEquipmentTariffRoute,
} from '../../app/api/tariffs/equipment/[equipmentId]/[tariffId]/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Tariffs API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestEmail = `gest.tariffs.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.tariffs.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  let testRoomId: string;
  let testEquipmentId: string;
  let testSeasonId: string;

  const createdSeasonIds: string[] = [];
  const createdRoomTariffIds: string[] = [];
  const createdEquipmentTariffIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdEquipmentIds: string[] = [];
  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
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

    // 2. Utilisateur Citoyen
    const citRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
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

    // 3. Salle de test
    const roomRes = await query<{ id: string }>(
      `INSERT INTO rooms (
        code, nom, description, adresse, code_postal, ville,
        capacite_debout, capacite_assise, surface_m2, actif
       ) VALUES ($1, $2, $3, '1 rue de la Mairie', '38080', 'L''Isle-d''Abeau', 100, 80, 120, TRUE)
       RETURNING id;`,
      [
        `TEST_ROOM_${testRunId}`,
        `Salle Municipale ${testRunId}`,
        'Salle de test pour validation tarifaire',
      ],
    );
    testRoomId = roomRes.rows[0].id;
    createdRoomIds.push(testRoomId);

    // 4. Équipement de test
    const equipRes = await query<{ id: string }>(
      `INSERT INTO equipment (
        code, nom, description, categorie, quantite_stock, caution_unitaire_centimes, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id;`,
      [
        `TEST_EQ_${testRunId}`,
        `Matériel Son ${testRunId}`,
        'Pack sono professionnel',
        'AUDIOVISUEL',
        10,
        5000,
      ],
    );
    testEquipmentId = equipRes.rows[0].id;
    createdEquipmentIds.push(testEquipmentId);
  });

  after(async () => {
    // Nettoyage en cascade
    if (createdRoomTariffIds.length > 0) {
      await query(`DELETE FROM room_tariffs WHERE id = ANY($1::uuid[]);`, [createdRoomTariffIds]);
    }
    if (createdEquipmentTariffIds.length > 0) {
      await query(`DELETE FROM equipment_tariffs WHERE id = ANY($1::uuid[]);`, [
        createdEquipmentTariffIds,
      ]);
    }
    if (createdSeasonIds.length > 0) {
      await query(`DELETE FROM tariff_seasons WHERE id = ANY($1::uuid[]);`, [createdSeasonIds]);
    }
    if (createdRoomIds.length > 0) {
      await query(`DELETE FROM rooms WHERE id = ANY($1::uuid[]);`, [createdRoomIds]);
    }
    if (createdEquipmentIds.length > 0) {
      await query(`DELETE FROM equipment WHERE id = ANY($1::uuid[]);`, [createdEquipmentIds]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }
    await closePool();
  });

  // ===========================================================================
  // 1. Tests Saisons Tarifaires (/api/tariffs/seasons)
  // ===========================================================================

  describe('Saisons Tarifaires API', () => {
    it('GET /api/tariffs/seasons : accessible publiquement (200 OK)', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/seasons');
      const res = await getSeasonsRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));
    });

    it('POST /api/tariffs/seasons : 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/seasons', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: `ETE_${testRunId}`,
          libelle: `Saison Estivale ${testRunId}`,
          date_debut: '2026-06-01',
          date_fin: '2026-08-31',
        }),
      });
      const res = await postSeasonsRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/tariffs/seasons : 403 si utilisateur Citoyen', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/seasons', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          code: `ETE_${testRunId}`,
          libelle: `Saison Estivale ${testRunId}`,
          date_debut: '2026-06-01',
          date_fin: '2026-08-31',
        }),
      });
      const res = await postSeasonsRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('POST /api/tariffs/seasons : 201 si Gestionnaire avec création en base', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/seasons', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          code: `ETE_${testRunId}`,
          libelle: `Saison Estivale ${testRunId}`,
          date_debut: '2026-06-01',
          date_fin: '2026-08-31',
        }),
      });
      const res = await postSeasonsRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.code, `ETE_${testRunId}`.toUpperCase());
      assert.strictEqual(json.data.actif, true);

      testSeasonId = json.data.id;
      createdSeasonIds.push(testSeasonId);
    });

    it('PATCH /api/tariffs/seasons/:id : modification par un gestionnaire', async () => {
      const req = new NextRequest(`http://localhost:3000/api/tariffs/seasons/${testSeasonId}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          libelle: `Saison Estivale Modifiée ${testRunId}`,
        }),
      });
      const res = await patchSeasonRoute(req, {
        params: Promise.resolve({ id: testSeasonId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.libelle, `Saison Estivale Modifiée ${testRunId}`);
    });
  });

  // ===========================================================================
  // 2. Tests Tarifs Salles (/api/tariffs/rooms)
  // ===========================================================================

  describe('Tarifs Salles API', () => {
    let standardTariffId: string;
    let seasonalTariffId: string;

    it('POST /api/tariffs/rooms : 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000,
          taux_tva: 20.0,
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/tariffs/rooms : 403 si utilisateur Citoyen', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000,
          taux_tva: 20.0,
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('POST /api/tariffs/rooms : 422 ValidationError si prix_ttc est mathématiquement incohérent', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000, // 100.00 €
          taux_tva: 20.0,
          prix_ttc_centimes: 18000, // Incohérent (180.00 € au lieu de 120.00 €)
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 422);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /Incohérence tarifaire/);
    });

    it('POST /api/tariffs/rooms : 201 créé par Gestionnaire avec calcul automatique du TTC', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000,
          taux_tva: 20.0,
          caution_centimes: 50000,
          date_effet: '2026-01-01',
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.prix_ttc_centimes, 12000);
      assert.strictEqual(json.data.actif, true);

      standardTariffId = json.data.id;
      createdRoomTariffIds.push(standardTariffId);
    });

    it('POST /api/tariffs/rooms : 409 ConflictError si création en doublon actif (uq_room_tariffs_no_conflict)', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 15000,
          taux_tva: 20.0,
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 409);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /existe déjà/);
    });

    it('POST /api/tariffs/rooms : création d’un tarif saisonnier pour la même combinaison', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          room_id: testRoomId,
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          season_id: testSeasonId, // Tarif été
          prix_ht_centimes: 15000,
          taux_tva: 20.0,
          caution_centimes: 60000,
          date_effet: '2026-06-01',
        }),
      });
      const res = await postRoomTariffRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.prix_ttc_centimes, 18000);

      seasonalTariffId = json.data.id;
      createdRoomTariffIds.push(seasonalTariffId);
    });

    it('GET /api/tariffs/rooms/:roomId : résolution du tarif saisonnier en été 2026', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/rooms/${testRoomId}?userProfileType=PARTICULIER_RESIDENT&date=2026-07-15&uniteTarification=JOURNEE`,
      );
      const res = await getRoomTariffsRoute(req, {
        params: Promise.resolve({ roomId: testRoomId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.length >= 1);
      // Doit sélectionner le tarif saisonnier estival (18000 centimes TTC)
      assert.strictEqual(json.data[0].id, seasonalTariffId);
      assert.strictEqual(json.data[0].prix_ttc_centimes, 18000);
    });

    it('GET /api/tariffs/rooms/:roomId : résolution du tarif standard hors saison (ex: novembre 2026)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/rooms/${testRoomId}?userProfileType=PARTICULIER_RESIDENT&date=2026-11-15&uniteTarification=JOURNEE`,
      );
      const res = await getRoomTariffsRoute(req, {
        params: Promise.resolve({ roomId: testRoomId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.length >= 1);
      // Hors saison estivale, le tarif standard annuel s'applique (12000 centimes TTC)
      assert.strictEqual(json.data[0].id, standardTariffId);
      assert.strictEqual(json.data[0].prix_ttc_centimes, 12000);
    });

    it('GET /api/tariffs/rooms/batch : résolution par lot pour plusieurs salles et profils', async () => {
      const unusedRoomId = '00000000-0000-4000-8000-000000000001';
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/rooms/batch?roomIds=${testRoomId},${unusedRoomId}&userProfileTypes=PARTICULIER_RESIDENT,PARTICULIER_EXTERIEUR&uniteTarification=JOURNEE&date=2026-07-15`,
      );
      const res = await getRoomTariffsBatchRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));
      // testRoomId a un tarif saisonnier PARTICULIER_RESIDENT en été 2026
      const foundSeasonal = json.data.find(
        (t: any) => t.room_id === testRoomId && t.user_profile_type === 'PARTICULIER_RESIDENT',
      );
      assert.ok(foundSeasonal);
      assert.strictEqual(foundSeasonal.id, seasonalTariffId);
      assert.strictEqual(foundSeasonal.prix_ttc_centimes, 18000);

      // La salle inexistante ne doit pas lever d'erreur ni être dans les résultats
      const foundUnused = json.data.find((t: any) => t.room_id === unusedRoomId);
      assert.strictEqual(foundUnused, undefined);
    });

    it('GET /api/tariffs/rooms/batch : 422 si roomIds manquant ou invalide', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/rooms/batch');
      const res = await getRoomTariffsBatchRoute(req);
      assert.strictEqual(res.status, 422);

      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('GET /api/tariffs/rooms/batch : 422 si profil invalide', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/rooms/batch?roomIds=${testRoomId}&userProfileTypes=PROFIL_INVENTE`,
      );
      const res = await getRoomTariffsBatchRoute(req);
      assert.strictEqual(res.status, 422);
    });

    it('DELETE /api/tariffs/rooms/:roomId/:tariffId : désactivation par le gestionnaire', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/rooms/${testRoomId}/${seasonalTariffId}`,
        {
          method: 'DELETE',
          headers: {
            authorization: `Bearer ${gestionnaireToken}`,
          },
        },
      );
      const res = await deleteRoomTariffRoute(req, {
        params: Promise.resolve({ roomId: testRoomId, tariffId: seasonalTariffId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.actif, false);
    });
  });

  // ===========================================================================
  // 3. Tests Tarifs Matériel & Équipements (/api/tariffs/equipment)
  // ===========================================================================

  describe('Tarifs Équipements API', () => {
    let equipTariffId: string;

    it('POST /api/tariffs/equipment : 403 si Citoyen', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/equipment', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          equipment_id: testEquipmentId,
          user_profile_type: 'ASSOCIATION_COMMUNALE',
          unite_tarification: 'UNITE_JOUR',
          prix_ht_centimes: 2000,
        }),
      });
      const res = await postEquipmentTariffRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('POST /api/tariffs/equipment : 201 créé par Gestionnaire', async () => {
      const req = new NextRequest('http://localhost:3000/api/tariffs/equipment', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          equipment_id: testEquipmentId,
          user_profile_type: 'ASSOCIATION_COMMUNALE',
          unite_tarification: 'UNITE_JOUR',
          prix_ht_centimes: 2500,
          taux_tva: 20.0,
          caution_unitaire_centimes: 5000,
          date_effet: '2026-01-01',
        }),
      });
      const res = await postEquipmentTariffRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.prix_ttc_centimes, 3000);
      assert.strictEqual(json.data.caution_unitaire_centimes, 5000);

      equipTariffId = json.data.id;
      createdEquipmentTariffIds.push(equipTariffId);
    });

    it('GET /api/tariffs/equipment/:equipmentId : consultation publique avec date & profil', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/equipment/${testEquipmentId}?userProfileType=ASSOCIATION_COMMUNALE&date=2026-07-14`,
      );
      const res = await getEquipmentTariffsRoute(req, {
        params: Promise.resolve({ equipmentId: testEquipmentId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.length >= 1);
      assert.strictEqual(json.data[0].id, equipTariffId);
      assert.strictEqual(json.data[0].prix_ttc_centimes, 3000);
    });

    it('PATCH /api/tariffs/equipment/:equipmentId/:tariffId : mise à jour par Gestionnaire', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/equipment/${testEquipmentId}/${equipTariffId}`,
        {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({
            caution_unitaire_centimes: 8000,
          }),
        },
      );
      const res = await patchEquipmentTariffRoute(req, {
        params: Promise.resolve({ equipmentId: testEquipmentId, tariffId: equipTariffId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.caution_unitaire_centimes, 8000);
    });

    it('DELETE /api/tariffs/equipment/:equipmentId/:tariffId : désactivation par Gestionnaire', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/tariffs/equipment/${testEquipmentId}/${equipTariffId}`,
        {
          method: 'DELETE',
          headers: {
            authorization: `Bearer ${gestionnaireToken}`,
          },
        },
      );
      const res = await deleteEquipmentTariffRoute(req, {
        params: Promise.resolve({ equipmentId: testEquipmentId, tariffId: equipTariffId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.actif, false);
    });
  });
});
