/**
 * =============================================================================
 * Tests Unitaires : Module Prestataires de Paiement (PaymentProvidersService)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Règles d'activation technique & Traçabilité audit_logs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { PaymentProvidersService } from '../../src/backend/modules/payment-providers/payment-providers.service';
import {
  IPaymentProvidersRepository,
  AuditLogParams,
} from '../../src/backend/modules/payment-providers/payment-providers.repository';
import { PaymentProviderEntity } from '../../src/backend/modules/payment-providers/payment-providers.types';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockProviderPayfip: PaymentProviderEntity = {
  id: 'bbce6bed-e511-4310-9c48-62fc06a05a94',
  code: 'PAYFIP',
  libelle: 'PayFiP (Direction Générale des Finances Publiques)',
  actif: false,
  configuration: {},
  created_at: new Date('2026-09-14T08:00:00.000Z'),
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
};

const mockProviderVirement: PaymentProviderEntity = {
  id: '530135d7-6dfb-4cfd-bc72-9a623c0b1a10',
  code: 'VIREMENT_MANUEL',
  libelle: 'Virement bancaire administratif',
  actif: false,
  configuration: {},
  created_at: new Date('2026-09-14T08:00:00.000Z'),
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
};

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.finance@mairie-ida.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

describe('PaymentProvidersService — Tests Unitaires', () => {
  it('Liste complète : retourne tous les prestataires sous forme de DTOs camelCase', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [mockProviderPayfip, mockProviderVirement],
      findById: async () => null,
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);
    const result = await service.getAllProviders('cid-123');

    assert.strictEqual(result.length, 2);
    assert.strictEqual(result[0].code, 'PAYFIP');
    assert.strictEqual(result[0].actif, false);
    assert.deepStrictEqual(result[0].configuration, {});
    assert.strictEqual(result[1].code, 'VIREMENT_MANUEL');
  });

  it('Lecture par ID : retourne le DTO si le prestataire existe', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async (id) => (id === mockProviderPayfip.id ? mockProviderPayfip : null),
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);
    const result = await service.getProviderById(mockProviderPayfip.id);

    assert.strictEqual(result.id, mockProviderPayfip.id);
    assert.strictEqual(result.code, 'PAYFIP');
    assert.strictEqual(result.libelle, 'PayFiP (Direction Générale des Finances Publiques)');
  });

  it('Lecture par ID : lève NotFoundError si l’identifiant n’existe pas', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);
    const nonExistentUuid = '11111111-1111-4111-a111-111111111111';

    await assert.rejects(
      async () => service.getProviderById(nonExistentUuid),
      (err: unknown) => {
        assert(err instanceof NotFoundError);
        assert.match((err as NotFoundError).message, /Prestataire de paiement introuvable/);
        return true;
      }
    );
  });

  it('Lecture par ID : lève ValidationError si le format UUID est invalide', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);

    await assert.rejects(
      async () => service.getProviderById('invalid-uuid-format'),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('Activation refusée si la configuration est restée vide ({}) : lève BadRequestError', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderPayfip, configuration: {} }),
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);

    // Tentative d'activer avec actif = true sans fournir de configuration
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderPayfip.id,
          { actif: true },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /L'activation du prestataire de paiement .* est impossible avec une configuration vide/
        );
        return true;
      }
    );

    // Tentative d'activer avec actif = true et configuration explicitement vide
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderPayfip.id,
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

    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderPayfip }),
      findByCode: async () => null,
      update: async (_id, fields) => {
        capturedFields = fields;
        return {
          ...mockProviderPayfip,
          actif: fields.actif ?? false,
          configuration: fields.configuration ?? {},
          updated_at: new Date('2026-09-14T09:30:00.000Z'),
        };
      },
      recordAuditLog: async (params) => {
        recordedAudit = params;
      },
    };

    const service = new PaymentProvidersService(mockRepo);

    const validConfig = {
      numcli: '000123',
      mode: 'PRODUCTION',
      url_retour: 'https://mairie-ida.fr/paiement/retour',
    };

    const result = await service.updateProvider(
      mockProviderPayfip.id,
      {
        actif: true,
        configuration: validConfig,
      },
      {
        adminUser: mockAdminUser,
        correlationId: 'cid-test-audit',
        ipAddress: '192.168.1.50',
      }
    );

    assert.strictEqual(result.actif, true);
    assert.deepStrictEqual(result.configuration, validConfig);
    assert.strictEqual(capturedFields.actif, true);
    assert.deepStrictEqual(capturedFields.configuration, validConfig);

    // Vérification de la traçabilité audit_logs
    assert.ok(recordedAudit);
    const audit = recordedAudit as AuditLogParams;
    assert.strictEqual(audit.action, 'ACTION_ADMIN');
    assert.strictEqual(audit.entiteType, 'CONFIGURATION');
    assert.strictEqual(audit.entiteId, mockProviderPayfip.id);
    assert.strictEqual(audit.userId, mockAdminUser.sub);
    assert.strictEqual(audit.details.action, 'UPDATE_PAYMENT_PROVIDER');
    assert.strictEqual(audit.details.providerCode, 'PAYFIP');
    assert.strictEqual(audit.details.newActif, true);
  });

  it('Désactivation réussie même avec configuration vide', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({
        ...mockProviderPayfip,
        actif: true,
        configuration: { test: true },
      }),
      findByCode: async () => null,
      update: async (_id, fields) => ({
        ...mockProviderPayfip,
        actif: fields.actif ?? false,
        configuration: fields.configuration ?? { test: true },
        updated_at: new Date(),
      }),
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);

    const result = await service.updateProvider(
      mockProviderPayfip.id,
      { actif: false },
      { adminUser: mockAdminUser }
    );

    assert.strictEqual(result.actif, false);
  });

  it('Rejet si on tente de définir une configuration vide sur un prestataire actif', async () => {
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({
        ...mockProviderPayfip,
        actif: true,
        configuration: { initial_param: 'abc' },
      }),
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderPayfip.id,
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
    const mockRepo: IPaymentProvidersRepository = {
      findAll: async () => [],
      findById: async () => ({ ...mockProviderPayfip }),
      findByCode: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new PaymentProvidersService(mockRepo);

    // Payload vide
    await assert.rejects(
      async () => service.updateProvider(mockProviderPayfip.id, {}, { adminUser: mockAdminUser }),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );

    // Tentative de modification du code (interdit)
    await assert.rejects(
      async () =>
        service.updateProvider(
          mockProviderPayfip.id,
          { code: 'STRIPE' } as unknown as { actif: boolean },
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
});
