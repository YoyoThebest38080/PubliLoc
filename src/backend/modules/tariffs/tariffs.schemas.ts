/**
 * =============================================================================
 * PubliLoc — Module Tarification (Schémas de validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Schéma relationnel 001_initial_schema.sql
 * - Cohérence TVA (0 <= taux <= 100)
 * - Dates au format YYYY-MM-DD
 * - Contrôle date_fin >= date_debut et date_expiration >= date_effet
 * =============================================================================
 */

import { z } from 'zod';
import { UserProfileType, RoomTariffUnit, EquipmentTariffUnit } from './tariffs.types';

export const USER_PROFILE_TYPES = [
  'PARTICULIER_RESIDENT',
  'PARTICULIER_EXTERIEUR',
  'ASSOCIATION_COMMUNALE',
  'ASSOCIATION_EXTERIEURE',
  'ENTREPRISE',
] as const satisfies readonly UserProfileType[];

export const ROOM_TARIFF_UNITS = [
  'HEURE',
  'DEMI_JOURNEE',
  'JOURNEE',
  'WEEKEND',
  'FORFAIT_EVENEMENT',
] as const satisfies readonly RoomTariffUnit[];

export const EQUIPMENT_TARIFF_UNITS = [
  'UNITE_JOUR',
  'FORFAIT_WEEKEND',
  'FORFAIT_EVENEMENT',
] as const satisfies readonly EquipmentTariffUnit[];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Helper pour parser et valider les formats de date YYYY-MM-DD
export const dateStringSchema = z
  .string({ error: 'La date doit être une chaîne au format YYYY-MM-DD' })
  .regex(DATE_REGEX, 'La date doit respecter le format ISO AAAA-MM-JJ (ex: 2026-06-15)');

// -----------------------------------------------------------------------------
// 1. Schémas pour les Saisons Tarifaires (tariff_seasons)
// -----------------------------------------------------------------------------

export const createTariffSeasonSchema = z
  .object({
    code: z
      .string({ error: 'Le code de la saison est obligatoire' })
      .min(1, 'Le code ne peut pas être vide')
      .max(50, 'Le code ne peut excéder 50 caractères')
      .trim(),
    libelle: z
      .string({ error: 'Le libellé de la saison est obligatoire' })
      .min(1, 'Le libellé ne peut pas être vide')
      .max(100, 'Le libellé ne peut excéder 100 caractères')
      .trim(),
    date_debut: dateStringSchema.optional(),
    dateDebut: dateStringSchema.optional(),
    date_fin: dateStringSchema.optional(),
    dateFin: dateStringSchema.optional(),
    actif: z.boolean().optional().default(true),
  })
  .refine(
    data => {
      const debut = data.date_debut || data.dateDebut;
      return !!debut;
    },
    { message: 'La date de début de saison est obligatoire', path: ['date_debut'] },
  )
  .refine(
    data => {
      const fin = data.date_fin || data.dateFin;
      return !!fin;
    },
    { message: 'La date de fin de saison est obligatoire', path: ['date_fin'] },
  )
  .refine(
    data => {
      const debut = data.date_debut || data.dateDebut;
      const fin = data.date_fin || data.dateFin;
      if (!debut || !fin) return true;
      return fin >= debut;
    },
    {
      message: 'La date de fin de saison doit être postérieure ou égale à la date de début',
      path: ['date_fin'],
    },
  );

export const updateTariffSeasonSchema = z
  .object({
    code: z.string().min(1).max(50).trim().optional(),
    libelle: z.string().min(1).max(100).trim().optional(),
    date_debut: dateStringSchema.optional(),
    dateDebut: dateStringSchema.optional(),
    date_fin: dateStringSchema.optional(),
    dateFin: dateStringSchema.optional(),
    actif: z.boolean().optional(),
  })
  .refine(
    data => {
      const debut = data.date_debut || data.dateDebut;
      const fin = data.date_fin || data.dateFin;
      if (debut && fin) {
        return fin >= debut;
      }
      return true;
    },
    {
      message: 'La date de fin de saison doit être postérieure ou égale à la date de début',
      path: ['date_fin'],
    },
  );

export const seasonQuerySchema = z.object({
  activesUniquement: z
    .string()
    .optional()
    .transform(val => (val === undefined ? true : val !== 'false')),
  search: z.string().trim().optional(),
});

// -----------------------------------------------------------------------------
// 2. Schémas pour les Tarifs Salles (room_tariffs)
// -----------------------------------------------------------------------------

