/**
 * =============================================================================
 * PubliLoc — Module États des Lieux (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Schéma SQL PostgreSQL 010_add_etats_des_lieux.sql (table etats_des_lieux)
 * - Types d'état des lieux : ENTREE | SORTIE
 * - Échelle objective d'état général : EXCELLENT | BON | SATISFAISANT | DEGRADE | MAUVAIS
 * - Niveaux de gravité des dégradations : FAIBLE | MOYENNE | ELEVEE | CRITIQUE
 * - Métadonnées photos rattachées via le module documents (type PHOTO_ETAT_DES_LIEUX)
 * =============================================================================
 */

export const ETAT_DES_LIEUX_TYPES = {
  ENTREE: 'ENTREE',
  SORTIE: 'SORTIE',
} as const;

export type EtatDesLieuxType = (typeof ETAT_DES_LIEUX_TYPES)[keyof typeof ETAT_DES_LIEUX_TYPES];

export const ETAT_GENERAL_VALUES = {
  EXCELLENT: 'EXCELLENT',
  BON: 'BON',
  SATISFAISANT: 'SATISFAISANT',
  DEGRADE: 'DEGRADE',
  MAUVAIS: 'MAUVAIS',
} as const;

export type EtatGeneral = (typeof ETAT_GENERAL_VALUES)[keyof typeof ETAT_GENERAL_VALUES];

export const DEGRADATION_GRAVITES = {
  FAIBLE: 'FAIBLE',
  MOYENNE: 'MOYENNE',
  ELEVEE: 'ELEVEE',
  CRITIQUE: 'CRITIQUE',
} as const;

export type DegradationGravite = (typeof DEGRADATION_GRAVITES)[keyof typeof DEGRADATION_GRAVITES];

export interface DegradationItem {
  id: string;
  element: string;
  description: string;
  gravite: DegradationGravite;
  cout_estime_centimes?: number;
}

export interface EtatDesLieuxEntity {
  id: string;
  reservation_id: string;
  type: EtatDesLieuxType;
  date_realisation: Date;
  realise_par_user_id: string;
  etat_general: EtatGeneral;
  commentaires: string | null;
  degradations: DegradationItem[];
  created_at: Date;
  updated_at: Date;
}

export interface EtatDesLieuxPhoto {
  id: string;
  reference?: string | null;
  nom_fichier: string;
  storage_uri: string;
  mime_type: string;
  taille_octets: number;
  created_at: Date;
}

export interface EtatDesLieuxWithDetails extends EtatDesLieuxEntity {
  agent?: {
    id: string;
    nom: string;
    prenom: string;
    email: string;
  };
  reservation?: {
    id: string;
    reference: string;
    titre_evenement: string;
    statut: string;
    user_id: string;
  };
  photos: EtatDesLieuxPhoto[];
}

export interface CreateEtatDesLieuxInput {
  reservation_id: string;
  type: EtatDesLieuxType;
  date_realisation?: string | Date;
  etat_general: EtatGeneral;
  commentaires?: string | null;
  degradations?: DegradationItem[];
}

export interface UpdateEtatDesLieuxInput {
  etat_general?: EtatGeneral;
  commentaires?: string | null;
  degradations?: DegradationItem[];
}

export interface EtatDesLieuxFilterOptions {
  reservation_id?: string;
  type?: EtatDesLieuxType;
}
