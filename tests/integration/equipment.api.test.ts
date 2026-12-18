/**
 * =============================================================================
 * Tests d'Intégration API : Module Matériel & Équipements (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité aux exigences du prompt :
 * - Lecture publique limitée au matériel actif
 * - Calcul correct du stock disponible en présence de maintenances en cours
 * - Création/modification réservées aux gestionnaires (403 sinon, 401 si non authentifié)
 * - Désactivation effective (soft delete actif = false, masqué en public, 404 sur détail)
 * - Gestion des maintenances (création, consultation, clôture, impact sur stock disponible)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import {
  GET as getEquipmentRoute,
  POST as postEquipmentRoute,
} from '../../app/api/equipment/route';
import {
  GET as getEquipmentByIdRoute,
  PATCH as patchEquipmentRoute,
  DELETE as deleteEquipmentRoute,
} from '../../app/api/equipment/[id]/route';
import {
  GET as getMaintenancesRoute,
  POST as postMaintenanceRoute,
} from '../../app/api/equipment/[id]/maintenances/route';
import { POST as closeMaintenanceRoute } from '../../app/api/equipment/[id]/maintenances/[maintenanceId]/close/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Equipment API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestionnaireEmail = `gest.equip.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.equip.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  let activeEquipId: string;
  let inactiveEquipId: string;
  let equipWithMaintenanceId: string;

  const createdEquipmentIds: string[] = [];
  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Création utilisateur Gestionnaire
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

    // 2. Création utilisateur Citoyen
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

    // 3. Création d'un équipement actif sans maintenance
    const activeRes = await query<{ id: string }>(
      `INSERT INTO equipment (
        code, nom, description, categorie, quantite_stock, caution_unitaire_centimes, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id;`,
      [
        `TEST_EQ_ACT_${testRunId}`,
        `Chaises conférence ${testRunId}`,
        'Chaises rembourrées pour salle des fêtes',
        'MOBILIER',
        100,
        1500,
      ],
    );
    activeEquipId = activeRes.rows[0].id;
    createdEquipmentIds.push(activeEquipId);

    // 4. Création d'un équipement inactif (désactivé)
    const inactiveRes = await query<{ id: string }>(
      `INSERT INTO equipment (
        code, nom, description, categorie, quantite_stock, caution_unitaire_centimes, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, FALSE)
       RETURNING id;`,
      [
        `TEST_EQ_INACT_${testRunId}`,
        `Projecteur obsolète ${testRunId}`,
        'Ancien projecteur VGA',
        'AUDIOVISUEL',
        5,
        5000,
      ],
    );
    inactiveEquipId = inactiveRes.rows[0].id;
    createdEquipmentIds.push(inactiveEquipId);

    // 5. Création d'un équipement avec maintenance EN_COURS
    const withMaintRes = await query<{ id: string }>(
      `INSERT INTO equipment (
        code, nom, description, categorie, quantite_stock, caution_unitaire_centimes, actif
       ) VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id;`,
      [
        `TEST_EQ_MAINT_${testRunId}`,
        `Scène démontable ${testRunId}`,
        'Praticables scéniques modulaires',
        'SCENIQUE',
        20,
        10000,
      ],
    );
    equipWithMaintenanceId = withMaintRes.rows[0].id;
    createdEquipmentIds.push(equipWithMaintenanceId);

    // Insérer une maintenance de 6 unités EN_COURS sur cet équipement
    await query(
      `INSERT INTO equipment_maintenances (
        equipment_id, quantite, motif, statut, enregistre_par_user_id
       ) VALUES ($1, 6, 'Vérification charnières', 'EN_COURS', $2);`,
      [equipWithMaintenanceId, gestionnaireUserId],
    );
  });

  after(async () => {
    // Nettoyage complet des données de test
    if (createdEquipmentIds.length > 0) {
      await query(`DELETE FROM equipment_maintenances WHERE equipment_id = ANY($1::uuid[])`, [
        createdEquipmentIds,
      ]);
      await query(`DELETE FROM equipment WHERE id = ANY($1::uuid[])`, [createdEquipmentIds]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await closePool();
  });

  // ===========================================================================
  // 1. ISOLATION DE LA LECTURE PUBLIQUE & CALCUL DU STOCK DISPONIBLE
  // ===========================================================================
  describe('1. Isolation de la lecture publique & calcul du stock disponible', () => {
    it('GET /api/equipment : liste uniquement le matériel actif pour le public', async () => {
      const req = new NextRequest('http://localhost:3000/api/equipment');
      const res = await getEquipmentRoute(req);

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));

      const codes = json.data.map((e: { code: string }) => e.code);
      assert.ok(
        codes.includes(`TEST_EQ_ACT_${testRunId}`),
        'Le matériel actif doit figurer dans le résultat',
      );
      assert.ok(
        !codes.includes(`TEST_EQ_INACT_${testRunId}`),
        'Le matériel inactif NE DOIT PAS figurer dans le résultat',
      );
    });

    it('GET /api/equipment : calcule rigoureusement le stock disponible (quantite_stock - en_maintenance)', async () => {
      const req = new NextRequest('http://localhost:3000/api/equipment');
      const res = await getEquipmentRoute(req);

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      const itemWithMaint = json.data.find((e: { id: string }) => e.id === equipWithMaintenanceId);

      assert.ok(itemWithMaint, 'Le matériel avec maintenance doit être retourné');
      assert.strictEqual(itemWithMaint.quantite_stock, 20);
      assert.strictEqual(itemWithMaint.quantite_en_maintenance, 6);
      assert.strictEqual(
        itemWithMaint.quantite_disponible,
        14,
        'Le stock disponible doit être 20 - 6 = 14',
      );
    });

    it('GET /api/equipment/:id : retourne 200 avec le stock calculé pour un matériel actif', async () => {
      const req = new NextRequest(`http://localhost:3000/api/equipment/${equipWithMaintenanceId}`);
      const res = await getEquipmentByIdRoute(req, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.quantite_stock, 20);
      assert.strictEqual(json.data.quantite_en_maintenance, 6);
      assert.strictEqual(json.data.quantite_disponible, 14);
    });

    it('GET /api/equipment/:id : retourne 404 (NotFoundError) pour un matériel inactif auprès du public', async () => {
      const req = new NextRequest(`http://localhost:3000/api/equipment/${inactiveEquipId}`);
      const res = await getEquipmentByIdRoute(req, {
        params: Promise.resolve({ id: inactiveEquipId }),
      });

      assert.strictEqual(res.status, 404);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /inactif/i);
    });

    it('GET /api/equipment/:id : un gestionnaire authentifié peut consulter un matériel inactif', async () => {
      const req = new NextRequest(`http://localhost:3000/api/equipment/${inactiveEquipId}`, {
        headers: {
          authorization: `Bearer ${gestionnaireToken}`,
        },
      });
      const res = await getEquipmentByIdRoute(req, {
        params: Promise.resolve({ id: inactiveEquipId }),
      });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, inactiveEquipId);
      assert.strictEqual(json.data.actif, false);
    });
  });

  // ===========================================================================
  // 2. CONTRÔLE D'ACCÈS RBAC (POST, PATCH, DELETE)
  // ===========================================================================
  describe('2. Contrôle d’accès RBAC (POST, PATCH, DELETE)', () => {
    it('POST /api/equipment : 401 si aucun jeton d’authentification n’est fourni', async () => {
      const req = new NextRequest('http://localhost:3000/api/equipment', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: `UNAUTH_${testRunId}`,
          nom: 'Table pliante',
          categorie: 'MOBILIER',
          quantite_stock: 10,
        }),
      });

      const res = await postEquipmentRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('POST /api/equipment : 403 si l’utilisateur a le rôle CITOYEN', async () => {
      const req = new NextRequest('http://localhost:3000/api/equipment', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({
          code: `CITOYEN_DENIED_${testRunId}`,
          nom: 'Table pliante',
          categorie: 'MOBILIER',
          quantite_stock: 10,
        }),
      });

      const res = await postEquipmentRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('POST /api/equipment : 201 avec le rôle GESTIONNAIRE et création réussie', async () => {
      const req = new NextRequest('http://localhost:3000/api/equipment', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          code: `NEW_MIC_${testRunId}`,
          nom: `Microphone HF ${testRunId}`,
          description: 'Micro sans fil professionnel',
          categorie: 'AUDIOVISUEL',
          quantite_stock: 8,
          caution_unitaire_centimes: 12000,
        }),
      });

      const res = await postEquipmentRoute(req);
      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.code, `NEW_MIC_${testRunId}`);
      assert.strictEqual(json.data.quantite_stock, 8);
      createdEquipmentIds.push(json.data.id);
    });

    it('PATCH /api/equipment/:id : 403 pour CITOYEN, 200 pour GESTIONNAIRE', async () => {
      // 1. Rejet Citoyen (403)
      const citoyenReq = new NextRequest(`http://localhost:3000/api/equipment/${activeEquipId}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenToken}`,
        },
        body: JSON.stringify({ nom: 'Nom modifié par citoyen' }),
      });
      const citoyenRes = await patchEquipmentRoute(citoyenReq, {
        params: Promise.resolve({ id: activeEquipId }),
      });
      assert.strictEqual(citoyenRes.status, 403);

      // 2. Succès Gestionnaire (200)
      const gestReq = new NextRequest(`http://localhost:3000/api/equipment/${activeEquipId}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({ nom: `Chaises conférence Modifiées ${testRunId}` }),
      });
      const gestRes = await patchEquipmentRoute(gestReq, {
        params: Promise.resolve({ id: activeEquipId }),
      });
      assert.strictEqual(gestRes.status, 200);
      const json = await gestRes.json();
      assert.strictEqual(json.data.nom, `Chaises conférence Modifiées ${testRunId}`);
    });
  });

  // ===========================================================================
  // 3. DÉSACTIVATION EFFECTIVE (SOFT DELETE)
  // ===========================================================================
  describe('3. Désactivation effective (soft delete)', () => {
    it('DELETE /api/equipment/:id : 403 pour CITOYEN, 200 pour GESTIONNAIRE et disparition du public', async () => {
      // 1. Rejet Citoyen
      const citoyenReq = new NextRequest(`http://localhost:3000/api/equipment/${activeEquipId}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${citoyenToken}` },
      });
      const citoyenRes = await deleteEquipmentRoute(citoyenReq, {
        params: Promise.resolve({ id: activeEquipId }),
      });
      assert.strictEqual(citoyenRes.status, 403);

      // 2. Succès Gestionnaire
      const gestReq = new NextRequest(`http://localhost:3000/api/equipment/${activeEquipId}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });
      const gestRes = await deleteEquipmentRoute(gestReq, {
        params: Promise.resolve({ id: activeEquipId }),
      });
      assert.strictEqual(gestRes.status, 200);
      const gestJson = await gestRes.json();
      assert.strictEqual(gestJson.data.actif, false);

      // 3. Vérification que l'équipement ne figure plus dans le catalogue public
      const publicListReq = new NextRequest('http://localhost:3000/api/equipment');
      const publicListRes = await getEquipmentRoute(publicListReq);
      const publicListJson = await publicListRes.json();
      const stillPublic = publicListJson.data.some((e: { id: string }) => e.id === activeEquipId);
      assert.strictEqual(
        stillPublic,
        false,
        'Le matériel désactivé ne doit plus figurer dans le listing public',
      );

      // 4. Vérification que l'accès au détail public retourne désormais 404
      const publicDetailReq = new NextRequest(
        `http://localhost:3000/api/equipment/${activeEquipId}`,
      );
      const publicDetailRes = await getEquipmentByIdRoute(publicDetailReq, {
        params: Promise.resolve({ id: activeEquipId }),
      });
      assert.strictEqual(publicDetailRes.status, 404);
    });
  });

  // ===========================================================================
  // 4. GESTION DES MAINTENANCES (CRÉATION, CLÔTURE, IMPACT STOCK)
  // ===========================================================================
  describe('4. Gestion des périodes de maintenance', () => {
    let createdMaintenanceId: string;

    it('POST /api/equipment/:id/maintenances : 403 pour CITOYEN', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}/maintenances`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyenToken}`,
          },
          body: JSON.stringify({
            quantite: 2,
            motif: 'Tentative citoyen non autorisée',
          }),
        },
      );

      const res = await postMaintenanceRoute(req, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      assert.strictEqual(res.status, 403);
    });

    it('POST /api/equipment/:id/maintenances : rejette si quantité > stock total (règle trigger)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}/maintenances`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({
            quantite: 50, // Stock total = 20
            motif: 'Dépassement du stock physique',
          }),
        },
      );

      const res = await postMaintenanceRoute(req, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      // Doit être rejeté (400 validation ou 500 trigger catch)
      assert.ok(res.status >= 400);
      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('POST /api/equipment/:id/maintenances : 201 avec GESTIONNAIRE et déduit le stock disponible', async () => {
      // Actuellement : stock 20, en maintenance 6 => disponible = 14
      // On ajoute une maintenance de 4 unités
      const req = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}/maintenances`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({
            quantite: 4,
            motif: 'Révision des pieds télescopiques',
          }),
        },
      );

      const res = await postMaintenanceRoute(req, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.quantite, 4);
      assert.strictEqual(json.data.statut, 'EN_COURS');
      createdMaintenanceId = json.data.id;

      // Vérification du stock disponible mis à jour : 20 - (6 + 4) = 10
      const detailReq = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}`,
      );
      const detailRes = await getEquipmentByIdRoute(detailReq, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      const detailJson = await detailRes.json();
      assert.strictEqual(detailJson.data.quantite_en_maintenance, 10);
      assert.strictEqual(detailJson.data.quantite_disponible, 10);
    });

    it('GET /api/equipment/:id/maintenances : liste les maintenances pour un gestionnaire', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}/maintenances`,
        {
          headers: { authorization: `Bearer ${gestionnaireToken}` },
        },
      );

      const res = await getMaintenancesRoute(req, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));
      assert.ok(json.data.length >= 2, 'Il doit y avoir au moins 2 maintenances enregistrées');
    });

    it('POST /api/equipment/:id/maintenances/:maintenanceId/close : clôture la maintenance et restitue le stock disponible', async () => {
      // Clôture de la maintenance de 4 unités précédemment créée
      const req = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}/maintenances/${createdMaintenanceId}/close`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({
            statut: 'RESOLUE',
          }),
        },
      );

      const res = await closeMaintenanceRoute(req, {
        params: Promise.resolve({
          id: equipWithMaintenanceId,
          maintenanceId: createdMaintenanceId,
        }),
      });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.statut, 'RESOLUE');
      assert.ok(json.data.date_fin !== null);

      // Le stock disponible doit être restauré : 20 - 6 = 14
      const detailReq = new NextRequest(
        `http://localhost:3000/api/equipment/${equipWithMaintenanceId}`,
      );
      const detailRes = await getEquipmentByIdRoute(detailReq, {
        params: Promise.resolve({ id: equipWithMaintenanceId }),
      });
      const detailJson = await detailRes.json();
      assert.strictEqual(detailJson.data.quantite_en_maintenance, 6);
      assert.strictEqual(detailJson.data.quantite_disponible, 14);
    });
  });
});
