/**
 * =============================================================================
 * PubliLoc — Module Réservations (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Validation stricte des contraintes du schéma SQL (dates, longueurs, énumérations)
 * - Validation temporelle (dateFin > dateDebut)
 * - Prise en charge transparente de la nomenclature camelCase et snake_case
 * =============================================================================
 */

import { z } from 'zod';
import { RESERVATION_NATURES, RESERVATION_STATUSES } from './reservations.types';
import { ROOM_TARIFF_UNITS, EQUIPMENT_TARIFF_UNITS } from '../tariffs/tariffs.schemas';

export const reservationNatureSchema = z.enum([
  RESERVATION_NATURES.MARIAGE,
  RESERVATION_NATURES.ANNIVERSAIRE,
  RESERVATION_NATURES.SPECTACLE,
  RESERVATION_NATURES.REUNION,
  RESERVATION_NATURES.CONGRES,
  RESERVATION_NATURES.FESTIVITE,
  RESERVATION_NATURES.AUTRE,
]);

export const reservationStatusSchema = z.enum([
  RESERVATION_STATUSES.BROUILLON,
  RESERVATION_STATUSES.EN_ATTENTE_INSTRUCTION,
  RESERVATION_STATUSES.OPTION_TEMPORAIRE,
  RESERVATION_STATUSES.VALIDEE,
  RESERVATION_STATUSES.REFUSEE,
  RESERVATION_STATUSES.ANNULEE_USAGER,
  RESERVATION_STATUSES.ANNULEE_ADMIN,
  RESERVATION_STATUSES.TERMINEE,
]);

export const roomTariffUnitSchema = z.enum(ROOM_TARIFF_UNITS);

export const equipmentTariffUnitSchema = z.enum(EQUIPMENT_TARIFF_UNITS);

/**
 * Schéma pour un créneau de salle individuel
 */
export const createReservationRoomSchema = z
  .preprocess(
    (val: any) => {
      if (!val || typeof val !== 'object') return val;
      return {
        roomId: val.roomId ?? val.room_id,
        dateDebut: val.dateDebut ?? val.date_debut,
        dateFin: val.dateFin ?? val.date_fin,
        uniteTarification: val.uniteTarification ?? val.unite_tarification ?? 'JOURNEE',
      };
    },
    z.object({
      roomId: z.string().uuid("L'identifiant de la salle doit être un UUID valide"),
      dateDebut: z.string().refine(val => !isNaN(Date.parse(val)), {
        message: 'La date de début doit être une date valide au format ISO-8601',
      }),
      dateFin: z.string().refine(val => !isNaN(Date.parse(val)), {
        message: 'La date de fin doit être une date valide au format ISO-8601',
      }),
      uniteTarification: roomTariffUnitSchema.optional().default('JOURNEE'),
    }),
  )
  .refine(data => new Date(data.dateFin).getTime() > new Date(data.dateDebut).getTime(), {
    message: 'La date de fin doit être strictement postérieure à la date de début',
    path: ['dateFin'],
  });

/**
 * Schéma pour un équipement associé
 */
export const createReservationEquipmentSchema = z
  .preprocess(
    (val: any) => {
      if (!val || typeof val !== 'object') return val;
      return {
        equipmentId: val.equipmentId ?? val.equipment_id,
        quantite: val.quantite,
        dateDebut: val.dateDebut ?? val.date_debut,
        dateFin: val.dateFin ?? val.date_fin,
        uniteTarification: val.uniteTarification ?? val.unite_tarification ?? 'UNITE_JOUR',
      };
    },
    z.object({
      equipmentId: z.string().uuid("L'identifiant du matériel doit être un UUID valide"),
      quantite: z
        .number({ message: 'La quantité doit être un nombre' })
        .int('La quantité doit être un nombre entier')
        .positive('La quantité doit être strictement supérieure à 0'),
      dateDebut: z
        .string()
        .refine(val => !isNaN(Date.parse(val)), {
          message: 'La date de début doit être une date valide au format ISO-8601',
        })
        .optional(),
      dateFin: z
        .string()
        .refine(val => !isNaN(Date.parse(val)), {
          message: 'La date de fin doit être une date valide au format ISO-8601',
        })
        .optional(),
      uniteTarification: equipmentTariffUnitSchema.optional().default('UNITE_JOUR'),
    }),
  )
  .refine(
    data => {
      if (data.dateDebut && data.dateFin) {
        return new Date(data.dateFin).getTime() > new Date(data.dateDebut).getTime();
      }
      return true;
    },
    {
      message: 'La date de fin de location du matériel doit être postérieure à la date de début',
      path: ['dateFin'],
    },
  );

