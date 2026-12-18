/**
 * =============================================================================
 * PubliLoc — Module Matériel & Équipements (Schémas de validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier et contraintes alignées sur le schéma PostgreSQL 001_initial_schema.sql :
 * - Code unique (max 50 chars)
 * - Nom (max 150 chars)
 * - Catégories autorisées : MOBILIER, AUDIOVISUEL, CUISINE, SCENIQUE, AUTRE
 * - Quantité stock >= 0
 * - Quantité maintenance > 0
 * - Statut maintenance : EN_COURS, RESOLUE, REFORME_DEFINITIVE
 * =============================================================================
 */

import { z } from 'zod';
import { EquipmentCategory, EquipmentMaintenanceStatus } from './equipment.types';

export const EQUIPMENT_CATEGORIES = [
  'MOBILIER',
  'AUDIOVISUEL',
  'CUISINE',
  'SCENIQUE',
  'AUTRE',
] as const satisfies readonly EquipmentCategory[];

export const EQUIPMENT_MAINTENANCE_STATUSES = [
  'EN_COURS',
  'RESOLUE',
  'REFORME_DEFINITIVE',
] as const satisfies readonly EquipmentMaintenanceStatus[];

export const createEquipmentSchema = z
  .object({
    code: z
      .string({ error: 'Le code du matériel est obligatoire' })
      .min(1, 'Le code du matériel ne peut être vide')
      .max(50, 'Le code ne peut excéder 50 caractères')
      .trim(),
    nom: z
      .string({ error: 'Le nom du matériel est obligatoire' })
      .min(1, 'Le nom du matériel ne peut être vide')
      .max(150, 'Le nom ne peut excéder 150 caractères')
      .trim(),
    description: z.string().optional().nullable(),
    categorie: z.enum(EQUIPMENT_CATEGORIES, {
      error: 'La catégorie doit être parmi : MOBILIER, AUDIOVISUEL, CUISINE, SCENIQUE, AUTRE',
    }),
    quantite_stock: z.coerce
      .number()
      .int('La quantité en stock doit être un entier')
      .min(0, 'La quantité en stock doit être positive ou nulle')
      .optional(),
    quantiteStock: z.coerce
      .number()
      .int('La quantité en stock doit être un entier')
      .min(0, 'La quantité en stock doit être positive ou nulle')
      .optional(),
    default_room_id: z
      .string()
      .uuid('Identifiant de salle par défaut invalide')
      .optional()
      .nullable(),
    defaultRoomId: z
      .string()
      .uuid('Identifiant de salle par défaut invalide')
      .optional()
      .nullable(),
    caution_unitaire_centimes: z.coerce
      .number()
      .int('La caution doit être un montant entier en centimes')
      .min(0, 'La caution unitaire doit être positive ou nulle')
      .default(0)
      .optional(),
    cautionUnitaireCentimes: z.coerce
      .number()
      .int('La caution doit être un montant entier en centimes')
      .min(0, 'La caution unitaire doit être positive ou nulle')
      .optional(),
    actif: z.boolean().default(true).optional(),
  })
  .transform(data => {
    const quantite = data.quantite_stock ?? data.quantiteStock;
    if (quantite === undefined) {
      throw new z.ZodError([
        {
          code: z.ZodIssueCode.custom,
          path: ['quantite_stock'],
          message: 'La quantité en stock est obligatoire et doit être supérieure ou égale à 0',
        },
      ]);
    }

    return {
      code: data.code,
      nom: data.nom,
      description: data.description ?? null,
      categorie: data.categorie,
      quantite_stock: quantite,
      default_room_id: data.default_room_id ?? data.defaultRoomId ?? null,
      caution_unitaire_centimes:
        data.caution_unitaire_centimes ?? data.cautionUnitaireCentimes ?? 0,
      actif: data.actif ?? true,
    };
  });