export const createRoomTariffSchema = z
  .object({
    room_id: z.string().uuid('Identifiant de salle invalide').optional(),
    roomId: z.string().uuid('Identifiant de salle invalide').optional(),
    user_profile_type: z.enum(USER_PROFILE_TYPES, { error: 'Profil usager invalide' }).optional(),
    userProfileType: z.enum(USER_PROFILE_TYPES, { error: 'Profil usager invalide' }).optional(),
    season_id: z.string().uuid('Identifiant de saison invalide').optional().nullable(),
    seasonId: z.string().uuid('Identifiant de saison invalide').optional().nullable(),
    unite_tarification: z
      .enum(ROOM_TARIFF_UNITS, { error: 'Unité de tarification de salle invalide' })
      .optional(),
    uniteTarification: z
      .enum(ROOM_TARIFF_UNITS, { error: 'Unité de tarification de salle invalide' })
      .optional(),
    prix_ht_centimes: z.coerce
      .number()
      .int('Le prix HT doit être un entier en centimes')
      .min(0, 'Le prix HT ne peut pas être négatif')
      .optional(),
    prixHtCentimes: z.coerce
      .number()
      .int('Le prix HT doit être un entier en centimes')
      .min(0, 'Le prix HT ne peut pas être négatif')
      .optional(),
    taux_tva: z.coerce
      .number()
      .min(0, 'Le taux de TVA ne peut être négatif')
      .max(100, 'Le taux de TVA ne peut excéder 100%')
      .optional()
      .default(20.0),
    tauxTva: z.coerce
      .number()
      .min(0, 'Le taux de TVA ne peut être négatif')
      .max(100, 'Le taux de TVA ne peut excéder 100%')
      .optional(),
    prix_ttc_centimes: z.coerce
      .number()
      .int('Le prix TTC doit être un entier en centimes')
      .min(0)
      .optional(),
    prixTtcCentimes: z.coerce
      .number()
      .int('Le prix TTC doit être un entier en centimes')
      .min(0)
      .optional(),
    caution_centimes: z.coerce
      .number()
      .int('La caution doit être un entier en centimes')
      .min(0)
      .optional()
      .default(0),
    cautionCentimes: z.coerce
      .number()
      .int('La caution doit être un entier en centimes')
      .min(0)
      .optional(),
    date_effet: dateStringSchema.optional(),
    dateEffet: dateStringSchema.optional(),
    date_expiration: dateStringSchema.optional().nullable(),
    dateExpiration: dateStringSchema.optional().nullable(),
    actif: z.boolean().optional().default(true),
  })
  .refine(data => !!(data.room_id || data.roomId), {
    message: 'La salle (room_id) est obligatoire',
    path: ['room_id'],
  })
  .refine(data => !!(data.user_profile_type || data.userProfileType), {
    message: 'Le profil usager est obligatoire',
    path: ['user_profile_type'],
  })
  .refine(data => !!(data.unite_tarification || data.uniteTarification), {
    message: "L'unité de tarification est obligatoire",
    path: ['unite_tarification'],
  })
  .refine(data => data.prix_ht_centimes !== undefined || data.prixHtCentimes !== undefined, {
    message: 'Le prix HT en centimes est obligatoire',
    path: ['prix_ht_centimes'],
  })
  .refine(
    data => {
      const effet = data.date_effet || data.dateEffet;
      const expiration = data.date_expiration || data.dateExpiration;
      if (effet && expiration) {
        return expiration >= effet;
      }
      return true;
    },
    {
      message: "La date d'expiration doit être postérieure ou égale à la date d'effet",
      path: ['date_expiration'],
    },
  );

