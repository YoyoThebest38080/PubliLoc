/**
 * =============================================================================
 * Tests Unitaires : Module Configuration Facturation & Paiement (BillingConfigService)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Contrôle de non-vacuité de pdp_configuration à l'activation
 * - Avertissement contextuel (warning) sur désactivation simultanée
 * - Traçabilité audit_logs (ACTION_ADMIN / CONFIGURATION)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  BillingConfigService,
  BILLING_WARNING_NO_TRACKING,
} from '../../src/backend/modules/billing-config/billing-config.service';
import {
  IBillingConfigRepository,
  AuditLogParams,
} from '../../src/backend/modules/billing-config/billing-config.repository';
import { BillingConfigEntity } from '../../src/backend/modules/billing-config/billing-config.types';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockDefaultConfig: BillingConfigEntity = {
  id: 1,
  paiement_en_ligne_actif: false,
  suivi_paiements_actif: true,
  facturation_electronique_active: false,
  pdp_configuration: {},
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
  updated_by_user_id: null,
};

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.commune@publiloc.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

describe('BillingConfigService — Tests Unitaires', () => {
  it('Lecture réussie : retourne la configuration actuelle sous forme de DTO', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.getBillingConfig('cid-get-1');

    assert.strictEqual(result.dto.paiementEnLigneActif, false);
    assert.strictEqual(result.dto.suiviPaiementsActif, true);
    assert.strictEqual(result.dto.facturationElectroniqueActive, false);
    assert.deepStrictEqual(result.dto.pdpConfiguration, {});
    assert.strictEqual(result.warning, null);
  });

  it('Lecture avec avertissement : retourne un warning si le paiement et le suivi sont inactifs', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => ({
        ...mockDefaultConfig,
        paiement_en_ligne_actif: false,
        suivi_paiements_actif: false,
      }),
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.getBillingConfig('cid-get-warn');

    assert.strictEqual(result.dto.paiementEnLigneActif, false);
    assert.strictEqual(result.dto.suiviPaiementsActif, false);
    assert.strictEqual(result.warning, BILLING_WARNING_NO_TRACKING);
    assert.strictEqual(result.dto.warning, BILLING_WARNING_NO_TRACKING);
  });

  it('Lecture échouée : lève NotFoundError si la ligne commune_config id=1 n’existe pas', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => null,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);
    await assert.rejects(
      async () => service.getBillingConfig(),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      },
    );
  });

  it('Validation Zod : lève ValidationError si le corps est vide ({})', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);
    await assert.rejects(
      async () => service.updateBillingConfig({}),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        return true;
      },
    );
  });

  it('Rejet métier : lève BadRequestError si facturation_electronique_active passe à true avec pdp_configuration vide', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateBillingConfig(
          {
            facturation_electronique_active: true,
          },
          { adminUser: mockAdminUser },
        ),
      (err: unknown) => {
        assert.ok(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /activation de la facturation électronique est impossible avec une configuration PDP vide/i,
        );
        return true;
      },
    );
  });

  it('Rejet métier : lève BadRequestError si facturation_electronique_active = true et pdp_configuration fournie vide', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async () => null,
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateBillingConfig(
          {
            facturation_electronique_active: true,
            pdp_configuration: {},
          },
          { adminUser: mockAdminUser },
        ),
      (err: unknown) => {
        assert.ok(err instanceof BadRequestError);
        return true;
      },
    );
  });

  it('Succès métier : active la facturation électronique lorsque pdp_configuration est renseignée', async () => {
    const pdpValidConfig = {
      plateforme: 'CHORUS_PRO',
      identifiantPdp: 'PDP-FR-2026-99',
      endpoint: 'https://api.pdp-partenaire.fr/v1',
    };

    let updatedFields: unknown = null;
    let recordedAudit: AuditLogParams | null = null;

    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async fields => {
        updatedFields = fields;
        return {
          ...mockDefaultConfig,
          facturation_electronique_active: true,
          pdp_configuration: pdpValidConfig,
        };
      },
      recordAuditLog: async params => {
        recordedAudit = params as AuditLogParams;
      },
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.updateBillingConfig(
      {
        facturation_electronique_active: true,
        pdp_configuration: pdpValidConfig,
      },
      { adminUser: mockAdminUser, ipAddress: '10.0.0.1', userAgent: 'Jest-Node' },
    );

    assert.strictEqual(result.dto.facturationElectroniqueActive, true);
    assert.deepStrictEqual(result.dto.pdpConfiguration, pdpValidConfig);
    assert.strictEqual(result.warning, null);

    assert.ok(updatedFields);
    assert.strictEqual(
      (updatedFields as Record<string, unknown>).facturation_electronique_active,
      true,
    );

    // Vérification de l'audit
    assert.ok(recordedAudit);
    const audit = recordedAudit as AuditLogParams;
    assert.strictEqual(audit.action, 'ACTION_ADMIN');
    assert.strictEqual(audit.entiteType, 'CONFIGURATION');
    assert.strictEqual(audit.entiteId, '1');
    assert.strictEqual(audit.userId, mockAdminUser.sub);
    assert.strictEqual(audit.details.action, 'UPDATE_BILLING_CONFIG');
  });

  it('Avertissement métier : retourne un warning lorsque paiement en ligne et suivi des paiements sont inactifs', async () => {
    let recordedAudit: AuditLogParams | null = null;

    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig, // paiement_en_ligne_actif = false, suivi_paiements_actif = true
      update: async () => ({
        ...mockDefaultConfig,
        paiement_en_ligne_actif: false,
        suivi_paiements_actif: false,
      }),
      recordAuditLog: async params => {
        recordedAudit = params as AuditLogParams;
      },
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.updateBillingConfig(
      {
        suivi_paiements_actif: false,
      },
      { adminUser: mockAdminUser },
    );

    assert.strictEqual(result.dto.paiementEnLigneActif, false);
    assert.strictEqual(result.dto.suiviPaiementsActif, false);
    assert.strictEqual(result.warning, BILLING_WARNING_NO_TRACKING);
    assert.strictEqual(result.dto.warning, BILLING_WARNING_NO_TRACKING);

    assert.ok(recordedAudit);
    assert.strictEqual((recordedAudit as AuditLogParams).details.hasWarning, true);
  });

  it('Aucun avertissement : si paiement_en_ligne_actif est true et suivi_paiements_actif est false', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => ({
        ...mockDefaultConfig,
        paiement_en_ligne_actif: true,
        suivi_paiements_actif: true,
      }),
      update: async () => ({
        ...mockDefaultConfig,
        paiement_en_ligne_actif: true,
        suivi_paiements_actif: false,
      }),
      recordAuditLog: async () => {},
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.updateBillingConfig(
      {
        suivi_paiements_actif: false,
      },
      { adminUser: mockAdminUser },
    );

    assert.strictEqual(result.dto.paiementEnLigneActif, true);
    assert.strictEqual(result.dto.suiviPaiementsActif, false);
    assert.strictEqual(result.warning, null);
  });

  it('Robustesse audit : ne bloque pas la mise à jour si l’enregistrement d’audit échoue', async () => {
    const mockRepo: IBillingConfigRepository = {
      getConfig: async () => mockDefaultConfig,
      update: async () => ({
        ...mockDefaultConfig,
        paiement_en_ligne_actif: true,
      }),
      recordAuditLog: async () => {
        throw new Error('Database audit log table error');
      },
    };

    const service = new BillingConfigService(mockRepo);
    const result = await service.updateBillingConfig(
      { paiement_en_ligne_actif: true },
      { adminUser: mockAdminUser },
    );

    assert.strictEqual(result.dto.paiementEnLigneActif, true);
  });
});
