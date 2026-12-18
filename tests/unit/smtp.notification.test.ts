/**
 * =============================================================================
 * Tests Unitaires : Fournisseur SMTP & Sécurité des Identifiants
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * 1. Envoi réussi via SmtpNotificationSender
 * 2. Échec de connexion ou d'authentification géré sans lever d'exception (non-bloquant)
 * 3. Non-divulgation du mot de passe en lecture (masquage DTO & conservation en mise à jour)
 * 4. Usine de notification (Factory) avec instanciation du provider 'smtp'
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import type { Transporter } from 'nodemailer';
import { SmtpNotificationSender } from '../../src/backend/services/notifications/smtp.notification';
import { createNotificationSender } from '../../src/backend/services/notifications/notification.factory';
import {
  mapEntityToNotificationConfigDto,
  NotificationConfigEntity,
} from '../../src/backend/modules/notification-config/notification-config.types';
import { NotificationConfigService } from '../../src/backend/modules/notification-config/notification-config.service';
import {
  INotificationConfigRepository,
  NotificationAuditLogParams,
} from '../../src/backend/modules/notification-config/notification-config.repository';
import { decryptSecret, ENCRYPTION_PREFIX } from '../../src/backend/utils/encryption';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('SMTP Notification Sender & Security Unit Tests', () => {
  const originalKey = process.env.APP_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.APP_ENCRYPTION_KEY = TEST_KEY;
  });

  afterEach(() => {
    if (originalKey !== undefined) {
      process.env.APP_ENCRYPTION_KEY = originalKey;
    } else {
      delete process.env.APP_ENCRYPTION_KEY;
    }
  });
  describe('1. Envoi Réussi (Success Flow)', () => {
    it('transmet un courriel via SMTP et renvoie un NotificationResult normalisé', async () => {
      let sentMailOptions: Record<string, unknown> | null = null;

      const mockTransporter = {
        sendMail: async (options: unknown) => {
          sentMailOptions = options as Record<string, unknown>;
          return { messageId: '<msg-smtp-2026-001@commune.fr>' };
        },
      } as unknown as Transporter;

      const sender = new SmtpNotificationSender(
        {
          host: 'smtp.commune.fr',
          port: 587,
          secure: false,
          user: 'contact@commune.fr',
          password: 'SecretPassword123',
          from: 'Mairie de Test <contact@commune.fr>',
        },
        mockTransporter,
      );

      assert.strictEqual(sender.providerName, 'smtp');

      const result = await sender.send({
        to: 'citoyen@publiloc.fr',
        subject: 'Confirmation de votre réservation RES-2026-999',
        text: 'Votre convention est prête.',
        html: '<p>Votre convention est prête.</p>',
      });

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.provider, 'smtp');
      assert.strictEqual(result.messageId, '<msg-smtp-2026-001@commune.fr>');
      assert.ok(result.timestamp);

      assert.ok(sentMailOptions);
      assert.strictEqual((sentMailOptions as any).from, 'Mairie de Test <contact@commune.fr>');
      assert.strictEqual((sentMailOptions as any).to, 'citoyen@publiloc.fr');
      assert.strictEqual(
        (sentMailOptions as any).subject,
        'Confirmation de votre réservation RES-2026-999',
      );
      assert.strictEqual((sentMailOptions as any).text, 'Votre convention est prête.');
    });
  });

  describe('2. Gestion Résiliente des Échecs (Non-bloquant pour l’appelant)', () => {
    it('intercepte une erreur d’authentification SMTP (535) et retourne success: false sans lever d’exception', async () => {
      const failingTransporter = {
        sendMail: async () => {
          throw new Error('Invalid login: 535 5.7.8 Username and Password not accepted');
        },
      } as unknown as Transporter;

      const sender = new SmtpNotificationSender(
        {
          host: 'smtp.commune.fr',
          port: 587,
          user: 'mauvais-compte',
          password: 'mauvais-mot-de-passe',
        },
        failingTransporter,
      );

      // L'appel ne doit pas lever d'erreur
      let result;
      await assert.doesNotReject(async () => {
        result = await sender.send({
          to: 'demandeur@commune.fr',
          subject: 'Test échec authentification',
          text: 'Message de test',
        });
      });

      assert.ok(result);
      assert.strictEqual((result as any).success, false);
      assert.strictEqual((result as any).provider, 'smtp');
      assert.ok((result as any).error.includes('535 5.7.8'));
      assert.ok((result as any).timestamp);
    });

    it('intercepte une erreur réseau ou de connexion refusée (ECONNREFUSED) de façon non-bloquante', async () => {
      const networkFailTransporter = {
        sendMail: async () => {
          const err = new Error('connect ECONNREFUSED 192.168.1.100:587');
          (err as any).code = 'ECONNREFUSED';
          throw err;
        },
      } as unknown as Transporter;

      const sender = new SmtpNotificationSender(
        {
          host: '192.168.1.100',
          port: 587,
        },
        networkFailTransporter,
      );

      const result = await sender.send({
        to: 'destinataire@commune.fr',
        subject: 'Test échec réseau',
        text: 'Ceci est un test réseau',
      });

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.provider, 'smtp');
      assert.ok(result.error && result.error.includes('ECONNREFUSED'));
    });

    it('intercepte une adresse de destination vide sans lever d’exception', async () => {
      const mockTransporter = {
        sendMail: async () => ({ messageId: 'ok' }),
      } as unknown as Transporter;

      const sender = new SmtpNotificationSender({}, mockTransporter);

      const result = await sender.send({
        to: '   ',
        subject: 'Test to vide',
        text: 'Message',
      });

      assert.strictEqual(result.success, false);
      assert.ok(result.error && result.error.includes('manquante'));
    });
  });

  describe('3. Sécurité : Non-divulgation du mot de passe en lecture & Préservation', () => {
    it('masque et omet strictement le mot de passe dans mapEntityToNotificationConfigDto', () => {
      const rawEntity: NotificationConfigEntity = {
        id: 1,
        notification_provider: 'smtp',
        notification_config: {
          host: 'smtp.orange.fr',
          port: 465,
          secure: true,
          user: 'mairie.test@orange.fr',
          password: 'MonSecretTresConfidentiel2026!',
          from: 'PubliLoc <contact@commune.fr>',
        },
        updated_at: new Date('2026-09-20T08:00:00.000Z'),
        updated_by_user_id: 'admin-uuid',
      };

      const dto = mapEntityToNotificationConfigDto(rawEntity, ['log', 'smtp']);

      // Vérification essentielle : le mot de passe NE DOIT JAMAIS figurer dans le DTO
      assert.strictEqual((dto.configuration as any).password, undefined);
      assert.strictEqual((dto.configuration as any).pass, undefined);
      assert.strictEqual((dto.notificationConfig as any).password, undefined);

      // Présence de l'indicateur d'existence sans révéler le secret
      assert.strictEqual((dto.configuration as any).hasPassword, true);
      assert.strictEqual(dto.configuration.host, 'smtp.orange.fr');
      assert.strictEqual(dto.configuration.user, 'mairie.test@orange.fr');
      assert.strictEqual(dto.provider, 'smtp');
    });

    it('conserve le mot de passe existant en base si l’administrateur laisse le champ mot de passe vide', async () => {
      let storedEntity: NotificationConfigEntity = {
        id: 1,
        notification_provider: 'smtp',
        notification_config: {
          host: 'smtp.ancien-serveur.fr',
          port: 587,
          secure: false,
          user: 'compte-existant',
          password: 'MotDePasseInitialConserve123!',
          from: 'Mairie <contact@commune.fr>',
        },
        updated_at: new Date(),
        updated_by_user_id: null,
      };

      const auditLogsRecorded: NotificationAuditLogParams[] = [];

      const mockRepo: INotificationConfigRepository = {
        getConfig: async () => storedEntity,
        update: async fields => {
          storedEntity = {
            ...storedEntity,
            notification_provider:
              fields.notification_provider ?? storedEntity.notification_provider,
            notification_config: fields.notification_config ?? storedEntity.notification_config,
            updated_at: new Date(),
          };
          return storedEntity;
        },
        recordAuditLog: async params => {
          auditLogsRecorded.push(params);
        },
      };

      const service = new NotificationConfigService(mockRepo);

      // L'administrateur met à jour l'hôte sans renseigner de nouveau mot de passe
      const updatedDto = await service.updateConfig(
        {
          provider: 'smtp',
          configuration: {
            host: 'smtp.nouveau-serveur.fr',
            port: 587,
            secure: false,
            user: 'compte-existant',
            password: '', // Champ laissé vide lors de la mise à jour
            from: 'Mairie <contact@commune.fr>',
          },
        },
        {
          adminUser: {
            sub: 'admin-1',
            email: 'admin@commune.fr',
            role: 'ADMINISTRATEUR',
            statut: 'ACTIF',
          },
        },
      );

      // 1. Le DTO retourné ne révèle pas le mot de passe
      assert.strictEqual((updatedDto.configuration as any).password, undefined);
      assert.strictEqual((updatedDto.configuration as any).hasPassword, true);
      assert.strictEqual(updatedDto.configuration.host, 'smtp.nouveau-serveur.fr');

      // 2. En base de données, le mot de passe initial a été préservé et chiffré au repos (AES-256-GCM)
      const storedPassword = (storedEntity.notification_config as any).password;
      assert.ok(
        typeof storedPassword === 'string' && storedPassword.startsWith(ENCRYPTION_PREFIX),
        'Le mot de passe préservé doit être chiffré avec enc:v1:',
      );
      assert.strictEqual(decryptSecret(storedPassword), 'MotDePasseInitialConserve123!');

      // 3. Dans les logs d'audit, le mot de passe est obfusqué
      assert.strictEqual(auditLogsRecorded.length, 1);
      const auditDetails = auditLogsRecorded[0].details as any;
      assert.strictEqual(auditDetails.newValues.notification_config.password, '***[MASQUÉ]***');
    });
  });

  describe('4. Notification Factory avec SMTP', () => {
    it('instancie correctement le fournisseur "smtp" avec sa configuration', () => {
      const sender = createNotificationSender('smtp', {
        host: 'smtp.test.fr',
        port: 465,
        secure: true,
      });

      assert.strictEqual(sender.providerName, 'smtp');
      assert.ok(sender instanceof SmtpNotificationSender);
    });
  });
});
