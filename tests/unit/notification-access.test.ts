/**
 * =============================================================================
 * Tests Unitaires : Contrôle d'Accès & Repli sur Variable d'Environnement
 *
 * Vérifie :
 * 1. Rejet de l'accès aux routes de configuration pour les rôles non-ADMINISTRATEUR
 * 2. Repli de la factory sur NOTIFICATION_PROVIDER et 'log' en l'absence de config en base
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { notificationConfigController } from '../../src/backend/modules/notification-config/notification-config.controller';
import { getNotificationSender } from '../../src/backend/services/notifications/notification.factory';
import { LogNotificationSender } from '../../src/backend/services/notifications/log.notification';
import { authService } from '../../src/backend/modules/auth/auth.service';

describe('Notification Configuration Access Control & Fallback Tests', () => {
  it('rejette l’accès à GET /api/notification-config si l’utilisateur est un GESTIONNAIRE (403)', async () => {
    const { token } = authService.generateToken({
      sub: 'gest-1',
      email: 'gestionnaire@commune.fr',
      role: 'GESTIONNAIRE',
      statut: 'ACTIF',
    });

    const req = new NextRequest('http://localhost:3000/api/notification-config', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const res = await notificationConfigController.getConfig(req);
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('rejette l’accès à PATCH /api/notification-config si l’utilisateur est un CITOYEN (403)', async () => {
    const { token } = authService.generateToken({
      sub: 'user-1',
      email: 'citoyen@commune.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
    });

    const req = new NextRequest('http://localhost:3000/api/notification-config', {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ provider: 'log' }),
    });

    const res = await notificationConfigController.updateConfig(req);
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.success, false);
  });

  it('rejette l’accès sans token d’authentification (401)', async () => {
    const req = new NextRequest('http://localhost:3000/api/notification-config', {
      method: 'GET',
    });

    const res = await notificationConfigController.getConfig(req);
    assert.strictEqual(res.status, 401);
  });

  it('se replie sur "log" si la configuration n’est pas présente ou la base inaccessible', async () => {
    const sender = await getNotificationSender();
    assert.ok(sender instanceof LogNotificationSender);
    assert.strictEqual(sender.providerName, 'log');
  });
});
