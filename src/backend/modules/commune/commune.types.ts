/**
 * =============================================================================
 * PubliLoc — Module Configuration Communale & Contenus Légaux (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * =============================================================================
 */

export interface OpeningHoursSlot {
  jours: string;
  heures: string;
}

export interface CommuneConfigEntity {
  id: number;
  nom_commune: string;
  code_postal: string;
  siret: string;
  adresse: string;
  telephone: string;
  email_contact: string;
  logo_doc_id: string | null;
  active_theme_id: string;
  delai_min_reservation_jours: number;
  delai_annulation_sans_frais_jours: number;
  duree_validite_option_heures: number;
  rgpd_duree_conservation_annees: number;
  reglement_general_doc_id: string | null;
  conditions_generales_texte: string | null;
  mentions_legales_texte: string | null;
  horaires_accueil: OpeningHoursSlot[];
  horaires_remarques: string | null;
  donnees_personnelles_texte: string | null;
  accessibilite_texte: string | null;
  accessibilite_statut: string;
}

/**
 * Informations publiques accessibles sans authentification (Footer, Header, pages légales)
 */
export interface PublicCommuneConfigDto {
  nomCommune: string;
  codePostal: string;
  siret: string;
  adresse: string;
  telephone: string;
  emailContact: string;
  logoDocId: string | null;
  activeThemeId: string;
  horairesAccueil: OpeningHoursSlot[];
  horairesRemarques: string;
  mentionsLegalesTexte: string;
  donneesPersonnellesTexte: string;
  accessibiliteTexte: string;
  accessibiliteStatut: string;
  conditionsGeneralesTexte: string;
  reglementGeneralDocId: string | null;
}

/**
 * Données d'administration complètes (Back-Office)
 */
export interface AdminCommuneConfigDto extends PublicCommuneConfigDto {
  id: number;
  delaiMinReservationJours: number;
  delaiAnnulationSansFraisJours: number;
  dureeValiditeOptionHeures: number;
  rgpdDureeConservationAnnees: number;
}

/**
 * Champs modifiables par l'administrateur
 */
export interface UpdateCommuneConfigInput {
  nomCommune?: string;
  codePostal?: string;
  siret?: string;
  adresse?: string;
  telephone?: string;
  emailContact?: string;
  horairesAccueil?: OpeningHoursSlot[];
  horairesRemarques?: string;
  mentionsLegalesTexte?: string;
  donneesPersonnellesTexte?: string;
  accessibiliteTexte?: string;
  accessibiliteStatut?: string;
  conditionsGeneralesTexte?: string;
  reglementGeneralDocId?: string | null;
}
