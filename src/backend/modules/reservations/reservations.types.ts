/**
 * =============================================================================
 * PubliLoc — Module Réservations (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Schéma SQL PostgreSQL 001_initial_schema.sql (tables reservations, reservation_rooms, reservation_equipments)
 * - Statut initial obligatoire : EN_ATTENTE_INSTRUCTION
 * - Intégrité financière en centimes entiers (HT, TTC, Cautions)
 * =============================================================================
 */

import { UserProfileType, RoomTariffUnit, EquipmentTariffUnit } from '../tariffs/tariffs.types';

export const RESERVATION_STATUSES = {
  BROUILLON: 'BROUILLON',
  EN_ATTENTE_INSTRUCTION: 'EN_ATTENTE_INSTRUCTION',
  OPTION_TEMPORAIRE: 'OPTION_TEMPORAIRE',
  VALIDEE: 'VALIDEE',
  REFUSEE: 'REFUSEE',
  ANNULEE_USAGER: 'ANNULEE_USAGER',
  ANNULEE_ADMIN: 'ANNULEE_ADMIN',
  TERMINEE: 'TERMINEE',
} as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[keyof typeof RESERVATION_STATUSES];

export const RESERVATION_NATURES = {
  MARIAGE: 'MARIAGE',
  ANNIVERSAIRE: 'ANNIVERSAIRE',
  SPECTACLE: 'SPECTACLE',
  REUNION: 'REUNION',
  CONGRES: 'CONGRES',
  FESTIVITE: 'FESTIVITE',
  AUTRE: 'AUTRE',
} as const;

export type ReservationNature = (typeof RESERVATION_NATURES)[keyof typeof RESERVATION_NATURES];

