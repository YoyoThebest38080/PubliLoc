/**
 * =============================================================================
 * Tests Unitaires : TariffsService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Résolution correcte du tarif applicable selon le profil et la date
 * - Exclusion des tarifs expirés ou désactivés
 * - Contrôle de cohérence HT / TTC / TVA
 * - Rejet des dates incohérentes (date_expiration < date_effet, date_fin < date_debut)
 * - Détection et blocage des conflits d'unicité sur tarifs actifs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { TariffsService } from '../../src/backend/modules/tariffs/tariffs.service';
import { ITariffsRepository } from '../../src/backend/modules/tariffs/tariffs.repository';
import {
  TariffSeasonEntity,
  RoomTariffEntity,
  RoomTariffWithSeason,
  EquipmentTariffEntity,
  EquipmentTariffWithSeason,
  UserProfileType,
  RoomTariffUnit,
  EquipmentTariffUnit,
} from '../../src/backend/modules/tariffs/tariffs.types';
import { NotFoundError, ConflictError, ValidationError } from '../../src/backend/errors/app-error';

describe('TariffsService Unit Tests', () => {
  const sampleSeason: TariffSeasonEntity = {
    id: 'season-uuid-1',
    code: 'ETE_2026',
    libelle: 'Saison Estivale 2026',
    date_debut: '2026-06-01',
    date_fin: '2026-08-31',
    actif: true,
  };

  const sampleRoomTariff: RoomTariffWithSeason = {
    id: 'rt-uuid-1',
    room_id: 'room-uuid-1',
    user_profile_type: 'PARTICULIER_RESIDENT',
    season_id: null,
    unite_tarification: 'JOURNEE',
    prix_ht_centimes: 10000,
    taux_tva: 20.0,
    prix_ttc_centimes: 12000,
    caution_centimes: 50000,
    date_effet: '2026-01-01',
    date_expiration: null,
    actif: true,
    created_at: new Date('2026-01-01T00:00:00Z'),
    season_code: null,
    season_libelle: null,
    room_nom: 'Salle des Fêtes',
    is_applicable_now: true,
  };

  const sampleEquipmentTariff: EquipmentTariffWithSeason = {
    id: 'et-uuid-1',
    equipment_id: 'equip-uuid-1',
    user_profile_type: 'ASSOCIATION_COMMUNALE',
    season_id: null,
    unite_tarification: 'UNITE_JOUR',
    prix_ht_centimes: 1500,
    taux_tva: 20.0,
    prix_ttc_centimes: 1800,
    caution_unitaire_centimes: 2000,
    date_effet: '2026-01-01',
    date_expiration: null,
    actif: true,
    created_at: new Date('2026-01-01T00:00:00Z'),
    season_code: null,
    season_libelle: null,
    equipment_nom: 'Vidéoprojecteur HD',
    is_applicable_now: true,
  };

  // Helper pour instancier un mock repository complet
  const createMockRepo = (overrides?: Partial<ITariffsRepository>): ITariffsRepository => ({
    findAllSeasons: async () => [sampleSeason],
    findSeasonById: async (id: string) => (id === sampleSeason.id ? sampleSeason : null),
    findSeasonByCode: async (code: string) =>
      code.toUpperCase() === sampleSeason.code ? sampleSeason : null,
    createSeason: async data => ({ id: 'new-season-id', ...data, actif: data.actif ?? true }),
    updateSeason: async (id, data) => ({
      ...sampleSeason,
      id,
      ...data,
      actif: data.actif ?? sampleSeason.actif,
    }),
    deactivateSeason: async id => ({ ...sampleSeason, id, actif: false }),

    findAllRoomTariffs: async () => [sampleRoomTariff],
    findRoomTariffById: async (id: string) =>
      id === sampleRoomTariff.id ? sampleRoomTariff : null,
    findConflictingRoomTariff: async () => null,
    createRoomTariff: async data => ({
      id: 'new-rt-id',
      created_at: new Date(),
      season_id: data.season_id ?? null,
      taux_tva: data.taux_tva ?? 20.0,
      prix_ttc_centimes: data.prix_ttc_centimes ?? Math.round(data.prix_ht_centimes * 1.2),
      caution_centimes: data.caution_centimes ?? 0,
      date_effet: data.date_effet ?? '2026-01-01',
      date_expiration: data.date_expiration ?? null,
      actif: data.actif ?? true,
      ...data,
    }),
    updateRoomTariff: async (id, data) => ({
      ...sampleRoomTariff,
      id,
      ...data,
      prix_ttc_centimes: data.prix_ttc_centimes ?? sampleRoomTariff.prix_ttc_centimes,
    }),
    deactivateRoomTariff: async id => ({ ...sampleRoomTariff, id, actif: false }),
    resolveApplicableRoomTariff: async () => sampleRoomTariff,
    resolveApplicableRoomTariffsGrid: async () => [sampleRoomTariff],
    resolveApplicableRoomTariffsBatch: async () => [sampleRoomTariff],

    findAllEquipmentTariffs: async () => [sampleEquipmentTariff],
    findEquipmentTariffById: async (id: string) =>
      id === sampleEquipmentTariff.id ? sampleEquipmentTariff : null,
    findConflictingEquipmentTariff: async () => null,
    createEquipmentTariff: async data => ({
      id: 'new-et-id',
      created_at: new Date(),
      season_id: data.season_id ?? null,
      taux_tva: data.taux_tva ?? 20.0,
      prix_ttc_centimes: data.prix_ttc_centimes ?? Math.round(data.prix_ht_centimes * 1.2),
      caution_unitaire_centimes: data.caution_unitaire_centimes ?? 0,
      date_effet: data.date_effet ?? '2026-01-01',
      date_expiration: data.date_expiration ?? null,
      actif: data.actif ?? true,
      ...data,
    }),
    updateEquipmentTariff: async (id, data) => ({
      ...sampleEquipmentTariff,
      id,
      ...data,
      prix_ttc_centimes: data.prix_ttc_centimes ?? sampleEquipmentTariff.prix_ttc_centimes,
    }),
    deactivateEquipmentTariff: async id => ({ ...sampleEquipmentTariff, id, actif: false }),
    resolveApplicableEquipmentTariff: async () => sampleEquipmentTariff,
    resolveApplicableEquipmentTariffsGrid: async () => [sampleEquipmentTariff],

    ...overrides,
  });

  // ---------------------------------------------------------------------------
  // 1. Tests Saisons Tarifaires
  // ---------------------------------------------------------------------------

  it('should list seasons filtering active only by default', async () => {
    let passedActifOnly: boolean | undefined;
    const repo = createMockRepo({
      findAllSeasons: async filters => {
        passedActifOnly = filters?.actifOnly;
        return [sampleSeason];
      },
    });
    const service = new TariffsService(repo);

    const seasons = await service.listSeasons();
    assert.strictEqual(seasons.length, 1);
    assert.strictEqual(passedActifOnly, true);
  });

  it('should reject season creation when date_fin is prior to date_debut', async () => {
    const service = new TariffsService(createMockRepo());

    await assert.rejects(
      async () => {
        await service.createSeason({
          code: 'HIVER_2026',
          libelle: 'Hiver 2026',
          date_debut: '2026-12-01',
          date_fin: '2026-02-01', // date de fin antérieure
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(err.message, /postérieure ou égale/);
        return true;
      },
    );
  });

  it('should reject season creation when code already exists with ConflictError', async () => {
    const repo = createMockRepo({
      findSeasonByCode: async () => sampleSeason,
    });
    const service = new TariffsService(repo);

    await assert.rejects(
      async () => {
        await service.createSeason({
          code: 'ETE_2026',
          libelle: 'Doublon Saison',
          date_debut: '2026-06-01',
          date_fin: '2026-08-31',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.match(err.message, /existe déjà/);
        return true;
      },
    );
  });

  it('should deactivate a season and mark it inactive', async () => {
    let deactivatedId = '';
    const repo = createMockRepo({
      deactivateSeason: async id => {
        deactivatedId = id;
        return { ...sampleSeason, id, actif: false };
      },
    });
    const service = new TariffsService(repo);

    const result = await service.deactivateSeason(sampleSeason.id);
    assert.strictEqual(deactivatedId, sampleSeason.id);
    assert.strictEqual(result.actif, false);
  });

  // ---------------------------------------------------------------------------
  // 2. Tests Cohérence Comptable (HT / TVA / TTC)
  // ---------------------------------------------------------------------------

  it('should compute TTC automatically when prix_ttc_centimes is not provided', async () => {
    let capturedTtc = 0;
    const repo = createMockRepo({
      createRoomTariff: async data => {
        capturedTtc = data.prix_ttc_centimes!;
        return {
          id: 'rt-1',
          created_at: new Date(),
          ...data,
          prix_ttc_centimes: data.prix_ttc_centimes!,
        } as RoomTariffEntity;
      },
    });
    const service = new TariffsService(repo);

    // Mock query pour bypass ensureRoomExists
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await service.createRoomTariff({
      room_id: 'room-1',
      user_profile_type: 'PARTICULIER_RESIDENT',
      unite_tarification: 'JOURNEE',
      prix_ht_centimes: 10000,
      taux_tva: 20.0,
      // prix_ttc_centimes non fourni -> 10000 * 1.20 = 12000
    });

    assert.strictEqual(capturedTtc, 12000);
  });

  it('should reject tariff creation when prix_ttc is inconsistent with prix_ht and taux_tva', async () => {
    const service = new TariffsService(createMockRepo());
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await assert.rejects(
      async () => {
        await service.createRoomTariff({
          room_id: 'room-1',
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000, // 100.00 € HT
          taux_tva: 20.0,
          prix_ttc_centimes: 15000, // 150.00 € TTC (au lieu de 120.00 € attendu)
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(err.message, /Incohérence tarifaire/);
        return true;
      },
    );
  });

  it('should reject negative prix_ht_centimes or negative caution', async () => {
    const service = new TariffsService(createMockRepo());
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await assert.rejects(
      async () => {
        await service.createRoomTariff({
          room_id: 'room-1',
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: -500,
          taux_tva: 20.0,
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(err.message, /ne peut pas être négatif/);
        return true;
      },
    );
  });

  it('should reject TVA rate outside 0-100%', async () => {
    const service = new TariffsService(createMockRepo());
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await assert.rejects(
      async () => {
        await service.createRoomTariff({
          room_id: 'room-1',
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 5000,
          taux_tva: 120.0, // Invalide
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(err.message, /taux de TVA/);
        return true;
      },
    );
  });

  it('should reject tariff creation when date_expiration is prior to date_effet', async () => {
    const service = new TariffsService(createMockRepo());
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await assert.rejects(
      async () => {
        await service.createRoomTariff({
          room_id: 'room-1',
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000,
          taux_tva: 20.0,
          date_effet: '2026-06-01',
          date_expiration: '2026-05-01', // Invalide
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(err.message, /date d'expiration/);
        return true;
      },
    );
  });

  // ---------------------------------------------------------------------------
  // 3. Tests Conflit d'Unicité (uq_room_tariffs_no_conflict)
  // ---------------------------------------------------------------------------

  it('should throw ConflictError if active room tariff already exists for the same profile and unit', async () => {
    const repo = createMockRepo({
      findConflictingRoomTariff: async () => sampleRoomTariff,
    });
    const service = new TariffsService(repo);
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    await assert.rejects(
      async () => {
        await service.createRoomTariff({
          room_id: 'room-uuid-1',
          user_profile_type: 'PARTICULIER_RESIDENT',
          unite_tarification: 'JOURNEE',
          prix_ht_centimes: 10000,
          taux_tva: 20.0,
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.match(err.message, /Un tarif actif existe déjà/);
        return true;
      },
    );
  });

  // ---------------------------------------------------------------------------
  // 4. Tests Résolution Temporelle et Profil
  // ---------------------------------------------------------------------------

  it('should resolve the applicable tariff for a room, profile, date and unit', async () => {
    const repo = createMockRepo({
      resolveApplicableRoomTariff: async (roomId, userProfile, dateStr, unit) => {
        assert.strictEqual(roomId, 'room-uuid-1');
        assert.strictEqual(userProfile, 'PARTICULIER_RESIDENT');
        assert.strictEqual(dateStr, '2026-07-14');
        assert.strictEqual(unit, 'JOURNEE');
        return sampleRoomTariff;
      },
    });
    const service = new TariffsService(repo);
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    const resolved = await service.resolveRoomTariff(
      'room-uuid-1',
      'PARTICULIER_RESIDENT',
      '2026-07-14',
      'JOURNEE',
    );

    assert.ok(resolved);
    assert.strictEqual(resolved.id, sampleRoomTariff.id);
    assert.strictEqual(resolved.prix_ttc_centimes, 12000);
  });

  it('should return null when no applicable tariff matches the date/profile combination', async () => {
    const repo = createMockRepo({
      resolveApplicableRoomTariff: async () => null,
    });
    const service = new TariffsService(repo);
    (service as unknown as { ensureRoomExists: (id: string) => Promise<void> }).ensureRoomExists =
      async () => {};

    const resolved = await service.resolveRoomTariff(
      'room-uuid-1',
      'PARTICULIER_EXTERIEUR',
      '2025-01-01',
      'HEURE',
    );

    assert.strictEqual(resolved, null);
  });

  // ---------------------------------------------------------------------------
  // 5. Tests Tarifs Équipements
  // ---------------------------------------------------------------------------

  it('should resolve equipment tariffs and validate TVA/TTC integrity', async () => {
    const repo = createMockRepo({
      resolveApplicableEquipmentTariff: async () => sampleEquipmentTariff,
    });
    const service = new TariffsService(repo);
    (
      service as unknown as { ensureEquipmentExists: (id: string) => Promise<void> }
    ).ensureEquipmentExists = async () => {};

    const resolved = await service.resolveEquipmentTariff(
      'equip-uuid-1',
      'ASSOCIATION_COMMUNALE',
      '2026-07-14',
      'UNITE_JOUR',
    );

    assert.ok(resolved);
    assert.strictEqual(resolved.id, sampleEquipmentTariff.id);
    assert.strictEqual(resolved.prix_ttc_centimes, 1800);
  });

  it('should deactivate an equipment tariff successfully', async () => {
    let capturedId = '';
    const repo = createMockRepo({
      deactivateEquipmentTariff: async id => {
        capturedId = id;
        return { ...sampleEquipmentTariff, id, actif: false };
      },
    });
    const service = new TariffsService(repo);

    const deactivated = await service.deactivateEquipmentTariff('et-uuid-1');
    assert.strictEqual(capturedId, 'et-uuid-1');
    assert.strictEqual(deactivated.actif, false);
  });
});
