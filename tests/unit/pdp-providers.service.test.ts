/**
 * =============================================================================
 * Tests Unitaires : Module Plateformes PDP (PdpProvidersService)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Règles d'activation technique & Traçabilité audit_logs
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
import { PdpProviderEntity } from '../../src/backend/modules/pdp-providers/pdp-providers.types';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockProviderChorus: PdpProviderEntity = {
  id: '01010101-0101-4101-a101-010101010101',
  code: 'CHORUS_PRO',
  libelle: 'Chorus Pro (Portail Public de Facturation / PPF)',
  actif: false,
  configuration: {},
  created_at: new Date('2026-09-14T08:00:00.000Z'),
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
};

const mockProviderPennylane: PdpProviderEntity = {
  id: '02020202-0202-4202-a202-020202020202',
  code: 'PENNYLANE',
  libelle: 'Pennylane',
  actif: false,
  configuration: {},
  created_at: new Date('2026-09-14T08:00:00.000Z'),
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
};

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.facturation@mairie-ida.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

const TEST_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('PdpProvidersService — Tests Unitaires', () => {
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
  it('Liste complète : retourne toutes les plateformes sous forme de DTOs camelCase avec secrets masqués', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [mockProviderChorus, mockProviderPennylane],
      findById: async () => null,
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);
    const result = await service.getAllProviders('cid-pdp-123');

    assert.strictEqual(result.length, 2);
    assert.strictEqual(result[0].code, 'CHORUS_PRO');
    assert.strictEqual(result[0].actif, false);
    assert.deepStrictEqual(result[0].configuration, {});
    assert.strictEqual(result[1].code, 'PENNYLANE');
  });

  it('Lecture par ID : retourne le DTO si la plateforme existe', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => (id === mockProviderChorus.id ? mockProviderChorus : null),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);
    const result = await service.getProviderById(mockProviderChorus.id);

    assert.strictEqual(result.id, mockProviderChorus.id);
    assert.strictEqual(result.code, 'CHORUS_PRO');
    assert.strictEqual(result.libelle, 'Chorus Pro (Portail Public de Facturation / PPF)');
  });

  it('Lecture par ID : lève NotFoundError si l’identifiant n’existe pas', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);
    const nonExistentUuid = '99999999-9999-4999-a999-999999999999';

    await assert.rejects(
      async () => service.getProviderById(nonExistentUuid),
      (err: unknown) => {
        assert(err instanceof NotFoundError);
        assert.match((err as NotFoundError).message, /Plateforme PDP introuvable/);
        return true;
      }
    );
  });

  it('Lecture par ID : lève ValidationError si le format UUID est invalide', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    await assert.rejects(
      async () => service.getProviderById('invalid-uuid-format'),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('Activation refusée si la configuration est vide ({}) : lève BadRequestError', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderChorus, configuration: {} }),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    // Tentative d'activer avec actif = true sans fournir de configuration
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderChorus.id,
          { actif: true },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /L'activation de la plateforme de facturation .* est impossible avec une configuration vide/
        );
        return true;
      }
    );

    // Tentative d'activer avec actif = true et configuration explicitement vide
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderChorus.id,
          { actif: true, configuration: {} },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /Veuillez renseigner les paramètres requis avant activation/
        );
        return true;
      }
    );
  });

  it('Activation réussie avec configuration technique renseignée et traçabilité audit_logs', async () => {
    let capturedFields: Record<string, unknown> = {};
    let recordedAudit: AuditLogParams | null = null;

    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderPennylane }),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async (_id, fields) => {
        capturedFields = fields;
        return {
          ...mockProviderPennylane,
          actif: fields.actif ?? false,
          configuration: fields.configuration ?? {},
          updated_at: new Date('2026-09-14T09:30:00.000Z'),
        };
      },
      recordAuditLog: async (params) => {
        recordedAudit = params;
      },
    };

    const service = new PdpProvidersService(mockRepo);

    const validConfig = {
      apiKey: 'penny_prod_api_key_super_secret',
    };

    const result = await service.updateProvider(
      mockProviderPennylane.id,
      {
        actif: true,
        configuration: validConfig,
      },
      {
        adminUser: mockAdminUser,
        correlationId: 'cid-pdp-audit',
        ipAddress: '192.168.1.50',
      }
    );

    assert.strictEqual(result.actif, true);
    // Masquage dans le retour DTO
    assert.strictEqual(result.configuration.apiKey, '••••••••');
    assert.strictEqual(capturedFields.actif, true);
    // Valeur chiffrée en base
    const storedConf = capturedFields.configuration as Record<string, unknown>;
    assert.ok(isEncrypted(storedConf.apiKey));
    assert.strictEqual(
      decryptSecret(storedConf.apiKey as string),
      'penny_prod_api_key_super_secret'
    );

    // Vérification de la traçabilité audit_logs
    assert.ok(recordedAudit);
    const audit = recordedAudit as AuditLogParams;
    assert.strictEqual(audit.action, 'ACTION_ADMIN');
    assert.strictEqual(audit.entiteType, 'CONFIGURATION');
    assert.strictEqual(audit.entiteId, mockProviderPennylane.id);
    assert.strictEqual(audit.userId, mockAdminUser.sub);
    assert.strictEqual(audit.details.action, 'UPDATE_PDP_PROVIDER');
    assert.strictEqual(audit.details.providerCode, 'PENNYLANE');
    assert.strictEqual(audit.details.newActif, true);
  });

  it('Désactivation réussie même avec configuration vide', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({
        ...mockProviderChorus,
        actif: true,
        configuration: { test: true },
      }),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async (_id, fields) => ({
        ...mockProviderChorus,
        actif: fields.actif ?? false,
        configuration: fields.configuration ?? { test: true },
        updated_at: new Date(),
      }),
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    const result = await service.updateProvider(
      mockProviderChorus.id,
      { actif: false },
      { adminUser: mockAdminUser }
    );

    assert.strictEqual(result.actif, false);
  });

  it('Rejet si on tente de définir une configuration vide sur une plateforme active', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({
        ...mockProviderPennylane,
        actif: true,
        configuration: { apiKey: 'key_123' },
      }),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderPennylane.id,
          { configuration: {} },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        return true;
      }
    );
  });

  it('Rejet Zod : lève ValidationError si le corps est vide ou si des champs non autorisés sont fournis', async () => {
    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderChorus }),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    // Payload vide
    await assert.rejects(
      async () => service.updateProvider(mockProviderChorus.id, {}, { adminUser: mockAdminUser }),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );

    // Tentative de modification du code (interdit)
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderChorus.id,
          { code: 'CHORUS_PRO_RENAMED' } as unknown as { actif: boolean },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        assert.match(
          JSON.stringify((err as ValidationError).details),
          /Unrecognized key|code/
        );
        return true;
      }
    );
  });

  it('Refus d’activation de SERES via API même avec payload par ailleurs valide', async () => {
    const mockSeres: PdpProviderEntity = {
      id: '03030303-0303-4303-a303-030303030303',
      code: 'SERES',
      libelle: 'Seres (Docaposte)',
      actif: false,
      configuration: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => (id === mockSeres.id ? mockSeres : null),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateProvider(
          mockSeres.id,
          {
            actif: true,
            configuration: {
              environnement: 'recette',
              identifiantCompte: 'SERES-TEST-001',
              cleApi: 'secret-token-12345',
            },
          },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /L'activation de la plateforme \[Seres \(Docaposte\)\] est impossible : cette intégration n'est pas disponible pour le moment/
        );
        return true;
      }
    );
  });

  it('Refus d’activation de TIIME via API même avec payload par ailleurs valide', async () => {
    const mockTiime: PdpProviderEntity = {
      id: '04040404-0404-4404-a404-040404040404',
      code: 'TIIME',
      libelle: 'Tiime',
      actif: false,
      configuration: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => (id === mockTiime.id ? mockTiime : null),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateProvider(
          mockTiime.id,
          {
            actif: true,
            configuration: {
              identifiantPartenaire: 'PARTNER-TIIME-42',
              jetonAcces: 'oauth2-tiime-token-xyz',
            },
          },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /L'activation de la plateforme \[Tiime\] est impossible : cette intégration n'est pas disponible pour le moment/
        );
        return true;
      }
    );
  });

  it('Refus d’activation de INDY via API même avec payload par ailleurs valide', async () => {
    const mockIndy: PdpProviderEntity = {
      id: '05050505-0505-4505-a505-050505050505',
      code: 'INDY',
      libelle: 'Indy',
      actif: false,
      configuration: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => (id === mockIndy.id ? mockIndy : null),
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateProvider(
          mockIndy.id,
          {
            actif: true,
            configuration: {
              jetonAcces: 'indy-token-12345',
            },
          },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /L'activation de la plateforme \[Indy\] est impossible : cette intégration n'est pas disponible pour le moment/
        );
        return true;
      }
    );
  });

  it('Non-régression : activation autorisée pour SELLSY et ODOO avec configuration valide', async () => {
    const mockSellsy: PdpProviderEntity = {
      id: '06060606-0606-4606-a606-060606060606',
      code: 'SELLSY',
      libelle: 'Sellsy',
      actif: false,
      configuration: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockOdoo: PdpProviderEntity = {
      id: '07070707-0707-4707-a707-070707070707',
      code: 'ODOO',
      libelle: 'Odoo',
      actif: false,
      configuration: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo: IPdpProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => {
        if (id === mockSellsy.id) return mockSellsy;
        if (id === mockOdoo.id) return mockOdoo;
        return null;
      },
      findByCode: async () => null,
      findActiveProviders: async () => [],
      update: async (id, fields) => ({
        ...(id === mockSellsy.id ? mockSellsy : mockOdoo),
        actif: fields.actif ?? false,
        configuration: fields.configuration ?? {},
        updated_at: new Date(),
      }),
      recordAuditLog: async () => {},
    };

    const service = new PdpProvidersService(mockRepo);

    // SELLSY
    const sellsyResult = await service.updateProvider(
      mockSellsy.id,
      {
        actif: true,
        configuration: {
          typeAcces: 'personnel',
          clientId: 'sellsy_client_id_valid',
          clientSecret: 'sellsy_secret_valid',
        },
      },
      { adminUser: mockAdminUser }
    );
    assert.strictEqual(sellsyResult.actif, true);
    assert.strictEqual(sellsyResult.configuration.clientSecret, '••••••••');

    // ODOO
    const odooResult = await service.updateProvider(
      mockOdoo.id,
      {
        actif: true,
        configuration: {
          urlInstance: 'https://commune.odoo.com',
          database: 'commune_db',
          login: 'comptabilite@commune.fr',
          apiKey: 'odoo_api_key_secret',
        },
      },
      { adminUser: mockAdminUser }
    );
    assert.strictEqual(odooResult.actif, true);
    assert.strictEqual(odooResult.configuration.apiKey, '••••••••');
  });
});
