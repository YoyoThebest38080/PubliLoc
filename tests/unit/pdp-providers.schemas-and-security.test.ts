/**
 * =============================================================================
 * Tests Unitaires : Plateformes PDP (Validation Typée, Masquage & Sécurité)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture exhaustive :
 * - Schémas Zod dédiés pour les 7 plateformes cibles :
 *   1. Chorus Pro (PPF / PISTE)
 *   2. Seres (Docaposte — DGFiP n°0020)
 *   3. Pennylane
 *   4. Tiime
 *   5. Sellsy
 *   6. Indy
 *   7. Odoo
 * - Rejet des configurations incomplètes ou invalides
 * - Acceptation des configurations conformes
 * - Masquage des secrets en lecture (GET / retour DTO)
 * - Préservation des secrets existants lors de la soumission de '••••••••'
 * - Union discriminée sur le code de plateforme
 * - Support de la normalisation snake_case vers camelCase
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { decryptSecret, isEncrypted } from '../../src/backend/utils/encryption';
import { PdpProvidersService } from '../../src/backend/modules/pdp-providers/pdp-providers.service';
import {
  IPdpProvidersRepository,
  AuditLogParams,
} from '../../src/backend/modules/pdp-providers/pdp-providers.repository';
import {
  PdpProviderEntity,
  SENSITIVE_MASK,
  maskSensitiveConfiguration,
  restoreSensitiveConfiguration,
} from '../../src/backend/modules/pdp-providers/pdp-providers.types';
import {
  validatePdpConfiguration,
  getPdpProviderConfigSchema,
  pdpProviderConfigurationUnionSchema,
} from '../../src/backend/modules/pdp-providers/pdp-providers.validation';
import {
  BadRequestError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.facturation@mairie-ida.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

function createMockPdpProvider(
  code: string,
  libelle: string,
  actif = false,
  configuration: Record<string, unknown> = {}
): PdpProviderEntity {
  return {
    id: '87654321-4321-4234-8234-987654321098',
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

describe('Validation typée par plateforme PDP (Zod) & Masquage des Secrets', () => {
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
  // 1. CHORUS PRO (PPF / PISTE)
  // ---------------------------------------------------------------------------
  describe('CHORUS_PRO', () => {
    it('Rejet d’une configuration Chorus Pro incomplète (manque PISTE secret, mot de passe ou siret invalide)', () => {
      // Manque motDePasseTechnique et clientSecret
      const res1 = validatePdpConfiguration('CHORUS_PRO', {
        environnement: 'sandbox',
        clientId: 'piste-client-id-123',
        identifiantTechnique: 'TECH_01',
        siret: '21380193400010',
      });
      assert.strictEqual(res1.success, false);

      // SIRET non conforme (12 chiffres au lieu de 14)
      const res2 = validatePdpConfiguration('CHORUS_PRO', {
        environnement: 'sandbox',
        clientId: 'piste-client-id-123',
        clientSecret: 'secret-piste-123',
        identifiantTechnique: 'TECH_01',
        motDePasseTechnique: 'mdp-tech-123',
        siret: '123456789012',
      });
      assert.strictEqual(res2.success, false);

      // Environnement invalide
      const res3 = validatePdpConfiguration('CHORUS_PRO', {
        environnement: 'staging',
        clientId: 'piste-client-id-123',
        clientSecret: 'secret-piste-123',
        identifiantTechnique: 'TECH_01',
        motDePasseTechnique: 'mdp-tech-123',
        siret: '21380193400010',
      });
      assert.strictEqual(res3.success, false);
    });

    it('Acceptation d’une configuration Chorus Pro conforme et double masquage (clientSecret & motDePasseTechnique)', async () => {
      let savedConfig: Record<string, unknown> = {};
      const chorusEntity = createMockPdpProvider(
        'CHORUS_PRO',
        'Chorus Pro (Portail Public de Facturation / PPF)'
      );

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [chorusEntity],
        findById: async () => chorusEntity,
        findByCode: async () => chorusEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...chorusEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const validChorusPayload = {
        environnement: 'production' as const,
        clientId: 'PISTE_OAUTH_CLIENT_ID_99',
        clientSecret: 'PISTE_OAUTH_SUPER_SECRET_KEY',
        identifiantTechnique: 'TECH_MAIRIE_IDA_01',
        motDePasseTechnique: 'MDP_CPRO_ACCOUNT_BASE64_SOURCE',
        siret: '21380193400010',
      };

      const result = await service.updateProvider(
        chorusEntity.id,
        { actif: true, configuration: validChorusPayload },
        { adminUser: mockAdminUser }
      );

      // Clés persistées chiffrées en base (AES-256-GCM)
      assert.ok(isEncrypted(savedConfig.clientSecret));
      assert.ok(isEncrypted(savedConfig.motDePasseTechnique));
      assert.strictEqual(
        decryptSecret(savedConfig.clientSecret as string),
        'PISTE_OAUTH_SUPER_SECRET_KEY'
      );
      assert.strictEqual(
        decryptSecret(savedConfig.motDePasseTechnique as string),
        'MDP_CPRO_ACCOUNT_BASE64_SOURCE'
      );
      // Secrets masqués dans le DTO renvoyé
      assert.strictEqual(result.configuration.clientSecret, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.motDePasseTechnique, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.clientId, 'PISTE_OAUTH_CLIENT_ID_99');
      assert.strictEqual(result.configuration.siret, '21380193400010');
      assert.strictEqual(result.actif, true);
    });

    it('Préservation des secrets Chorus Pro existants lors de la soumission de ••••••••', async () => {
      let savedConfig: Record<string, unknown> = {};
      const existingChorus = createMockPdpProvider(
        'CHORUS_PRO',
        'Chorus Pro (Portail Public de Facturation / PPF)',
        true,
        {
          environnement: 'production',
          clientId: 'EXISTING_CLIENT_ID',
          clientSecret: 'EXISTING_REAL_PISTE_SECRET',
          identifiantTechnique: 'EXISTING_TECH_USER',
          motDePasseTechnique: 'EXISTING_REAL_CPRO_PASSWORD',
          siret: '21380193400010',
        }
      );

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [existingChorus],
        findById: async () => existingChorus,
        findByCode: async () => existingChorus,
        findActiveProviders: async () => [existingChorus],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...existingChorus, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      // L'administrateur met à jour l'identifiant technique en laissant les secrets masqués
      const updatePayload = {
        environnement: 'production' as const,
        clientId: 'EXISTING_CLIENT_ID',
        clientSecret: SENSITIVE_MASK,
        identifiantTechnique: 'NEW_TECH_USER_99',
        motDePasseTechnique: SENSITIVE_MASK,
        siret: '21380193400010',
      };

      const result = await service.updateProvider(
        existingChorus.id,
        { configuration: updatePayload },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.clientSecret));
      assert.ok(isEncrypted(savedConfig.motDePasseTechnique));
      assert.strictEqual(
        decryptSecret(savedConfig.clientSecret as string),
        'EXISTING_REAL_PISTE_SECRET'
      );
      assert.strictEqual(
        decryptSecret(savedConfig.motDePasseTechnique as string),
        'EXISTING_REAL_CPRO_PASSWORD'
      );
      assert.strictEqual(savedConfig.identifiantTechnique, 'NEW_TECH_USER_99');
      assert.strictEqual(result.configuration.clientSecret, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.motDePasseTechnique, SENSITIVE_MASK);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. SERES (Docaposte)
  // ---------------------------------------------------------------------------
  describe('SERES (Docaposte — DGFiP n°0020)', () => {
    it('Rejet d’une configuration Seres sans identifiantCompte ou cleApi', () => {
      const res = validatePdpConfiguration('SERES', {
        environnement: 'recette',
        identifiantCompte: 'SERES-001',
        // cleApi manquante
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Seres conforme et masquage de cleApi', async () => {
      let savedConfig: Record<string, unknown> = {};
      const seresEntity = createMockPdpProvider('SERES', 'Seres (Docaposte - PDP n°0020)');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [seresEntity],
        findById: async () => seresEntity,
        findByCode: async () => seresEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...seresEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const validSeres = {
        environnement: 'production' as const,
        identifiantCompte: 'DOCAPOSTE-CONTRAT-38080',
        cleApi: 'SERES_API_TOKEN_CONFIDENTIAL_123',
        urlAcces: 'https://gateway.seres.fr/api/v1',
      };

      const result = await service.updateProvider(
        seresEntity.id,
        { actif: false, configuration: validSeres },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.cleApi));
      assert.strictEqual(
        decryptSecret(savedConfig.cleApi as string),
        'SERES_API_TOKEN_CONFIDENTIAL_123'
      );
      assert.strictEqual(result.configuration.cleApi, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.identifiantCompte, 'DOCAPOSTE-CONTRAT-38080');

      // Tentative d'activation : refusée car non raccordable
      await assert.rejects(
        async () =>
          service.updateProvider(
            seresEntity.id,
            { actif: true },
            { adminUser: mockAdminUser }
          ),
        /L'activation de la plateforme \[Seres .*\] est impossible : cette intégration n'est pas disponible pour le moment/
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 3. PENNYLANE
  // ---------------------------------------------------------------------------
  describe('PENNYLANE', () => {
    it('Rejet si apiKey est vide ou manquant', () => {
      const res = validatePdpConfiguration('PENNYLANE', {});
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Pennylane et masquage de apiKey', async () => {
      let savedConfig: Record<string, unknown> = {};
      const pennylaneEntity = createMockPdpProvider('PENNYLANE', 'Pennylane');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [pennylaneEntity],
        findById: async () => pennylaneEntity,
        findByCode: async () => pennylaneEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...pennylaneEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const result = await service.updateProvider(
        pennylaneEntity.id,
        { actif: true, configuration: { apiKey: 'penny_company_key_abcdef123456' } },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.apiKey));
      assert.strictEqual(
        decryptSecret(savedConfig.apiKey as string),
        'penny_company_key_abcdef123456'
      );
      assert.strictEqual(result.configuration.apiKey, SENSITIVE_MASK);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. TIIME
  // ---------------------------------------------------------------------------
  describe('TIIME', () => {
    it('Rejet si identifiantPartenaire ou jetonAcces est manquant', () => {
      const res = validatePdpConfiguration('TIIME', {
        identifiantPartenaire: 'PARTNER_01',
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Tiime conforme et masquage de jetonAcces', async () => {
      let savedConfig: Record<string, unknown> = {};
      const tiimeEntity = createMockPdpProvider('TIIME', 'Tiime');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [tiimeEntity],
        findById: async () => tiimeEntity,
        findByCode: async () => tiimeEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...tiimeEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const result = await service.updateProvider(
        tiimeEntity.id,
        {
          actif: false,
          configuration: {
            identifiantPartenaire: 'TIIME-INTEGRATOR-PARTNER',
            jetonAcces: 'TIIME_OAUTH_ACCESS_TOKEN_SECRET',
          },
        },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.jetonAcces));
      assert.strictEqual(
        decryptSecret(savedConfig.jetonAcces as string),
        'TIIME_OAUTH_ACCESS_TOKEN_SECRET'
      );
      assert.strictEqual(result.configuration.jetonAcces, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.identifiantPartenaire, 'TIIME-INTEGRATOR-PARTNER');

      // Tentative d'activation : refusée car non raccordable
      await assert.rejects(
        async () =>
          service.updateProvider(
            tiimeEntity.id,
            { actif: true },
            { adminUser: mockAdminUser }
          ),
        /L'activation de la plateforme \[Tiime\] est impossible : cette intégration n'est pas disponible pour le moment/
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 5. SELLSY
  // ---------------------------------------------------------------------------
  describe('SELLSY', () => {
    it('Rejet si typeAcces est prive et que urlRedirection est omise', () => {
      const res = validatePdpConfiguration('SELLSY', {
        clientId: 'sellsy_client_id_123',
        clientSecret: 'sellsy_secret_456',
        typeAcces: 'prive',
        // urlRedirection manquante
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Sellsy et masquage de clientSecret', async () => {
      let savedConfig: Record<string, unknown> = {};
      const sellsyEntity = createMockPdpProvider('SELLSY', 'Sellsy');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [sellsyEntity],
        findById: async () => sellsyEntity,
        findByCode: async () => sellsyEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...sellsyEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const validSellsy = {
        clientId: 'sellsy_client_id_123',
        clientSecret: 'sellsy_secret_456',
        typeAcces: 'prive' as const,
        urlRedirection: 'https://mairie-ida.fr/api/pdp/sellsy/callback',
      };

      const result = await service.updateProvider(
        sellsyEntity.id,
        { actif: true, configuration: validSellsy },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.clientSecret));
      assert.strictEqual(
        decryptSecret(savedConfig.clientSecret as string),
        'sellsy_secret_456'
      );
      assert.strictEqual(result.configuration.clientSecret, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.clientId, 'sellsy_client_id_123');
    });
  });

  // ---------------------------------------------------------------------------
  // 6. INDY
  // ---------------------------------------------------------------------------
  describe('INDY', () => {
    it('Rejet si jetonAcces est absent', () => {
      const res = validatePdpConfiguration('INDY', {});
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Indy et masquage de jetonAcces', async () => {
      let savedConfig: Record<string, unknown> = {};
      const indyEntity = createMockPdpProvider('INDY', 'Indy');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [indyEntity],
        findById: async () => indyEntity,
        findByCode: async () => indyEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...indyEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const result = await service.updateProvider(
        indyEntity.id,
        { actif: false, configuration: { jetonAcces: 'INDY_TOKEN_SECRET_99' } },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.jetonAcces));
      assert.strictEqual(
        decryptSecret(savedConfig.jetonAcces as string),
        'INDY_TOKEN_SECRET_99'
      );
      assert.strictEqual(result.configuration.jetonAcces, SENSITIVE_MASK);

      // Tentative d'activation : refusée car non raccordable
      await assert.rejects(
        async () =>
          service.updateProvider(
            indyEntity.id,
            { actif: true },
            { adminUser: mockAdminUser }
          ),
        /L'activation de la plateforme \[Indy\] est impossible : cette intégration n'est pas disponible pour le moment/
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 7. ODOO
  // ---------------------------------------------------------------------------
  describe('ODOO', () => {
    it('Rejet d’une URL d’instance invalide ou de paramètres manquants', () => {
      const res = validatePdpConfiguration('ODOO', {
        urlInstance: 'not-an-url',
        database: 'commune_db',
        login: 'admin@mairie.fr',
        apiKey: 'odoo_api_key_123',
      });
      assert.strictEqual(res.success, false);
    });

    it('Acceptation d’une configuration Odoo conforme et masquage de apiKey', async () => {
      let savedConfig: Record<string, unknown> = {};
      const odooEntity = createMockPdpProvider('ODOO', 'Odoo');

      const mockRepo: IPdpProvidersRepository = {
        findAll: async () => [odooEntity],
        findById: async () => odooEntity,
        findByCode: async () => odooEntity,
        findActiveProviders: async () => [],
        update: async (_id, fields) => {
          savedConfig = fields.configuration || {};
          return { ...odooEntity, ...fields, configuration: savedConfig };
        },
        recordAuditLog: async () => {},
      };

      const service = new PdpProvidersService(mockRepo);

      const validOdoo = {
        urlInstance: 'https://mairie-ida.odoo.com',
        database: 'ida_commune_prod',
        login: 'facturation-service@mairie-ida.fr',
        apiKey: 'ODOO_SUPER_SECRET_USER_API_KEY',
      };

      const result = await service.updateProvider(
        odooEntity.id,
        { actif: true, configuration: validOdoo },
        { adminUser: mockAdminUser }
      );

      assert.ok(isEncrypted(savedConfig.apiKey));
      assert.strictEqual(
        decryptSecret(savedConfig.apiKey as string),
        'ODOO_SUPER_SECRET_USER_API_KEY'
      );
      assert.strictEqual(result.configuration.apiKey, SENSITIVE_MASK);
      assert.strictEqual(result.configuration.login, 'facturation-service@mairie-ida.fr');
    });
  });

  // ---------------------------------------------------------------------------
  // 8. UNION DISCRIMINÉE & NORMALISATION DES CLÉS
  // ---------------------------------------------------------------------------
  describe('Union discriminée & Normalisation', () => {
    it('Valide avec succès les objets discriminés selon leur code', () => {
      const parsedChorus = pdpProviderConfigurationUnionSchema.safeParse({
        code: 'CHORUS_PRO',
        configuration: {
          environnement: 'sandbox',
          clientId: 'CID',
          clientSecret: 'CSECRET',
          identifiantTechnique: 'TECH',
          motDePasseTechnique: 'MDP',
          siret: '21380193400010',
        },
      });
      assert.strictEqual(parsedChorus.success, true);

      const parsedPenny = pdpProviderConfigurationUnionSchema.safeParse({
        code: 'PENNYLANE',
        configuration: {
          apiKey: 'KEY-123',
        },
      });
      assert.strictEqual(parsedPenny.success, true);
    });

    it('Rejette un objet dont la configuration ne correspond pas au code fourni', () => {
      const parsedMismatched = pdpProviderConfigurationUnionSchema.safeParse({
        code: 'PENNYLANE',
        configuration: {
          // Mauvaise configuration : champs Odoo au lieu de Pennylane
          urlInstance: 'https://odoo.com',
          database: 'db',
          login: 'user',
          apiKey: 'key',
        },
      });
      assert.strictEqual(parsedMismatched.success, false);
    });

    it('Prend en charge la normalisation des clés snake_case (client_id, api_key, etc.)', () => {
      const res = validatePdpConfiguration('CHORUS_PRO', {
        environnement: 'sandbox',
        client_id: 'PISTE_CID',
        client_secret: 'PISTE_SEC',
        identifiant_technique: 'TECH_01',
        mot_de_passe_technique: 'TECH_MDP',
        siret: '21380193400010',
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.data.clientId, 'PISTE_CID');
      assert.strictEqual(res.data.clientSecret, 'PISTE_SEC');
    });
  });
});
