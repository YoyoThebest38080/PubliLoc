/**
 * =============================================================================
 * PubliLoc — Module Tarification (Types et Modèles TypeScript)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Repository -> Service -> Controller
 * Source de vérité : 001_initial_schema.sql (tables tariff_seasons, room_tariffs, equipment_tariffs)
 * =============================================================================
 */

import {
  UserProfileType,
  RoomTariffUnit,
  EquipmentTariffUnit,
} from '../../database/types/schema.types';

export type { UserProfileType, RoomTariffUnit, EquipmentTariffUnit };

export interface TariffSeasonEntity {
  id: string;
  code: string;
  libelle: string;
  date_debut: string; // Format YYYY-MM-DD
  date_fin: string; // Format YYYY-MM-DD
  actif: boolean;
}

export interface RoomTariffEntity {
  id: string;
  room_id: string;
  user_profile_type: UserProfileType;
  season_id: string | null;
  unite_tarification: RoomTariffUnit;
  prix_ht_centimes: number;
  taux_tva: number;
  prix_ttc_centimes: number;
  caution_centimes: number;
  date_effet: string; // Format YYYY-MM-DD
  date_expiration: string | null; // Format YYYY-MM-DD
  actif: boolean;
  created_at: Date;
}

export interface RoomTariffWithSeason extends RoomTariffEntity {
  season_code?: string | null;
  season_libelle?: string | null;
  room_nom?: string | null;
  is_applicable_now?: boolean;
}

export interface EquipmentTariffEntity {
  id: string;
  equipment_id: string;
  user_profile_type: UserProfileType;
  season_id: string | null;
  unite_tarification: EquipmentTariffUnit;
  prix_ht_centimes: number;
  taux_tva: number;
  prix_ttc_centimes: number;
  caution_unitaire_centimes: number;
  date_effet: string; // Format YYYY-MM-DD
  date_expiration: string | null; // Format YYYY-MM-DD
  actif: boolean;
  created_at: Date;
}

export interface EquipmentTariffWithSeason extends EquipmentTariffEntity {
  season_code?: string | null;
  season_libelle?: string | null;
  equipment_nom?: string | null;
  is_applicable_now?: boolean;
}

export interface CreateTariffSeasonInput {
  code: string;
  libelle: string;
  date_debut: string;
  date_fin: string;
  actif?: boolean;
}

export interface UpdateTariffSeasonInput {
  code?: string;
  libelle?: string;
  date_debut?: string;
  date_fin?: string;
  actif?: boolean;
}

export interface CreateRoomTariffInput {
  room_id: string;
  user_profile_type: UserProfileType;
  season_id?: string | null;
  unite_tarification: RoomTariffUnit;
  prix_ht_centimes: number;
  taux_tva?: number;
  prix_ttc_centimes?: number;
  caution_centimes?: number;
  date_effet?: string;
  date_expiration?: string | null;
  actif?: boolean;
}

export interface UpdateRoomTariffInput {
  user_profile_type?: UserProfileType;
  season_id?: string | null;
  unite_tarification?: RoomTariffUnit;
  prix_ht_centimes?: number;
  taux_tva?: number;
  prix_ttc_centimes?: number;
  caution_centimes?: number;
  date_effet?: string;
  date_expiration?: string | null;
  actif?: boolean;
}

export interface CreateEquipmentTariffInput {
  equipment_id: string;
  user_profile_type: UserProfileType;
  season_id?: string | null;
  unite_tarification: EquipmentTariffUnit;
  prix_ht_centimes: number;
  taux_tva?: number;
  prix_ttc_centimes?: number;
  caution_unitaire_centimes?: number;
  date_effet?: string;
  date_expiration?: string | null;
  actif?: boolean;
}

export interface UpdateEquipmentTariffInput {
  user_profile_type?: UserProfileType;
  season_id?: string | null;
  unite_tarification?: EquipmentTariffUnit;
  prix_ht_centimes?: number;
  taux_tva?: number;
  prix_ttc_centimes?: number;
  caution_unitaire_centimes?: number;
  date_effet?: string;
  date_expiration?: string | null;
  actif?: boolean;
}

export interface TariffResolutionParams<TUnit extends string = string> {
  userProfileType?: UserProfileType;
  date?: string; // YYYY-MM-DD
  uniteTarification?: TUnit;
  actifOnly?: boolean;
}
