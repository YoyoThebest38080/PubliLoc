/**
 * Integration Test: /api/theme endpoint
 * Verifies that the Theme API endpoint returns the theme configuration with correlation ID,
 * and that PATCH /api/theme is strictly restricted to ADMINISTRATEUR, validates input,
 * updates commune_config, logs to audit_logs, and invalidates the cache.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { GET, PATCH, POST, DELETE } from '../../app/api/theme/route';
import { PUT as PUT_BY_ID, DELETE as DELETE_BY_ID } from '../../app/api/theme/[id]/route';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Theme API Integration Tests', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const adminEmail = `admin.theme.${testRunId}@publiloc.fr`;
  const gestEmail = `gest.theme.${testRunId}@publiloc.fr`;

  let adminUserId: string;
  let adminToken: string;
  let gestUserId: string;
  let gestToken: string;

  const createdUserIds: string[] = [];
  let originalThemeId: string = 'lisledabeau';

  before(async () => {
    // 1. Sauvegarde du thème initial
    const initialRes = await query<{ active_theme_id: string }>(
      'SELECT active_theme_id FROM commune_config WHERE id = 1'
    );
    if (initialRes.rows[0]?.active_theme_id) {
      originalThemeId = initialRes.rows[0].active_theme_id;
    }

    // 2. Création d'un administrateur de test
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

    // 3. Création d'un gestionnaire de test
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
  });

  after(async () => {
    // Restauration du thème initial
    try {
      await query('UPDATE commune_config SET active_theme_id = $1 WHERE id = 1', [
        originalThemeId,
      ]);
    } catch {
      // Ignore
    }

    // Nettoyage des utilisateurs de test
    if (createdUserIds.length > 0) {
      try {
        await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]);
      } catch {
        // Ignore
      }
    }

    await closePool();
  });

  it('should return theme configuration with Theme #1 and correlation header', async () => {
    const req = new NextRequest('http://localhost:3000/api/theme', {
      headers: {
        'x-correlation-id': 'theme-test-cid-12345',
      },
    });

    const response = await GET(req);
    assert.strictEqual(response.status, 200);

    const correlationHeader = response.headers.get('x-correlation-id');
    assert.strictEqual(correlationHeader, 'theme-test-cid-12345');

    const body = (await response.json()) as {
      success: boolean;
      data: { themeId: string; source: string };
    };

    assert.strictEqual(body.success, true);
    assert.strictEqual(typeof body.data.themeId, 'string');
    assert.ok(['database', 'default'].includes(body.data.source));
  });

  it('should reject PATCH /api/theme with 401 when unauthenticated', async () => {
    const req = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ themeId: 'ocean' }),
    });

    const response = await PATCH(req);
    assert.strictEqual(response.status, 401);
  });

  it('should reject PATCH /api/theme with 403 when authenticated as non-admin (GESTIONNAIRE)', async () => {
    const req = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${gestToken}`,
      },
      body: JSON.stringify({ themeId: 'ocean' }),
    });

    const response = await PATCH(req);
    assert.strictEqual(response.status, 403);
  });

  it('should reject PATCH /api/theme with 422 when themeId is invalid', async () => {
    const req = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ themeId: 'theme_inexistant_xyz' }),
    });

    const response = await PATCH(req);
    assert.strictEqual(response.status, 422);
  });

  it('should allow ADMINISTRATEUR to activate a new theme (e.g. bleu_republicain) and reflect in GET /api/theme', async () => {
    const patchReq = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        'x-correlation-id': 'theme-patch-cid-1',
      },
      body: JSON.stringify({ themeId: 'bleu_republicain' }),
    });

    const patchRes = await PATCH(patchReq);
    assert.strictEqual(patchRes.status, 200);

    const patchBody = (await patchRes.json()) as {
      success: boolean;
      data: { themeId: string; source: string; updatedAt?: string };
    };
    assert.strictEqual(patchBody.success, true);
    assert.strictEqual(patchBody.data.themeId, 'bleu_republicain');
    assert.strictEqual(patchBody.data.source, 'database');

    // Vérifier la mise à jour immédiate via GET /api/theme
    const getReq = new NextRequest('http://localhost:3000/api/theme');
    const getRes = await GET(getReq);
    assert.strictEqual(getRes.status, 200);
    const getBody = (await getRes.json()) as {
      success: boolean;
      data: { themeId: string; source: string };
    };
    assert.strictEqual(getBody.data.themeId, 'bleu_republicain');

    // Vérifier la présence dans audit_logs
    const auditRes = await query<{ action: string; details: any }>(
      `SELECT action, details FROM audit_logs
       WHERE entite_type = 'CONFIGURATION' AND action = 'ACTION_ADMIN'
       ORDER BY created_at DESC LIMIT 1;`
    );
    assert.ok(auditRes.rows.length > 0);
    const audit = auditRes.rows[0];
    const details = typeof audit.details === 'string' ? JSON.parse(audit.details) : audit.details;
    assert.strictEqual(details.action, 'UPDATE_ACTIVE_THEME');
    assert.strictEqual(details.newThemeId, 'bleu_republicain');
  });

  it('should allow ADMINISTRATEUR to switch to another new theme (e.g. officiel) and back', async () => {
    const patchReq1 = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ themeId: 'officiel' }),
    });

    const patchRes1 = await PATCH(patchReq1);
    assert.strictEqual(patchRes1.status, 200);

    // Rétablir lisledabeau
    const patchReq2 = new NextRequest('http://localhost:3000/api/theme', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ themeId: 'lisledabeau' }),
    });

    const patchRes2 = await PATCH(patchReq2);
    assert.strictEqual(patchRes2.status, 200);
  });

  describe('Custom Themes API Lifecycle & Access Control', () => {
    let createdCustomThemeId: string;

    it('should reject POST /api/theme with 401 when unauthenticated', async () => {
      const req = new NextRequest('http://localhost:3000/api/theme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Theme Test Anon' }),
      });
      const res = await POST(req);
      assert.strictEqual(res.status, 401);
    });

    it('should reject POST /api/theme with 403 when non-admin (GESTIONNAIRE)', async () => {
      const req = new NextRequest('http://localhost:3000/api/theme', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestToken}`,
        },
        body: JSON.stringify({ name: 'Theme Test Gest' }),
      });
      const res = await POST(req);
      assert.strictEqual(res.status, 403);
    });

    it('should allow ADMINISTRATEUR to create a custom theme via POST /api/theme', async () => {
      const req = new NextRequest('http://localhost:3000/api/theme', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: 'Thème Festival Floral',
          description: 'Thème estival personnalisé',
          variables: {
            '--theme-primary': '#16a34a',
            '--theme-background': '#f0fdf4',
          },
          typography: {
            headingFont: 'Outfit',
          },
        }),
      });
      const res = await POST(req);
      assert.strictEqual(res.status, 201);

      const body = (await res.json()) as any;
      assert.strictEqual(body.success, true);
      assert.ok(body.data?.id);
      assert.strictEqual(body.data?.name, 'Thème Festival Floral');
      assert.strictEqual(body.data?.isInstitutionnel, false);

      createdCustomThemeId = body.data.id;
    });

    it('should reject modifying an institutional theme via PUT /api/theme/[id]', async () => {
      const req = new NextRequest('http://localhost:3000/api/theme/lisledabeau', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: 'Tentative Modification' }),
      });
      const res = await PUT_BY_ID(req, {
        params: Promise.resolve({ id: 'lisledabeau' }),
      });
      assert.strictEqual(res.status, 422);
    });

    it('should allow ADMINISTRATEUR to update custom theme via PUT /api/theme/[id]', async () => {
      const req = new NextRequest(`http://localhost:3000/api/theme/${createdCustomThemeId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: 'Thème Festival Floral Édition Spéciale',
          variables: {
            '--theme-primary': '#15803d',
          },
        }),
      });
      const res = await PUT_BY_ID(req, {
        params: Promise.resolve({ id: createdCustomThemeId }),
      });
      assert.strictEqual(res.status, 200);

      const body = (await res.json()) as any;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data?.name, 'Thème Festival Floral Édition Spéciale');
    });

    it('should reject deleting an institutional theme via DELETE /api/theme/[id]', async () => {
      const req = new NextRequest('http://localhost:3000/api/theme/officiel', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const res = await DELETE_BY_ID(req, {
        params: Promise.resolve({ id: 'officiel' }),
      });
      assert.strictEqual(res.status, 422);
    });

    it('should reject deleting custom theme when user is non-admin', async () => {
      const req = new NextRequest(`http://localhost:3000/api/theme/${createdCustomThemeId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${gestToken}`,
        },
      });
      const res = await DELETE_BY_ID(req, {
        params: Promise.resolve({ id: createdCustomThemeId }),
      });
      assert.strictEqual(res.status, 403);
    });

    it('should allow ADMINISTRATEUR to delete custom theme via DELETE /api/theme/[id]', async () => {
      const req = new NextRequest(`http://localhost:3000/api/theme/${createdCustomThemeId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const res = await DELETE_BY_ID(req, {
        params: Promise.resolve({ id: createdCustomThemeId }),
      });
      assert.strictEqual(res.status, 200);

      const body = (await res.json()) as any;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data?.themeId, createdCustomThemeId);
    });
  });
});
