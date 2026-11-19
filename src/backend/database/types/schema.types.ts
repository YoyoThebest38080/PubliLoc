/**
 * Types TypeScript du schéma relationnel PostgreSQL corrigé de PubliLoc
 * Ces interfaces correspondent strictement aux 28 tables du schéma 001 définitif.
 */

// ----------------------------------------------------------------------------
// 1. Rôles et Utilisateurs (RGPD & Authentification)
// ----------------------------------------------------------------------------

export type UserRole = 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR';
export type UserStatus = 'ACTIF' | 'INACTIF' | 'SUSPENDU' | 'ANONYMISE';
export type UserProfileType =
  | 'PARTICULIER_RESIDENT'
  | 'PARTICULIER_EXTERIEUR'
  | 'ASSOCIATION_COMMUNALE'
  | 'ASSOCIATION_EXTERIEURE'
  | 'ENTREPRISE';

export interface DbRole {
  id: UserRole;
  libelle: string;
  description: string | null;
  created_at: Date;
}

export interface DbUser {
  id: string; // UUID
  email: string;
  password_hash: string | null;
  franceconnect_sub: string | null;
  role_id: UserRole;
  statut: UserStatus;
  consent_rgpd_at: Date;
  consent_rgpd_version: string;
  last_login_at: Date | null;
  anonymized_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface DbUserProfile {
  user_id: string; // UUID
  profile_type: UserProfileType;
  nom: string;
  prenom: string;
  organisation_nom: string | null;
  numero_siret: string | null;
  telephone: string;
  adresse_ligne1: string;
  adresse_ligne2: string | null;
  code_postal: string;
  ville: string;
  justificatif_domicile_valide: boolean;
  justificatif_domicile_doc_id: string | null; // UUID FK -> documents
  justificatif_domicile_date: Date | null;
  created_at: Date;
  updated_at: Date;
}

// ----------------------------------------------------------------------------
// 2. Documents et Signatures
// ----------------------------------------------------------------------------

export type DocumentType =
  | 'CONVENTION'
  | 'FACTURE'
  | 'DEVIS'
  | 'ETAT_DES_LIEUX'
  | 'ATTESTATION_ASSURANCE'
  | 'JUSTIFICATIF_DOMICILE'
  | 'REGLEMENT_INTERIEUR'
  | 'PHOTO_SALLE'
  | 'PHOTO_ETAT_DES_LIEUX'
  | 'AUTRE_ADMINISTRATIF';

export type DocumentVerificationStatus = 'NON_VERIFIE' | 'VALIDE' | 'REJETE' | 'PURGE';

export interface DbDocument {
  id: string; // UUID
  reference: string | null;
  type: DocumentType;
  nom_fichier: string;
  mime_type: string;
  taille_octets: number;
  checksum_sha256: string | null;
  storage_uri: string;
  statut_verification: DocumentVerificationStatus;
  metadata: Record<string, unknown>;
  uploader_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export type SignatureRole = 'USAGER' | 'ELU_MAIRE' | 'GESTIONNAIRE';
export type SignatureMethod = 'ELECTRONIQUE_OTP' | 'TRACE_MANUSCRIT' | 'CERTIFICAT';

export interface DbSignature {
  id: string; // UUID
  document_id: string;
  signed_by_user_id: string;
  role_signataire: SignatureRole;
  date_signature: Date;
  ip_signataire: string;
  user_agent: string | null;
  methode_signature: SignatureMethod;
  signature_hash: string;
  certificat_reference: string | null;
  created_at: Date;
}

// ----------------------------------------------------------------------------
// 3. Salles et Espaces
// ----------------------------------------------------------------------------

export interface DbRoom {
  id: string; // UUID
  code: string;
  nom: string;
  description: string | null;
  adresse: string;
  code_postal: string;
  ville: string;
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

export interface DbRoomPhoto {
  id: string; // UUID
  room_id: string;
  document_id: string;
  ordre: number;
  legende: string | null;
  is_principale: boolean;
  created_at: Date;
}

// ----------------------------------------------------------------------------
// 4. Équipements & Maintenances (Stock physique strict)
// ----------------------------------------------------------------------------

export type EquipmentCategory = 'MOBILIER' | 'AUDIOVISUEL' | 'CUISINE' | 'SCENIQUE' | 'AUTRE';

export interface DbEquipment {
  id: string; // UUID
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

export type EquipmentMaintenanceStatus = 'EN_COURS' | 'RESOLUE' | 'REFORME_DEFINITIVE';

export interface DbEquipmentMaintenance {
  id: string; // UUID
  equipment_id: string;
  quantite: number;
  date_debut: Date;
  date_fin: Date | null;
  motif: string;
  statut: EquipmentMaintenanceStatus;
  enregistre_par_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

// ----------------------------------------------------------------------------
// 5. Tarification Relationnelle Stricte (Salles vs Équipements)
// ----------------------------------------------------------------------------

export interface DbTariffSeason {
  id: string; // UUID
  code: string;
  libelle: string;
  date_debut: string; // YYYY-MM-DD
  date_fin: string; // YYYY-MM-DD
  actif: boolean;
}

export type RoomTariffUnit =
  | 'HEURE'
  | 'DEMI_JOURNEE'
  | 'JOURNEE'
  | 'WEEKEND'
  | 'FORFAIT_EVENEMENT';

export interface DbRoomTariff {
  id: string; // UUID
  room_id: string;
  user_profile_type: UserProfileType;
  season_id: string | null;
  unite_tarification: RoomTariffUnit;
  prix_ht_centimes: number;
  taux_tva: number;
  prix_ttc_centimes: number;
  caution_centimes: number;
  date_effet: string; // YYYY-MM-DD
  date_expiration: string | null; // YYYY-MM-DD
  actif: boolean;
  created_at: Date;
}

export type EquipmentTariffUnit = 'UNITE_JOUR' | 'FORFAIT_WEEKEND' | 'FORFAIT_EVENEMENT';

export interface DbEquipmentTariff {
  id: string; // UUID
  equipment_id: string;
  user_profile_type: UserProfileType;
  season_id: string | null;
  unite_tarification: EquipmentTariffUnit;
  prix_ht_centimes: number;
  taux_tva: number;
  prix_ttc_centimes: number;
  caution_unitaire_centimes: number;
  date_effet: string; // YYYY-MM-DD
  date_expiration: string | null; // YYYY-MM-DD
  actif: boolean;
  created_at: Date;
}

// ----------------------------------------------------------------------------
// 6. Réservations
// ----------------------------------------------------------------------------

export type EventNature =
  | 'MARIAGE'
  | 'ANNIVERSAIRE'
  | 'SPECTACLE'
  | 'REUNION'
  | 'CONGRES'
  | 'FESTIVITE'
  | 'AUTRE';

export type ReservationStatus =
  | 'BROUILLON'
  | 'EN_ATTENTE_INSTRUCTION'
  | 'OPTION_TEMPORAIRE'
  | 'VALIDEE'
  | 'REFUSEE'
  | 'ANNULEE_USAGER'
  | 'ANNULEE_ADMIN'
  | 'TERMINEE';

export type SlotStatus = 'EN_ATTENTE' | 'OPTION_TEMPORAIRE' | 'CONFIRME' | 'ANNULE';

export type PaymentStatus = 'EN_ATTENTE' | 'ACOMPTE_REGLE' | 'SOLDE_REGLE' | 'REMBOURSE';
export type DepositStatus =
  | 'NON_DEPOSEE'
  | 'RECUE_VALIDE'
  | 'RESTITUEE'
  | 'ENCAISSEE_PARTIEL'
  | 'ENCAISSEE_TOTAL';

export interface DbReservation {
  id: string; // UUID
  reference: string;
  user_id: string;
  titre_evenement: string;
  nature_evenement: EventNature;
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
  date_demande: Date;
  date_decision: Date | null;
  decision_par_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface DbReservationRoom {
  id: string; // UUID
  reservation_id: string;
  room_id: string;
  date_debut: Date;
  date_fin: Date;
  tariff_id: string | null; // FK -> room_tariffs
  prix_ttc_centimes: number;
  caution_centimes: number;
  statut_creneau: SlotStatus;
  created_at: Date;
}

export type EquipmentPrepStatus = 'A_PREPARER' | 'PREPARE' | 'RESTITUE' | 'MANQUANT_OU_ENDOMMAGE';

export interface DbReservationEquipment {
  id: string; // UUID
  reservation_id: string;
  equipment_id: string;
  quantite: number;
  date_debut: Date;
  date_fin: Date;
  tariff_id: string | null; // FK -> equipment_tariffs
  prix_unitaire_ttc_centimes: number;
  prix_total_ttc_centimes: number;
  statut_preparation: EquipmentPrepStatus;
  created_at: Date;
}

// ----------------------------------------------------------------------------
// 7. Contrats, Factures, Paiements et Cautions
// ----------------------------------------------------------------------------

export type ContractStatus = 'GENERE' | 'SIGNE_USAGER' | 'VALIDE_MAIRIE' | 'CADUC';

export interface DbContract {
  id: string; // UUID
  reservation_id: string;
  reference: string;
  document_id: string | null;
  statut: ContractStatus;
  date_emission: Date;
  date_signature_usager: Date | null;
  signature_usager_id: string | null;
  date_validation_mairie: Date | null;
  validation_par_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export type InvoiceType = 'ACOMPTE' | 'SOLDE' | 'AVOIR' | 'DOMMAGES';
export type InvoiceStatus = 'EMISE' | 'PAYEE' | 'ANNULEE' | 'EN_RETARD';

export interface DbInvoice {
  id: string; // UUID
  reservation_id: string;
  type_facture: InvoiceType;
  reference: string;
  document_id: string | null;
  montant_ht_centimes: number;
  montant_tva_centimes: number;
  montant_ttc_centimes: number;
  statut: InvoiceStatus;
  date_emission: string; // YYYY-MM-DD
  date_echeance: string; // YYYY-MM-DD
  date_paiement: Date | null;
  created_at: Date;
  updated_at: Date;
}

export type PaymentType = 'ACOMPTE' | 'SOLDE' | 'CAUTION_ENCAISSEMENT' | 'REMBOURSEMENT';
export type PaymentMethod = 'PAYFIP' | 'CARTE_BANCAIRE' | 'VIREMENT' | 'CHEQUE' | 'ESPECES';
export type PaymentTransactionStatus = 'EN_ATTENTE' | 'VALIDE' | 'ECHOUE' | 'ANNULE';

export interface DbPayment {
  id: string; // UUID
  invoice_id: string; // Strict: linked to invoice
  type: PaymentType;
  moyen_paiement: PaymentMethod;
  reference_transaction: string | null;
  montant_centimes: number;
  date_paiement: Date;
  statut: PaymentTransactionStatus;
  enregistre_par_user_id: string | null;
  created_at: Date;
}

export type DepositScope = 'GLOBALE' | 'SALLE' | 'EQUIPEMENT' | 'MENAGE_ET_CLEFS';
export type DepositType = 'CHEQUE_CAUTION' | 'PRE_AUTORISATION_CB' | 'VIREMENT_SEQUESTRE';
export type DepositHoldStatus =
  | 'EN_ATTENTE'
  | 'RECU_VALIDE'
  | 'RESTITUE'
  | 'RETENU_PARTIELLEMENT'
  | 'RETENU_TOTALEMENT';

export interface DbDeposit {
  id: string; // UUID
  reservation_id: string;
  room_id: string | null;
  equipment_id: string | null;
  reference: string;
  type_caution: DepositScope;
  type_depot: DepositType;
  montant_exige_centimes: number;
  montant_depose_centimes: number;
  statut: DepositHoldStatus;
  montant_retenu_centimes: number;
  motif_retenue: string | null;
  damage_invoice_id: string | null; // FK -> invoices
  document_recu_id: string | null; // FK -> documents
  date_reception: Date | null;
  date_restitution: Date | null;
  recu_par_user_id: string | null;
  restitue_par_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

// ----------------------------------------------------------------------------
// 8. États des lieux, Éléments de contrôle, Dommages et Tâches techniques
// ----------------------------------------------------------------------------

export type InventoryType = 'ENTRANT' | 'SORTANT';
export type InventoryStatus =
  | 'BROUILLON'
  | 'SIGNE_CONFORME'
  | 'SIGNE_AVEC_RESERVES'
  | 'REFUSE_PAR_USAGER';

export interface DbInventory {
  id: string; // UUID
  reservation_id: string;
  type: InventoryType;
  date_realisation: Date;
  agent_user_id: string;
  usager_present_nom: string;
  statut: InventoryStatus;
  signature_agent_id: string | null;
  signature_usager_id: string | null;
  observations_generales: string | null;
  document_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export type InventoryItemCategory =
  | 'SALLE'
  | 'MOBILIER'
  | 'EQUIPEMENT'
  | 'SECURITE_ET_ACCES'
  | 'PROPRETE';

export type InventoryItemCondition =
  | 'BON_ETAT'
  | 'ETAT_USAGE'
  | 'MAUVAIS_ETAT'
  | 'DEGRADE'
  | 'ABSENT'
  | 'NON_APPLICABLE';

export interface DbInventoryItem {
  id: string; // UUID
  inventory_id: string; // FK -> inventories
  room_id: string | null; // FK -> rooms
  equipment_id: string | null; // FK -> equipment
  element_controle: string;
  categorie: InventoryItemCategory;
  etat: InventoryItemCondition;
  quantite_attendue: number;
  quantite_constatee: number;
  observations: string | null;
  created_at: Date;
}

export type DamageSeverity = 'MINEURE' | 'MOYENNE' | 'MAJEURE' | 'CRITIQUE';
export type DamageRepairStatus = 'CONSTATE' | 'DEVIS_EN_COURS' | 'REPARE' | 'SANS_SUITE';

export interface DbDamage {
  id: string; // UUID
  inventory_id: string;
  inventory_item_id: string | null; // FK -> inventory_items
  room_id: string | null;
  equipment_id: string | null;
  libelle: string;
  description: string;
  gravite: DamageSeverity;
  estimation_cout_centimes: number;
  imputer_sur_caution: boolean;
  statut_reparation: DamageRepairStatus;
  invoice_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export type DamagePhotoType = 'AVANT_EVENEMENT' | 'APRES_EVENEMENT' | 'DETAIL_DOMMAGE';

export interface DbDamagePhoto {
  id: string; // UUID
  damage_id: string;
  document_id: string;
  type_prise: DamagePhotoType;
  legende: string | null;
  created_at: Date;
}

export type EtatDesLieuxTypeDb = 'ENTREE' | 'SORTIE';
export type EtatGeneralDb = 'EXCELLENT' | 'BON' | 'SATISFAISANT' | 'DEGRADE' | 'MAUVAIS';

export interface DbEtatDesLieux {
  id: string; // UUID
  reservation_id: string; // FK -> reservations
  type: EtatDesLieuxTypeDb;
  date_realisation: Date;
  realise_par_user_id: string; // FK -> users
  etat_general: EtatGeneralDb;
  commentaires: string | null;
  degradations: Array<{
    id: string;
    element: string;
    description: string;
    gravite: 'FAIBLE' | 'MOYENNE' | 'ELEVEE' | 'CRITIQUE';
    cout_estime_centimes?: number;
  }>;
  created_at: Date;
  updated_at: Date;
}

export type TechnicalTaskType =
  | 'NETTOYAGE'
  | 'PREPARATION_SALLE'
  | 'MAINTENANCE_EQUIPEMENT'
  | 'REPARATION_DOMMAGE'
  | 'CONTROLE_SECURITE';
export type TaskPriority = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
export type TaskStatus = 'A_FAIRE' | 'EN_COURS' | 'TERMINEE' | 'ANNULEE';

export interface DbTechnicalTask {
  id: string; // UUID
  reservation_id: string | null;
  room_id: string | null;
  damage_id: string | null;
  titre: string;
  description: string | null;
  type: TechnicalTaskType;
  priorite: TaskPriority;
  statut: TaskStatus;
  assigne_a_user_id: string | null;
  date_echeance: Date | null;
  date_cloture: Date | null;
  rapport: string | null;
  created_at: Date;
  updated_at: Date;
}

// ----------------------------------------------------------------------------
// 9. Notifications
// ----------------------------------------------------------------------------

export type NotificationChannel = 'EMAIL' | 'SMS' | 'IN_APP';
export type NotificationTriggerEvent =
  | 'DEMANDE_CREEE'
  | 'RESERVATION_VALIDEE'
  | 'RESERVATION_REFUSEE'
  | 'RAPPEL_PAIEMENT'
  | 'RAPPEL_EDL'
  | 'CONTRAT_A_SIGNER'
  | 'ANNULATION';
export type NotificationDeliveryStatus = 'EN_ATTENTE' | 'ENVOYE' | 'ECHOUE' | 'DELIVRE';

export interface DbNotification {
  id: string; // UUID
  user_id: string;
  reservation_id: string | null;
  canal: NotificationChannel;
  evenement_declencheur: NotificationTriggerEvent;
  destinataire: string;
  sujet: string | null;
  contenu: string;
  statut: NotificationDeliveryStatus;
  date_envoi: Date | null;
  erreur_message: string | null;
  tentatives: number;
  metadata: Record<string, unknown>;
  created_at: Date;
}

// ----------------------------------------------------------------------------
// 10. Thèmes et Configuration Communale
// ----------------------------------------------------------------------------

export interface DbTheme {
  id: string;
  nom: string;
  description: string | null;
  is_high_contrast: boolean;
  is_default: boolean;
  is_institutionnel: boolean;
  variables_css: Record<string, unknown>;
  created_at: Date;
}

export interface DbCommuneConfig {
  id: number;
  nom_commune: string;
  code_postal: string;
  siret: string;
  adresse: string;
  telephone: string;
  email_contact: string;
  logo_doc_id: string | null; // FK -> documents
  active_theme_id: string; // FK -> themes(id)
  delai_min_reservation_jours: number;
  delai_annulation_sans_frais_jours: number;
  duree_validite_option_heures: number;
  rgpd_duree_conservation_annees: number;
  reglement_general_doc_id: string | null; // FK -> documents
  conditions_generales_texte: string | null;
  mentions_legales_texte: string | null;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_from_email: string | null;
  smtp_from_nom: string | null;
  smtp_use_tls: boolean;
  updated_at: Date;
  updated_by_user_id: string | null;
}

// ----------------------------------------------------------------------------
// 11. Audit Logs (Traçabilité)
// ----------------------------------------------------------------------------

export type AuditAction =
  | 'CREATION'
  | 'MODIFICATION'
  | 'VALIDATION'
  | 'REFUS'
  | 'ANNULATION'
  | 'PAIEMENT'
  | 'SIGNATURE'
  | 'MODIF_CONFIG'
  | 'ACTION_ADMIN'
  | 'ANONYMISATION'
  | 'CONNEXION'
  | 'DECONNEXION';

export type AuditEntityType =
  | 'RESERVATION'
  | 'SALLE'
  | 'EQUIPEMENT'
  | 'CONTRAT'
  | 'FACTURE'
  | 'PAIEMENT'
  | 'CAUTION'
  | 'ETAT_DES_LIEUX'
  | 'DOMMAGE'
  | 'CONFIGURATION'
  | 'UTILISATEUR'
  | 'DOCUMENT';

export interface DbAuditLog {
  id: string; // UUID
  correlation_id: string | null;
  user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  action: AuditAction;
  entite_type: AuditEntityType;
  entite_id: string | null;
  details: Record<string, unknown>;
  created_at: Date;
}
