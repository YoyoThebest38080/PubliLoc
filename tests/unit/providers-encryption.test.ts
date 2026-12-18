/**
 * =============================================================================
 * Tests Unitaires : Chiffrement au Repos des Prestataires de Paiement & PDP
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * 1. Aller-retour AES-256-GCM (enc:v1:) pour CHAQUE prestataire de payment-providers
 *    et CHAQUE plateforme de pdp-providers (champs non secrets préservés en clair)
 * 2. Point d'interception unique en écriture (PaymentProvidersService & PdpProvidersService) :
 *    - Chiffrement avant UPDATE, masquage DTO '••••••••' inchangé
 *    - Préservation du masque à la réémission (Stripe/Payplug/Mollie/Chorus Pro)
 *    - Rejet de soumission directe enc:v1: via API
 * 3. Point d'interception unique en lecture interne (ChorusProService & PayfipService) :
 *    - Déchiffrement transparent au moment d'utiliser le client technique
 *    - Lecture tolérante d'une valeur héritée encore en clair
 * 4. Échec explicite sans APP_ENCRYPTION_KEY ou avec clé invalide / erronée
 *    (jamais de stockage en clair silencieux)
 * 5. Script de migration idempotent (migrateProvidersEncryption) :
 *    - Chiffrement des valeurs en clair existantes, idempotence stricte à la 2e passe,
 *      audit masqué, et échec explicite sans clé
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { AppError } from '../../src/backend/errors/app-error';
import {
  ENCRYPTION_PREFIX,
  decryptSecret,
  encryptSecret,
  isEncrypted,
} from '../../src/backend/utils/encryption';
import {
  SENSITIVE_MASK as PAYMENT_MASK,
  PaymentProviderEntity,
  encryptSensitiveConfiguration as encryptPaymentConfig,
  decryptSensitiveConfiguration as decryptPaymentConfig,
  maskSensitiveConfiguration as maskPaymentConfig,
} from '../../src/backend/modules/payment-providers/payment-providers.types';
import { PaymentProvidersService } from '../../src/backend/modules/payment-providers/payment-providers.service';
import {
  IPaymentProvidersRepository,
  AuditLogParams as PaymentAuditLogParams,
} from '../../src/backend/modules/payment-providers/payment-providers.repository';
import {
  SENSITIVE_MASK as PDP_MASK,
  PdpProviderEntity,
  encryptSensitiveConfiguration as encryptPdpConfig,
  decryptSensitiveConfiguration as decryptPdpConfig,
  maskSensitiveConfiguration as maskPdpConfig,
} from '../../src/backend/modules/pdp-providers/pdp-providers.types';
import { PdpProvidersService } from '../../src/backend/modules/pdp-providers/pdp-providers.service';
import {
  IPdpProvidersRepository,
  AuditLogParams as PdpAuditLogParams,
} from '../../src/backend/modules/pdp-providers/pdp-providers.repository';
import { ChorusProService } from '../../src/backend/modules/chorus-pro/chorus-pro.service';
import {
  IChorusProRepository,
  ChorusProTransmissionEntity,
} from '../../src/backend/modules/chorus-pro/chorus-pro.repository';
import { IPisteChorusClient } from '../../src/backend/modules/chorus-pro/piste-client';
import {
  IInvoicesRepository,
  InvoiceWithDetails,
} from '../../src/backend/modules/invoices/invoices.types';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { ChorusProConfig } from '../../src/backend/modules/pdp-providers/pdp-providers.validation';
import { migrateProvidersEncryption } from '../../src/backend/database/scripts/migrate-providers-encryption';

const TEST_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const OTHER_KEY_HEX = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

const SAMPLE_UUID = '11111111-1111-4111-8111-111111111111';

describe('Chiffrement au repos des prestataires de paiement et facturation électronique', () => {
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

  describe('1. Aller-retour par prestataire (champs secrets uniquement, non secrets lisibles)', () => {
    const paymentSamples: Array<{
      code: string;
      config: Record<string, unknown>;
      sensitiveKeys: string[];
      publicKeys: string[];
    }> = [
      {
        code: 'PAYPAL',
        config: {
          mode: 'sandbox',
          clientId: 'paypal_client_pub_123',
          clientSecret: 'paypal_secret_xyz_999',
          webhookId: 'WH-PAYPAL-001',
        },
        sensitiveKeys: ['clientSecret'],
        publicKeys: ['mode', 'clientId', 'webhookId'],
      },
      {
        code: 'STRIPE',
        config: {
          mode: 'test',
          publishableKey: 'pk_test_51ABC',
          secretKey: 'sk_test_51SECRET',
          webhookSecret: 'whsec_test_webhook_secret',
        },
        sensitiveKeys: ['secretKey', 'webhookSecret'],
        publicKeys: ['mode', 'publishableKey'],
      },
      {
        code: 'PAYPLUG',
        config: {
          mode: 'test',
          secretKey: 'sk_test_payplug_secret',
          notificationUrl: 'https://mairie.fr/api/webhooks/payplug',
        },
        sensitiveKeys: ['secretKey'],
        publicKeys: ['mode', 'notificationUrl'],
      },
      {
        code: 'ADYEN',
        config: {
          mode: 'test',
          merchantAccount: 'MairieIDA_ECOM',
          apiKey: 'AQEyhmfx_adyen_api_key',
          hmacKey: '00112233445566778899AABBCCDDEEFF',
        },
        sensitiveKeys: ['apiKey', 'hmacKey'],
        publicKeys: ['mode', 'merchantAccount'],
      },
      {
        code: 'MOLLIE',
        config: {
          mode: 'test',
          apiKey: 'test_mollie_secret_key_32chars',
          webhookUrl: 'https://mairie.fr/api/webhooks/mollie',
        },
        sensitiveKeys: ['apiKey'],
        publicKeys: ['mode', 'webhookUrl'],
      },
      {
        code: 'PAYFIP',
        config: {
          mode: 'TEST',
          numcli: '123456',
          saisie: 'T',
          url_notification: 'https://mairie.fr/api/payments/payfip/notification',
          secret_token: 'payfip_secret_tok_abc',
          webhook_token: 'payfip_webhook_tok_def',
        },
        sensitiveKeys: ['secret_token', 'webhook_token'],
        publicKeys: ['mode', 'numcli', 'saisie', 'url_notification'],
      },
      {
        code: 'VIREMENT_MANUEL',
        config: {
          iban: 'FR7630001007941234567890185',
          bic: 'BDFEFRPPCCT',
          titulaire: 'Trésor Public Commune',
        },
        sensitiveKeys: [],
        publicKeys: ['iban', 'bic', 'titulaire'],
      },
    ];

    for (const sample of paymentSamples) {
      it(`payment-providers [${sample.code}] : aller-retour, préservation champs publics et masquage`, () => {
        const encrypted = encryptPaymentConfig(sample.code, sample.config);

        for (const pub of sample.publicKeys) {
          assert.strictEqual(encrypted[pub], sample.config[pub]);
          assert.ok(!isEncrypted(encrypted[pub]));
        }

        for (const sec of sample.sensitiveKeys) {
          const cipherVal = encrypted[sec] as string;
          assert.ok(
            isEncrypted(cipherVal),
            `${sample.code}.${sec} doit commencer par ${ENCRYPTION_PREFIX}`,
          );
          assert.notStrictEqual(cipherVal, sample.config[sec]);
        }

        const masked = maskPaymentConfig(sample.code, encrypted);
        for (const sec of sample.sensitiveKeys) {
          assert.strictEqual(masked[sec], PAYMENT_MASK);
        }

        const decrypted = decryptPaymentConfig(sample.code, encrypted);
        assert.deepStrictEqual(decrypted, sample.config);
      });
    }

    const pdpSamples: Array<{
      code: string;
      config: Record<string, unknown>;
      sensitiveKeys: string[];
      publicKeys: string[];
    }> = [
      {
        code: 'CHORUS_PRO',
        config: {
          environnement: 'sandbox',
          clientId: 'piste_client_id_01',
          clientSecret: 'piste_client_secret_xyz',
          identifiantTechnique: 'TECH_USER@cpro.gouv.fr',
          motDePasseTechnique: 'MotDePasseTechnique!2026',
          siret: '21380193400010',
        },
        sensitiveKeys: ['clientSecret', 'motDePasseTechnique'],
        publicKeys: ['environnement', 'clientId', 'identifiantTechnique', 'siret'],
      },
      {
        code: 'SERES',
        config: {
          environnement: 'recette',
          identifiantCompte: 'SERES-001',
          cleApi: 'seres_secret_api_key_987',
        },
        sensitiveKeys: ['cleApi'],
        publicKeys: ['environnement', 'identifiantCompte'],
      },
      {
        code: 'PENNYLANE',
        config: {
          apiKey: 'pennylane_company_token_abc',
        },
        sensitiveKeys: ['apiKey'],
        publicKeys: [],
      },
      {
        code: 'TIIME',
        config: {
          identifiantPartenaire: 'TIIME-PARTNER-12',
          jetonAcces: 'tiime_access_token_secret',
        },
        sensitiveKeys: ['jetonAcces'],
        publicKeys: ['identifiantPartenaire'],
      },
      {
        code: 'SELLSY',
        config: {
          clientId: 'sellsy_cid_123',
          clientSecret: 'sellsy_csecret_456',
          typeAcces: 'personnel',
        },
        sensitiveKeys: ['clientSecret'],
        publicKeys: ['clientId', 'typeAcces'],
      },
      {
        code: 'INDY',
        config: {
          jetonAcces: 'indy_access_token_xyz',
        },
        sensitiveKeys: ['jetonAcces'],
        publicKeys: [],
      },
      {
        code: 'ODOO',
        config: {
          urlInstance: 'https://commune.odoo.com',
          database: 'publiloc_db',
          login: 'facturation@commune.fr',
          apiKey: 'odoo_secret_key_2026',
        },
        sensitiveKeys: ['apiKey'],
        publicKeys: ['urlInstance', 'database', 'login'],
      },
    ];

    for (const sample of pdpSamples) {
      it(`pdp-providers [${sample.code}] : aller-retour, préservation champs publics et masquage`, () => {
        const encrypted = encryptPdpConfig(sample.code, sample.config);

        for (const pub of sample.publicKeys) {
          assert.strictEqual(encrypted[pub], sample.config[pub]);
          assert.ok(!isEncrypted(encrypted[pub]));
        }

        for (const sec of sample.sensitiveKeys) {
          const cipherVal = encrypted[sec] as string;
          assert.ok(
            isEncrypted(cipherVal),
            `${sample.code}.${sec} doit commencer par ${ENCRYPTION_PREFIX}`,
          );
          assert.notStrictEqual(cipherVal, sample.config[sec]);
        }

        const masked = maskPdpConfig(sample.code, encrypted);
        for (const sec of sample.sensitiveKeys) {
          assert.strictEqual(masked[sec], PDP_MASK);
        }

        const decrypted = decryptPdpConfig(sample.code, encrypted);
        assert.deepStrictEqual(decrypted, sample.config);
      });
    }
  });

  describe('2. Interception unique en écriture & préservation du masque (Services)', () => {
    it('PaymentProvidersService : chiffre Stripe avant UPDATE, renvoie ••••••••, et préserve le secret chiffré à la réémission', async () => {
      let dbRow: PaymentProviderEntity = {
        id: SAMPLE_UUID,
        code: 'STRIPE',
        libelle: 'Stripe',
        actif: false,
        configuration: {},
        created_at: new Date(),
        updated_at: new Date(),
      };
      const audits: PaymentAuditLogParams[] = [];

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [dbRow],
        findById: async id => (id === dbRow.id ? dbRow : null),
        findByCode: async code => (code === dbRow.code ? dbRow : null),
        update: async (_id, fields) => {
          dbRow = {
            ...dbRow,
            actif: fields.actif !== undefined ? fields.actif : dbRow.actif,
            configuration:
              fields.configuration !== undefined ? fields.configuration : dbRow.configuration,
            updated_at: new Date(),
          };
          return dbRow;
        },
        recordAuditLog: async log => {
          audits.push(log);
        },
      };

      const service = new PaymentProvidersService(mockRepo);

      // 1. Écriture initiale
      const dto1 = await service.updateProvider(SAMPLE_UUID, {
        actif: true,
        configuration: {
          mode: 'test',
          publishableKey: 'pk_test_pub_001',
          secretKey: 'sk_test_secret_001',
          webhookSecret: 'whsec_secret_001',
        },
      });

      assert.strictEqual(dto1.configuration.secretKey, PAYMENT_MASK);
      assert.strictEqual(dto1.configuration.webhookSecret, PAYMENT_MASK);
      assert.strictEqual(dto1.configuration.publishableKey, 'pk_test_pub_001');

      const storedCipherSecret = dbRow.configuration.secretKey as string;
      const storedCipherWebhook = dbRow.configuration.webhookSecret as string;
      assert.ok(isEncrypted(storedCipherSecret));
      assert.ok(isEncrypted(storedCipherWebhook));
      assert.strictEqual(decryptSecret(storedCipherSecret), 'sk_test_secret_001');
      assert.strictEqual(decryptSecret(storedCipherWebhook), 'whsec_secret_001');

      // 2. Lecture GET ne déchiffre pas et renvoie le masque
      delete process.env.APP_ENCRYPTION_KEY; // Prouve que GET ne touche même pas à la clé de chiffrement
      const listed = await service.getAllProviders();
      assert.strictEqual(listed[0].configuration.secretKey, PAYMENT_MASK);
      assert.strictEqual(listed[0].configuration.webhookSecret, PAYMENT_MASK);
      process.env.APP_ENCRYPTION_KEY = TEST_KEY_HEX;

      // 3. Réémission avec le masque •••••••• : préserve le secret chiffré exact sans erreur Zod de préfixe
      const dto2 = await service.updateProvider(SAMPLE_UUID, {
        configuration: {
          mode: 'test',
          publishableKey: 'pk_test_pub_002',
          secretKey: PAYMENT_MASK,
          webhookSecret: PAYMENT_MASK,
        },
      });

      assert.strictEqual(dto2.configuration.publishableKey, 'pk_test_pub_002');
      assert.strictEqual(dto2.configuration.secretKey, PAYMENT_MASK);
      assert.strictEqual(dbRow.configuration.secretKey, storedCipherSecret);
      assert.strictEqual(dbRow.configuration.webhookSecret, storedCipherWebhook);

      // 4. Activation seule ({ actif: true }) sur une config déjà chiffrée fonctionne
      await service.updateProvider(SAMPLE_UUID, { actif: false });
      const dto3 = await service.updateProvider(SAMPLE_UUID, { actif: true });
      assert.strictEqual(dto3.actif, true);

      // 5. Rejet si soumission directe d'une valeur enc:v1: via API
      await assert.rejects(
        () =>
          service.updateProvider(SAMPLE_UUID, {
            configuration: {
              mode: 'test',
              publishableKey: 'pk_test_pub_002',
              secretKey: storedCipherSecret,
              webhookSecret: PAYMENT_MASK,
            },
          }),
        (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
      );

      assert.ok(audits.length >= 3);
      assert.ok(!JSON.stringify(audits).includes('sk_test_secret_001'));
    });

    it('PdpProvidersService : chiffre Chorus Pro avant UPDATE, renvoie ••••••••, et préserve les secrets à la réémission', async () => {
      let dbRow: PdpProviderEntity = {
        id: SAMPLE_UUID,
        code: 'CHORUS_PRO',
        libelle: 'Chorus Pro',
        actif: false,
        configuration: {},
        created_at: new Date(),
        updated_at: new Date(),
      };
      const audits: PdpAuditLogParams[] = [];

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [dbRow],
        findById: async id => (id === dbRow.id ? dbRow : null),
        findByCode: async code => (code === dbRow.code ? dbRow : null),
        findActiveProviders: async () => (dbRow.actif ? [dbRow] : []),
        update: async (_id, fields) => {
          dbRow = {
            ...dbRow,
            actif: fields.actif !== undefined ? fields.actif : dbRow.actif,
            configuration:
              fields.configuration !== undefined ? fields.configuration : dbRow.configuration,
            updated_at: new Date(),
          };
          return dbRow;
        },
        recordAuditLog: async log => {
          audits.push(log);
        },
      };

      const service = new PdpProvidersService(mockRepo);

      const dto1 = await service.updateProvider(SAMPLE_UUID, {
        actif: true,
        configuration: {
          environnement: 'sandbox',
          clientId: 'piste_cid_01',
          clientSecret: 'piste_secret_01',
          identifiantTechnique: 'CPRO_TECH_01',
          motDePasseTechnique: 'CPRO_PASS_01',
          siret: '21380193400010',
        },
      });

      assert.strictEqual(dto1.configuration.clientSecret, PDP_MASK);
      assert.strictEqual(dto1.configuration.motDePasseTechnique, PDP_MASK);
      assert.strictEqual(dto1.configuration.clientId, 'piste_cid_01');

      const storedSecret = dbRow.configuration.clientSecret as string;
      const storedPass = dbRow.configuration.motDePasseTechnique as string;
      assert.ok(isEncrypted(storedSecret));
      assert.ok(isEncrypted(storedPass));
      assert.strictEqual(decryptSecret(storedSecret), 'piste_secret_01');
      assert.strictEqual(decryptSecret(storedPass), 'CPRO_PASS_01');

      // Réémission avec masque
      await service.updateProvider(SAMPLE_UUID, {
        configuration: {
          environnement: 'production',
          clientId: 'piste_cid_01',
          clientSecret: PDP_MASK,
          identifiantTechnique: 'CPRO_TECH_01',
          motDePasseTechnique: PDP_MASK,
          siret: '21380193400010',
        },
      });

      assert.strictEqual(dbRow.configuration.environnement, 'production');
      assert.strictEqual(dbRow.configuration.clientSecret, storedSecret);
      assert.strictEqual(dbRow.configuration.motDePasseTechnique, storedPass);

      // Lecture interne déchiffrée pour client technique
      const internal = await service.getInternalDecryptedConfig('CHORUS_PRO', {
        requireActive: true,
      });
      assert.ok(internal);
      assert.strictEqual(internal.configuration.clientSecret, 'piste_secret_01');
      assert.strictEqual(internal.configuration.motDePasseTechnique, 'CPRO_PASS_01');
    });
  });

  describe('3. Lecture tolérante héritée en clair & intégration ChorusProService', () => {
    it('déchiffre à la volée pour PisteChorusClient et tolère une configuration Chorus Pro héritée en clair', async () => {
      let capturedConfig: ChorusProConfig | null = null;
      let currentRow: PdpProviderEntity = {
        id: SAMPLE_UUID,
        code: 'CHORUS_PRO',
        libelle: 'Chorus Pro',
        actif: true,
        configuration: {
          environnement: 'sandbox',
          clientId: 'cid_enc',
          clientSecret: encryptSecret('secret_clair_chiffre'),
          identifiantTechnique: 'tech_user',
          motDePasseTechnique: encryptSecret('mdp_clair_chiffre'),
          siret: '21380193400010',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      const mockPdpRepo: IPdpProvidersRepository = {
        findAll: async () => [currentRow],
        findById: async () => currentRow,
        findByCode: async code => (code === 'CHORUS_PRO' ? currentRow : null),
        findActiveProviders: async () => [currentRow],
        update: async () => currentRow,
        recordAuditLog: async () => {},
      };
      const pdpService = new PdpProvidersService(mockPdpRepo);

      const fakeClient: IPisteChorusClient = {
        getOAuthToken: async () => 'tok',
        rechercherStructure: async () => ({
          codeRetour: 0,
          libelle: 'OK',
          listeStructures: [
            {
              idStructureCPP: 1,
              identifiantStructure: '21380193400010',
              denominationSociale: 'Mairie',
            },
          ],
        }),
        recupererRattachements: async () => ({
          codeRetour: 0,
          libelle: 'OK',
          idUtilisateurCourant: 2,
        }),
        recupererCoordonneesBancaires: async () => ({
          codeRetour: 0,
          libelle: 'OK',
          listeCoordonneesBancaires: [],
        }),
        soumettreFacture: async () => ({
          codeRetour: 0,
          libelle: 'OK',
          identifiantFactureCPP: 'CPP-1',
          numeroFacture: 'F1',
        }),
        consulterFacture: async (_id, cfg) => {
          capturedConfig = cfg;
          return {
            codeRetour: 0,
            libelle: 'OK',
            identifiantFactureCPP: 'CPP-1',
            statutFacture: 'DEPOSEE',
          };
        },
      };

      const mockChorusRepo: Partial<IChorusProRepository> = {
        getLatestTransmissionByInvoiceId: async () =>
          ({
            id: 'tx-1',
            invoice_id: 'inv-1',
            numero_facture: 'FAC-1',
            identifiant_facture_cpp: 'CPP-1',
            statut: 'DEPOSEE',
            motif_rejet: null,
            code_retour_chorus: '0',
            xml_facturx: null,
            date_depot: new Date(),
            created_at: new Date(),
            updated_at: new Date(),
          }) as ChorusProTransmissionEntity,
        updateTransmission: async (_id, data) =>
          ({
            id: 'tx-1',
            invoice_id: 'inv-1',
            numero_facture: 'FAC-1',
            identifiant_facture_cpp: 'CPP-1',
            statut: data.statut || 'DEPOSEE',
            motif_rejet: data.motifRejet || null,
            code_retour_chorus: data.codeRetourChorus || '0',
            xml_facturx: null,
            date_depot: new Date(),
            created_at: new Date(),
            updated_at: new Date(),
          }) as ChorusProTransmissionEntity,
        updateInvoiceChorusStatus: async () => {},
      };

      const chorusService = new ChorusProService(
        mockChorusRepo as IChorusProRepository,
        fakeClient,
        {} as IInvoicesRepository,
        pdpService,
      );

      // 3.1 Lecture depuis valeur chiffrée
      await chorusService.syncInvoiceStatus('inv-1', {
        sub: 'u1',
        email: 'gest@mairie.fr',
        role: USER_ROLES.GESTIONNAIRE,
        statut: 'ACTIF',
      });
      assert.ok(capturedConfig);
      assert.strictEqual((capturedConfig as ChorusProConfig).clientSecret, 'secret_clair_chiffre');
      assert.strictEqual(
        (capturedConfig as ChorusProConfig).motDePasseTechnique,
        'mdp_clair_chiffre',
      );

      // 3.2 Tolérance sur données héritées en clair (y compris en snake_case)
      delete process.env.APP_ENCRYPTION_KEY; // Doit continuer à lire les données héritées en clair sans planter
      capturedConfig = null;
      currentRow = {
        ...currentRow,
        configuration: {
          environnement: 'sandbox',
          client_id: 'cid_legacy',
          client_secret: 'legacy_plaintext_secret',
          identifiant_technique: 'legacy_tech',
          mot_de_passe_technique: 'legacy_plaintext_mdp',
          siret: '21380193400010',
        },
      };

      await chorusService.syncInvoiceStatus('inv-1', {
        sub: 'u1',
        email: 'gest@mairie.fr',
        role: USER_ROLES.GESTIONNAIRE,
        statut: 'ACTIF',
      });
      assert.ok(capturedConfig);
      assert.strictEqual(
        (capturedConfig as ChorusProConfig).clientSecret,
        'legacy_plaintext_secret',
      );
      assert.strictEqual(
        (capturedConfig as ChorusProConfig).motDePasseTechnique,
        'legacy_plaintext_mdp',
      );
    });
  });

  describe('4. Stratégie explicite sans APP_ENCRYPTION_KEY ou clé invalide', () => {
    it('échoue explicitement (ENCRYPTION_KEY_MISSING) si on tente d’enregistrer un secret sans clé (jamais de stockage en clair)', async () => {
      delete process.env.APP_ENCRYPTION_KEY;

      let updateCalled = false;
      const mockPaymentRepo: IPaymentProvidersRepository = {
        findAll: async () => [],
        findById: async () => ({
          id: SAMPLE_UUID,
          code: 'PAYPAL',
          libelle: 'PayPal',
          actif: false,
          configuration: {},
          created_at: new Date(),
          updated_at: new Date(),
        }),
        findByCode: async () => null,
        update: async () => {
          updateCalled = true;
          return null;
        },
        recordAuditLog: async () => {},
      };

      const paymentService = new PaymentProvidersService(mockPaymentRepo);

      await assert.rejects(
        () =>
          paymentService.updateProvider(SAMPLE_UUID, {
            actif: true,
            configuration: {
              mode: 'sandbox',
              clientId: 'cid',
              clientSecret: 'secret_ne_doit_pas_etre_enregistre_en_clair',
              webhookId: 'wh1',
            },
          }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.strictEqual(err.code, 'ENCRYPTION_KEY_MISSING');
          assert.strictEqual(err.statusCode, 500);
          return true;
        },
      );
      assert.strictEqual(updateCalled, false, 'Aucun UPDATE en base ne doit avoir lieu sans clé');

      const mockPdpRepo: IPdpProvidersRepository = {
        findAll: async () => [],
        findById: async () => ({
          id: SAMPLE_UUID,
          code: 'PENNYLANE',
          libelle: 'Pennylane',
          actif: false,
          configuration: {},
          created_at: new Date(),
          updated_at: new Date(),
        }),
        findByCode: async () => null,
        findActiveProviders: async () => [],
        update: async () => {
          updateCalled = true;
          return null;
        },
        recordAuditLog: async () => {},
      };

      const pdpService = new PdpProvidersService(mockPdpRepo);
      await assert.rejects(
        () =>
          pdpService.updateProvider(SAMPLE_UUID, {
            actif: true,
            configuration: { apiKey: 'penny_secret_123' },
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'ENCRYPTION_KEY_MISSING' &&
          err.statusCode === 500,
      );
      assert.strictEqual(updateCalled, false);
    });

    it('échoue explicitement (ENCRYPTION_KEY_MISSING / DECRYPTION_FAILED) au déchiffrement interne avec clé absente ou incorrecte', async () => {
      const encryptedConfig = encryptPaymentConfig('PAYFIP', {
        mode: 'TEST',
        numcli: '123456',
        secret_token: 'tok_payfip_secret',
      });

      const mockRepo: IPaymentProvidersRepository = {
        findAll: async () => [],
        findById: async () => null,
        findByCode: async () => ({
          id: SAMPLE_UUID,
          code: 'PAYFIP',
          libelle: 'PayFiP',
          actif: true,
          configuration: encryptedConfig,
          created_at: new Date(),
          updated_at: new Date(),
        }),
        update: async () => null,
        recordAuditLog: async () => {},
      };

      const service = new PaymentProvidersService(mockRepo);

      delete process.env.APP_ENCRYPTION_KEY;
      await assert.rejects(
        () => service.getInternalDecryptedConfig('PAYFIP'),
        (err: unknown) => err instanceof AppError && err.code === 'ENCRYPTION_KEY_MISSING',
      );

      process.env.APP_ENCRYPTION_KEY = OTHER_KEY_HEX;
      await assert.rejects(
        () => service.getInternalDecryptedConfig('PAYFIP'),
        (err: unknown) => err instanceof AppError && err.code === 'DECRYPTION_FAILED',
      );
    });
  });

  describe('5. Script de migration idempotent (migrateProvidersEncryption)', () => {
    it('échoue explicitement si APP_ENCRYPTION_KEY est absente ou mal formée', async () => {
      delete process.env.APP_ENCRYPTION_KEY;
      await assert.rejects(
        () =>
          migrateProvidersEncryption({
            queryFn: async () => ({ rows: [] }),
          }),
        (err: unknown) => err instanceof AppError && err.code === 'ENCRYPTION_KEY_MISSING',
      );

      process.env.APP_ENCRYPTION_KEY = 'cle-invalide';
      await assert.rejects(
        () =>
          migrateProvidersEncryption({
            queryFn: async () => ({ rows: [] }),
          }),
        (err: unknown) => err instanceof AppError && err.code === 'ENCRYPTION_KEY_INVALID',
      );
    });

    it('chiffre uniquement les secrets en clair (y compris snake_case), écrit audit masqué, et est strictement idempotent au 2e passage', async () => {
      const paymentRows = [
        {
          id: 'p-stripe',
          code: 'STRIPE',
          libelle: 'Stripe',
          configuration: {
            mode: 'test',
            publishableKey: 'pk_test_1',
            secretKey: 'sk_test_legacy_plain',
            webhookSecret: 'whsec_legacy_plain',
          } as Record<string, unknown>,
        },
        {
          id: 'p-virement',
          code: 'VIREMENT_MANUEL',
          libelle: 'Virement',
          configuration: { iban: 'FR76...', bic: 'BIC', titulaire: 'Commune' } as Record<
            string,
            unknown
          >,
        },
      ];

      const pdpRows = [
        {
          id: 'd-chorus',
          code: 'CHORUS_PRO',
          libelle: 'Chorus Pro',
          configuration: {
            environnement: 'sandbox',
            clientId: 'cid_plain',
            client_secret: 'cpro_secret_legacy',
            identifiant_technique: 'tech',
            mot_de_passe_technique: 'cpro_mdp_legacy',
            siret: '21380193400010',
          } as Record<string, unknown>,
        },
        {
          id: 'd-odoo',
          code: 'ODOO',
          libelle: 'Odoo',
          configuration: {} as Record<string, unknown>,
        },
      ];

      let updateCount = 0;
      const auditInserts: string[] = [];

      const mockQuery = async <T = Record<string, unknown>>(
        sql: string,
        params?: unknown[],
      ): Promise<{ rows: T[] }> => {
        if (sql.includes('FROM payment_providers')) {
          return { rows: paymentRows as unknown as T[] };
        }
        if (sql.includes('FROM pdp_providers')) {
          return { rows: pdpRows as unknown as T[] };
        }
        if (sql.startsWith('UPDATE payment_providers')) {
          updateCount++;
          const [cfgJson, id] = params as [string, string];
          const row = paymentRows.find(r => r.id === id);
          if (row) row.configuration = JSON.parse(cfgJson);
          return { rows: [] };
        }
        if (sql.startsWith('UPDATE pdp_providers')) {
          updateCount++;
          const [cfgJson, id] = params as [string, string];
          const row = pdpRows.find(r => r.id === id);
          if (row) row.configuration = JSON.parse(cfgJson);
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO audit_logs')) {
          auditInserts.push(String(params?.[4] || ''));
          return { rows: [] };
        }
        return { rows: [] };
      };

      // Passe 1 : migre STRIPE + CHORUS_PRO
      const res1 = await migrateProvidersEncryption({ queryFn: mockQuery });
      assert.strictEqual(res1.paymentProvidersScanned, 2);
      assert.strictEqual(res1.paymentProvidersMigrated, 1);
      assert.strictEqual(res1.pdpProvidersScanned, 2);
      assert.strictEqual(res1.pdpProvidersMigrated, 1);
      assert.strictEqual(updateCount, 2);

      // Vérifie le chiffrement effectif et les champs publics intacts
      assert.ok(isEncrypted(paymentRows[0].configuration.secretKey));
      assert.ok(isEncrypted(paymentRows[0].configuration.webhookSecret));
      assert.strictEqual(paymentRows[0].configuration.publishableKey, 'pk_test_1');
      assert.strictEqual(
        decryptSecret(paymentRows[0].configuration.secretKey as string),
        'sk_test_legacy_plain',
      );

      assert.ok(isEncrypted(pdpRows[0].configuration.client_secret));
      assert.ok(isEncrypted(pdpRows[0].configuration.mot_de_passe_technique));
      assert.strictEqual(pdpRows[0].configuration.siret, '21380193400010');
      assert.strictEqual(
        decryptSecret(pdpRows[0].configuration.client_secret as string),
        'cpro_secret_legacy',
      );

      // Vérifie qu'aucun secret en clair ou chiffré n'apparaît dans l'audit log
      assert.strictEqual(auditInserts.length, 2);
      assert.ok(auditInserts[0].includes('***[MASQUÉ]***'));
      assert.ok(!auditInserts[0].includes('sk_test_legacy_plain'));
      assert.ok(!auditInserts[1].includes('cpro_secret_legacy'));

      // Passe 2 : idempotence stricte -> 0 UPDATE
      const res2 = await migrateProvidersEncryption({ queryFn: mockQuery });
      assert.strictEqual(res2.paymentProvidersMigrated, 0);
      assert.strictEqual(res2.pdpProvidersMigrated, 0);
      assert.strictEqual(res2.alreadyEncryptedCount, 2);
      assert.strictEqual(res2.emptyOrNoSecretsCount, 2);
      assert.strictEqual(
        updateCount,
        2,
        'Aucune requête UPDATE ne doit être exécutée lors de la 2e passe',
      );
    });
  });
});