export const updateRoomTariffSchema = z
  .object({
    user_profile_type: z.enum(USER_PROFILE_TYPES).optional(),
    userProfileType: z.enum(USER_PROFILE_TYPES).optional(),
    season_id: z.string().uuid().optional().nullable(),
    seasonId: z.string().uuid().optional().nullable(),
    unite_tarification: z.enum(ROOM_TARIFF_UNITS).optional(),
    uniteTarification: z.enum(ROOM_TARIFF_UNITS).optional(),
    prix_ht_centimes: z.coerce.number().int().min(0).optional(),
    prixHtCentimes: z.coerce.number().int().min(0).optional(),
    taux_tva: z.coerce.number().min(0).max(100).optional(),
    tauxTva: z.coerce.number().min(0).max(100).optional(),
    prix_ttc_centimes: z.coerce.number().int().min(0).optional(),
    prixTtcCentimes: z.coerce.number().int().min(0).optional(),
    caution_centimes: z.coerce.number().int().min(0).optional(),
    cautionCentimes: z.coerce.number().int().min(0).optional(),
    date_effet: dateStringSchema.optional(),
    dateEffet: dateStringSchema.optional(),
    date_expiration: dateStringSchema.optional().nullable(),
    dateExpiration: dateStringSchema.optional().nullable(),
    actif: z.boolean().optional(),
  })
  .refine(
    data => {
      const effet = data.date_effet || data.dateEffet;
      const expiration = data.date_expiration || data.dateExpiration;
      if (effet && expiration) {
        return expiration >= effet;
      }
      return true;
    },
    {
      message: "La date d'expiration doit être postérieure ou égale à la date d'effet",
      path: ['date_expiration'],
    },
  );

export const roomTariffQuerySchema = z.object({
  userProfileType: z.enum(USER_PROFILE_TYPES).optional(),
  user_profile_type: z.enum(USER_PROFILE_TYPES).optional(),
  profil: z.enum(USER_PROFILE_TYPES).optional(),
  date: dateStringSchema.optional(),
  uniteTarification: z.enum(ROOM_TARIFF_UNITS).optional(),
  unite_tarification: z.enum(ROOM_TARIFF_UNITS).optional(),
  activesUniquement: z
    .string()
    .optional()
    .transform(val => (val === undefined ? true : val !== 'false')),
});

export const roomTariffBatchQuerySchema = z.object({
  roomIds: z
    .string({ error: 'roomIds est obligatoire' })
    .min(1, 'roomIds ne peut pas être vide')
    .transform(val =>
      val
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    )
    .refine(ids => ids.length > 0, 'Au moins un roomId est requis')
    .refine(
      ids => ids.every(id => z.string().uuid().safeParse(id).success),
      'Tous les roomIds doivent être des UUID valides',
    ),
  userProfileTypes: z
    .string()
    .optional()
    .transform(val =>
      val
        ? val
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        : [],
    )
    .refine(
      types => types.every(t => (USER_PROFILE_TYPES as readonly string[]).includes(t)),
      'Un ou plusieurs userProfileTypes sont invalides',
    )
    .transform(types => (types.length > 0 ? (types as UserProfileType[]) : undefined)),
  uniteTarification: z.enum(ROOM_TARIFF_UNITS).optional(),
  date: dateStringSchema.optional(),
});

// -----------------------------------------------------------------------------
// 3. Schémas pour les Tarifs Matériel & Équipements (equipment_tariffs)
// -----------------------------------------------------------------------------

