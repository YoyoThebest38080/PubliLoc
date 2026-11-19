/**
 * =============================================================================
 * PubliLoc — Module Authentification (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

export const USER_ROLES = {
  CITOYEN: 'CITOYEN',
  GESTIONNAIRE: 'GESTIONNAIRE',
  ADMINISTRATEUR: 'ADMINISTRATEUR',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const USER_STATUSES = {
  ACTIF: 'ACTIF',
  INACTIF: 'INACTIF',
  SUSPENDU: 'SUSPENDU',
  ANONYMISE: 'ANONYMISE',
} as const;

export type UserStatus = (typeof USER_STATUSES)[keyof typeof USER_STATUSES];

export const PROFILE_TYPES = {
  PARTICULIER_RESIDENT: 'PARTICULIER_RESIDENT',
  PARTICULIER_EXTERIEUR: 'PARTICULIER_EXTERIEUR',
  ASSOCIATION_COMMUNALE: 'ASSOCIATION_COMMUNALE',
  ASSOCIATION_EXTERIEURE: 'ASSOCIATION_EXTERIEURE',
  ENTREPRISE: 'ENTREPRISE',
} as const;

export type ProfileType = (typeof PROFILE_TYPES)[keyof typeof PROFILE_TYPES];

/**
 * Données brutes de l'entité User stockée en base de données
 */
export interface UserEntity {
  id: string;
  email: string;
  password_hash: string | null;
  franceconnect_sub: string | null;
  role_id: UserRole;
  statut: UserStatus;
  must_change_password: boolean;
  consent_rgpd_at: Date;
  consent_rgpd_version: string;
  last_login_at: Date | null;
  anonymized_at: Date | null;
  mfa_enabled?: boolean;
  mfa_secret?: string | null;
  mfa_backup_codes?: Array<{ code_hash: string; used_at: string | null }>;
  mfa_enrolled_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Données brutes du profil utilisateur optionnel
 */
export interface UserProfileEntity {
  user_id: string;
  profile_type: ProfileType;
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
  justificatif_domicile_doc_id: string | null;
  justificatif_domicile_date: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * DTO utilisateur expurgé de tout mot de passe (sécurité stricte)
 */
export interface SafeUserDto {
  id: string;
  email: string;
  roleId: UserRole;
  role?: UserRole;
  statut: UserStatus;
  mustChangePassword: boolean;
  mfaEnabled?: boolean;
  consentRgpdAt: string;
  lastLoginAt: string | null;
  createdAt: string;
  profile?: {
    profileType: ProfileType;
    nom: string;
    prenom: string;
    organisationNom?: string | null;
    telephone: string;
    ville: string;
    codePostal: string;
  };
}

export type JwtScope = 'FULL' | 'PASSWORD_CHANGE_ONLY' | 'MFA_CHALLENGE';

/**
 * Payload contenu dans le JWT / Session
 */
export interface JwtUserPayload {
  sub: string;
  email: string;
  role: UserRole;
  statut: UserStatus;
  scope?: JwtScope;
  mustChangePassword?: boolean;
  jti?: string;
  iatMs?: number;
  iat?: number;
  exp?: number;
}

/**
 * Réponse retournée lors d'une authentification réussie ou d'une demande de 2FA
 */
export interface AuthResponseDto {
  user?: SafeUserDto;
  token?: string;
  expiresIn?: string;
  mfaRequired?: boolean;
  mfaTicket?: string;
}

/**
 * Réponses et structures de données pour le module Double Authentification (MFA / TOTP)
 */
export interface MfaSetupResponseDto {
  secret: string;
  qrCodeDataUrl: string;
  otpauthUrl: string;
}

export interface MfaEnableResponseDto {
  success: boolean;
  message: string;
  backupCodes: string[];
}

export interface MfaStatusResponseDto {
  mfaEnabled: boolean;
  enrolledAt: string | null;
  remainingBackupCodesCount: number;
}

/**
 * Structure de données pour l'export de données personnelles RGPD (Article 15 et 20 RGPD)
 */
export interface UserRgpdExportDto {
  exportMetadata: {
    generatedAt: string;
    rgpdArticle: string;
    version: string;
    requestedByUserId: string;
  };
  account: {
    id: string;
    email: string;
    roleId: string;
    statut: string;
    consentRgpdAt: string;
    consentRgpdVersion: string;
    lastLoginAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  profile: {
    profileType: string;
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
  } | null;
  reservations: Array<{
    id: string;
    reference: string;
    titreEvenement: string;
    natureEvenement: string;
    nombrePersonnesAttendu: number | null;
    statut: string;
    dateDemande: string;
    dateDecision: string | null;
    montantTotalHtCentimes: number;
    montantTotalTtcCentimes: number;
    cautionTotaleCentimes: number;
    statutPaiement: string;
    statutCaution: string;
    motifRefus: string | null;
    motifAnnulation: string | null;
    rooms: Array<{
      id: string;
      roomId: string;
      roomNom?: string;
      roomCode?: string;
      dateDebut: string;
      dateFin: string;
      prixTtcCentimes: number;
      cautionCentimes: number;
      statutCreneau: string;
    }>;
    equipments: Array<{
      id: string;
      equipmentId: string;
      equipmentNom?: string;
      equipmentCode?: string;
      quantite: number;
      dateDebut: string;
      dateFin: string;
      prixUnitaireTtcCentimes: number;
      prixTotalTtcCentimes: number;
      statutPreparation: string;
    }>;
  }>;
  documents: Array<{
    id: string;
    reference: string | null;
    type: string;
    nomFichier: string;
    mimeType: string;
    tailleOctets: number;
    checksumSha256: string | null;
    statutVerification: string;
    metadata: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
  }>;
  signatures: Array<{
    id: string;
    documentId: string;
    roleSignataire: string;
    dateSignature: string;
    ipSignataire: string;
    userAgent: string | null;
    methodeSignature: string;
    signatureHash: string;
    certificatReference: string | null;
    createdAt: string;
  }>;
}
