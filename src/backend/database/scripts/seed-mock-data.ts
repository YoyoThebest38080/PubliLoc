/**
 * =============================================================================
 * PubliLoc — Données de démonstration pour le script de seed
 * (Saisons, tarifs, utilisateurs, profils, réservations)
 * =============================================================================
 */

export interface TariffSeasonMock {
  id: string;
  code: string;
  libelle: string;
  dateDebut: string;
  dateFin: string;
  actif: boolean;
}

export type UserProfileType =
  | 'PARTICULIER_RESIDENT'
  | 'PARTICULIER_EXTERIEUR'
  | 'ASSOCIATION_COMMUNALE'
  | 'ASSOCIATION_EXTERIEURE'
  | 'ENTREPRISE';

export type RoomTariffUnit = 'HEURE' | 'DEMI_JOURNEE' | 'JOURNEE' | 'WEEKEND' | 'FORFAIT_EVENEMENT';

export interface RoomTariffMock {
  id: string;
  roomId: string;
  userProfileType: UserProfileType;
  seasonId: string | null;
  uniteTarification: RoomTariffUnit;
  prixHtCentimes: number;
  tauxTva: number;
  prixTtcCentimes: number;
  cautionCentimes: number;
  dateEffet: string;
  dateExpiration: string | null;
  actif: boolean;
  createdAt: string;
}

export type EquipmentTariffUnit = 'UNITE_JOUR' | 'FORFAIT_WEEKEND' | 'FORFAIT_EVENEMENT';

export interface EquipmentTariffMock {
  id: string;
  equipmentId: string;
  userProfileType: UserProfileType;
  seasonId: string | null;
  uniteTarification: EquipmentTariffUnit;
  prixHtCentimes: number;
  tauxTva: number;
  prixTtcCentimes: number;
  cautionUnitaireCentimes: number;
  dateEffet: string;
  dateExpiration: string | null;
  actif: boolean;
  createdAt: string;
}

export type UserRole = 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR';
export type UserStatus = 'ACTIF' | 'INACTIF' | 'SUSPENDU' | 'ANONYMISE';