export const createEquipmentTariffSchema = z
  .object({
    equipment_id: z.string().uuid('Identifiant de matériel invalide').optional(),
    equipmentId: z.string().uuid('Identifiant de matériel invalide').optional(),
    user_profile_type: z.enum(USER_PROFILE_TYPES, { error: 'Profil usager invalide' }).optional(),
    userProfileType: z.enum(USER_PROFILE_TYPES, { error: 'Profil usager invalide' }).optional(),
    season_id: z.string().uuid('Identifiant de saison invalide').optional().nullable(),
    seasonId: z.string().uuid('Identifiant de saison invalide').optional().nullable(),
    unite_tarification: z
      .enum(EQUIPMENT_TARIFF_UNITS, { error: 'Unité de tarification de matériel invalide' })
      .optional(),
    uniteTarification: z
      .enum(EQUIPMENT_TARIFF_UNITS, { error: 'Unité de tarification de matériel invalide' })
      .optional(),
    prix_ht_centimes: z.coerce
      .number()
      .int('Le prix HT doit être un entier en centimes')
      .min(0, 'Le prix HT ne peut pas être négatif')
      .optional(),
    prixHtCentimes: z.coerce
      .number()
      .int('Le prix HT doit être un entier en centimes')
      .min(0, 'Le prix HT ne peut pas être négatif')
      .optional(),
    taux_tva: z.coerce
      .number()
      .min(0, 'Le taux de TVA ne peut être négatif')
      .max(100, 'Le taux de TVA ne peut excéder 100%')
      .optional()
      .default(20.0),
    tauxTva: z.coerce
      .number()
      .min(0, 'Le taux de TVA ne peut être négatif')
      .max(100, 'Le taux de TVA ne peut excéder 100%')
      .optional(),
    prix_ttc_centimes: z.coerce
      .number()
      .int('Le prix TTC doit être un entier en centimes')
      .min(0)
      .optional(),
    prixTtcCentimes: z.coerce
      .number()
      .int('Le prix TTC doit être un entier en centimes')
      .min(0)
      .optional(),
    caution_unitaire_centimes: z.coerce
      .number()
      .int('La caution unitaire doit être un entier en centimes')
      .min(0)
      .optional()
      .default(0),
    cautionUnitaireCentimes: z.coerce
      .number()
      .int('La caution unitaire doit être un entier en centimes')
      .min(0)
      .optional(),
    date_effet: dateStringSchema.optional(),
    dateEffet: dateStringSchema.optional(),
    date_expiration: dateStringSchema.optional().nullable(),
    dateExpiration: dateStringSchema.optional().nullable(),
    actif: z.boolean().optional().default(true),
  })
  .refine(data => !!(data.equipment_id || data.equipmentId), {
    message: 'Le matériel (equipment_id) est obligatoire',
    path: ['equipment_id'],
  })
  .refine(data => !!(data.user_profile_type || data.userProfileType), {
    message: 'Le profil usager est obligatoire',
    path: ['user_profile_type'],
  })
  .refine(data => !!(data.unite_tarification || data.uniteTarification), {
    message: "L'unité de tarification est obligatoire",
    path: ['unite_tarification'],
  })
  .refine(data => data.prix_ht_centimes !== undefined || data.prixHtCentimes !== undefined, {
    message: 'Le prix HT en centimes est obligatoire',
    path: ['prix_ht_centimes'],
  })
  .refine(
    data => {
      const effet = data.date_effet || data.dateEffet;
      const expiration = data.date_expiration || data.dateExpiration;
      if (effet && expiration) {
        return expiration >= effet;
      }
      return true;
    },
    {
      message: "La date d'expiration doit être postérieure ou égale à la date d'effet",
      path: ['date_expiration'],
    },
  );

export const updateEquipmentTariffSchema = z
  .object({
    user_profile_type: z.enum(USER_PROFILE_TYPES).optional(),
    userProfileType: z.enum(USER_PROFILE_TYPES).optional(),
    season_id: z.string().uuid().optional().nullable(),
    seasonId: z.string().uuid().optional().nullable(),
    unite_tarification: z.enum(EQUIPMENT_TARIFF_UNITS).optional(),
    uniteTarification: z.enum(EQUIPMENT_TARIFF_UNITS).optional(),
    prix_ht_centimes: z.coerce.number().int().min(0).optional(),
    prixHtCentimes: z.coerce.number().int().min(0).optional(),
    taux_tva: z.coerce.number().min(0).max(100).optional(),
    tauxTva: z.coerce.number().min(0).max(100).optional(),
    prix_ttc_centimes: z.coerce.number().int().min(0).optional(),
    prixTtcCentimes: z.coerce.number().int().min(0).optional(),
    caution_unitaire_centimes: z.coerce.number().int().min(0).optional(),
    cautionUnitaireCentimes: z.coerce.number().int().min(0).optional(),
    date_effet: dateStringSchema.optional(),
    dateEffet: dateStringSchema.optional(),
    date_expiration: dateStringSchema.optional().nullable(),
    dateExpiration: dateStringSchema.optional().nullable(),
    actif: z.boolean().optional(),
  })
  .refine(
    data => {
      const effet = data.date_effet || data.dateEffet;
      const expiration = data.date_expiration || data.dateExpiration;
      if (effet && expiration) {
        return expiration >= effet;
      }
      return true;
    },
    {
      message: "La date d'expiration doit être postérieure ou égale à la date d'effet",
      path: ['date_expiration'],
    },
  );

export const equipmentTariffQuerySchema = z.object({
  userProfileType: z.enum(USER_PROFILE_TYPES).optional(),
  user_profile_type: z.enum(USER_PROFILE_TYPES).optional(),
  profil: z.enum(USER_PROFILE_TYPES).optional(),
  date: dateStringSchema.optional(),
  uniteTarification: z.enum(EQUIPMENT_TARIFF_UNITS).optional(),
  unite_tarification: z.enum(EQUIPMENT_TARIFF_UNITS).optional(),
  activesUniquement: z
    .string()
    .optional()
    .transform(val => (val === undefined ? true : val !== 'false')),
});
