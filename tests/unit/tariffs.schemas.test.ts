/**
 * =============================================================================
 * Tests Unitaires : Tariffs Zod Schemas
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des schémas de validation Zod du module Tarifs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  createTariffSeasonSchema,
  updateTariffSeasonSchema,
  createRoomTariffSchema,
  updateRoomTariffSchema,
  createEquipmentTariffSchema,
  updateEquipmentTariffSchema,
  seasonQuerySchema,
  roomTariffQuerySchema,
  roomTariffBatchQuerySchema,
  equipmentTariffQuerySchema,
} from '../../src/backend/modules/tariffs/tariffs.schemas';

describe('Tariffs Zod Schemas Unit Tests', () => {
  describe('createTariffSeasonSchema', () => {
    it('should validate valid season input', () => {
      const valid = {
        code: 'ETE_2026',
        libelle: 'Saison Haute Été 2026',
        date_debut: '2026-06-01',
        date_fin: '2026-08-31',
      };
      const parsed = createTariffSeasonSchema.parse(valid);
      assert.strictEqual(parsed.code, 'ETE_2026');
      assert.strictEqual(parsed.actif, true);
    });

    it('should reject invalid date format', () => {
      const invalid = {
        code: 'ETE_2026',
        libelle: 'Saison Haute Été 2026',
        date_debut: '01/06/2026', // Format incorrect
        date_fin: '2026-08-31',
      };
      assert.throws(() => createTariffSeasonSchema.parse(invalid));
    });

    it('should reject when date_fin < date_debut', () => {
      const invalid = {
        code: 'ETE_2026',
        libelle: 'Saison Haute Été 2026',
        date_debut: '2026-09-01',
        date_fin: '2026-06-01',
      };
      assert.throws(() => createTariffSeasonSchema.parse(invalid));
    });
  });

  describe('createRoomTariffSchema', () => {
    it('should accept valid room tariff input', () => {
      const valid = {
        room_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
        user_profile_type: 'PARTICULIER_RESIDENT',
        unite_tarification: 'JOURNEE',
        prix_ht_centimes: 12000,
        taux_tva: 20.0,
        prix_ttc_centimes: 14400,
        caution_centimes: 50000,
        date_effet: '2026-01-01',
      };
      const parsed = createRoomTariffSchema.parse(valid);
      assert.strictEqual(parsed.prix_ht_centimes, 12000);
      assert.strictEqual(parsed.user_profile_type, 'PARTICULIER_RESIDENT');
    });

    it('should reject invalid user profile type', () => {
      const invalid = {
        room_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
        user_profile_type: 'VIP_INDIVIDUEL', // Enum invalide
        unite_tarification: 'JOURNEE',
        prix_ht_centimes: 12000,
      };
      assert.throws(() => createRoomTariffSchema.parse(invalid));
    });

    it('should reject non-integer centimes or negative amounts', () => {
      const invalid = {
        room_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
        user_profile_type: 'PARTICULIER_RESIDENT',
        unite_tarification: 'JOURNEE',
        prix_ht_centimes: 120.5, // décimal non autorisé pour des centimes
      };
      assert.throws(() => createRoomTariffSchema.parse(invalid));
    });
  });

  describe('createEquipmentTariffSchema', () => {
    it('should accept valid equipment tariff with caution_unitaire_centimes', () => {
      const valid = {
        equipment_id: 'b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e',
        user_profile_type: 'ASSOCIATION_COMMUNALE',
        unite_tarification: 'FORFAIT_WEEKEND',
        prix_ht_centimes: 5000,
        taux_tva: 20.0,
        caution_unitaire_centimes: 10000,
      };
      const parsed = createEquipmentTariffSchema.parse(valid);
      assert.strictEqual(parsed.caution_unitaire_centimes, 10000);
      assert.strictEqual(parsed.unite_tarification, 'FORFAIT_WEEKEND');
    });

    it('should reject invalid equipment tariff unit', () => {
      const invalid = {
        equipment_id: 'b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e',
        user_profile_type: 'ASSOCIATION_COMMUNALE',
        unite_tarification: 'PAR_MOIS', // non valide pour un équipement
        prix_ht_centimes: 5000,
      };
      assert.throws(() => createEquipmentTariffSchema.parse(invalid));
    });
  });

  describe('Query schemas', () => {
    it('should parse boolean string in activesUniquement', () => {
      const parsed = seasonQuerySchema.parse({ activesUniquement: 'false' });
      assert.strictEqual(parsed.activesUniquement, false);
    });

    it('should parse room query with userProfileType and date', () => {
      const parsed = roomTariffQuerySchema.parse({
        userProfileType: 'ENTREPRISE',
        date: '2026-07-14',
      });
      assert.strictEqual(parsed.userProfileType, 'ENTREPRISE');
      assert.strictEqual(parsed.date, '2026-07-14');
    });

    it('should parse room batch query with comma-separated roomIds and userProfileTypes', () => {
      const id1 = 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d';
      const id2 = 'b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e';
      const parsed = roomTariffBatchQuerySchema.parse({
        roomIds: `${id1}, ${id2}`,
        userProfileTypes: 'PARTICULIER_RESIDENT, PARTICULIER_EXTERIEUR',
        uniteTarification: 'JOURNEE',
        date: '2026-06-15',
      });
      assert.deepStrictEqual(parsed.roomIds, [id1, id2]);
      assert.deepStrictEqual(parsed.userProfileTypes, [
        'PARTICULIER_RESIDENT',
        'PARTICULIER_EXTERIEUR',
      ]);
      assert.strictEqual(parsed.uniteTarification, 'JOURNEE');
      assert.strictEqual(parsed.date, '2026-06-15');
    });

    it('should reject invalid UUID in roomIds for batch query', () => {
      assert.throws(() =>
        roomTariffBatchQuerySchema.parse({
          roomIds: 'not-a-uuid',
        }),
      );
    });

    it('should reject invalid user profile in batch query', () => {
      const id1 = 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d';
      assert.throws(() =>
        roomTariffBatchQuerySchema.parse({
          roomIds: id1,
          userProfileTypes: 'INVALID_PROFILE',
        }),
      );
    });
  });
});
