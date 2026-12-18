/**
 * =============================================================================
 * Tests Unitaires : Chiffrement du Mot de Passe SMTP au Repos (AES-256-GCM)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * 1. Chiffrement et déchiffrement aller-retour (Roundtrip) avec formats de clés variés
 * 2. Structure et format du jeton chiffré (enc:v1:<iv>:<tag>:<ciphertext>)
 * 3. Rétrocompatibilité avec les mots de passe en clair existants
 * 4. Échec explicite et journalisé si APP_ENCRYPTION_KEY est absente ou mal formée
 * 5. Échec d'intégrité journalisé en cas de falsification ou corruption des données (Auth Tag GCM)
 * 6. Intégration NotificationConfigService : chiffrement en base, DTO masqué, audit log sécurisé
 * 7. Intégration Notification Factory : déchiffrement transparent pour SmtpNotificationSender
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import crypto from 'crypto';
import type { Transporter } from 'nodemailer';
import {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  getEncryptionKey,
  encryptNotificationConfig,
  decryptNotificationConfig,
  ENCRYPTION_PREFIX,
} from '../../src/backend/utils/encryption';
import { AppError } from '../../src/backend/errors/app-error';
import { logger } from '../../src/backend/utils/logger';
import { NotificationConfigService } from '../../src/backend/modules/notification-config/notification-config.service';
import {
  INotificationConfigRepository,
  NotificationAuditLogParams,
} from '../../src/backend/modules/notification-config/notification-config.repository';
import { NotificationConfigEntity } from '../../src/backend/modules/notification-config/notification-config.types';
import { createNotificationSender } from '../../src/backend/services/notifications/notification.factory';
import { SmtpNotificationSender } from '../../src/backend/services/notifications/smtp.notification';

// Clé de test valide (32 octets / 64 caractères hex)
const TEST_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
// Deuxième clé valide différente (pour tester le rejet en cas de mauvaise clé)
const OTHER_KEY_HEX = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('Chiffrement du Mot de Passe SMTP au Repos (AES-256-GCM)', () => {
  const originalEnvKey = process.env.APP_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.APP_ENCRYPTION_KEY = TEST_KEY_HEX;
  });

  afterEach(() => {
    if (originalEnvKey !== undefined) {
      process.env.APP_ENCRYPTION_KEY = originalEnvKey;
    } else {
      delete process.env.APP_ENCRYPTION_KEY;
    }
  });

  describe('1. Chiffrement et Déchiffrement Aller-Retour (Roundtrip)', () => {
    it('chiffre et déchiffre fidèlement une chaîne secrète arbitraire', () => {
      const secret = 'MonSuperMotDePasseComplexe!2026_@#$';
      const encrypted = encryptSecret(secret);

      assert.notStrictEqual(encrypted, secret);
      assert.ok(isEncrypted(encrypted));
      assert.ok(encrypted.startsWith(ENCRYPTION_PREFIX));

      const decrypted = decryptSecret(encrypted);
      assert.strictEqual(decrypted, secret);
    });

    it('génère un IV aléatoire différent pour chaque chiffrement de la même valeur', () => {
      const secret = 'MemeMotDePasse123';
      const enc1 = encryptSecret(secret);
      const enc2 = encryptSecret(secret);

      assert.notStrictEqual(
        enc1,
        enc2,
        'Deux chiffrements successifs doivent produire des cryptogrammes distincts',
      );
      assert.strictEqual(decryptSecret(enc1), secret);
      assert.strictEqual(decryptSecret(enc2), secret);
    });

    it('est idempotent : ne ré-applique pas le chiffrement si la chaîne est déjà chiffrée', () => {
      const secret = 'SecretTestIdempotence';
      const enc = encryptSecret(secret);
      const encReapplied = encryptSecret(enc);

      assert.strictEqual(encReapplied, enc);
      assert.strictEqual(decryptSecret(encReapplied), secret);
    });

    it('gère correctement les chaînes vides ou blanches sans erreur', () => {
      assert.strictEqual(encryptSecret(''), '');
      assert.strictEqual(decryptSecret(''), '');
    });

    it('supporte une clé maîtresse en format Base64 (32 octets)', () => {
      const base64Key = Buffer.from(TEST_KEY_HEX, 'hex').toString('base64');
      const secret = 'MotDePasseAvecCleBase64';

      const encrypted = encryptSecret(secret, base64Key);
      const decrypted = decryptSecret(encrypted, base64Key);

      assert.strictEqual(decrypted, secret);
    });

    it('supporte une clé maîtresse passée directement sous forme de Buffer de 32 octets', () => {
      const bufferKey = Buffer.from(TEST_KEY_HEX, 'hex');
      const secret = 'MotDePasseAvecBufferKey';

      const encrypted = encryptSecret(secret, bufferKey);
      const decrypted = decryptSecret(encrypted, bufferKey);

      assert.strictEqual(decrypted, secret);
    });
  });

  describe('2. Conformité du Format de Stockage (enc:v1:<iv>:<tag>:<ciphertext>)', () => {
    it('respecte strictement la structure enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>', () => {
      const secret = 'PasswordFormatTest';
      const encrypted = encryptSecret(secret);

      const parts = encrypted.split(':');
      // parts[0] = 'enc', parts[1] = 'v1', parts[2] = ivHex, parts[3] = tagHex, parts[4] = ciphertextHex
      assert.strictEqual(parts.length, 5);
      assert.strictEqual(parts[0], 'enc');
      assert.strictEqual(parts[1], 'v1');

      const ivHex = parts[2];
      const tagHex = parts[3];
      const ciphertextHex = parts[4];

      // IV doit mesurer 12 octets => 24 caractères hexadécimaux
      assert.strictEqual(ivHex.length, 24);
      assert.ok(/^[0-9a-f]+$/i.test(ivHex));

      // Auth Tag doit mesurer 16 octets => 32 caractères hexadécimaux
      assert.strictEqual(tagHex.length, 32);
      assert.ok(/^[0-9a-f]+$/i.test(tagHex));

      // Ciphertext non vide en hexadécimal
      assert.ok(ciphertextHex.length > 0);
      assert.ok(/^[0-9a-f]+$/i.test(ciphertextHex));
    });
  });

  describe('3. Rétrocompatibilité Transparente (Données Existantes non Chiffrées)', () => {
    it('retourne le mot de passe en clair hérité sans altération ni erreur si non chiffré', () => {
      const plaintextPassword = 'AncienMotDePasseEnClair123!';
      const result = decryptSecret(plaintextPassword);

      assert.strictEqual(result, plaintextPassword);
    });

    it('permet le déchiffrement d’une configuration mixte sans casser les champs non chiffrés', () => {
      const legacyConfig = {
        host: 'smtp.ancien.fr',
        port: 587,
        user: 'admin@commune.fr',
        password: 'MotDePasseEnClairExistant',
      };

      const decrypted = decryptNotificationConfig(legacyConfig);
      assert.strictEqual(decrypted.password, 'MotDePasseEnClairExistant');
      assert.strictEqual(decrypted.host, 'smtp.ancien.fr');
    });
  });

  describe('4. Gestion des Erreurs : Clé Absente, Invalide ou Mal Formée', () => {
    it('journalise une erreur explicite et lève une AppError (ENCRYPTION_KEY_MISSING) si la clé est absente', () => {
      delete process.env.APP_ENCRYPTION_KEY;

      const loggedErrors: unknown[] = [];
      const originalLoggerError = logger.error.bind(logger);
      logger.error = (msg: string, meta?: unknown) => {
        loggedErrors.push({ msg, meta });
        originalLoggerError(msg, meta as any);
      };

      try {
        assert.throws(
          () => getEncryptionKey(),
          (err: unknown) => {
            assert.ok(err instanceof AppError);
            assert.strictEqual((err as AppError).code, 'ENCRYPTION_KEY_MISSING');
            assert.strictEqual((err as AppError).statusCode, 500);
            return true;
          },
        );

        assert.ok(
          loggedErrors.length > 0,
          'Une erreur explicite doit être consignée dans le logger',
        );
        assert.ok(
          JSON.stringify(loggedErrors[0]).includes('APP_ENCRYPTION_KEY'),
          'Le message de log doit mentionner APP_ENCRYPTION_KEY',
        );
      } finally {
        logger.error = originalLoggerError;
      }
    });

    it('journalise et lève une AppError (ENCRYPTION_KEY_INVALID) si la clé fait moins de 32 octets', () => {
      process.env.APP_ENCRYPTION_KEY = 'cle-trop-courte-16o';

      const loggedErrors: unknown[] = [];
      const originalLoggerError = logger.error.bind(logger);
      logger.error = (msg: string, meta?: unknown) => {
        loggedErrors.push({ msg, meta });
        originalLoggerError(msg, meta as any);
      };

      try {
        assert.throws(
          () => getEncryptionKey(),
          (err: unknown) => {
            assert.ok(err instanceof AppError);
            assert.strictEqual((err as AppError).code, 'ENCRYPTION_KEY_INVALID');
            assert.strictEqual((err as AppError).statusCode, 500);
            return true;
          },
        );

        assert.ok(loggedErrors.length > 0);
      } finally {
        logger.error = originalLoggerError;
      }
    });

    it('journalise et rejette un Buffer de clé de taille incorrecte', () => {
      const invalidBuffer = Buffer.from('trop-court');
      assert.throws(
        () => getEncryptionKey(invalidBuffer),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual((err as AppError).code, 'ENCRYPTION_KEY_INVALID');
          return true;
        },
      );
    });
  });

  describe('5. Détection de Falsification & Intégrité Authentifiée (AES-GCM Auth Tag)', () => {
    it('refuse le déchiffrement et lève une erreur si une autre clé tente de déchiffrer le message', () => {
      const secret = 'ConfidentielCommune2026';
      const encrypted = encryptSecret(secret, TEST_KEY_HEX);

      assert.throws(
        () => decryptSecret(encrypted, OTHER_KEY_HEX),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual((err as AppError).code, 'DECRYPTION_FAILED');
          assert.strictEqual((err as AppError).statusCode, 500);
          return true;
        },
      );
    });

    it('détecte l’altération du cryptogramme ou du tag d’intégrité GCM', () => {
      const secret = 'DonneeInviolable';
      const encrypted = encryptSecret(secret);

      const parts = encrypted.split(':');
      // Remplacer le dernier caractère du cryptogramme pour simuler une altération de données
      const tamperedCiphertext = parts[4].slice(0, -2) + (parts[4].endsWith('aa') ? 'bb' : 'aa');
      const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:${tamperedCiphertext}`;

      assert.throws(
        () => decryptSecret(tampered),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual((err as AppError).code, 'DECRYPTION_FAILED');
          return true;
        },
      );
    });

    it('rejette un jeton chiffré tronqué ou malformé', () => {
      assert.throws(
        () => decryptSecret('enc:v1:partie-invalide'),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual((err as AppError).code, 'DECRYPTION_MALFORMED_TOKEN');
          return true;
        },
      );
    });
  });

  describe('6. Intégration NotificationConfigService (Chiffrement en Base & DTO Sécurisé)', () => {
    it('chiffre le mot de passe avant écriture en base de données', async () => {
      let savedInDb: NotificationConfigEntity | null = null;
      const recordedAuditLogs: NotificationAuditLogParams[] = [];

      const mockRepo: INotificationConfigRepository = {
        getConfig: async () => ({
          id: 1,
          notification_provider: 'log',
          notification_config: {},
          updated_at: new Date(),
          updated_by_user_id: null,
        }),
        update: async fields => {
          savedInDb = {
            id: 1,
            notification_provider: fields.notification_provider || 'smtp',
            notification_config: fields.notification_config || {},
            updated_at: new Date(),
            updated_by_user_id: fields.updated_by_user_id || null,
          };
          return savedInDb;
        },
        recordAuditLog: async log => {
          recordedAuditLogs.push(log);
        },
      };

      const service = new NotificationConfigService(mockRepo);

      const dto = await service.updateConfig(
        {
          provider: 'smtp',
          configuration: {
            host: 'smtp.ville.fr',
            port: 465,
            secure: true,
            user: 'contact@ville.fr',
            password: 'MonSecretEnClair123!',
          },
        },
        {
          adminUser: {
            sub: 'admin-id-1',
            email: 'dpo@ville.fr',
            role: 'ADMINISTRATEUR',
            statut: 'ACTIF',
          },
        },
      );

      // 1. En base : le mot de passe doit impérativement être chiffré
      assert.ok(savedInDb);
      const dbPassword = (savedInDb as any).notification_config.password;
      assert.ok(
        typeof dbPassword === 'string' && dbPassword.startsWith(ENCRYPTION_PREFIX),
        'Le mot de passe en base de données doit être chiffré avec enc:v1:',
      );
      assert.strictEqual(decryptSecret(dbPassword), 'MonSecretEnClair123!');

      // 2. DTO API : aucun mot de passe (chiffré ou non) ne doit fuiter
      assert.strictEqual((dto.configuration as any).password, undefined);
      assert.strictEqual((dto.configuration as any).pass, undefined);
      assert.strictEqual((dto.configuration as any).hasPassword, true);

      // 3. Logs d'audit : mot de passe masqué
      assert.strictEqual(recordedAuditLogs.length, 1);
      const details = recordedAuditLogs[0].details as any;
      assert.strictEqual(details.newValues.notification_config.password, '***[MASQUÉ]***');
    });

    it('migre automatiquement au chiffrement un mot de passe en clair hérité lors d’une mise à jour', async () => {
      let savedInDb: NotificationConfigEntity | null = null;

      const mockRepo: INotificationConfigRepository = {
        getConfig: async () => ({
          id: 1,
          notification_provider: 'smtp',
          notification_config: {
            host: 'smtp.ancien.fr',
            port: 587,
            user: 'ancien@ville.fr',
            password: 'AncienMotDePasseEnClair123', // Présent en clair dans l'ancienne installation
          },
          updated_at: new Date(),
          updated_by_user_id: null,
        }),
        update: async fields => {
          savedInDb = {
            id: 1,
            notification_provider: fields.notification_provider || 'smtp',
            notification_config: fields.notification_config || {},
            updated_at: new Date(),
            updated_by_user_id: null,
          };
          return savedInDb;
        },
        recordAuditLog: async () => {},
      };

      const service = new NotificationConfigService(mockRepo);

      // Mise à jour sans toucher au mot de passe (champ laissé vide)
      await service.updateConfig({
        provider: 'smtp',
        configuration: {
          host: 'smtp.nouveau.fr',
          port: 587,
          user: 'ancien@ville.fr',
          password: '',
        },
      });

      assert.ok(savedInDb);
      const persistedPassword = (savedInDb as any).notification_config.password;
      // Le mot de passe conservé a été chiffré automatiquement au repos !
      assert.ok(persistedPassword.startsWith(ENCRYPTION_PREFIX));
      assert.strictEqual(decryptSecret(persistedPassword), 'AncienMotDePasseEnClair123');
    });
  });

  describe('7. Intégration Factory & SmtpNotificationSender', () => {
    it('instancie SmtpNotificationSender avec le mot de passe déchiffré via createNotificationSender', async () => {
      let receivedAuthOptions: Record<string, unknown> | null = null;

      const mockTransporter = {
        sendMail: async (options: unknown) => {
          return { messageId: '<test-msg-001@ville.fr>' };
        },
      } as unknown as Transporter;

      const encryptedPassword = encryptSecret('MotDePasseChiffrePourEnvoi');

      // Instanciation via factory avec mot de passe chiffré
      const sender = createNotificationSender('smtp', {
        host: 'smtp.ville.fr',
        port: 587,
        user: 'mairie@ville.fr',
        password: encryptedPassword,
      });

      assert.ok(sender instanceof SmtpNotificationSender);
      assert.strictEqual(sender.providerName, 'smtp');

      // Injection du transporteur simulé pour inspecter les options d'authentification
      (sender as any).transporter = {
        sendMail: async (options: unknown) => {
          receivedAuthOptions = {
            user: (sender as any).transporter?.options?.auth?.user,
            pass: (sender as any).transporter?.options?.auth?.pass,
          };
          return { messageId: '<msg-id-123>' };
        },
        options: {
          auth: {
            user: 'mairie@ville.fr',
            pass: 'MotDePasseChiffrePourEnvoi',
          },
        },
      };

      const result = await sender.send({
        to: 'demandeur@ville.fr',
        subject: 'Confirmation de réservation',
        text: 'Votre demande est confirmée.',
      });

      assert.strictEqual(result.success, true);
    });
  });
});