export const PAYMENT_STATUSES = {
  EN_ATTENTE: 'EN_ATTENTE',
  ACOMPTE_REGLE: 'ACOMPTE_REGLE',
  SOLDE_REGLE: 'SOLDE_REGLE',
  REMBOURSE: 'REMBOURSE',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

export const DEPOSIT_STATUSES = {
  NON_DEPOSEE: 'NON_DEPOSEE',
  RECUE_VALIDE: 'RECUE_VALIDE',
  RESTITUEE: 'RESTITUEE',
  ENCAISSEE_PARTIEL: 'ENCAISSEE_PARTIEL',
  ENCAISSEE_TOTAL: 'ENCAISSEE_TOTAL',
} as const;

export type DepositStatus = (typeof DEPOSIT_STATUSES)[keyof typeof DEPOSIT_STATUSES];

export const ROOM_SLOT_STATUSES = {
  EN_ATTENTE: 'EN_ATTENTE',
  OPTION_TEMPORAIRE: 'OPTION_TEMPORAIRE',
  CONFIRME: 'CONFIRME',
  ANNULE: 'ANNULE',
} as const;

export type RoomSlotStatus = (typeof ROOM_SLOT_STATUSES)[keyof typeof ROOM_SLOT_STATUSES];

export const EQUIPMENT_PREP_STATUSES = {
  A_PREPARER: 'A_PREPARER',
  PREPARE: 'PREPARE',
  RESTITUE: 'RESTITUE',
  MANQUANT_OU_ENDOMMAGE: 'MANQUANT_OU_ENDOMMAGE',
} as const;

export type EquipmentPrepStatus =
  (typeof EQUIPMENT_PREP_STATUSES)[keyof typeof EQUIPMENT_PREP_STATUSES];

/**
 * Entité représentant une ligne de la table `reservations`
 */
export interface ReservationEntity {
  id: string;
  reference: string;
  user_id: string;
  titre_evenement: string;
  nature_evenement: ReservationNature;
  nombre_personnes_attendu: number | null;
  statut: ReservationStatus;
  date_expiration_option: Date | null;
  motif_refus: string | null;
  motif_annulation: string | null;
  montant_total_ht_centimes: number;
  montant_total_ttc_centimes: number;
  caution_totale_centimes: number;
  statut_paiement: PaymentStatus;
  statut_caution: DepositStatus;
  attestation_assurance_doc_id: string | null;
  serie_id?: string | null;
  occurrence_index?: number | null;
  date_demande: Date;
  date_decision: Date | null;
  decision_par_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Entité représentant une ligne de la table `reservation_rooms`
 */
export interface ReservationRoomEntity {
  id: string;
  reservation_id: string;
  room_id: string;
  date_debut: Date;
  date_fin: Date;
  tariff_id: string | null;
  prix_ttc_centimes: number;
  caution_centimes: number;
  statut_creneau: RoomSlotStatus;
  created_at: Date;
}

/**
 * Créneau de salle enrichi des métadonnées de la salle
 */
export interface ReservationRoomWithDetails extends ReservationRoomEntity {
  room_nom?: string;
  room_code?: string;
  room_capacite_assise?: number;
  room_capacite_debout?: number;
  room_adresse?: string;
  room_code_postal?: string;
  room_ville?: string;
}

/**
 * Entité représentant une ligne de la table `reservation_equipments`
 */
export interface ReservationEquipmentEntity {
  id: string;
  reservation_id: string;
  equipment_id: string;
  quantite: number;
  date_debut: Date;
  date_fin: Date;
  tariff_id: string | null;
  prix_unitaire_ttc_centimes: number;
  prix_total_ttc_centimes: number;
  statut_preparation: EquipmentPrepStatus;
  created_at: Date;
}

/**
 * Équipement réservé enrichi des métadonnées du matériel
 */
export interface ReservationEquipmentWithDetails extends ReservationEquipmentEntity {
  equipment_nom?: string;
  equipment_code?: string;
  equipment_categorie?: string;
}

/**
 * Réservation complète avec ses créneaux de salle, son matériel et les informations demandeur
 */
export interface ReservationWithDetails extends ReservationEntity {
  rooms: ReservationRoomWithDetails[];
  equipments: ReservationEquipmentWithDetails[];
  demandeur?: {
    email: string;
    nom: string;
    prenom: string;
    telephone: string;
    profile_type: UserProfileType;
    organisation_nom?: string | null;
    ville?: string;
    code_postal?: string;
  };
}

/**
 * DTO d'entrée pour un créneau de salle
 */
export interface CreateReservationRoomInput {
  roomId: string;
  dateDebut: string;
  dateFin: string;
  uniteTarification?: RoomTariffUnit;
}

/**
 * DTO d'entrée pour un équipement associé
 */
export interface CreateReservationEquipmentInput {
  equipmentId: string;
  quantite: number;
  dateDebut?: string;
  dateFin?: string;
  uniteTarification?: EquipmentTariffUnit;
}

export const RECURRENCE_FREQUENCIES = {
  HEBDOMADAIRE: 'HEBDOMADAIRE',
  MENSUELLE: 'MENSUELLE',
} as const;

export type RecurrenceFrequency =
  (typeof RECURRENCE_FREQUENCIES)[keyof typeof RECURRENCE_FREQUENCIES];

export const SERIES_STATUSES = {
  EN_ATTENTE_INSTRUCTION: 'EN_ATTENTE_INSTRUCTION',
  VALIDEE: 'VALIDEE',
  REFUSEE: 'REFUSEE',
  ANNULEE: 'ANNULEE',
  TERMINEE: 'TERMINEE',
} as const;

export type SeriesStatus = (typeof SERIES_STATUSES)[keyof typeof SERIES_STATUSES];

export interface RecurrenceInput {
  frequence: RecurrenceFrequency;
  intervalle?: number;
  dateFinSerie?: string;
  nombreOccurrences?: number;
  modeConflit?: 'IGNORER_CONFLITS' | 'TOUT_OU_RIEN';
}

/**
 * DTO d'entrée pour la création d'une réservation
 */
export interface CreateReservationInput {
  titreEvenement: string;
  natureEvenement: ReservationNature;
  nombrePersonnesAttendu?: number;
  creneaux: CreateReservationRoomInput[];
  equipements?: CreateReservationEquipmentInput[];
  recurrence?: RecurrenceInput;
}

/**
 * Paramètres de filtrage pour la recherche et consultation
 */
export interface ReservationQueryFilters {
  userId?: string;
  statut?: ReservationStatus;
  dateDebut?: string | Date;
  dateFin?: string | Date;
  page?: number;
  limit?: number;
}

/**
 * Données préparées pour l'insertion transactionnelle par le Repository
 */
export interface PreparedReservationRoom {
  roomId: string;
  dateDebut: Date;
  dateFin: Date;
  tariffId: string | null;
  prixTtcCentimes: number;
  cautionCentimes: number;
  prixHtCentimes?: number;
}

export interface PreparedReservationEquipment {
  equipmentId: string;
  quantite: number;
  dateDebut: Date;
  dateFin: Date;
  tariffId: string | null;
  prixUnitaireTtcCentimes: number;
  prixTotalTtcCentimes: number;
  cautionCentimes: number;
  prixHtCentimes?: number;
}

export interface CreateReservationData {
  userId: string;
  reference?: string;
  serieId?: string | null;
  occurrenceIndex?: number | null;
  titreEvenement: string;
  natureEvenement: ReservationNature;
  nombrePersonnesAttendu?: number;
  montantTotalHtCentimes: number;
  montantTotalTtcCentimes: number;
  cautionTotaleCentimes: number;
  rooms: PreparedReservationRoom[];
  equipments: PreparedReservationEquipment[];
}

export interface ReservationSeriesEntity {
  id: string;
  reference: string;
  user_id: string;
  titre: string;
  nature_evenement: string;
  nombre_personnes_attendu: number | null;
  frequence: RecurrenceFrequency;
  intervalle: number;
  date_debut_serie: Date;
  date_fin_serie: Date | null;
  occurrences_demandees: number | null;
  occurrences_creees: number;
  statut_serie: SeriesStatus;
  decision_par_user_id: string | null;
  date_decision: Date | null;
  motif_refus: string | null;
  motif_annulation: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ReservationSeriesWithDetails extends ReservationSeriesEntity {
  occurrences: ReservationWithDetails[];
}

export interface SeriesCreationResult {
  isSeries: true;
  serie: ReservationSeriesEntity;
  totalDemandees: number;
  occurrencesCreees: ReservationWithDetails[];
  occurrencesEnConflit: Array<{
    occurrenceIndex: number;
    dateDebut: string;
    dateFin: string;
    motif: string;
  }>;
}

export interface AnnulerSerieResult {
  serieId: string;
  statutSerie: SeriesStatus;
  occurrencesAnnuleesCount: number;
  occurrencesConserveesCount: number;
  details: {
    annulees: string[];
    conservees: string[];
  };
}

export interface ValiderSerieResult {
  serieId: string;
  statutSerie: SeriesStatus;
  occurrencesValideesCount: number;
  occurrencesEnConflitCount: number;
  occurrencesValidees: Array<{
    id: string;
    reference: string;
  }>;
  occurrencesEnConflit: Array<{
    reservationId: string;
    reference: string;
    motif: string;
  }>;
}

export interface RefuserSerieResult {
  serieId: string;
  statutSerie: SeriesStatus;
  occurrencesRefuseesCount: number;
  motifRefus: string;
}

export interface RefuserReservationInput {
  motifRefus: string;
}

export interface AnnulerReservationInput {
  motifAnnulation?: string | null;
}

/**
 * Statistiques financières de revenus générés par salle
 */
export interface RoomRevenueStats {
  roomId: string;
  roomNom: string;
  roomCode: string;
  montantTotalTtcCentimes: number;
  montantTotalTtcEuros: number;
  reservationsPayeesCount: number;
  partPourcentage: number;
}

/**
 * Réponse complète de l'indicateur des revenus générés
 */
export interface ReservationsRevenusResponse {
  dateDebut: string;
  dateFin: string;
  dateDebutPrecedente: string;
  dateFinPrecedente: string;
  dureeJours: number;
  totalEncaisseTtcCentimes: number;
  totalEncaisseTtcEuros: number;
  totalEncaissePrecedentTtcCentimes: number;
  totalEncaissePrecedentTtcEuros: number;
  tendancePourcentage: number | null;
  reservationsPayeesCount: number;
  repartitionParSalle: RoomRevenueStats[];
}

/**
 * Ligne brute d'encaissement rattachée à une salle
 */
export interface PaidReservationRoomRow {
  reservation_id: string;
  statut_paiement: string;
  montant_total_ttc_centimes: number;
  room_id: string;
  room_nom: string;
  room_code: string;
}

/**
 * Contrat du Repository Réservations
 */
export interface IReservationsRepository {
  createReservation(data: CreateReservationData): Promise<ReservationWithDetails>;
  findById(id: string): Promise<ReservationWithDetails | null>;
  findByUserId(
    userId: string,
    filters?: {
      page?: number;
      limit?: number;
      statut?: ReservationStatus;
      dateDebut?: string | Date;
      dateFin?: string | Date;
    },
  ): Promise<{ items: ReservationWithDetails[]; total: number }>;
  findAll(
    filters?: ReservationQueryFilters,
  ): Promise<{ items: ReservationWithDetails[]; total: number }>;
  getPaidReservationsByPeriod(
    dateDebutIso: string,
    dateFinIso: string,
  ): Promise<PaidReservationRoomRow[]>;
  validerReservation(id: string, gestionnaireId: string): Promise<ReservationWithDetails>;
  cloturerReservation(id: string, gestionnaireId: string): Promise<ReservationWithDetails>;
  refuserReservation(
    id: string,
    gestionnaireId: string,
    motifRefus: string,
  ): Promise<ReservationWithDetails>;
  annulerReservation(
    id: string,
    userId: string,
    motifAnnulation?: string | null,
  ): Promise<ReservationWithDetails>;
  createReservationSeries?(data: {
    userId: string;
    titre: string;
    natureEvenement: string;
    nombrePersonnesAttendu?: number | null;
    frequence: RecurrenceFrequency;
    intervalle: number;
    dateDebutSerie: Date;
    dateFinSerie?: Date | null;
    occurrencesDemandees?: number | null;
  }): Promise<ReservationSeriesEntity>;
  findSeriesById?(id: string): Promise<ReservationSeriesWithDetails | null>;
  findSeriesByUserId?(userId: string): Promise<ReservationSeriesWithDetails[]>;
  updateSeriesOccurrencesCount?(seriesId: string, count: number): Promise<void>;
  annulerSerie?(
    seriesId: string,
    userId: string,
    motifAnnulation?: string | null,
    aPartirDeDate?: Date | null,
  ): Promise<AnnulerSerieResult>;
  validerSerie?(seriesId: string, gestionnaireId: string): Promise<ValiderSerieResult>;
  refuserSerie?(
    seriesId: string,
    gestionnaireId: string,
    motifRefus: string,
  ): Promise<RefuserSerieResult>;
}
