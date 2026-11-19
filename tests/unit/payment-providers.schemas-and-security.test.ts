/**
 * =============================================================================
 * Tests Unitaires : Validation Typée, Masquage et Protection des Secrets
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture exhaustive :
 * - Schémas dédiés pour PayPal, Stripe, Payplug, Adyen, Mollie, PayFiP, Virement manuel
 * - Rejet des configurations incomplètes ou invalides
 * - Acceptation des configurations conformes
 * - Masquage des secrets en lecture (GET / retour DTO)
 * - Préservation des secrets existants lors de la soumission de '••••••••'
 * - Non-régression sur PAYFIP et VIREMENT_MANUEL
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { decryptSecret, isEncrypted } from '../../src/backend/utils/encryption';
import { PaymentProvidersService } from '../../src/backend/modules/payment-providers/payment-providers.service';
import {
  IPaymentProvidersRepository,
  AuditLogParams,
} from '../../src/backend/modules/payment-providers/payment-providers.repository';
import {
  PaymentProviderEntity,
  SENSITIVE_MASK,
  maskSensitiveConfiguration,
  restoreSensitiveConfiguration,
} from '../../src/backend/modules/payment-providers/payment-providers.types';
import {
  validateProviderConfiguration,
  getProviderConfigSchema,
  paymentProviderConfigurationUnionSchema,
} from '../../src/backend/modules/payment-providers/payment-providers.validation';
import {
  BadRequestError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.finances@mairie-ida.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

function createMockProvider(
  code: string,
  libelle: string,
  actif = false,
  configuration: Record<string, unknown> = {}
): PaymentProviderEntity {
  return {
    id: '12345678-1234-4234-8234-123456789012',
    code,
    libelle,
    actif,
    configuration,
    created_at: new Date('2026-09-15T10:00:00.000Z'),
    updated_at: new Date('2026-09-15T10:00:00.000Z'),
  };
}

const TEST_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Validation typée par prestataire (Zod) & Masquage des Secrets', () => {
  const originalKey = process.env.APP_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.APP_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  });

  afterEach(() => {
    if (originalKey !== undefined) {
      process.env.APP_ENCRYPTION_KEY = originalKey;
    } else {
      delete process.env.APP_ENCRYPTION_KEY;
    }
  });
  // ---------------------------------------------------------------------------
  // 1. PAYPAL
  // ---------------------------------------------------------------------------
  describe('PAYPAL', () => {
    it('Rejet d’une configuration PayPal incomplète ou invalide', () => {
      // Manque clientSecret et webhookId
      const res1 = validateProviderConfiguration('PAYPAL', {
        mode: 'sandbox',
        clientId: 'client-123',
      });
      assert.strictEqual(res1.success, false);

      // Mode invalide
      const res2 = validateProviderConfiguration('PAYPAL', {
        mode: 'invalid_mode',
        clientId: 'client-123',
        clientSecret: 'secret-123',
        webhookId: 'wh-123',
      });
      assert.strictEqual(res2.success, false);

      // Champ non autorisé (stricte)
      const res3 = validateProviderConfiguration('PAYPAL', {
        mode: 'sandbox',
        clientId: 'client-123',
        clientSecret: 'secret-123',
        webhookId: 'wh-123',
        extraField: 'forbidden',
      });
      assert.strictEqual(res3.success, false);
    });

    it('Acceptation d’une configuration PayPal conforme et masquage du clientSecret', async () => {
      let savedConfig: Record<string, unknown> = {};
      const paypalEntity = createMockProvider('PAYPAL', 'PayPal');

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [paypalEntity],
        findById: async () => paypalEntity,
        findByCode: async () => paypalEntity,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...paypalEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      const validPayload = {
        mode: 'sandbox' as const,
        clientId: 'AQK_TEST_CLIENT_ID_123',
        clientSecret: 'SECRET_KEY_VERY_CONFIDENTIAL',
        webhookId: 'WH-9876543210',
      };

      const result = await service.updateProvider(
        paypalEntity.id,
        { actif: true, configuration: validPayload },
        { adminUser: mockAdminUser }
      );

      // En base de données, la clé est chiffrée AES-256-GCM (enc:v1:) et déchiffrable
      assert.ok(isEncrypted(savedConfig.clientSecret));
      assert.strictEqual(
        decryptSecret(savedConfig.clientSecret as string),
        'SECRET_KEY_VERY_CONFIDENTIAL'
      );
      // Mais dans le DTO renvoyé à l'API/IHM, elle est masquée
      assert.strictEqual(result.configuration.clientSecret, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.clientId, 'AQK_TEST_CLIENT_ID_123');
      assert.strictEqual(result.actif, true);
    });

    it('Préservation du clientSecret PayPal existant lors de la soumission du masque ••••••••', async () => {
      let savedConfig: Record<string, unknown> = {};
      const existingPaypal = createMockProvider('PAYPAL', 'PayPal', true, {
        mode: 'production',
        clientId: 'PROD_CLIENT_ID',
        clientSecret: 'EXISTING_REAL_PROD_SECRET',
        webhookId: 'WH-PROD',
      });

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [existingPaypal],
        findById: async () => existingPaypal,
        findByCode: async () => existingPaypal,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...existingPaypal, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      // L'administrateur met à jour le webhookId en laissant le secret masqué '••••••••'
      const updatePayload = {
        mode: 'production' as const,
        clientId: 'PROD_CLIENT_ID',
        clientSecret: SENSITIVE_MASK,
        webhookId: 'WH-NEW-WEBHOOK-ID',
      };

      const result = await service.updateProvider(
        existingPaypal.id,
        { configuration: updatePayload },
        { adminUser: mockAdminUser }
      );

      // La clé réelle existante a été restaurée, chiffrée et n'a pas été écrasée par des puces
      assert.ok(isEncrypted(savedConfig.clientSecret));
      assert.strictEqual(
        decryptSecret(savedConfig.clientSecret as string),
        'EXISTING_REAL_PROD_SECRET'
      );
      assert.strictEqual(savedConfig.webhookId, 'WH-NEW-WEBHOOK-ID');
      assert.strictEqual(result.configuration.clientSecret, SENSITIVE_MASK);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. STRIPE
  // ---------------------------------------------------------------------------
  describe('STRIPE', () => {
    it('Rejet d’une clé publique ou secrète Stripe non préfixée', () => {
      const res1 = validateProviderConfiguration('STRIPE', {
        mode: 'test',
        publishableKey: 'invalid_prefix_key',
        secretKey: 'sk_test_12345',
        webhookSecret: 'whsec_12345',
      });
      assert.strictEqual(res1.success, false);

      const res2 = validateProviderConfiguration('STRIPE', {
        mode: 'test',
        publishableKey: 'pk_test_12345',
        secretKey: 'invalid_secret_key',
        webhookSecret: 'whsec_12345',
      });
      assert.strictEqual(res2.success, false);

      const res3 = validateProviderConfiguration('STRIPE', {
        mode: 'test',
        publishableKey: 'pk_test_12345',
        secretKey: 'sk_test_12345',
        webhookSecret: 'invalid_webhook_secret',
      });
      assert.strictEqual(res3.success, false);
    });

    it('Acceptation d’une configuration Stripe conforme et double masquage (secretKey & webhookSecret)', async () => {
      let savedConfig: Record<string, unknown> = {};
      const stripeEntity = createMockProvider('STRIPE', 'Stripe');

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [stripeEntity],
        findById: async () => stripeEntity,
        findByCode: async () => stripeEntity,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...stripeEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      const validStripe = {
        mode: 'test' as const,
        publishableKey: 'pk_test_51MzAbcDefGhiJkl',
        secretKey: 'sk_test_51MzSecretKey123456789',
        webhookSecret: 'whsec_abcdef1234567890',
      };

      const result = await service.updateProvider(
        stripeEntity.id,
        { actif: true, configuration: validStripe },
        { adminUser: mockAdminUser }
      );

      // Clés persistées chiffrées en base
      assert.ok(isEncrypted(savedConfig.secretKey));
      assert.ok(isEncrypted(savedConfig.webhookSecret));
      assert.strictEqual(
        decryptSecret(savedConfig.secretKey as string),
        'sk_test_51MzSecretKey123456789'
      );
      assert.strictEqual(
        decryptSecret(savedConfig.webhookSecret as string),
        'whsec_abcdef1234567890'
      );
      // Clés masquées dans le DTO
      assert.strictEqual(result.configuration.secretKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.webhookSecret, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.publishableKey, 'pk_test_51MzAbcDefGhiJkl');
    });
  });

  // ---------------------------------------------------------------------------
  // 3. PAYPLUG
  // ---------------------------------------------------------------------------
  describe('PAYPLUG', () => {
    it('Rejet d’une URL de notification invalide ou d’une clé non préfixée', () => {
      const res1 = validateProviderConfiguration('PAYPLUG', {
        mode: 'test',
        secretKey: 'sk_test_payplug123',
        notificationUrl: 'not-a-valid-url',
      });
      assert.strictEqual(res1.success, false);

      const res2 = validateProviderConfiguration('PAYPLUG', {
        mode: 'test',
        secretKey: 'bad_key',
        notificationUrl: 'https://mairie-ida.fr/api/webhooks/payplug',
      });
      assert.strictEqual(res2.success, false);
    });

    it('Acceptation d’une configuration Payplug conforme et masquage de secretKey', async () => {
      let savedConfig: Record<string, unknown> = {};
      const payplugEntity = createMockProvider('PAYPLUG', 'Payplug');

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [payplugEntity],
        findById: async () => payplugEntity,
        findByCode: async () => payplugEntity,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...payplugEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      const validPayplug = {
        mode: 'live' as const,
        secretKey: 'sk_live_payplug_super_secret',
        notificationUrl: 'https://mairie-ida.fr/api/webhooks/payplug',
      };

      const result = await service.updateProvider(
        payplugEntity.id,
        { actif: true, configuration: validPayplug },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.secretKey));
      assert.strictEqual(
        decryptSecret(savedConfig.secretKey as string),
        'sk_live_payplug_super_secret'
      );
      assert.strictEqual(result.configuration.secretKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.mode, 'live');
    });
  });

  // ---------------------------------------------------------------------------
  // 4. ADYEN
  // ---------------------------------------------------------------------------
  describe('ADYEN', () => {
    it('Rejet si merchantAccount, apiKey ou hmacKey est manquant', () => {
      const res = validateProviderConfiguration('ADYEN', {
        mode: 'test',
        merchantAccount: 'CommuneIdaECOM',
        // apiKey et hmacKey manquants
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Adyen et masquage de apiKey et hmacKey', async () => {
      let savedConfig: Record<string, unknown> = {};
      const adyenEntity = createMockProvider('ADYEN', 'Adyen');

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [adyenEntity],
        findById: async () => adyenEntity,
        findByCode: async () => adyenEntity,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...adyenEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      const validAdyen = {
        mode: 'live' as const,
        merchantAccount: 'CommuneIdaECOM',
        apiKey: 'AQEyhmfxLI24pxh...SECRET_API_KEY',
        hmacKey: '4A3D2B1C0F...HMAC_SECRET',
        liveUrlPrefix: '1797a84acf318797-CommuneIda',
      };

      const result = await service.updateProvider(
        adyenEntity.id,
        { actif: true, configuration: validAdyen },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.apiKey));
      assert.ok(isEncrypted(savedConfig.hmacKey));
      assert.strictEqual(
        decryptSecret(savedConfig.apiKey as string),
        'AQEyhmfxLI24pxh...SECRET_API_KEY'
      );
      assert.strictEqual(
        decryptSecret(savedConfig.hmacKey as string),
        '4A3D2B1C0F...HMAC_SECRET'
      );
      assert.strictEqual(result.configuration.apiKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.hmacKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.merchantAccount, 'CommuneIdaECOM');
    });
  });

  // ---------------------------------------------------------------------------
  // 5. MOLLIE
  // ---------------------------------------------------------------------------
  describe('MOLLIE', () => {
    it('Rejet d’une clé Mollie non préfixée par test_ ou live_', () => {
      const res = validateProviderConfiguration('MOLLIE', {
        mode: 'test',
        apiKey: 'bad_prefix_123',
        webhookUrl: 'https://mairie-ida.fr/api/webhooks/mollie',
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Mollie et masquage de apiKey', async () => {
      let savedConfig: Record<string, unknown> = {};
      const mollieEntity = createMockProvider('MOLLIE', 'Mollie');

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [mollieEntity],
        findById: async () => mollieEntity,
        findByCode: async () => mollieEntity,
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...mollieEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      const validMollie = {
        mode: 'test' as const,
        apiKey: 'test_dHar4XY7LxsDOtmnkVtjNVWNbSlJw6',
        webhookUrl: 'https://mairie-ida.fr/api/webhooks/mollie',
        profileId: 'pfl_v9EkBNeg3e',
      };

      const result = await service.updateProvider(
        mollieEntity.id,
        { actif: true, configuration: validMollie },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.apiKey));
      assert.strictEqual(
        decryptSecret(savedConfig.apiKey as string),
        'test_dHar4XY7LxsDOtmnkVtjNVWNbSlJw6'
      );
      assert.strictEqual(result.configuration.apiKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.profileId, 'pfl_v9EkBNeg3e');
    });
  });

  // ---------------------------------------------------------------------------
  // 6. VIREMENT_MANUEL & PAYFIP (Non-régression)
  // ---------------------------------------------------------------------------
  describe('VIREMENT_MANUEL & PAYFIP (Non-régression)', () => {
    it('VIREMENT_MANUEL : Rejet si IBAN ou BIC manquant', () => {
      const res = validateProviderConfiguration('VIREMENT_MANUEL', {
        titulaire: 'Trésorerie municipale',
      });
      assert.strictEqual(res.success, false);
    });

    it('VIREMENT_MANUEL : Acceptation conforme', () => {
      const res = validateProviderConfiguration('VIREMENT_MANUEL', {
        titulaire: 'Régie des Salles — Trésorerie Principale',
        iban: 'FR7630006000011234567890189',
        bic: 'BDFEFRPPXXX',
        instructions: 'Indiquer impérativement la référence de facture.',
      });
      assert.strictEqual(res.success, true);
    });

    it('PAYFIP : Non-régression avec numcli + mode', () => {
      const res = validateProviderConfiguration('PAYFIP', {
        numcli: '000123',
        mode: 'PRODUCTION',
        saisie: 'T',
        url_retour: 'https://mairie-ida.fr/paiement/retour',
      });
      assert.strictEqual(res.success, true);
    });

    it('PAYFIP : Non-régression avec identifiantClient + modeTest', () => {
      const res = validateProviderConfiguration('PAYFIP', {
        identifiantClient: 'PAYFIP-IDA-38080',
        modeTest: true,
      });
      assert.strictEqual(res.success, true);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. UNION DISCRIMINÉE
  // ---------------------------------------------------------------------------
  describe('Union discriminée sur le code du prestataire', () => {
    it('Valide avec succès les objets discriminés selon leur code', () => {
      const parsedPaypal = paymentProviderConfigurationUnionSchema.safeParse({
        code: 'PAYPAL',
        configuration: {
          mode: 'sandbox',
          clientId: 'CID',
          clientSecret: 'CSECRET',
          webhookId: 'WHID',
        },
      });
      assert.strictEqual(parsedPaypal.success, true);

      const parsedStripe = paymentProviderConfigurationUnionSchema.safeParse({
        code: 'STRIPE',
        configuration: {
          mode: 'test',
          publishableKey: 'pk_test_123',
          secretKey: 'sk_test_123',
          webhookSecret: 'whsec_123',
        },
      });
      assert.strictEqual(parsedStripe.success, true);
    });

    it('Rejette un objet dont la configuration ne correspond pas au code fourni', () => {
      const parsedMismatched = paymentProviderConfigurationUnionSchema.safeParse({
        code: 'STRIPE',
        configuration: {
          // Mauvaise configuration (champs PayPal au lieu de Stripe)
          mode: 'sandbox',
          clientId: 'CID',
          clientSecret: 'CSECRET',
          webhookId: 'WHID',
        },
      });
      assert.strictEqual(parsedMismatched.success, false);
    });
  });
});
