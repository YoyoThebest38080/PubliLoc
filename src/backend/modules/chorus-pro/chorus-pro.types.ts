/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Facturation Électronique B2G / PPF)
 * (Types, Contrats & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Norme européenne EN 16931 (syntaxe UN/CEFACT CII / Factur-X)
 * - Documentation officielle communaute.chorus-pro.gouv.fr (API PISTE mode OAuth2)
 * - Raccordement sécurisé à 2 niveaux (OAuth2 PISTE + compte technique cpro-account)
 * =============================================================================
 */

export const CHORUS_PRO_STATUSES = {
  EN_ATTENTE: 'EN_ATTENTE',
  DEPOSEE: 'DEPOSEE',
  ACHEMINEE: 'ACHEMINEE',
  MISE_A_DISPOSITION: 'MISE_A_DISPOSITION',
  SUSPENDUE: 'SUSPENDUE',
  REJETEE: 'REJETEE',
  REFUSEE: 'REFUSEE',
  VALIDEE: 'VALIDEE',
  MANDATEE: 'MANDATEE',
  PAYEE: 'PAYEE',
  ECHEC_EMISSION: 'ECHEC_EMISSION',
} as const;

export type ChorusProInvoiceStatus =
  (typeof CHORUS_PRO_STATUSES)[keyof typeof CHORUS_PRO_STATUSES];

export const CHORUS_PRO_STATUS_LABELS: Record<ChorusProInvoiceStatus, string> = {
  EN_ATTENTE: 'En attente de transmission',
  DEPOSEE: 'Déposée sur Chorus Pro',
  ACHEMINEE: 'Acheminée',
  MISE_A_DISPOSITION: 'Mise à disposition du destinataire',
  SUSPENDUE: 'Suspendue (pièces requises)',
  REJETEE: 'Rejetée par Chorus Pro',
  REFUSEE: 'Refusée par le destinataire',
  VALIDEE: 'Validée (service fait)',
  MANDATEE: 'Mandatée en comptabilité',
  PAYEE: 'Payée (mise en paiement)',
  ECHEC_EMISSION: "Échec d'émission technique",
};

/**
 * Entité de la table `chorus_pro_transmissions`
 */
export interface ChorusProTransmissionEntity {
  id: string;
  invoice_id: string;
  numero_facture: string;
  identifiant_facture_cpp: string | null;
  statut: ChorusProInvoiceStatus;
  motif_rejet: string | null;
  code_retour_chorus: string | null;
  xml_facturx: string | null;
  reponse_brute: Record<string, unknown> | null;
  transmis_par_user_id: string | null;
  date_depot: Date | null;
  derniere_synchro_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * DTO exposé à l'IHM et aux contrôleurs
 */
export interface ChorusProTransmissionDto {
  id: string;
  invoiceId: string;
  numeroFacture: string;
  identifiantFactureCpp: string | null;
  statut: ChorusProInvoiceStatus;
  statutLibelle: string;
  motifRejet: string | null;
  codeRetourChorus: string | null;
  hasXml: boolean;
  dateDepot: string | null;
  derniereSynchroAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Paramètres pour la construction du document Factur-X / CII
 */
export interface FacturxInvoiceData {
  reference: string;
  typeFacture: 'ACOMPTE' | 'SOLDE' | 'AVOIR' | 'DOMMAGES';
  dateEmission: string; // YYYY-MM-DD
  dateEcheance: string; // YYYY-MM-DD
  montantHtCentimes: number;
  montantTvaCentimes: number;
  montantTtcCentimes: number;
  tauxTva: number; // ex: 20
  emetteur: {
    nom: string;
    siret: string;
    adresse: string;
    codePostal: string;
    ville: string;
    paysCode?: string; // FR
  };
  destinataire: {
    nom: string;
    prenom?: string | null;
    organisationNom?: string | null;
    siret?: string | null;
    adresse: string;
    codePostal: string;
    ville: string;
    email: string;
    paysCode?: string; // FR
  };
  prestation: {
    description: string;
    referenceReservation: string;
    titreEvenement: string;
  };
}

/**
 * Réponse renvoyée par le service de token OAuth2 PISTE
 */
export interface PisteOAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

/**
 * Paramètres de l'API Chorus Pro /cpro/factures/v1/soumettre
 */
export interface ChorusProSoumettreParams {
  modeDepot: 'SAISIE_API' | 'DEPOT_PDF_API';
  idUtilisateurCourant?: number;
  numeroFactureSaisi: string;
  dateFacture: string;
  cadreDeFacturation: {
    codeCadreFacturation: string; // A1_FACTURE_FOURNISSEUR
    codeStructureValideur?: string;
  };
  destinataire: {
    codeDestinataire: string; // SIRET
    codeServiceExecutant?: string;
  };
  fournisseur: {
    idFournisseur: number | string; // idStructureCPP numérique Chorus Pro ou SIRET
    codeCoordonneesBancairesFournisseur?: string;
  };
  references: {
    deviseFacture: string; // EUR
    typeFacture: string; // FACTURE ou AVOIR
    typeTva: string; // TVA_SUR_DEBIT
    modePaiement?: string; // VIREMENT
    numeroBonCommande?: string;
  };
  lignePoste: Array<{
    lignePosteNumero: number;
    lignePosteDenomination: string;
    lignePosteQuantite: number;
    lignePosteUnite: string;
    lignePosteMontantUnitaireHT: number;
    lignePosteTauxTva: string;
    lignePosteMontantHT: number;
  }>;
  ligneTva: Array<{
    ligneTvaTaux: string;
    ligneTvaMontantBaseHtParTaux: number;
    ligneTvaMontantTvaParTaux: number;
  }>;
  montantTotal: {
    montantHtTotal: number;
    montantTVA: number;
    montantTtcTotal: number;
    montantAPayer: number;
  };
  commentaire?: string;
}

/**
 * Réponse retournée par l'API Chorus Pro soumettre
 */
export interface ChorusProSoumettreResponse {
  codeRetour: number;
  libelle: string;
  identifiantFactureCPP?: string | number;
  numeroFacture?: string;
  dateDepot?: string;
  erreurs?: Array<{ code: string; message: string }>;
}

/**
 * Réponse retournée par l'API Chorus Pro consulter/fournisseur
 */
export interface ChorusProConsulterResponse {
  codeRetour: number;
  libelle: string;
  statutFacture?: string;
  identifiantFactureCPP?: string | number;
  numeroFacture?: string;
  dateDepot?: string;
  datePassageStatut?: string;
  motifRejet?: string;
  erreurs?: Array<{ code: string; message: string }>;
}

/**
 * Réponse recherche structure Chorus Pro
 */
export interface ChorusProStructureItem {
  idStructureCPP: number;
  identifiantStructure: string; // SIRET
  denominationSociale?: string;
  estValideur?: boolean;
}

export interface ChorusProRechercherStructureResponse {
  codeRetour: number;
  libelle: string;
  listeStructures?: ChorusProStructureItem[];
}

/**
 * Réponse rattachements mon compte Chorus Pro
 */
export interface ChorusProRattachementItem {
  idRattachement?: number;
  idStructureCPP?: number;
  idUtilisateur?: number;
  statut?: string;
}

export interface ChorusProRattachementsResponse {
  codeRetour: number;
  libelle: string;
  idUtilisateur?: number;
  idUtilisateurCourant?: number;
  listeRattachements?: ChorusProRattachementItem[];
}

/**
 * Réponse coordonnées bancaires valides d'une structure
 */
export interface ChorusProCoordBancaireItem {
  codeCoordonneesBancaires: string;
  iban: string;
  bic?: string;
}

export interface ChorusProCoordBancairesResponse {
  codeRetour: number;
  libelle: string;
  listeCoordonneesBancaires?: ChorusProCoordBancaireItem[];
}