export const recurrenceFrequencySchema = z.enum(['HEBDOMADAIRE', 'MENSUELLE']);

export const recurrenceConflictModeSchema = z
  .enum(['IGNORER_CONFLITS', 'TOUT_OU_RIEN'])
  .default('IGNORER_CONFLITS');

export const recurrenceSchema = z
  .object({
    frequence: recurrenceFrequencySchema,
    intervalle: z
      .number({ message: "L'intervalle doit être un nombre entier" })
      .int()
      .min(1, "L'intervalle doit être au minimum 1")
      .max(52, "L'intervalle ne peut dépasser 52")
      .optional()
      .default(1),
    dateFinSerie: z
      .string()
      .refine(val => !isNaN(Date.parse(val)), {
        message: 'La date de fin de série doit être une date valide au format ISO-8601',
      })
      .optional(),
    nombreOccurrences: z
      .number({ message: 'Le nombre d’occurrences doit être un entier' })
      .int()
      .min(2, 'Une série récurrente doit comporter au moins 2 occurrences')
      .max(104, 'Une série ne peut excéder 104 occurrences')
      .optional(),
    modeConflit: recurrenceConflictModeSchema.optional().default('IGNORER_CONFLITS'),
  })
  .refine(data => Boolean(data.dateFinSerie || data.nombreOccurrences), {
    message:
      'Une date de fin de série ou un nombre d’occurrences doit être renseigné pour définir la limite de la récurrence.',
    path: ['dateFinSerie'],
  });

export const cancelSeriesSchema = z.object({
  motifAnnulation: z
    .string()
    .trim()
    .max(500, "Le motif d'annulation ne peut dépasser 500 caractères")
    .optional(),
  aPartirDeDate: z
    .string()
    .refine(val => !isNaN(Date.parse(val)), {
      message: 'La date de référence doit être valide au format ISO-8601',
    })
    .optional(),
});

export const refuseSeriesSchema = z.object({
  motifRefus: z
    .string({ message: 'Le motif de refus est obligatoire' })
    .trim()
    .min(3, 'Le motif de refus doit comporter au moins 3 caractères')
    .max(500, 'Le motif de refus ne peut pas dépasser 500 caractères'),
});

/**
 * Schéma de création d'une nouvelle réservation
 */
export const createReservationSchema = z.preprocess(
  (val: any) => {
    if (!val || typeof val !== 'object') return val;
    return {
      titreEvenement: val.titreEvenement ?? val.titre_evenement,
      natureEvenement: val.natureEvenement ?? val.nature_evenement,
      nombrePersonnesAttendu: val.nombrePersonnesAttendu ?? val.nombre_personnes_attendu,
      creneaux: val.creneaux ?? val.rooms,
      equipements: val.equipements ?? val.equipments ?? [],
      recurrence: val.recurrence,
    };
  },
  z.object({
    titreEvenement: z
      .string({ message: "Le titre de l'événement est obligatoire" })
      .trim()
      .min(3, "Le titre de l'événement doit comporter au moins 3 caractères")
      .max(200, "Le titre de l'événement ne peut dépasser 200 caractères"),
    natureEvenement: reservationNatureSchema,
    nombrePersonnesAttendu: z
      .number({ message: 'Le nombre de personnes doit être un nombre entier' })
      .int('Le nombre de personnes doit être un entier')
      .positive('Le nombre de personnes doit être strictement supérieur à 0')
      .optional(),
    creneaux: z
      .array(createReservationRoomSchema, {
        message: 'Au moins un créneau de salle doit être réservé',
      })
      .min(1, 'Au moins un créneau de salle doit être réservé'),
    equipements: z.array(createReservationEquipmentSchema).optional().default([]),
    recurrence: recurrenceSchema.optional(),
  }),
);

