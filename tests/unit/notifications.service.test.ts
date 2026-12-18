/**
 * =============================================================================
 * Tests Unitaires : Notifications & NotificationConfigService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * - Fournisseur `log` (LogNotificationSender)
 * - Usine dynamique (Notification Factory) & gestion des erreurs de providers inconnus
 * - NotificationConfigService (lecture, validation Zod, rejet provider inconnu, audit_logs)
 * - Test d'envoi à chaud (sendTestNotification)
 * =============================================================================
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import {
  LogNotificationSender,
  logNotificationSender,
} from '../../src/backend/services/notifications/log.notification';
import {
  createNotificationSender,
  getNotificationSender,
} from '../../src/backend/services/notifications/notification.factory';
import { NotificationConfigService } from '../../src/backend/modules/notification-config/notification-config.service';
import {
  INotificationConfigRepository,
  NotificationAuditLogParams,
} from '../../src/backend/modules/notification-config/notification-config.repository';
import { NotificationConfigEntity } from '../../src/backend/modules/notification-config/notification-config.types';
import { AppError, BadRequestError, ValidationError } from '../../src/backend/errors/app-error';
import { closePool } from '../../src/backend/database/pool';

describe('Notification Infrastructure & Factory Unit Tests', () => {
  after(async () => {
    await closePool();
  });

  describe('LogNotificationSender', () => {
    it('traite et journalise l’envoi d’un message avec un retour standardisé', async () => {
      const sender = new LogNotificationSender();
      assert.strictEqual(sender.providerName, 'log');

      const result = await sender.send({
        to: 'citoyen@publiloc.fr',
        subject: 'Confirmation de votre réservation RES-2026-001',
        text: 'Votre réservation a été validée par le gestionnaire.',
        html: '<p>Votre réservation a été validée.</p>',
        metadata: { reservationId: '123' },
      });

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.provider, 'log');
      assert.ok(result.messageId && result.messageId.startsWith('log-'));
      assert.ok(result.timestamp && !isNaN(Date.parse(result.timestamp)));
    });
  });

  describe('Notification Factory', () => {
    it('instancie correctement le fournisseur "log"', () => {
      const sender = createNotificationSender('log');
      assert.strictEqual(sender.providerName, 'log');
      assert.ok(sender instanceof LogNotificationSender);
    });

    it('rejette avec une erreur explicite tout fournisseur non supporté', () => {
      assert.throws(
        () => {
          createNotificationSender('unsupported_vendor');
        },
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual((err as AppError).code, 'UNSUPPORTED_NOTIFICATION_PROVIDER');
          assert.strictEqual((err as AppError).statusCode, 500);
          return true;
        },
      );
    });

    it('instancie avec override direct via getNotificationSender', async () => {
      const sender = await getNotificationSender('log');
      assert.strictEqual(sender.providerName, 'log');
    });
  });
});

describe('NotificationConfigService Unit Tests', () => {
  const createMockRepo = (
    overrides?: Partial<INotificationConfigRepository>,
  ): INotificationConfigRepository => {
    let mockEntity: NotificationConfigEntity = {
      id: 1,
      notification_provider: 'log',
      notification_config: { debug: true },
      updated_at: new Date('2026-09-19T10:00:00.000Z'),
      updated_by_user_id: null,
    };

    const auditLogsRecorded: NotificationAuditLogParams[] = [];

    return {
      getConfig: async () => mockEntity,
      update: async fields => {
        mockEntity = {
          ...mockEntity,
          notification_provider: fields.notification_provider ?? mockEntity.notification_provider,
          notification_config: fields.notification_config ?? mockEntity.notification_config,
          updated_by_user_id: fields.updated_by_user_id ?? mockEntity.updated_by_user_id,
          updated_at: new Date(),
        };
        return mockEntity;
      },
      recordAuditLog: async params => {
        auditLogsRecorded.push(params);
      },
      ...overrides,
    };
  };

  it('consulte la configuration actuelle et renvoie un DTO complet', async () => {
    const repo = createMockRepo();
    const service = new NotificationConfigService(repo, async () => new LogNotificationSender());

    const dto = await service.getConfig('test-correlation-id');

    assert.strictEqual(dto.provider, 'log');
    assert.deepStrictEqual(dto.configuration, { debug: true });
    assert.deepStrictEqual(dto.supportedProviders, ['log', 'smtp']);
    assert.ok(dto.updatedAt);
  });

  it('met à jour la configuration avec traçabilité dans les audit_logs', async () => {
    let auditCalled = false;
    let loggedParams: NotificationAuditLogParams | null = null;

    const repo = createMockRepo({
      recordAuditLog: async params => {
        auditCalled = true;
        loggedParams = params;
      },
    });
    const service = new NotificationConfigService(repo, async () => new LogNotificationSender());

    const updated = await service.updateConfig(
      {
        provider: 'log',
        configuration: { customParam: 'valeur-123' },
      },
      {
        adminUser: {
          sub: 'admin-uuid',
          email: 'admin@publiloc.fr',
          role: 'ADMINISTRATEUR',
          statut: 'ACTIF',
        },
        correlationId: 'corr-update',
        ipAddress: '10.0.0.1',
      },
    );

    assert.strictEqual(updated.provider, 'log');
    assert.deepStrictEqual(updated.configuration, { customParam: 'valeur-123' });
    assert.strictEqual(auditCalled, true);
    const params = loggedParams as unknown as NotificationAuditLogParams;
    assert.ok(params);
    assert.strictEqual(params.action, 'ACTION_ADMIN');
    assert.strictEqual(params.entiteType, 'CONFIGURATION');
    assert.strictEqual(params.userId, 'admin-uuid');
  });

  it('rejette la mise à jour si le fournisseur demandé n’est pas supporté', async () => {
    const repo = createMockRepo();
    const service = new NotificationConfigService(repo, async () => new LogNotificationSender());

    await assert.rejects(
      async () => {
        await service.updateConfig({
          provider: 'unknown_mail_provider',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof BadRequestError);
        assert.ok((err as BadRequestError).message.includes('non supporté'));
        return true;
      },
    );
  });

  it('rejette une charge vide ou invalide (Zod validation)', async () => {
    const repo = createMockRepo();
    const service = new NotificationConfigService(repo, async () => new LogNotificationSender());

    await assert.rejects(
      async () => {
        await service.updateConfig({});
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        return true;
      },
    );
  });

  it('exécute un envoi de notification de test avec succès', async () => {
    const repo = createMockRepo();
    const service = new NotificationConfigService(repo, async () => new LogNotificationSender());

    const testRes = await service.sendTestNotification(
      {
        to: 'maire@publiloc.fr',
        subject: 'Test de réception',
        text: 'Contenu du test d’envoi.',
      },
      {
        adminUser: {
          sub: 'admin-uuid',
          email: 'admin@publiloc.fr',
          role: 'ADMINISTRATEUR',
          statut: 'ACTIF',
        },
      },
    );

    assert.strictEqual(testRes.success, true);
    assert.strictEqual(testRes.provider, 'log');
    assert.ok(testRes.messageId);
  });
});
