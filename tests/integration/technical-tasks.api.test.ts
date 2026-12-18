/**
 * =============================================================================
 * Tests d'Intégration API : Module Tâches Techniques (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 12 : Tâches techniques pour les services municipaux
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import {
  GET as getTechnicalTasksRoute,
  POST as postTechnicalTasksRoute,
} from '../../app/api/technical-tasks/route';
import {
  GET as getTechnicalTaskByIdRoute,
  PATCH as patchTechnicalTaskRoute,
  DELETE as deleteTechnicalTaskRoute,
} from '../../app/api/technical-tasks/[id]/route';
import { POST as postTechnicalTaskStatusRoute } from '../../app/api/technical-tasks/[id]/statut/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Technical Tasks API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestionnaireEmail = `gest.tasks.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.tasks.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  let createdTaskId: string;
  const createdTaskIds: string[] = [];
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
  });

  after(async () => {
    // Nettoyage des tâches créées
    if (createdTaskIds.length > 0) {
      await query(`DELETE FROM technical_tasks WHERE id = ANY($1::uuid[])`, [createdTaskIds]);
    }

    // Nettoyage des utilisateurs créés
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }

    await closePool();
  });

  describe("GET /api/technical-tasks (Contrôle d'accès et listing)", () => {
    it("devrait refuser l'accès aux requêtes non authentifiées (401)", async () => {
      const req = new NextRequest('http://localhost:3000/api/technical-tasks');
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it("devrait refuser l'accès à un usager CITOYEN (403)", async () => {
      const req = new NextRequest('http://localhost:3000/api/technical-tasks', {
        headers: { Authorization: `Bearer ${citoyenToken}` },
      });
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it("devrait autoriser l'accès à un GESTIONNAIRE (200)", async () => {
      const req = new NextRequest('http://localhost:3000/api/technical-tasks', {
        headers: { Authorization: `Bearer ${gestionnaireToken}` },
      });
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(Array.isArray(body.data));
      assert.strictEqual(typeof body.pagination.total, 'number');
    });

    it('devrait rejeter explicitement un filtre de statut invalide (422)', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/technical-tasks?statut=STATUT_INEXISTANT',
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        },
      );
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 422);

      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(body.error.details));
    });

    it('devrait rejeter explicitement un filtre de type ou priorite invalide (422)', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/technical-tasks?type=TYPE_INVALIDE&priorite=PRIORITE_INVALIDE',
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        },
      );
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 422);

      const body = await res.json();
      assert.strictEqual(body.success, false);
    });

    it('devrait accepter des filtres valides statut/type/priorite (200)', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/technical-tasks?statut=A_FAIRE&priorite=NORMALE',
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        },
      );
      const res = await getTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(Array.isArray(body.data));
    });
  });

  describe('POST /api/technical-tasks (Création de tâche)', () => {
    it('devrait refuser la création sans authentification (401)', async () => {
      const req = new NextRequest('http://localhost:3000/api/technical-tasks', {
        method: 'POST',
        body: JSON.stringify({
          titre: 'Préparation scène',
          type: 'PREPARATION_SALLE',
        }),
      });
      const res = await postTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('devrait refuser la création par un CITOYEN (403)', async () => {
      const req = new NextRequest('http://localhost:3000/api/technical-tasks', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citoyenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          titre: 'Préparation scène',
          type: 'PREPARATION_SALLE',
        }),
      });
      const res = await postTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('devrait créer une tâche avec succès par un GESTIONNAIRE (201)', async () => {
      const payload = {
        titre: `Installation podium test ${testRunId}`,
        description: 'Mise en place de 4 modules de praticables',
        type: 'PREPARATION_SALLE',
        priorite: 'HAUTE',
        date_echeance: '2026-11-15T10:00:00.000Z',
      };

      const req = new NextRequest('http://localhost:3000/api/technical-tasks', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${gestionnaireToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const res = await postTechnicalTasksRoute(req);
      assert.strictEqual(res.status, 201);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(body.data.id);
      assert.strictEqual(body.data.titre, payload.titre);
      assert.strictEqual(body.data.type, 'PREPARATION_SALLE');
      assert.strictEqual(body.data.priorite, 'HAUTE');
      assert.strictEqual(body.data.statut, 'A_FAIRE');

      createdTaskId = body.data.id;
      createdTaskIds.push(createdTaskId);
    });
  });

  describe('GET /api/technical-tasks/:id (Consultation détaillée)', () => {
    it('devrait renvoyer 404 pour un identifiant inexistant', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/technical-tasks/00000000-0000-0000-0000-000000000000',
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        },
      );
      const res = await getTechnicalTaskByIdRoute(req, {
        params: Promise.resolve({ id: '00000000-0000-0000-0000-000000000000' }),
      });
      assert.strictEqual(res.status, 404);
    });

    it('devrait renvoyer les détails complets de la tâche créée (200)', async () => {
      const req = new NextRequest(`http://localhost:3000/api/technical-tasks/${createdTaskId}`, {
        headers: { Authorization: `Bearer ${gestionnaireToken}` },
      });
      const res = await getTechnicalTaskByIdRoute(req, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.id, createdTaskId);
      assert.strictEqual(body.data.statut, 'A_FAIRE');
    });
  });

  describe('PATCH /api/technical-tasks/:id (Mise à jour)', () => {
    it('devrait mettre à jour la description et la priorité', async () => {
      const updatePayload = {
        description: 'Description mise à jour par test',
        priorite: 'URGENTE',
      };

      const req = new NextRequest(`http://localhost:3000/api/technical-tasks/${createdTaskId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${gestionnaireToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updatePayload),
      });

      const res = await patchTechnicalTaskRoute(req, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.description, updatePayload.description);
      assert.strictEqual(body.data.priorite, 'URGENTE');
    });
  });

  describe('POST /api/technical-tasks/:id/statut (Changement de statut)', () => {
    it('devrait changer le statut vers EN_COURS', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/technical-tasks/${createdTaskId}/statut`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${gestionnaireToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ statut: 'EN_COURS' }),
        },
      );

      const res = await postTechnicalTaskStatusRoute(req, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'EN_COURS');
    });

    it("devrait clôturer la tâche vers TERMINEE avec un rapport d'intervention", async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/technical-tasks/${createdTaskId}/statut`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${gestionnaireToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            statut: 'TERMINEE',
            rapport: 'Praticables montés et sécurisés avec garde-corps',
          }),
        },
      );

      const res = await postTechnicalTaskStatusRoute(req, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'TERMINEE');
      assert.ok(body.data.date_cloture);
      assert.strictEqual(body.data.rapport, 'Praticables montés et sécurisés avec garde-corps');
    });
  });

  describe('DELETE /api/technical-tasks/:id (Suppression)', () => {
    it('devrait supprimer la tâche avec succès (200)', async () => {
      const req = new NextRequest(`http://localhost:3000/api/technical-tasks/${createdTaskId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${gestionnaireToken}` },
      });

      const res = await deleteTechnicalTaskRoute(req, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);

      // Vérification que la tâche n'existe plus
      const checkReq = new NextRequest(
        `http://localhost:3000/api/technical-tasks/${createdTaskId}`,
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        },
      );
      const checkRes = await getTechnicalTaskByIdRoute(checkReq, {
        params: Promise.resolve({ id: createdTaskId }),
      });
      assert.strictEqual(checkRes.status, 404);
    });
  });
});