/**
 * Schéma de requête pour le listing et le filtrage des réservations
 * Supporte le filtrage par usager, statut, pagination et bornes de période (dateDebut / dateFin)
 */
export const reservationQuerySchema = z
  .preprocess(
    (data: any) => {
      if (data && typeof data === 'object') {
        const dateDebut = data.dateDebut ?? data.date_debut;
        const dateFin = data.dateFin ?? data.date_fin;
        const limit = data.limit !== undefined ? data.limit : dateDebut || dateFin ? 100 : 20;
        return {
          ...data,
          userId: data.userId ?? data.user_id,
          dateDebut,
          dateFin,
          limit,
        };
      }
      return data;
    },
    z.object({
      userId: z.string().uuid("L'identifiant usager doit être un UUID valide").optional(),
      statut: reservationStatusSchema.optional(),
      dateDebut: z
        .string()
        .refine(val => !isNaN(Date.parse(val)), {
          message: 'La date de début doit être une date valide au format ISO-8601 ou AAAA-MM-JJ',
        })
        .optional(),
      dateFin: z
        .string()
        .refine(val => !isNaN(Date.parse(val)), {
          message: 'La date de fin doit être une date valide au format ISO-8601 ou AAAA-MM-JJ',
        })
        .optional(),
      page: z.coerce.number().int().positive().optional().default(1),
      limit: z.coerce.number().int().positive().max(100).optional().default(20),
    }),
  )
  .refine(
    data => {
      if (data.dateDebut && data.dateFin) {
        return new Date(data.dateFin).getTime() >= new Date(data.dateDebut).getTime();
      }
      return true;
    },
    {
      message: 'La date de fin de période doit être postérieure ou égale à la date de début',
      path: ['dateFin'],
    },
  );

export type ReservationQueryDTO = z.infer<typeof reservationQuerySchema>;

/**
 * Schéma de validation pour le refus d'une réservation par un gestionnaire
 * Exige motifRefus (ou motif_refus) non vide
 */
export const refuserReservationSchema = z.preprocess(
  (data: any) => {
    if (data && typeof data === 'object') {
      return {
        motifRefus: data.motifRefus ?? data.motif_refus,
      };
    }
    return data;
  },
  z.object({
    motifRefus: z
      .string({ message: 'Le motif de refus est obligatoire' })
      .trim()
      .min(1, 'Le motif de refus ne peut pas être vide')
      .max(1000, 'Le motif de refus ne peut pas dépasser 1000 caractères'),
  }),
);

/**
 * Schéma de validation pour l'annulation d'une réservation par l'usager propriétaire
 * motifAnnulation (ou motif_annulation) est optionnel et plafonné à 1000 caractères
 */
export const annulerReservationSchema = z.preprocess(
  (data: any) => {
    if (data && typeof data === 'object') {
      const val = data.motifAnnulation ?? data.motif_annulation;
      return {
        motifAnnulation: val !== undefined ? val : undefined,
      };
    }
    return {};
  },
  z.object({
    motifAnnulation: z
      .string()
      .trim()
      .max(1000, "Le motif d'annulation ne peut pas dépasser 1000 caractères")
      .optional()
      .nullable(),
  }),
);

export type AnnulerReservationDTO = z.infer<typeof annulerReservationSchema>;

/**
 * Schéma de validation pour les paramètres de requête de l'indicateur financier des revenus
 */
export const reservationRevenusQuerySchema = z
  .object({
    dateDebut: z.string().optional(),
    date_debut: z.string().optional(),
    dateFin: z.string().optional(),
    date_fin: z.string().optional(),
  })
  .transform(data => ({
    dateDebut: data.dateDebut ?? data.date_debut,
    dateFin: data.dateFin ?? data.date_fin,
  }));

export type ReservationRevenusQueryDTO = z.infer<typeof reservationRevenusQuerySchema>;
