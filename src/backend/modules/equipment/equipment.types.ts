/**
 * =============================================================================
 * PubliLoc — Module Matériel & Équipements (Types et Modèles TypeScript)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Architecture 3-tiers : Repository -> Service -> Controller
 * Source de vérité : 001_initial_schema.sql (tables equipment, equipment_maintenances)
 * =============================================================================
 */

export type EquipmentCategory = 'MOBILIER' | 'AUDIOVISUEL' | 'CUISINE' | 'SCENIQUE' | 'AUTRE';

export type EquipmentMaintenanceStatus = 'EN_COURS' | 'RESOLUE' | 'REFORME_DEFINITIVE';

export interface EquipmentEntity {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  categorie: EquipmentCategory;
  quantite_stock: number;
  default_room_id: string | null;
  caution_unitaire_centimes: number;
  actif: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface EquipmentWithStock extends EquipmentEntity {
  quantite_en_maintenance: number;
  quantite_disponible: number;
  default_room_nom?: string | null;
}

export interface EquipmentMaintenanceEntity {
  id: string;
  equipment_id: string;
  quantite: number;
  date_debut: Date;
  date_fin: Date | null;
  motif: string;
  statut: EquipmentMaintenanceStatus;
  enregistre_par_user_id: string | null;
  enregistre_par_email?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface EquipmentFilterOptions {
  actifOnly?: boolean;
  actif?: boolean;
  categorie?: EquipmentCategory;
  search?: string;
  defaultRoomId?: string;
}

export interface CreateEquipmentInput {
  code: string;
  nom: string;
  description?: string | null;
  categorie: EquipmentCategory;
  quantite_stock: number;
  default_room_id?: string | null;
  caution_unitaire_centimes?: number;
  actif?: boolean;
}

export interface UpdateEquipmentInput {
  code?: string;
  nom?: string;
  description?: string | null;
  categorie?: EquipmentCategory;
  quantite_stock?: number;
  default_room_id?: string | null;
  caution_unitaire_centimes?: number;
  actif?: boolean;
}

export interface CreateMaintenanceInput {
  quantite: number;
  motif: string;
  date_debut?: Date;
  date_fin?: Date | null;
  statut?: EquipmentMaintenanceStatus;
  enregistre_par_user_id?: string | null;
}

export interface UpdateMaintenanceInput {
  quantite?: number;
  motif?: string;
  date_debut?: Date;
  date_fin?: Date | null;
  statut?: EquipmentMaintenanceStatus;
}

export interface CloseMaintenanceInput {
  statut?: 'RESOLUE' | 'REFORME_DEFINITIVE';
  date_fin?: Date;
  motif?: string;
}