export const updateEquipmentSchema = z
  .object({
    code: z.string().min(1).max(50).trim().optional(),
    nom: z.string().min(1).max(150).trim().optional(),
    description: z.string().optional().nullable(),
    categorie: z.enum(EQUIPMENT_CATEGORIES).optional(),
    quantite_stock: z.coerce
      .number()
      .int()
      .min(0, 'La quantité en stock doit être positive ou nulle')
      .optional(),
    quantiteStock: z.coerce
      .number()
      .int()
      .min(0, 'La quantité en stock doit être positive ou nulle')
      .optional(),
    default_room_id: z.string().uuid().optional().nullable(),
    defaultRoomId: z.string().uuid().optional().nullable(),
    caution_unitaire_centimes: z.coerce
      .number()
      .int()
      .min(0, 'La caution unitaire doit être positive ou nulle')
      .optional(),
    cautionUnitaireCentimes: z.coerce
      .number()
      .int()
      .min(0, 'La caution unitaire doit être positive ou nulle')
      .optional(),
    actif: z.boolean().optional(),
  })
  .transform(data => {
    const result: Record<string, unknown> = {};

    if (data.code !== undefined) result.code = data.code;
    if (data.nom !== undefined) result.nom = data.nom;
    if (data.description !== undefined) result.description = data.description;
    if (data.categorie !== undefined) result.categorie = data.categorie;
    if (data.quantite_stock !== undefined || data.quantiteStock !== undefined) {
      result.quantite_stock = data.quantite_stock ?? data.quantiteStock;
    }
    if (data.default_room_id !== undefined || data.defaultRoomId !== undefined) {
      result.default_room_id = data.default_room_id ?? data.defaultRoomId;
    }
    if (
      data.caution_unitaire_centimes !== undefined ||
      data.cautionUnitaireCentimes !== undefined
    ) {
      result.caution_unitaire_centimes =
        data.caution_unitaire_centimes ?? data.cautionUnitaireCentimes;
    }
    if (data.actif !== undefined) result.actif = data.actif;

    return result;
  });

export const equipmentQuerySchema = z.object({
  activesUniquement: z
    .preprocess(val => {
      if (val === 'true' || val === true) return true;
      if (val === 'false' || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
  actifOnly: z
    .preprocess(val => {
      if (val === 'true' || val === true) return true;
      if (val === 'false' || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
  actif: z
    .preprocess(val => {
      if (val === 'true' || val === true) return true;
      if (val === 'false' || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
  etat: z.string().optional(),
  categorie: z.enum(EQUIPMENT_CATEGORIES).optional(),
  search: z.string().max(100).optional(),
  defaultRoomId: z.string().uuid().optional(),
  default_room_id: z.string().uuid().optional(),
});

export const createMaintenanceSchema = z
  .object({
    quantite: z.coerce
      .number({ error: 'La quantité immobilisée est obligatoire' })
      .int('La quantité doit être un entier')
      .positive('La quantité immobilisée doit être strictement supérieure à 0'),
    motif: z
      .string({ error: 'Le motif de la maintenance est obligatoire' })
      .min(1, 'Le motif de la maintenance ne peut être vide')
      .max(1000, 'Le motif ne peut excéder 1000 caractères')
      .trim(),
    date_debut: z.coerce.date().optional(),
    dateDebut: z.coerce.date().optional(),
    date_fin: z.coerce.date().optional().nullable(),
    dateFin: z.coerce.date().optional().nullable(),
    statut: z.enum(EQUIPMENT_MAINTENANCE_STATUSES).default('EN_COURS').optional(),
  })
  .transform(data => {
    const debut = data.date_debut ?? data.dateDebut ?? new Date();
    const fin = data.date_fin ?? data.dateFin ?? null;

    if (fin && debut && fin < debut) {
      throw new z.ZodError([
        {
          code: z.ZodIssueCode.custom,
          path: ['date_fin'],
          message: 'La date de fin de maintenance ne peut être antérieure à la date de début',
        },
      ]);
    }

    return {
      quantite: data.quantite,
      motif: data.motif,
      date_debut: debut,
      date_fin: fin,
      statut: data.statut ?? 'EN_COURS',
    };
  });

export const updateMaintenanceSchema = z
  .object({
    quantite: z.coerce
      .number()
      .int()
      .positive('La quantité immobilisée doit être strictement positive')
      .optional(),
    motif: z.string().min(1).max(1000).trim().optional(),
    date_debut: z.coerce.date().optional(),
    dateDebut: z.coerce.date().optional(),
    date_fin: z.coerce.date().optional().nullable(),
    dateFin: z.coerce.date().optional().nullable(),
    statut: z.enum(EQUIPMENT_MAINTENANCE_STATUSES).optional(),
  })
  .transform(data => {
    const result: Record<string, unknown> = {};

    if (data.quantite !== undefined) result.quantite = data.quantite;
    if (data.motif !== undefined) result.motif = data.motif;
    if (data.date_debut !== undefined || data.dateDebut !== undefined) {
      result.date_debut = data.date_debut ?? data.dateDebut;
    }
    if (data.date_fin !== undefined || data.dateFin !== undefined) {
      result.date_fin = data.date_fin ?? data.dateFin;
    }
    if (data.statut !== undefined) result.statut = data.statut;

    return result;
  });

export const closeMaintenanceSchema = z
  .object({
    statut: z.enum(['RESOLUE', 'REFORME_DEFINITIVE']).default('RESOLUE').optional(),
    date_fin: z.coerce.date().optional(),
    dateFin: z.coerce.date().optional(),
    motif: z.string().max(1000).trim().optional(),
  })
  .transform(data => ({
    statut: data.statut ?? ('RESOLUE' as const),
    date_fin: data.date_fin ?? data.dateFin ?? new Date(),
    motif: data.motif,
  }));
