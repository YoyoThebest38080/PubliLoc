/**
 * =============================================================================
 * Tests Unitaires : EquipmentService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Le matériel désactivé ne doit JAMAIS fuiter dans les résultats publics
 * - getPublicEquipmentById renvoie NotFoundError (404) si le matériel est inactif
 * - Calcul exact du stock disponible (quantite_stock - somme maintenances EN_COURS)
 * - Validation du plafond de maintenance (trigger et service)
 * - Création et clôture de maintenance
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { EquipmentService } from '../../src/backend/modules/equipment/equipment.service';
import { IEquipmentRepository } from '../../src/backend/modules/equipment/equipment.repository';
import {
  EquipmentEntity,
  EquipmentWithStock,
  EquipmentMaintenanceEntity,
  CreateEquipmentInput,
} from '../../src/backend/modules/equipment/equipment.types';
import { NotFoundError, ConflictError, ValidationError } from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('EquipmentService Unit Tests', () => {
  const dummyManager = {
    sub: 'manager-uuid-1',
    email: 'gest@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF' as const,
  };

  const createSampleEquipment = (overrides?: Partial<EquipmentWithStock>): EquipmentWithStock => ({
    id: 'equip-uuid-1',
    code: 'CHAISE_PLIANTE',
    nom: 'Chaise pliante polyéthylène',
    description: 'Chaise pliante légère et robuste',
    categorie: 'MOBILIER',
    quantite_stock: 100,
    quantite_en_maintenance: 15,
    quantite_disponible: 85,
    default_room_id: null,
    caution_unitaire_centimes: 1000,
    actif: true,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  });

  const createSampleMaintenance = (
    overrides?: Partial<EquipmentMaintenanceEntity>,
  ): EquipmentMaintenanceEntity => ({
    id: 'maint-uuid-1',
    equipment_id: 'equip-uuid-1',
    quantite: 15,
    date_debut: new Date(),
    date_fin: null,
    motif: 'Dossier cassé suite à événement communal',
    statut: 'EN_COURS',
    enregistre_par_user_id: 'manager-uuid-1',
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  });

  it('should only query active equipment when listPublicEquipment is invoked', async () => {
    let capturedFilters: unknown;
    const mockRepo: Partial<IEquipmentRepository> = {
      findAll: async filters => {
        capturedFilters = filters;
        return [createSampleEquipment()];
      },
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const result = await service.listPublicEquipment({ categorie: 'MOBILIER' });

    assert.deepStrictEqual(capturedFilters, {
      actifOnly: true,
      categorie: 'MOBILIER',
      search: undefined,
    });
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].actif, true);
    assert.strictEqual(result[0].quantite_disponible, 85);
  });

  it('should throw NotFoundError if public user requests a deactivated equipment', async () => {
    const inactiveEquipment = createSampleEquipment({ actif: false });
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => inactiveEquipment,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () => service.getPublicEquipmentById('equip-uuid-1'),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        assert.match((err as NotFoundError).message, /inactif/i);
        return true;
      },
    );
  });

  it('should throw NotFoundError if public user requests a non-existent equipment', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => null,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () => service.getPublicEquipmentById('unknown-uuid'),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      },
    );
  });

  it('should return active equipment with computed available stock', async () => {
    const sample = createSampleEquipment({
      quantite_stock: 50,
      quantite_en_maintenance: 10,
      quantite_disponible: 40,
    });
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => sample,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const result = await service.getPublicEquipmentById('equip-uuid-1');

    assert.strictEqual(result.id, 'equip-uuid-1');
    assert.strictEqual(result.quantite_stock, 50);
    assert.strictEqual(result.quantite_en_maintenance, 10);
    assert.strictEqual(result.quantite_disponible, 40);
  });

  it('should allow manager to view an inactive equipment with getEquipmentById', async () => {
    const inactive = createSampleEquipment({ actif: false });
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => inactive,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const result = await service.getEquipmentById('equip-uuid-1');

    assert.strictEqual(result.id, 'equip-uuid-1');
    assert.strictEqual(result.actif, false);
  });

  it('should reject equipment creation if quantite_stock < 0', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {};
    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    const invalidInput: CreateEquipmentInput = {
      code: 'TABLE_R_NEG',
      nom: 'Table ronde',
      categorie: 'MOBILIER',
      quantite_stock: -5,
    };

    await assert.rejects(
      async () => service.createEquipment(invalidInput, { user: dummyManager }),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /positive ou nulle/i);
        return true;
      },
    );
  });

  it('should reject creation with ConflictError if equipment code already exists', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findByCode: async code => {
        if (code === 'DUPLICATE_CODE') {
          return createSampleEquipment({ code: 'DUPLICATE_CODE' });
        }
        return null;
      },
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () =>
        service.createEquipment(
          {
            code: 'DUPLICATE_CODE',
            nom: 'Matériel dupliqué',
            categorie: 'MOBILIER',
            quantite_stock: 10,
          },
          { user: dummyManager },
        ),
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.match((err as ConflictError).message, /existe déjà/i);
        return true;
      },
    );
  });

  it('should create equipment successfully when valid data is provided', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findByCode: async () => null,
      create: async data => ({
        id: 'new-equip-uuid',
        code: data.code,
        nom: data.nom,
        description: data.description ?? null,
        categorie: data.categorie,
        quantite_stock: data.quantite_stock,
        default_room_id: data.default_room_id ?? null,
        caution_unitaire_centimes: data.caution_unitaire_centimes ?? 0,
        actif: data.actif ?? true,
        created_at: new Date(),
        updated_at: new Date(),
      }),
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const created = await service.createEquipment(
      {
        code: 'NOUVEAU_VP',
        nom: 'Vidéoprojecteur HD',
        categorie: 'AUDIOVISUEL',
        quantite_stock: 5,
        caution_unitaire_centimes: 15000,
      },
      { user: dummyManager },
    );

    assert.strictEqual(created.id, 'new-equip-uuid');
    assert.strictEqual(created.code, 'NOUVEAU_VP');
    assert.strictEqual(created.categorie, 'AUDIOVISUEL');
    assert.strictEqual(created.quantite_stock, 5);
  });

  it('should deactivate equipment (soft delete) and return it with actif = false', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment({ actif: true }),
      deactivate: async () => createSampleEquipment({ actif: false }),
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const result = await service.deactivateEquipment('equip-uuid-1', { user: dummyManager });

    assert.strictEqual(result.actif, false);
  });

  it('should reject maintenance creation if quantite exceeds total stock (trigger rule)', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment({ quantite_stock: 20 }),
      getActiveMaintenancesQuantity: async () => 0,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () =>
        service.createMaintenance(
          'equip-uuid-1',
          {
            quantite: 25,
            motif: 'Immobilisation excessive',
          },
          { user: dummyManager },
        ),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /le stock physique total est de 20 unités/i);
        return true;
      },
    );
  });

  it('should reject maintenance creation if cumulative active maintenances exceed stock', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment({ quantite_stock: 20 }),
      getActiveMaintenancesQuantity: async () => 18,
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () =>
        service.createMaintenance(
          'equip-uuid-1',
          {
            quantite: 5,
            motif: 'Immobilisation dépassant le reliquat',
          },
          { user: dummyManager },
        ),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /disponible/i);
        return true;
      },
    );
  });

  it('should create maintenance successfully and record manager user id', async () => {
    let capturedData: unknown;
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment({ quantite_stock: 50 }),
      getActiveMaintenancesQuantity: async () => 10,
      createMaintenance: async (_id, data) => {
        capturedData = data;
        return createSampleMaintenance({
          equipment_id: 'equip-uuid-1',
          quantite: data.quantite,
          motif: data.motif,
          enregistre_par_user_id: data.enregistre_par_user_id ?? null,
        });
      },
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const result = await service.createMaintenance(
      'equip-uuid-1',
      {
        quantite: 5,
        motif: 'Changement de lampe vidéoprojecteur',
      },
      { user: dummyManager },
    );

    assert.strictEqual(result.quantite, 5);
    assert.strictEqual(result.motif, 'Changement de lampe vidéoprojecteur');
    assert.deepStrictEqual(
      (capturedData as { enregistre_par_user_id: string }).enregistre_par_user_id,
      'manager-uuid-1',
    );
  });

  it('should close maintenance successfully and update status to RESOLUE', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment(),
      getMaintenanceById: async () => createSampleMaintenance({ statut: 'EN_COURS' }),
      closeMaintenance: async (_equipId, _maintId, data) =>
        createSampleMaintenance({
          statut: data.statut ?? 'RESOLUE',
          date_fin: data.date_fin ?? new Date(),
        }),
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);
    const closed = await service.closeMaintenance(
      'equip-uuid-1',
      'maint-uuid-1',
      { statut: 'RESOLUE' },
      { user: dummyManager },
    );

    assert.strictEqual(closed.statut, 'RESOLUE');
    assert.ok(closed.date_fin !== null);
  });

  it('should reject closing an already closed maintenance', async () => {
    const mockRepo: Partial<IEquipmentRepository> = {
      findById: async () => createSampleEquipment(),
      getMaintenanceById: async () => createSampleMaintenance({ statut: 'RESOLUE' }),
    };

    const service = new EquipmentService(mockRepo as IEquipmentRepository);

    await assert.rejects(
      async () =>
        service.closeMaintenance(
          'equip-uuid-1',
          'maint-uuid-1',
          { statut: 'RESOLUE' },
          { user: dummyManager },
        ),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /déjà clôturée/i);
        return true;
      },
    );
  });
});
