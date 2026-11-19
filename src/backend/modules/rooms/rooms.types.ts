/**
 * =============================================================================
 * PubliLoc — Module Salles (Types et Modèles TypeScript)
 *
 * Architecture 3-tiers : Repository -> Service -> Controller
 * Source de vérité : 001_initial_schema.sql (tables rooms, room_photos, documents)
 * =============================================================================
 */

export interface RoomEntity {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  adresse: string;
  code_postal: string;
  ville: string;
  latitude: number | null;
  longitude: number | null;
  capacite_debout: number;
  capacite_assise: number;
  surface_m2: number;
  acces_pmr: boolean;
  cuisine_equipee: boolean;
  climatisation: boolean;
  parking: boolean;
  sono_video: boolean;
  reglement_interieur_doc_id: string | null;
  actif: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface RoomPhotoEntity {
  id: string;
  room_id: string;
  document_id: string;
  ordre: number;
  legende: string | null;
  is_principale: boolean;
  created_at: Date;
  // Données jointes de la table documents pour faciliter l'affichage
  storage_uri?: string;
  nom_fichier?: string;
  mime_type?: string;
  taille_octets?: number;
}

export interface RoomWithPhotos extends RoomEntity {
  photos: RoomPhotoEntity[];
}

export interface RoomFilterOptions {
  actifOnly?: boolean;
  actif?: boolean;
  capaciteMin?: number;
  search?: string;
}

export interface CreateRoomInput {
  code: string;
  nom: string;
  description?: string | null;
  adresse: string;
  code_postal?: string;
  ville?: string;
  latitude?: number | null;
  longitude?: number | null;
  capacite_debout?: number;
  capacite_assise?: number;
  surface_m2: number;
  acces_pmr?: boolean;
  cuisine_equipee?: boolean;
  climatisation?: boolean;
  parking?: boolean;
  sono_video?: boolean;
  reglement_interieur_doc_id?: string | null;
  actif?: boolean;
}

export interface UpdateRoomInput {
  code?: string;
  nom?: string;
  description?: string | null;
  adresse?: string;
  code_postal?: string;
  ville?: string;
  latitude?: number | null;
  longitude?: number | null;
  capacite_debout?: number;
  capacite_assise?: number;
  surface_m2?: number;
  acces_pmr?: boolean;
  cuisine_equipee?: boolean;
  climatisation?: boolean;
  parking?: boolean;
  sono_video?: boolean;
  reglement_interieur_doc_id?: string | null;
  actif?: boolean;
}

export interface AddPhotoInput {
  document_id?: string;
  // Si document_id n'est pas fourni, création automatique d'un document PHOTO_SALLE
  storage_uri?: string;
  nom_fichier?: string;
  mime_type?: string;
  taille_octets?: number;
  ordre?: number;
  legende?: string | null;
  is_principale?: boolean;
  uploader_user_id?: string;
}

export interface UpdatePhotoInput {
  ordre?: number;
  legende?: string | null;
  is_principale?: boolean;
}

export interface PhotoOrderInput {
  id: string;
  ordre: number;
}

export interface RoomOccupationStats {
  roomId: string;
  roomNom: string;
  roomCode: string;
  capaciteDebout: number;
  capaciteAssise: number;
  heuresDisponibles: number;
  heuresOccupees: number;
  tauxOccupation: number; // Ratio en pourcentage arrondi à 2 décimales (0.00 à 100.00)
  creneauxOccupesCount: number;
}

export interface RoomsOccupationResponse {
  dateDebut: string;
  dateFin: string;
  totalHeuresPeriode: number;
  sallesCount: number;
  tauxOccupationMoyen: number;
  salles: RoomOccupationStats[];
}

export interface TopReservedRoomItem {
  roomId: string;
  roomNom: string;
  roomCode: string;
  capaciteDebout: number;
  capaciteAssise: number;
  surfaceM2: number;
  reservationsCount: number;
  creneauxCount: number;
}

export interface TopReservedRoomsResponse {
  dateDebut: string;
  dateFin: string;
  totalSallesActives: number;
  limit: number;
  topSalles: TopReservedRoomItem[];
  allSalles: TopReservedRoomItem[];
}

