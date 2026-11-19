/**
 * =============================================================================
 * Tests d'Intégration API : Module RGPD & Rétention des Données
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 17 du RGPD (Droit à l'effacement / Limitation de conservation)
 *
 * Couverture :
 * - Contrôle d'accès RBAC : GET /api/admin/rgpd (réservé ADMINISTRATEUR)
 * - Contrôle d'accès RBAC : PATCH /api/admin/rgpd (réservé ADMINISTRATEUR)
 * - Contrôle d'accès RBAC : POST /api/admin/rgpd/anonymisation (réservé ADMINISTRATEUR)
 * - Protection par CRON_SECRET : POST /api/cron/rgpd-anonymisation
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  GET as getRgpdStatsRoute,
  PATCH as patchRgpdConfigRoute,
} from '../../app/api/admin/rgpd/route';
import { POST as postManualAnonymisationRoute } from '../../app/api/admin/rgpd/anonymisation/route';
import { POST as postCronAnonymisationRoute } from '../../app/api/cron/rgpd-anonymisation/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { HttpStatus } from '../../src/backend/errors/http-status';

describe('RGPD Module API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.rgpd.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.rgpd.${testRunId}@publiloc.fr`;
  const citoyenEmail = `citoyen.rgpd.${testRunId}@publiloc.fr`;

  const TEST_CRON_SECRET = `test-cron-secret-${testRunId}`;
  let originalCronSecret: string | undefined;

  let adminUserId: string;
  let adminToken: string;

  let gestUserId: string;
  let gestToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  const createdUserIds: string[] = [];
  let originalRetentionYears: number = 5;

  before(async () => {
    // 1. Sauvegarde et configuration de CRON_SECRET
    originalCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = TEST_CRON_SECRET;

    // 2. Sauvegarde de la configuration initiale de commune_config (id = 1)
    const configRes = await query<{ rgpd_duree_conservation_annees: number }>(
      `SELECT rgpd_duree_conservation_annees FROM commune_config WHERE id = 1 LIMIT 1;`
    );
    if (configRes.rows.length > 0 && configRes.rows[0].rgpd_duree_conservation_annees !== null) {
      originalRetentionYears = configRes.rows[0].rgpd_duree_conservation_annees;
    }

    // 3. Création utilisateur Administrateur
    const adminRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [adminEmail, USER_ROLES.ADMINISTRATEUR]
    );
    adminUserId = adminRes.rows[0].id;
    createdUserIds.push(adminUserId);
    adminToken = authService.generateToken({
      sub: adminUserId,
      email: adminEmail,
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    // 4. Création utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [gestEmail, USER_ROLES.GESTIONNAIRE]
    );
    gestUserId = gestRes.rows[0].id;
    createdUserIds.push(gestUserId);
    gestToken = authService.generateToken({
      sub: gestUserId,
      email: gestEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 5. Création utilisateur Citoyen
    const citRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF', CURRENT_TIMESTAMP, 'v1.0')
       RETURNING id;`,
      [citoyenEmail, USER_ROLES.CITOYEN]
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
    // Restauration de l'environnement
    if (originalCronSecret !== undefined) {
      process.env.CRON_SECRET = originalCronSecret;
    } else {
      delete process.env.CRON_SECRET;
    }

    // Restauration de la durée de rétention initiale
    try {
      await query(
        `UPDATE commune_config SET rgpd_duree_conservation_annees = $1 WHERE id = 1;`,
        [originalRetentionYears]
      );
    } catch {
      // Ignorer si la table n'est pas accessible
    }

    // Suppression des utilisateurs de test
    if (createdUserIds.length > 0) {
      try {
        await query(`DELETE FROM users WHERE id = ANY($1);`, [createdUserIds]);
      } catch {
        // Ignorer
      }
    }

    await closePool();
  });

  describe('GET /api/admin/rgpd — Contrôle RBAC et Consultation', () => {
    it('devrait refuser l’accès avec 401 si le token est manquant', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
      });

      const res = await getRgpdStatsRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait refuser l’accès avec 403 si l’utilisateur est CITOYEN', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${citoyenToken}`,
        },
      });

      const res = await getRgpdStatsRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait refuser l’accès avec 403 si l’utilisateur est GESTIONNAIRE', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${gestToken}`,
        },
      });

      const res = await getRgpdStatsRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait autoriser l’accès avec 200 pour un ADMINISTRATEUR et renvoyer la configuration et les stats', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${adminToken}`,
        },
      });

      const res = await getRgpdStatsRoute(req);
      assert.strictEqual(res.status, HttpStatus.OK);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(body.data);
      assert.strictEqual(typeof body.data.dureeConservationAnnees, 'number');
      assert.strictEqual(typeof body.data.comptesActifs, 'number');
      assert.strictEqual(typeof body.data.comptesEligibles, 'number');
      assert.strictEqual(typeof body.data.comptesAnonymises, 'number');
    });
  });

  describe('PATCH /api/admin/rgpd — Contrôle RBAC et Mise à jour de la politique', () => {
    it('devrait refuser l’accès avec 401 si le token est manquant', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dureeConservationAnnees: 6 }),
      });

      const res = await patchRgpdConfigRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait refuser l’accès avec 403 pour un CITOYEN', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${citoyenToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: 6 }),
      });

      const res = await patchRgpdConfigRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait refuser l’accès avec 403 pour un GESTIONNAIRE', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${gestToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: 6 }),
      });

      const res = await patchRgpdConfigRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait rejeter une valeur de rétention hors limites (< 1 an ou > 30 ans)', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${adminToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: 0 }),
      });

      const res = await patchRgpdConfigRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
    });

    it('devrait permettre à un ADMINISTRATEUR de modifier la durée de conservation', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${adminToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: 7 }),
      });

      const res = await patchRgpdConfigRoute(req);
      assert.strictEqual(res.status, HttpStatus.OK);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.dureeConservationAnnees, 7);
    });
  });

  describe('POST /api/admin/rgpd/anonymisation — Contrôle RBAC du déclenchement manuel', () => {
    it('devrait refuser l’accès avec 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
      });

      const res = await postManualAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait refuser l’accès avec 403 pour un CITOYEN', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${citoyenToken}`,
        },
      });

      const res = await postManualAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait refuser l’accès avec 403 pour un GESTIONNAIRE', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${gestToken}`,
        },
      });

      const res = await postManualAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('devrait exécuter avec succès l’anonymisation manuelle pour un ADMINISTRATEUR', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${adminToken}`,
        },
      });

      const res = await postManualAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.OK);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.mode, 'MANUEL');
      assert.ok(typeof body.data.totalAnonymises === 'number');
    });
  });

  describe('POST /api/cron/rgpd-anonymisation — Protection par CRON_SECRET', () => {
    it('devrait refuser l’exécution avec 401 si le token est manquant', async () => {
      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
      });

      const res = await postCronAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait refuser l’exécution avec 401 si le token est invalide', async () => {
      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
        headers: {
          authorization: 'Bearer wrong-secret-token',
        },
      });

      const res = await postCronAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait exécuter le cron avec succès avec le jeton CRON_SECRET valide', async () => {
      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${TEST_CRON_SECRET}`,
        },
      });

      const res = await postCronAnonymisationRoute(req);
      assert.strictEqual(res.status, HttpStatus.OK);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.mode, 'AUTOMATIQUE');
      assert.ok(typeof body.data.totalAnonymises === 'number');
    });
  });
});
