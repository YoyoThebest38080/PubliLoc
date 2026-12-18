/**
 * =============================================================================
 * Tests d'Intégration API : Top des Salles & RBAC Tableau de Bord Administrateur
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Étape 15 — Tableau de bord administrateur & Non-régression
 *
 * Cas testés :
 * 1. Contrôle d'accès RBAC strict sur GET /api/rooms/top-reserved :
 *    - 401 si requête non authentifiée
 *    - 403 si utilisateur au rôle CITOYEN
 *    - 403 si utilisateur au rôle GESTIONNAIRE (réservé strictement à ADMINISTRATEUR)
 *    - 200 si utilisateur au rôle ADMINISTRATEUR
 * 2. Données et structure retournées par GET /api/rooms/top-reserved (top 5, limit, périodes)
 * 3. Validation des dates (400 si dateFin <= dateDebut)
 * 4. Non-régression stricte des endpoints d'occupation et de revenus :
 *    - GET /api/rooms/occupation accessible aux GESTIONNAIRE et ADMINISTRATEUR, bloqué pour CITOYEN
 *    - GET /api/reservations/revenus accessible aux GESTIONNAIRE et ADMINISTRATEUR, bloqué pour CITOYEN
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { GET as getTopReservedRoomsRoute } from '../../app/api/rooms/top-reserved/route';
import { GET as getRoomsOccupationRoute } from '../../app/api/rooms/occupation/route';
import { GET as getReservationsRevenusRoute } from '../../app/api/reservations/revenus/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Admin Dashboard Stats & Top Reserved Rooms API Integration Tests', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.dashboard.${testRunId}@publiloc.fr`;
  const gestionnaireEmail = `gest.dashboard.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.dashboard.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;
  let gestionnaireUserId: string;
  let gestionnaireToken: string;
  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Administrateur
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

    // 2. Gestionnaire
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

    // 3. Citoyen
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
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
  });

  describe('1. Contrôle RBAC sur GET /api/rooms/top-reserved', () => {
    it('devrait refuser une requête non authentifiée avec une erreur 401', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/top-reserved', {
        method: 'GET',
      });
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 401);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /Authentification requise/);
    });

    it('devrait refuser une requête d’un citoyen avec une erreur 403', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/top-reserved', {
        method: 'GET',
        headers: { authorization: `Bearer ${citoyenToken}` },
      });
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /Accès refusé/);
    });

    it('devrait refuser une requête d’un gestionnaire avec une erreur 403 (réservé exclusivement à ADMINISTRATEUR)', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/top-reserved', {
        method: 'GET',
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /Accès refusé/);
    });

    it('devrait autoriser une requête d’un administrateur avec un statut 200', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/top-reserved', {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.dateDebut);
      assert.ok(json.data.dateFin);
      assert.strictEqual(json.data.limit, 5);
      assert.ok(Array.isArray(json.data.topSalles));
      assert.ok(typeof json.data.totalSallesActives === 'number');
    });

    it('devrait respecter le paramètre limit et les dates de période pour l’administrateur', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/rooms/top-reserved?dateDebut=2026-09-01T00:00:00.000Z&dateFin=2026-09-30T23:59:59.999Z&limit=3',
        {
          method: 'GET',
          headers: { authorization: `Bearer ${adminToken}` },
        },
      );
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.limit, 3);
      assert.ok(json.data.topSalles.length <= 3);
    });

    it('devrait renvoyer un code 422 si dateFin <= dateDebut', async () => {
      const req = new NextRequest(
        'http://localhost:3000/api/rooms/top-reserved?dateDebut=2026-09-30T00:00:00.000Z&dateFin=2026-09-01T00:00:00.000Z',
        {
          method: 'GET',
          headers: { authorization: `Bearer ${adminToken}` },
        },
      );
      const res = await getTopReservedRoomsRoute(req);
      assert.strictEqual(res.status, 422);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.match(json.error.message, /postérieure/);
    });
  });

  describe('2. Non-régression des endpoints d’occupation et de revenus consommés par /gestionnaire', () => {
    it('GET /api/rooms/occupation : 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/occupation', { method: 'GET' });
      const res = await getRoomsOccupationRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/rooms/occupation : 403 si citoyen', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/occupation', {
        method: 'GET',
        headers: { authorization: `Bearer ${citoyenToken}` },
      });
      const res = await getRoomsOccupationRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('GET /api/rooms/occupation : 200 si gestionnaire', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/occupation', {
        method: 'GET',
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });
      const res = await getRoomsOccupationRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data.salles));
      assert.ok(typeof json.data.tauxOccupationMoyen === 'number');
    });

    it('GET /api/rooms/occupation : 200 si administrateur', async () => {
      const req = new NextRequest('http://localhost:3000/api/rooms/occupation', {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      const res = await getRoomsOccupationRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data.salles));
    });

    it('GET /api/reservations/revenus : 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations/revenus', {
        method: 'GET',
      });
      const res = await getReservationsRevenusRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('GET /api/reservations/revenus : 403 si citoyen', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations/revenus', {
        method: 'GET',
        headers: { authorization: `Bearer ${citoyenToken}` },
      });
      const res = await getReservationsRevenusRoute(req);
      assert.strictEqual(res.status, 403);
    });

    it('GET /api/reservations/revenus : 200 si gestionnaire', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations/revenus', {
        method: 'GET',
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });
      const res = await getReservationsRevenusRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(typeof json.data.totalEncaisseTtcCentimes === 'number');
      assert.ok(typeof json.data.totalEncaisseTtcEuros === 'number');
      assert.ok(Array.isArray(json.data.repartitionParSalle));
    });

    it('GET /api/reservations/revenus : 200 si administrateur', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations/revenus', {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      const res = await getReservationsRevenusRoute(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(typeof json.data.totalEncaisseTtcCentimes === 'number');
      assert.ok(Array.isArray(json.data.repartitionParSalle));
    });
  });
});