export interface UserMock {
  id: string;
  email: string;
  passwordHash: string | null;
  franceconnectSub: string | null;
  roleId: UserRole;
  statut: UserStatus;
  consentRgpdAt: string;
  consentRgpdVersion: string;
  lastLoginAt: string | null;
  anonymizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfileMock {
  userId: string;
  profileType: UserProfileType;
  nom: string;
  prenom: string;
  organisationNom: string | null;
  numeroSiret: string | null;
  telephone: string;
  adresseLigne1: string;
  adresseLigne2: string | null;
  codePostal: string;
  ville: string;
  justificatifDomicileValide: boolean;
  justificatifDomicileDocId: string | null;
  justificatifDomicileDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReservationNature =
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

export type ReservationPaymentStatus =
  | 'EN_ATTENTE'
  | 'ACOMPTE_REGLE'
  | 'SOLDE_REGLE'
  | 'REMBOURSE';

export type ReservationDepositStatus =
  | 'NON_DEPOSEE'
  | 'RECUE_VALIDE'
  | 'RESTITUEE'
  | 'ENCAISSEE_PARTIEL'
  | 'ENCAISSEE_TOTAL';

export type ReservationRoomSlotStatus =
  | 'EN_ATTENTE'
  | 'OPTION_TEMPORAIRE'
  | 'CONFIRME'
  | 'ANNULE';

export type EquipmentPreparationStatus =
  | 'A_PREPARER'
  | 'PREPARE'
  | 'RESTITUE'
  | 'MANQUANT_OU_ENDOMMAGE';

export interface ReservationRoomMock {
  id: string;
  reservationId: string;
  roomId: string;
  dateDebut: string;
  dateFin: string;
  tariffId: string | null;
  prixTtcCentimes: number;
  cautionCentimes: number;
  statutCreneau: ReservationRoomSlotStatus;
  createdAt: string;
}

export interface ReservationEquipmentMock {
  id: string;
  reservationId: string;
  equipmentId: string;
  quantite: number;
  dateDebut: string;
  dateFin: string;
  tariffId: string | null;
  prixUnitaireTtcCentimes: number;
  prixTotalTtcCentimes: number;
  statutPreparation: EquipmentPreparationStatus;
  createdAt: string;
}

export interface ReservationMock {
  id: string;
  reference: string;
  userId: string;
  titreEvenement: string;
  natureEvenement: ReservationNature;
  nombrePersonnesAttendu: number | null;
  statut: ReservationStatus;
  dateExpirationOption: string | null;
  motifRefus: string | null;
  motifAnnulation: string | null;
  montantTotalHtCentimes: number;
  montantTotalTtcCentimes: number;
  cautionTotaleCentimes: number;
  statutPaiement: ReservationPaymentStatus;
  statutCaution: ReservationDepositStatus;
  attestationAssuranceDocId: string | null;
  dateDemande: string;
  dateDecision: string | null;
  decisionParUserId: string | null;
  createdAt: string;
  updatedAt: string;
  reservationRooms: ReservationRoomMock[];
  reservationEquipments: ReservationEquipmentMock[];
}

export const MOCK_TARIFF_SEASONS: TariffSeasonMock[] = [
  {
    id: 's0100000-0000-4000-a000-000000000001',
    code: 'ANNEE_2026',
    libelle: 'Grille Tarifaire Année 2026',
    dateDebut: '2026-01-01',
    dateFin: '2026-12-31',
    actif: true,
  },
];

export const MOCK_ROOM_TARIFFS: RoomTariffMock[] = [
  // 1. Nymphéas
  {
    id: 't0100000-0000-4000-a000-000000000001',
    roomId: 'b0100000-0000-4000-a000-000000000001',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 23333,
    tauxTva: 20.0,
    prixTtcCentimes: 28000, // 280,00 €
    cautionCentimes: 80000, // 800,00 €
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000002',
    roomId: 'b0100000-0000-4000-a000-000000000001',
    userProfileType: 'PARTICULIER_EXTERIEUR',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 43333,
    tauxTva: 20.0,
    prixTtcCentimes: 52000, // 520,00 €
    cautionCentimes: 80000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000003',
    roomId: 'b0100000-0000-4000-a000-000000000001',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'HEURE',
    prixHtCentimes: 2083,
    tauxTva: 20.0,
    prixTtcCentimes: 2500, // 25,00 €/h
    cautionCentimes: 80000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  // 2. Triforium
  {
    id: 't0100000-0000-4000-a000-000000000004',
    roomId: 'b0100000-0000-4000-a000-000000000002',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 15000,
    tauxTva: 20.0,
    prixTtcCentimes: 18000, // 180,00 €
    cautionCentimes: 50000, // 500,00 €
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000005',
    roomId: 'b0100000-0000-4000-a000-000000000002',
    userProfileType: 'PARTICULIER_EXTERIEUR',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 28333,
    tauxTva: 20.0,
    prixTtcCentimes: 34000, // 340,00 €
    cautionCentimes: 50000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000006',
    roomId: 'b0100000-0000-4000-a000-000000000002',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'HEURE',
    prixHtCentimes: 1500,
    tauxTva: 20.0,
    prixTtcCentimes: 1800, // 18,00 €/h
    cautionCentimes: 50000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  // 3. Gymnase Saint-Germain
  {
    id: 't0100000-0000-4000-a000-000000000007',
    roomId: 'b0100000-0000-4000-a000-000000000003',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 18333,
    tauxTva: 20.0,
    prixTtcCentimes: 22000, // 220,00 €
    cautionCentimes: 60000, // 600,00 €
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000008',
    roomId: 'b0100000-0000-4000-a000-000000000003',
    userProfileType: 'PARTICULIER_EXTERIEUR',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 35000,
    tauxTva: 20.0,
    prixTtcCentimes: 42000, // 420,00 €
    cautionCentimes: 60000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  // 4. Maison des Associations - Salle Dauphiné
  {
    id: 't0100000-0000-4000-a000-000000000009',
    roomId: 'b0100000-0000-4000-a000-000000000004',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 9167,
    tauxTva: 20.0,
    prixTtcCentimes: 11000, // 110,00 €
    cautionCentimes: 30000, // 300,00 €
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000010',
    roomId: 'b0100000-0000-4000-a000-000000000004',
    userProfileType: 'PARTICULIER_EXTERIEUR',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 17500,
    tauxTva: 20.0,
    prixTtcCentimes: 21000, // 210,00 €
    cautionCentimes: 30000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  // 5. Côteau de Chasse
  {
    id: 't0100000-0000-4000-a000-000000000011',
    roomId: 'b0100000-0000-4000-a000-000000000005',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 12500,
    tauxTva: 20.0,
    prixTtcCentimes: 15000, // 150,00 €
    cautionCentimes: 40000, // 400,00 €
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 't0100000-0000-4000-a000-000000000012',
    roomId: 'b0100000-0000-4000-a000-000000000005',
    userProfileType: 'PARTICULIER_EXTERIEUR',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'JOURNEE',
    prixHtCentimes: 24167,
    tauxTva: 20.0,
    prixTtcCentimes: 29000, // 290,00 €
    cautionCentimes: 40000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
];

export const MOCK_EQUIPMENT_TARIFFS: EquipmentTariffMock[] = [
  {
    id: 'et010000-0000-4000-a000-000000000001',
    equipmentId: 'e0100000-0000-4000-a000-000000000001',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'UNITE_JOUR',
    prixHtCentimes: 2500,
    tauxTva: 20.0,
    prixTtcCentimes: 3000, // 30,00 €
    cautionUnitaireCentimes: 15000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 'et010000-0000-4000-a000-000000000002',
    equipmentId: 'e0100000-0000-4000-a000-000000000002',
    userProfileType: 'PARTICULIER_RESIDENT',
    seasonId: 's0100000-0000-4000-a000-000000000001',
    uniteTarification: 'UNITE_JOUR',
    prixHtCentimes: 3333,
    tauxTva: 20.0,
    prixTtcCentimes: 4000, // 40,00 €
    cautionUnitaireCentimes: 20000,
    dateEffet: '2026-01-01',
    dateExpiration: null,
    actif: true,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
];

export const MOCK_USERS: UserMock[] = [
  {
    id: 'u0100000-0000-4000-a000-000000000001',
    email: 'camille.vial@gmail.com',
    passwordHash: null,
    franceconnectSub: 'fc_sub_vial_camille_38080',
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2024-03-14T09:30:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-10T18:45:00.000Z',
    anonymizedAt: null,
    createdAt: '2024-03-14T09:30:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000002',
    email: 'contact@comite-fetes-ida.fr',
    passwordHash: null,
    franceconnectSub: null,
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2023-01-10T14:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-08T11:20:00.000Z',
    anonymizedAt: null,
    createdAt: '2023-01-10T14:00:00.000Z',
    updatedAt: '2025-09-01T08:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000003',
    email: 'sophie.dubois@gmail.com',
    passwordHash: null,
    franceconnectSub: 'fc_sub_dubois_sophie_38',
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2025-05-12T10:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-09T14:10:00.000Z',
    anonymizedAt: null,
    createdAt: '2025-05-12T10:00:00.000Z',
    updatedAt: '2026-02-10T11:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000004',
    email: 'echecs.ida@orange.fr',
    passwordHash: null,
    franceconnectSub: null,
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2024-09-01T10:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-02T19:00:00.000Z',
    anonymizedAt: null,
    createdAt: '2024-09-01T10:00:00.000Z',
    updatedAt: '2024-09-01T10:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000005',
    email: 'evenements@logis-sudest.com',
    passwordHash: null,
    franceconnectSub: null,
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2026-03-01T09:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-07T08:30:00.000Z',
    anonymizedAt: null,
    createdAt: '2026-03-01T09:00:00.000Z',
    updatedAt: '2026-03-01T09:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000006',
    email: 'alex.benoit38@hotmail.fr',
    passwordHash: null,
    franceconnectSub: null,
    roleId: 'CITOYEN',
    statut: 'ACTIF',
    consentRgpdAt: '2025-11-20T16:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-08-25T17:15:00.000Z',
    anonymizedAt: null,
    createdAt: '2025-11-20T16:00:00.000Z',
    updatedAt: '2025-11-20T16:00:00.000Z',
  },
  {
    id: 'u0100000-0000-4000-a000-000000000007',
    email: 'gestionnaire@mairie-ida.fr',
    passwordHash: null,
    franceconnectSub: null,
    roleId: 'GESTIONNAIRE',
    statut: 'ACTIF',
    consentRgpdAt: '2023-01-01T00:00:00.000Z',
    consentRgpdVersion: 'v1.0',
    lastLoginAt: '2026-09-11T07:30:00.000Z',
    anonymizedAt: null,
    createdAt: '2023-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const MOCK_USER_PROFILES: UserProfileMock[] = [
  {
    userId: 'u0100000-0000-4000-a000-000000000001',
    profileType: 'PARTICULIER_RESIDENT',
    nom: 'VIAL-BERNARD',
    prenom: 'Camille',
    organisationNom: null,
    numeroSiret: null,
    telephone: '06 23 45 67 89',
    adresseLigne1: '15 Rue des Mésanges',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: 'd0100000-0000-4000-a000-000000000010',
    justificatifDomicileDate: '2026-01-15T10:00:00.000Z',
    createdAt: '2024-03-14T09:30:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000002',
    profileType: 'ASSOCIATION_COMMUNALE',
    nom: 'MERCIER',
    prenom: 'Patrick',
    organisationNom: 'Comité des Fêtes de L’Isle-d’Abeau',
    numeroSiret: '12345678900012',
    telephone: '06 12 34 56 78',
    adresseLigne1: '1 Place de la Mairie',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: 'd0100000-0000-4000-a000-000000000011',
    justificatifDomicileDate: '2025-09-01T08:00:00.000Z',
    createdAt: '2023-01-10T14:00:00.000Z',
    updatedAt: '2025-09-01T08:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000003',
    profileType: 'PARTICULIER_RESIDENT',
    nom: 'DUBOIS',
    prenom: 'Sophie',
    organisationNom: null,
    numeroSiret: null,
    telephone: '06 98 76 54 32',
    adresseLigne1: '8 Rue des Lilas',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: 'd0100000-0000-4000-a000-000000000012',
    justificatifDomicileDate: '2026-02-10T11:00:00.000Z',
    createdAt: '2025-05-12T10:00:00.000Z',
    updatedAt: '2026-02-10T11:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000004',
    profileType: 'ASSOCIATION_COMMUNALE',
    nom: 'LAURENT',
    prenom: 'Marc',
    organisationNom: 'Club Échecs & Stratégie Dauphiné',
    numeroSiret: null,
    telephone: '04 74 18 00 12',
    adresseLigne1: '4 Rue des Écoles',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: null,
    justificatifDomicileDate: null,
    createdAt: '2024-09-01T10:00:00.000Z',
    updatedAt: '2024-09-01T10:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000005',
    profileType: 'ENTREPRISE',
    nom: 'VERNET',
    prenom: 'Claire',
    organisationNom: 'SAS LOGIS SUD-EST',
    numeroSiret: '98765432100025',
    telephone: '04 78 55 90 00',
    adresseLigne1: '45 Boulevard des Alpes',
    adresseLigne2: 'Bâtiment B, Étage 3',
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: false,
    justificatifDomicileDocId: null,
    justificatifDomicileDate: null,
    createdAt: '2026-03-01T09:00:00.000Z',
    updatedAt: '2026-03-01T09:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000006',
    profileType: 'PARTICULIER_RESIDENT',
    nom: 'BENOIT',
    prenom: 'Alexandre',
    organisationNom: null,
    numeroSiret: null,
    telephone: '06 44 22 11 00',
    adresseLigne1: '27 Chemin du Chêne',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: null,
    justificatifDomicileDate: null,
    createdAt: '2025-11-20T16:00:00.000Z',
    updatedAt: '2025-11-20T16:00:00.000Z',
  },
  {
    userId: 'u0100000-0000-4000-a000-000000000007',
    profileType: 'PARTICULIER_RESIDENT',
    nom: 'GIRARD',
    prenom: 'Hélène',
    organisationNom: 'Mairie de L’Isle-d’Abeau - Service Fêtes & Cérémonies',
    numeroSiret: '21380193100018',
    telephone: '04 74 18 20 00',
    adresseLigne1: '12 Rue de l’Hôtel de Ville',
    adresseLigne2: null,
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
    justificatifDomicileValide: true,
    justificatifDomicileDocId: null,
    justificatifDomicileDate: null,
    createdAt: '2023-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const MOCK_RESERVATIONS: ReservationMock[] = [
  {
    id: 'r0100000-0000-4000-a000-000000000001',
    reference: 'RES-2026-0042',
    userId: 'u0100000-0000-4000-a000-000000000002', // Comité des Fêtes
    titreEvenement: 'Soirée dansante printanière & Buffet',
    natureEvenement: 'SPECTACLE',
    nombrePersonnesAttendu: 220,
    statut: 'VALIDEE',
    dateExpirationOption: null,
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 23333,
    montantTotalTtcCentimes: 28000, // 280,00 €
    cautionTotaleCentimes: 50000, // 500,00 €
    statutPaiement: 'ACOMPTE_REGLE',
    statutCaution: 'RECUE_VALIDE',
    attestationAssuranceDocId: 'd0100000-0000-4000-a000-000000000008',
    dateDemande: '2026-08-01T10:00:00.000Z',
    dateDecision: '2026-08-04T14:30:00.000Z',
    decisionParUserId: 'u0100000-0000-4000-a000-000000000007',
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-04T14:30:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000001',
        reservationId: 'r0100000-0000-4000-a000-000000000001',
        roomId: 'b0100000-0000-4000-a000-000000000001', // Salle des Nymphéas
        dateDebut: '2026-09-18T14:00:00.000Z',
        dateFin: '2026-09-18T20:00:00.000Z',
        tariffId: 't0100000-0000-4000-a000-000000000003',
        prixTtcCentimes: 8000,
        cautionCentimes: 20000,
        statutCreneau: 'CONFIRME',
        createdAt: '2026-08-01T10:00:00.000Z',
      },
      {
        id: 'rc010000-0000-4000-a000-000000000002',
        reservationId: 'r0100000-0000-4000-a000-000000000001',
        roomId: 'b0100000-0000-4000-a000-000000000001', // Salle des Nymphéas
        dateDebut: '2026-09-19T14:00:00.000Z',
        dateFin: '2026-09-20T02:00:00.000Z',
        tariffId: 't0100000-0000-4000-a000-000000000003',
        prixTtcCentimes: 20000,
        cautionCentimes: 30000,
        statutCreneau: 'CONFIRME',
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ],
    reservationEquipments: [
      {
        id: 're010000-0000-4000-a000-000000000001',
        reservationId: 'r0100000-0000-4000-a000-000000000001',
        equipmentId: 'e0100000-0000-4000-a000-000000000002', // Sono Portable 300W
        quantite: 1,
        dateDebut: '2026-09-18T14:00:00.000Z',
        dateFin: '2026-09-20T02:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'PREPARE',
        createdAt: '2026-08-01T10:00:00.000Z',
      },
      {
        id: 're010000-0000-4000-a000-000000000002',
        reservationId: 'r0100000-0000-4000-a000-000000000001',
        equipmentId: 'e0100000-0000-4000-a000-000000000005', // Praticables Scène
        quantite: 2,
        dateDebut: '2026-09-18T14:00:00.000Z',
        dateFin: '2026-09-20T02:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'PREPARE',
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000002',
    reference: 'RES-2026-0043',
    userId: 'u0100000-0000-4000-a000-000000000003', // Sophie DUBOIS
    titreEvenement: 'Fête de famille & Anniversaire 50 ans',
    natureEvenement: 'ANNIVERSAIRE',
    nombrePersonnesAttendu: 70,
    statut: 'EN_ATTENTE_INSTRUCTION',
    dateExpirationOption: null,
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 15000,
    montantTotalTtcCentimes: 18000, // 180,00 €
    cautionTotaleCentimes: 30000,
    statutPaiement: 'EN_ATTENTE',
    statutCaution: 'NON_DEPOSEE',
    attestationAssuranceDocId: 'd0100000-0000-4000-a000-000000000009',
    dateDemande: '2026-08-20T11:15:00.000Z',
    dateDecision: null,
    decisionParUserId: null,
    createdAt: '2026-08-20T11:15:00.000Z',
    updatedAt: '2026-08-20T11:15:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000003',
        reservationId: 'r0100000-0000-4000-a000-000000000002',
        roomId: 'b0100000-0000-4000-a000-000000000002', // Espace Polyvalent du Triforium
        dateDebut: '2026-09-26T10:00:00.000Z',
        dateFin: '2026-09-26T23:00:00.000Z',
        tariffId: null,
        prixTtcCentimes: 18000,
        cautionCentimes: 30000,
        statutCreneau: 'EN_ATTENTE',
        createdAt: '2026-08-20T11:15:00.000Z',
      },
    ],
    reservationEquipments: [
      {
        id: 're010000-0000-4000-a000-000000000003',
        reservationId: 'r0100000-0000-4000-a000-000000000002',
        equipmentId: 'e0100000-0000-4000-a000-000000000001', // Vidéoprojecteur Laser
        quantite: 1,
        dateDebut: '2026-09-26T10:00:00.000Z',
        dateFin: '2026-09-26T23:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-20T11:15:00.000Z',
      },
      {
        id: 're010000-0000-4000-a000-000000000004',
        reservationId: 'r0100000-0000-4000-a000-000000000002',
        equipmentId: 'e0100000-0000-4000-a000-000000000003', // Tables Pliantes
        quantite: 2,
        dateDebut: '2026-09-26T10:00:00.000Z',
        dateFin: '2026-09-26T23:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-20T11:15:00.000Z',
      },
    ],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000003',
    reference: 'RES-2026-0044',
    userId: 'u0100000-0000-4000-a000-000000000004', // Club Échecs
    titreEvenement: 'Assemblée Générale Annuelle',
    natureEvenement: 'REUNION',
    nombrePersonnesAttendu: 40,
    statut: 'VALIDEE',
    dateExpirationOption: null,
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 0,
    montantTotalTtcCentimes: 0, // Gratuité votée association communale
    cautionTotaleCentimes: 15000,
    statutPaiement: 'SOLDE_REGLE',
    statutCaution: 'RECUE_VALIDE',
    attestationAssuranceDocId: null,
    dateDemande: '2026-07-15T09:00:00.000Z',
    dateDecision: '2026-07-18T10:00:00.000Z',
    decisionParUserId: 'u0100000-0000-4000-a000-000000000007',
    createdAt: '2026-07-15T09:00:00.000Z',
    updatedAt: '2026-07-18T10:00:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000004',
        reservationId: 'r0100000-0000-4000-a000-000000000003',
        roomId: 'b0100000-0000-4000-a000-000000000004', // Salle Dauphiné
        dateDebut: '2026-09-12T18:30:00.000Z',
        dateFin: '2026-09-12T21:30:00.000Z',
        tariffId: null,
        prixTtcCentimes: 0,
        cautionCentimes: 15000,
        statutCreneau: 'CONFIRME',
        createdAt: '2026-07-15T09:00:00.000Z',
      },
    ],
    reservationEquipments: [],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000004',
    reference: 'RES-2026-0045',
    userId: 'u0100000-0000-4000-a000-000000000005', // SAS LOGIS SUD-EST
    titreEvenement: 'Séminaire régional d’entreprise & Conférence',
    natureEvenement: 'CONGRES',
    nombrePersonnesAttendu: 150,
    statut: 'OPTION_TEMPORAIRE',
    dateExpirationOption: '2026-09-25T18:00:00.000Z',
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 43333,
    montantTotalTtcCentimes: 52000, // 520,00 €
    cautionTotaleCentimes: 80000,
    statutPaiement: 'EN_ATTENTE',
    statutCaution: 'RECUE_VALIDE',
    attestationAssuranceDocId: null,
    dateDemande: '2026-08-28T14:00:00.000Z',
    dateDecision: null,
    decisionParUserId: null,
    createdAt: '2026-08-28T14:00:00.000Z',
    updatedAt: '2026-08-28T14:00:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000005',
        reservationId: 'r0100000-0000-4000-a000-000000000004',
        roomId: 'b0100000-0000-4000-a000-000000000001', // Salle des Nymphéas
        dateDebut: '2026-10-05T08:00:00.000Z',
        dateFin: '2026-10-05T18:00:00.000Z',
        tariffId: 't0100000-0000-4000-a000-000000000005',
        prixTtcCentimes: 52000,
        cautionCentimes: 80000,
        statutCreneau: 'OPTION_TEMPORAIRE',
        createdAt: '2026-08-28T14:00:00.000Z',
      },
    ],
    reservationEquipments: [
      {
        id: 're010000-0000-4000-a000-000000000005',
        reservationId: 'r0100000-0000-4000-a000-000000000004',
        equipmentId: 'e0100000-0000-4000-a000-000000000001',
        quantite: 2,
        dateDebut: '2026-10-05T08:00:00.000Z',
        dateFin: '2026-10-05T18:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-28T14:00:00.000Z',
      },
      {
        id: 're010000-0000-4000-a000-000000000006',
        reservationId: 'r0100000-0000-4000-a000-000000000004',
        equipmentId: 'e0100000-0000-4000-a000-000000000002',
        quantite: 1,
        dateDebut: '2026-10-05T08:00:00.000Z',
        dateFin: '2026-10-05T18:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-28T14:00:00.000Z',
      },
      {
        id: 're010000-0000-4000-a000-000000000007',
        reservationId: 'r0100000-0000-4000-a000-000000000004',
        equipmentId: 'e0100000-0000-4000-a000-000000000004',
        quantite: 2,
        dateDebut: '2026-10-05T08:00:00.000Z',
        dateFin: '2026-10-05T18:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-28T14:00:00.000Z',
      },
    ],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000005',
    reference: 'RES-2026-0046',
    userId: 'u0100000-0000-4000-a000-000000000006', // Alexandre BENOIT
    titreEvenement: 'Cocktail de fiançailles',
    natureEvenement: 'MARIAGE',
    nombrePersonnesAttendu: 90,
    statut: 'REFUSEE',
    dateExpirationOption: null,
    motifRefus: 'Salle indisponible pour cause de travaux de réfection de la toiture programmés par la commune.',
    motifAnnulation: null,
    montantTotalHtCentimes: 12500,
    montantTotalTtcCentimes: 15000,
    cautionTotaleCentimes: 25000,
    statutPaiement: 'EN_ATTENTE',
    statutCaution: 'NON_DEPOSEE',
    attestationAssuranceDocId: null,
    dateDemande: '2026-08-10T16:00:00.000Z',
    dateDecision: '2026-08-12T11:00:00.000Z',
    decisionParUserId: 'u0100000-0000-4000-a000-000000000007',
    createdAt: '2026-08-10T16:00:00.000Z',
    updatedAt: '2026-08-12T11:00:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000006',
        reservationId: 'r0100000-0000-4000-a000-000000000005',
        roomId: 'b0100000-0000-4000-a000-000000000005', // Côteau de Chasse
        dateDebut: '2026-09-30T12:00:00.000Z',
        dateFin: '2026-09-30T22:00:00.000Z',
        tariffId: null,
        prixTtcCentimes: 15000,
        cautionCentimes: 25000,
        statutCreneau: 'ANNULE',
        createdAt: '2026-08-10T16:00:00.000Z',
      },
    ],
    reservationEquipments: [],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000006',
    reference: 'RES-2026-0038',
    userId: 'u0100000-0000-4000-a000-000000000001', // Camille VIAL-BERNARD
    titreEvenement: 'Fête d’anniversaire 18 ans',
    natureEvenement: 'ANNIVERSAIRE',
    nombrePersonnesAttendu: 50,
    statut: 'VALIDEE',
    dateExpirationOption: null,
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 12500,
    montantTotalTtcCentimes: 15000, // 150,00 €
    cautionTotaleCentimes: 25000,
    statutPaiement: 'SOLDE_REGLE',
    statutCaution: 'RECUE_VALIDE',
    attestationAssuranceDocId: 'd0100000-0000-4000-a000-000000000010',
    dateDemande: '2026-06-15T14:20:00.000Z',
    dateDecision: '2026-06-18T16:00:00.000Z',
    decisionParUserId: 'u0100000-0000-4000-a000-000000000007',
    createdAt: '2026-06-15T14:20:00.000Z',
    updatedAt: '2026-06-18T16:00:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000007',
        reservationId: 'r0100000-0000-4000-a000-000000000006',
        roomId: 'b0100000-0000-4000-a000-000000000005', // Côteau de Chasse
        dateDebut: '2026-08-15T14:00:00.000Z',
        dateFin: '2026-08-15T23:00:00.000Z',
        tariffId: null,
        prixTtcCentimes: 15000,
        cautionCentimes: 25000,
        statutCreneau: 'CONFIRME',
        createdAt: '2026-06-15T14:20:00.000Z',
      },
    ],
    reservationEquipments: [
      {
        id: 're010000-0000-4000-a000-000000000008',
        reservationId: 'r0100000-0000-4000-a000-000000000006',
        equipmentId: 'e0100000-0000-4000-a000-000000000003',
        quantite: 3,
        dateDebut: '2026-08-15T14:00:00.000Z',
        dateFin: '2026-08-15T23:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'RESTITUE',
        createdAt: '2026-06-15T14:20:00.000Z',
      },
    ],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000007',
    reference: 'RES-2026-0040',
    userId: 'u0100000-0000-4000-a000-000000000001', // Camille VIAL-BERNARD
    titreEvenement: 'Réunion des voisins de quartier',
    natureEvenement: 'REUNION',
    nombrePersonnesAttendu: 25,
    statut: 'EN_ATTENTE_INSTRUCTION',
    dateExpirationOption: null,
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 0,
    montantTotalTtcCentimes: 0,
    cautionTotaleCentimes: 10000,
    statutPaiement: 'EN_ATTENTE',
    statutCaution: 'NON_DEPOSEE',
    attestationAssuranceDocId: null,
    dateDemande: '2026-09-01T09:30:00.000Z',
    dateDecision: null,
    decisionParUserId: null,
    createdAt: '2026-09-01T09:30:00.000Z',
    updatedAt: '2026-09-01T09:30:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000008',
        reservationId: 'r0100000-0000-4000-a000-000000000007',
        roomId: 'b0100000-0000-4000-a000-000000000004', // Salle Dauphiné
        dateDebut: '2026-09-22T18:00:00.000Z',
        dateFin: '2026-09-22T20:30:00.000Z',
        tariffId: null,
        prixTtcCentimes: 0,
        cautionCentimes: 10000,
        statutCreneau: 'EN_ATTENTE',
        createdAt: '2026-09-01T09:30:00.000Z',
      },
    ],
    reservationEquipments: [],
  },
  {
    id: 'r0100000-0000-4000-a000-000000000008',
    reference: 'RES-2026-0041',
    userId: 'u0100000-0000-4000-a000-000000000001', // Camille VIAL-BERNARD
    titreEvenement: 'Repas des vendanges',
    natureEvenement: 'FESTIVITE',
    nombrePersonnesAttendu: 35,
    statut: 'OPTION_TEMPORAIRE',
    dateExpirationOption: '2026-09-28T18:00:00.000Z',
    motifRefus: null,
    motifAnnulation: null,
    montantTotalHtCentimes: 10000,
    montantTotalTtcCentimes: 12000, // 120,00 €
    cautionTotaleCentimes: 20000,
    statutPaiement: 'ACOMPTE_REGLE',
    statutCaution: 'RECUE_VALIDE',
    attestationAssuranceDocId: 'd0100000-0000-4000-a000-000000000010',
    dateDemande: '2026-08-25T11:00:00.000Z',
    dateDecision: null,
    decisionParUserId: null,
    createdAt: '2026-08-25T11:00:00.000Z',
    updatedAt: '2026-08-25T11:00:00.000Z',
    reservationRooms: [
      {
        id: 'rc010000-0000-4000-a000-000000000009',
        reservationId: 'r0100000-0000-4000-a000-000000000008',
        roomId: 'b0100000-0000-4000-a000-000000000003', // Salle de Réunion de la Commanderie
        dateDebut: '2026-10-10T11:30:00.000Z',
        dateFin: '2026-10-10T17:00:00.000Z',
        tariffId: null,
        prixTtcCentimes: 12000,
        cautionCentimes: 20000,
        statutCreneau: 'OPTION_TEMPORAIRE',
        createdAt: '2026-08-25T11:00:00.000Z',
      },
    ],
    reservationEquipments: [
      {
        id: 're010000-0000-4000-a000-000000000009',
        reservationId: 'r0100000-0000-4000-a000-000000000008',
        equipmentId: 'e0100000-0000-4000-a000-000000000003',
        quantite: 4,
        dateDebut: '2026-10-10T11:30:00.000Z',
        dateFin: '2026-10-10T17:00:00.000Z',
        tariffId: null,
        prixUnitaireTtcCentimes: 0,
        prixTotalTtcCentimes: 0,
        statutPreparation: 'A_PREPARER',
        createdAt: '2026-08-25T11:00:00.000Z',
      },
    ],
  },
];
