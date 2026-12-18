/**
 * =============================================================================
 * PubliLoc — Module Authentification (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.config';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { RegisterInput, LoginInput, ChangePasswordInput } from './auth.schemas';
import { IAuthRepository, authRepository, UserWithProfile } from './auth.repository';
import {
  AuthResponseDto,
  JwtScope,
  JwtUserPayload,
  SafeUserDto,
  UserRgpdExportDto,
  USER_ROLES,
  UserRole,
} from './auth.types';
import { sessionRevocationService, SessionRevocationService } from './session-revocation.service';
import { RevocationReason } from './session-revocation.types';
import { reservationsRepository } from '../reservations/reservations.repository';
import {
  IReservationsRepository,
  ReservationWithDetails,
  ReservationRoomWithDetails,
  ReservationEquipmentWithDetails,
} from '../reservations/reservations.types';
import { IDocumentsRepository, documentsRepository } from '../documents/documents.repository';
import { ISignaturesRepository, signaturesRepository } from '../signatures/signatures.repository';
import { mfaService, MfaService } from './mfa.service';
import { getQuickLoginAccountEmail, isQuickLoginEnabled } from './quick-login.config';

const BCRYPT_ROUNDS = 12;

export class AuthService {
  constructor(
    private repository: IAuthRepository = authRepository,
    private reservationsRepo: IReservationsRepository = reservationsRepository,
    private documentsRepo: IDocumentsRepository = documentsRepository,
    private signaturesRepo: ISignaturesRepository = signaturesRepository,
    private mfa: MfaService = mfaService,
  ) {}

  /**
   * Hache un mot de passe de façon sécurisée (bcrypt - 12 tours)
   */
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  /**
   * Compare un mot de passe en clair avec un hachage bcrypt
   */
  async comparePassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Génère un JSON Web Token signé contenant les assertions de session
   */
  generateToken(
    payload: Omit<JwtUserPayload, 'iat' | 'exp'>,
    customExpiresIn?: string,
  ): { token: string; expiresIn: string } {
    const secret = env.JWT_SECRET;
    const expiresIn = customExpiresIn || env.JWT_EXPIRES_IN || '7d';

    const jti = payload.jti || crypto.randomUUID();
    const iatMs = payload.iatMs || Date.now();

    const fullPayload: JwtUserPayload = {
      ...payload,
      jti,
      iatMs,
      scope: payload.scope || 'FULL',
      mustChangePassword: payload.mustChangePassword ?? false,
    };

    const token = jwt.sign(fullPayload, secret, {
      expiresIn: expiresIn as SignOptions['expiresIn'],
    });

    return { token, expiresIn };
  }

  /**
   * Vérifie et décode un JSON Web Token
   * Vérifie la signature, l'expiration et l'absence dans la liste de révocation (in-memory O(1) & PostgreSQL)
   */
  verifyToken(token: string): JwtUserPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as JwtUserPayload;

      // Contrôle de la liste de révocation des sessions
      if (sessionRevocationService.isRevoked(decoded, token)) {
        throw new UnauthorizedError('Session révoquée : ce jeton a été invalidé');
      }

      return decoded;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      const message = err instanceof Error ? err.message : 'Invalid token';
      throw new UnauthorizedError(`Session invalide ou expirée: ${message}`);
    }
  }

  /**
   * Invalide explicitement un jeton de session
   */
  async revokeToken(
    token: string,
    reason: RevocationReason = 'LOGOUT',
    correlationId?: string,
  ): Promise<void> {
    await sessionRevocationService.revokeToken(token, reason, correlationId);
  }

  /**
   * Invalide l'ensemble des sessions actives d'un utilisateur
   */
  async revokeAllUserSessions(
    userId: string,
    reason: RevocationReason,
    correlationId?: string,
  ): Promise<void> {
    await sessionRevocationService.revokeAllUserSessions(userId, reason, correlationId);
  }

  /**
   * Convertit une entité utilisateur interne en SafeUserDto
   */
  toSafeUserDto(data: UserWithProfile): SafeUserDto {
    const { user, profile } = data;
    return {
      id: user.id,
      email: user.email,
      roleId: user.role_id,
      role: user.role_id,
      statut: user.statut,
      mustChangePassword: Boolean(user.must_change_password),
      mfaEnabled: Boolean(user.mfa_enabled),
      consentRgpdAt: user.consent_rgpd_at
        ? new Date(user.consent_rgpd_at).toISOString()
        : new Date().toISOString(),
      lastLoginAt: user.last_login_at ? new Date(user.last_login_at).toISOString() : null,
      createdAt: user.created_at
        ? new Date(user.created_at).toISOString()
        : new Date().toISOString(),
      profile: profile
        ? {
            profileType: profile.profile_type,
            nom: profile.nom,
            prenom: profile.prenom,
            organisationNom: profile.organisation_nom,
            telephone: profile.telephone,
            ville: profile.ville,
            codePostal: profile.code_postal,
          }
        : undefined,
    };
  }

  /**
   * Inscription d'un nouvel utilisateur avec email, mot de passe haché et consentement RGPD
   */
  async register(
    input: RegisterInput,
    correlationId?: string,
  ): Promise<{ user: SafeUserDto; token: string; expiresIn: string }> {
    const normalizedEmail = input.email.toLowerCase().trim();

    // 1. Vérification d'unicité de l'email
    const existing = await this.repository.findByEmail(normalizedEmail);
    if (existing) {
      logger.warn('Tentative d’inscription avec une adresse email déjà enregistrée', {
        correlationId,
        context: 'AuthService.register',
        meta: { email: normalizedEmail },
      });
      throw new ConflictError('Un compte existe déjà avec cette adresse email');
    }

    // 2. Rôle forcé à CITOYEN en dur pour toute inscription publique (sécurité RBAC stricte)
    const roleId: UserRole = USER_ROLES.CITOYEN;

    // 3. Hachage sécurisé du mot de passe (sans jamais le logger)
    const passwordHash = await this.hashPassword(input.password);

    // 4. Création en base de données
    const createdUserWithProfile = await this.repository.createUser({
      email: normalizedEmail,
      passwordHash,
      roleId,
      statut: 'ACTIF',
      profile: input.profile,
    });

    const safeUser = this.toSafeUserDto(createdUserWithProfile);

    // 5. Émission du JWT
    const { token, expiresIn } = this.generateToken({
      sub: safeUser.id,
      email: safeUser.email,
      role: safeUser.roleId,
      statut: safeUser.statut,
    });

    logger.info('Inscription réussie d’un nouvel utilisateur', {
      correlationId,
      context: 'AuthService.register',
      meta: {
        userId: safeUser.id,
        email: safeUser.email,
        role: safeUser.roleId,
      },
    });

    return {
      user: safeUser,
      token,
      expiresIn,
    };
  }

  /**
   * Connexion avec email et mot de passe
   */
  async login(input: LoginInput, correlationId?: string): Promise<AuthResponseDto> {
    const normalizedEmail = input.email.toLowerCase().trim();

    // 1. Recherche de l'utilisateur
    const userWithProfile = await this.repository.findByEmail(normalizedEmail);
    if (!userWithProfile) {
      logger.warn('Échec de connexion : email inexistant', {
        correlationId,
        context: 'AuthService.login',
        meta: { email: normalizedEmail },
      });
      throw new UnauthorizedError('Identifiants invalides');
    }

    const { user } = userWithProfile;

    // 2. Vérification de l'existence d'un mot de passe (ex: compte exclusivement FranceConnect)
    if (!user.password_hash) {
      logger.warn('Échec de connexion : compte sans mot de passe local', {
        correlationId,
        context: 'AuthService.login',
        meta: { userId: user.id },
      });
      throw new UnauthorizedError('Identifiants invalides');
    }

    // 3. Vérification du mot de passe haché
    const isPasswordValid = await this.comparePassword(input.password, user.password_hash);
    if (!isPasswordValid) {
      logger.warn('Échec de connexion : mot de passe erroné', {
        correlationId,
        context: 'AuthService.login',
        meta: { userId: user.id, email: normalizedEmail },
      });
      throw new UnauthorizedError('Identifiants invalides');
    }

    // 4. Vérification du statut du compte
    if (user.statut === 'SUSPENDU') {
      logger.warn('Tentative de connexion sur compte suspendu', {
        correlationId,
        context: 'AuthService.login',
        meta: { userId: user.id },
      });
      throw new ForbiddenError('Ce compte a été suspendu par un administrateur');
    }

    if (user.statut !== 'ACTIF') {
      logger.warn('Tentative de connexion sur compte non actif', {
        correlationId,
        context: 'AuthService.login',
        meta: { userId: user.id, statut: user.statut },
      });
      throw new ForbiddenError('Ce compte est inactif ou désactivé');
    }

    // 5. Contrôle du second facteur (MFA / TOTP) pour GESTIONNAIRE et ADMINISTRATEUR
    const isPrivilegedRole =
      user.role_id === USER_ROLES.GESTIONNAIRE || user.role_id === USER_ROLES.ADMINISTRATEUR;
    const isMfaActive = Boolean(user.mfa_enabled);

    if (isPrivilegedRole && isMfaActive) {
      if (input.mfaCode) {
        // Validation directe du second facteur fourni dans la requête de login
        const mfaResult = await this.mfa.verifyLoginCode(user, input.mfaCode);
        if (!mfaResult.success) {
          logger.warn('Échec de connexion : code second facteur (MFA/TOTP) invalide', {
            correlationId,
            context: 'AuthService.login',
            meta: { userId: user.id, email: normalizedEmail },
          });
          throw new UnauthorizedError(
            'Code de double authentification (TOTP ou secours) invalide ou expiré',
          );
        }
      } else {
        // Second facteur requis : émission d'un ticket temporaire de défi MFA (5 min) sans session complète
        logger.info('Connexion nécessitant un second facteur (MFA actif)', {
          correlationId,
          context: 'AuthService.login',
          meta: { userId: user.id, email: normalizedEmail, role: user.role_id },
        });

        const { token: mfaTicket } = this.generateToken(
          {
            sub: user.id,
            email: user.email,
            role: user.role_id,
            statut: user.statut,
            scope: 'MFA_CHALLENGE',
          },
          '5m',
        );

        return {
          mfaRequired: true,
          mfaTicket,
          expiresIn: '5m',
        };
      }
    }

    // 6. Mise à jour de la dernière connexion
    await this.repository.updateLastLogin(user.id);

    const safeUser = this.toSafeUserDto(userWithProfile);

    // 7. Émission du JWT (Portée limitée si changement de mot de passe obligatoire)
    const mustChangePassword = Boolean(user.must_change_password);
    const scope: JwtScope = mustChangePassword ? 'PASSWORD_CHANGE_ONLY' : 'FULL';

    const { token, expiresIn } = this.generateToken({
      sub: safeUser.id,
      email: safeUser.email,
      role: safeUser.roleId,
      statut: safeUser.statut,
      scope,
      mustChangePassword,
    });

    logger.info('Connexion réussie', {
      correlationId,
      context: 'AuthService.login',
      meta: {
        userId: safeUser.id,
        email: safeUser.email,
        role: safeUser.roleId,
        scope,
        mustChangePassword,
      },
    });

    return {
      user: safeUser,
      token,
      expiresIn,
    };
  }

  /**
   * Connexion rapide sans identifiants réservée exclusivement aux environnements hors production.
   * Double contrôle de sécurité : retourne 404 dès que la fonctionnalité est désactivée ou en production.
   */
  async quickLogin(
    roleId: UserRole,
    correlationId?: string,
    envMap: Record<string, string | undefined> = process.env,
  ): Promise<AuthResponseDto> {
    if (!isQuickLoginEnabled(envMap)) {
      throw new NotFoundError('Ressource introuvable');
    }

    const demoEmail = getQuickLoginAccountEmail(roleId).toLowerCase().trim();
    const userWithProfile = await this.repository.findByEmail(demoEmail);

    if (!userWithProfile) {
      logger.warn('Connexion rapide impossible : compte de démonstration absent en base', {
        correlationId,
        context: 'AuthService.quickLogin',
        meta: { roleId },
      });
      throw new NotFoundError(
        "Ce compte de démonstration n'est pas encore présent en base. Exécutez 'npm run seed:demo' sur le serveur.",
      );
    }

    const { user } = userWithProfile;

    if (user.role_id !== roleId) {
      logger.warn(
        'Connexion rapide refusée : incohérence entre le rôle demandé et le compte en base',
        {
          correlationId,
          context: 'AuthService.quickLogin',
          meta: { requestedRole: roleId, actualRole: user.role_id, userId: user.id },
        },
      );
      throw new ForbiddenError(
        'Le profil associé à ce compte de démonstration ne correspond pas au rôle demandé',
      );
    }

    if (user.statut !== 'ACTIF') {
      logger.warn('Connexion rapide refusée : compte de démonstration non actif', {
        correlationId,
        context: 'AuthService.quickLogin',
        meta: { userId: user.id, statut: user.statut },
      });
      throw new ForbiddenError('Ce compte de démonstration est inactif ou suspendu');
    }

    await this.repository.updateLastLogin(user.id);

    const safeUser = this.toSafeUserDto(userWithProfile);
    const { token, expiresIn } = this.generateToken({
      sub: safeUser.id,
      email: safeUser.email,
      role: safeUser.roleId,
      statut: safeUser.statut,
      scope: 'FULL',
      mustChangePassword: false,
    });

    logger.info('Connexion rapide hors production effectuée', {
      correlationId,
      context: 'AuthService.quickLogin',
      meta: {
        userId: safeUser.id,
        role: safeUser.roleId,
      },
    });

    return {
      user: safeUser,
      token,
      expiresIn,
    };
  }

  /**
   * Finalise une connexion après validation du challenge MFA (ticket temporaire + code TOTP/secours)
   */
  async completeMfaLogin(
    mfaTicket: string,
    code: string,
    correlationId?: string,
  ): Promise<AuthResponseDto> {
    // 1. Vérification du jeton de défi temporaire
    let decoded: JwtUserPayload;
    try {
      decoded = this.verifyToken(mfaTicket);
    } catch {
      throw new UnauthorizedError(
        'Jeton de défi MFA invalide ou expiré. Veuillez vous reconnecter.',
      );
    }

    if (decoded.scope !== 'MFA_CHALLENGE') {
      throw new UnauthorizedError('Portée de jeton invalide pour la résolution du défi MFA');
    }

    // 2. Récupération de l'utilisateur
    const userWithProfile = await this.repository.findById(decoded.sub);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user } = userWithProfile;

    if (user.statut !== 'ACTIF') {
      throw new ForbiddenError('Ce compte est inactif ou désactivé');
    }

    // 3. Vérification du code TOTP ou de secours
    const mfaResult = await this.mfa.verifyLoginCode(user, code);
    if (!mfaResult.success) {
      logger.warn('Échec de résolution du défi MFA : code invalide', {
        correlationId,
        context: 'AuthService.completeMfaLogin',
        meta: { userId: user.id, email: user.email },
      });
      throw new UnauthorizedError(
        'Code de double authentification (TOTP ou secours) invalide ou expiré',
      );
    }

    // 4. Mise à jour de la dernière connexion
    await this.repository.updateLastLogin(user.id);

    const safeUser = this.toSafeUserDto(userWithProfile);

    // 5. Émission du JWT de session complet
    const mustChangePassword = Boolean(user.must_change_password);
    const scope: JwtScope = mustChangePassword ? 'PASSWORD_CHANGE_ONLY' : 'FULL';

    const { token, expiresIn } = this.generateToken({
      sub: safeUser.id,
      email: safeUser.email,
      role: safeUser.roleId,
      statut: safeUser.statut,
      scope,
      mustChangePassword,
    });

    logger.info('Connexion MFA réussie', {
      correlationId,
      context: 'AuthService.completeMfaLogin',
      meta: {
        userId: safeUser.id,
        email: safeUser.email,
        role: safeUser.roleId,
        isBackupCode: mfaResult.isBackupCode,
      },
    });

    return {
      user: safeUser,
      token,
      expiresIn,
    };
  }

  /**
   * Changement de mot de passe utilisateur
   * - Vérifie l'existence et l'état actif du compte
   * - Vérifie le mot de passe actuel (mot de passe temporaire ou existant)
   * - Hache et persiste le nouveau mot de passe
   * - Réinitialise must_change_password à false
   * - Émet un nouveau JWT à portée complète
   */
  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    correlationId?: string,
  ): Promise<{ user: SafeUserDto; token: string; expiresIn: string }> {
    // 1. Recherche de l'utilisateur
    const userWithProfile = await this.repository.findById(userId);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user } = userWithProfile;

    // 2. Vérification du statut du compte
    if (user.statut === 'SUSPENDU') {
      logger.warn('Tentative de changement de mot de passe sur compte suspendu', {
        correlationId,
        context: 'AuthService.changePassword',
        meta: { userId },
      });
      throw new ForbiddenError('Ce compte a été suspendu par un administrateur');
    }

    if (user.statut !== 'ACTIF') {
      logger.warn('Tentative de changement de mot de passe sur compte inactif', {
        correlationId,
        context: 'AuthService.changePassword',
        meta: { userId, statut: user.statut },
      });
      throw new ForbiddenError('Ce compte est inactif ou désactivé');
    }

    // 3. Vérification de l'existence d'un hash local
    if (!user.password_hash) {
      throw new UnauthorizedError('Ce compte ne dispose pas d’un mot de passe modifiable');
    }

    // 4. Vérification du mot de passe actuel
    const isCurrentPasswordValid = await this.comparePassword(
      input.currentPassword,
      user.password_hash,
    );
    if (!isCurrentPasswordValid) {
      logger.warn('Échec du changement de mot de passe : mot de passe actuel invalide', {
        correlationId,
        context: 'AuthService.changePassword',
        meta: { userId: user.id },
      });
      throw new UnauthorizedError('Le mot de passe actuel est incorrect');
    }

    // 5. Vérification que le nouveau mot de passe diffère de l'actuel
    const isSamePassword = await this.comparePassword(input.newPassword, user.password_hash);
    if (isSamePassword) {
      throw new BadRequestError(
        'Le nouveau mot de passe doit être différent du mot de passe actuel',
      );
    }

    // 6. Hachage sécurisé du nouveau mot de passe
    const newPasswordHash = await this.hashPassword(input.newPassword);

    // 7. Mise à jour atomique en base de données
    const updatedUserWithProfile = await this.repository.updatePassword(user.id, newPasswordHash);
    const safeUser = this.toSafeUserDto(updatedUserWithProfile);

    // Invalidation immédiate de toutes les sessions antérieures de l'utilisateur (sécurité post-changement de mot de passe)
    await sessionRevocationService.revokeAllUserSessions(user.id, 'PASSWORD_CHANGE', correlationId);

    // 8. Émission d'un nouveau JWT à portée complète
    const { token, expiresIn } = this.generateToken({
      sub: safeUser.id,
      email: safeUser.email,
      role: safeUser.roleId,
      statut: safeUser.statut,
      scope: 'FULL',
      mustChangePassword: false,
    });

    logger.info('Mot de passe mis à jour avec succès et accès normal restauré', {
      correlationId,
      context: 'AuthService.changePassword',
      meta: {
        userId: safeUser.id,
        email: safeUser.email,
        role: safeUser.roleId,
      },
    });

    return {
      user: safeUser,
      token,
      expiresIn,
    };
  }

  /**
   * Récupère les données d'un utilisateur connecté
   */
  async getCurrentUser(userId: string, correlationId?: string): Promise<SafeUserDto> {
    const userWithProfile = await this.repository.findById(userId);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    if (userWithProfile.user.statut !== 'ACTIF') {
      throw new ForbiddenError('Ce compte est suspendu ou inactif');
    }

    return this.toSafeUserDto(userWithProfile);
  }

  /**
   * Droit d'accès et portabilité RGPD (Articles 15 & 20 RGPD)
   * Consolide l'ensemble des données personnelles de l'usager connecté :
   * - Compte utilisateur (sans mot de passe)
   * - Profil & coordonnées
   * - Historique de toutes ses réservations (salles et matériels)
   * - Métadonnées de ses documents téléversés
   * - Traçabilité de ses acquittements et signatures formelles
   * Opération en lecture pure sans aucun effet de bord en écriture.
   */
  async exportUserData(
    userId: string,
    options?: { correlationId?: string; ip?: string; userAgent?: string },
  ): Promise<UserRgpdExportDto> {
    const correlationId = options?.correlationId;

    // 1. Récupération de l'utilisateur et de son profil
    const userWithProfile = await this.repository.findById(userId);
    if (!userWithProfile) {
      logger.warn('Tentative d’export RGPD pour un utilisateur inexistant', {
        correlationId,
        context: 'AuthService.exportUserData',
        meta: { userId },
      });
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user, profile } = userWithProfile;

    // 2. Récupération de l'historique de l'ensemble de ses réservations (sans pagination restrictive)
    const reservationsResult = await this.reservationsRepo.findByUserId(userId, {
      limit: 1000,
    });

    // 3. Récupération des documents téléversés par l'usager
    const documents = await this.documentsRepo.findAll({
      uploader_user_id: userId,
    });

    // 4. Récupération des signatures / acquittements effectués par l'usager
    const signatures = await this.signaturesRepo.findBySignedByUserId(userId);

    // 5. Journalisation de l'export RGPD via l'infrastructure existante logger
    logger.info('Export RGPD des données personnelles exécuté avec succès', {
      correlationId,
      context: 'AuthService.exportUserData',
      meta: {
        userId: user.id,
        userEmail: user.email,
        userRole: user.role_id,
        reservationsCount: reservationsResult.items.length,
        documentsCount: documents.length,
        signaturesCount: signatures.length,
        ip: options?.ip,
        userAgent: options?.userAgent,
        exportedAt: new Date().toISOString(),
      },
    });

    // 6. Formatage de la structure consolidée JSON
    const exportPayload: UserRgpdExportDto = {
      exportMetadata: {
        generatedAt: new Date().toISOString(),
        rgpdArticle: 'Articles 15 (Droit d’accès) et 20 (Droit à la portabilité) du RGPD',
        version: '1.0',
        requestedByUserId: user.id,
      },
      account: {
        id: user.id,
        email: user.email,
        roleId: user.role_id,
        statut: user.statut,
        consentRgpdAt: user.consent_rgpd_at ? new Date(user.consent_rgpd_at).toISOString() : '',
        consentRgpdVersion: user.consent_rgpd_version ?? '1.0',
        lastLoginAt: user.last_login_at ? new Date(user.last_login_at).toISOString() : null,
        createdAt: user.created_at ? new Date(user.created_at).toISOString() : '',
        updatedAt: user.updated_at ? new Date(user.updated_at).toISOString() : '',
      },
      profile: profile
        ? {
            profileType: profile.profile_type,
            nom: profile.nom,
            prenom: profile.prenom,
            organisationNom: profile.organisation_nom ?? null,
            numeroSiret: profile.numero_siret ?? null,
            telephone: profile.telephone,
            adresseLigne1: profile.adresse_ligne1,
            adresseLigne2: profile.adresse_ligne2 ?? null,
            codePostal: profile.code_postal,
            ville: profile.ville,
            justificatifDomicileValide: Boolean(profile.justificatif_domicile_valide),
            justificatifDomicileDocId: profile.justificatif_domicile_doc_id ?? null,
            justificatifDomicileDate: profile.justificatif_domicile_date
              ? new Date(profile.justificatif_domicile_date).toISOString()
              : null,
            createdAt: profile.created_at ? new Date(profile.created_at).toISOString() : '',
            updatedAt: profile.updated_at ? new Date(profile.updated_at).toISOString() : '',
          }
        : null,
      reservations: reservationsResult.items.map((res: ReservationWithDetails) => ({
        id: res.id,
        reference: res.reference,
        titreEvenement: res.titre_evenement,
        natureEvenement: res.nature_evenement,
        nombrePersonnesAttendu: res.nombre_personnes_attendu,
        statut: res.statut,
        dateDemande: res.date_demande ? new Date(res.date_demande).toISOString() : '',
        dateDecision: res.date_decision ? new Date(res.date_decision).toISOString() : null,
        montantTotalHtCentimes: res.montant_total_ht_centimes,
        montantTotalTtcCentimes: res.montant_total_ttc_centimes,
        cautionTotaleCentimes: res.caution_totale_centimes,
        statutPaiement: res.statut_paiement,
        statutCaution: res.statut_caution,
        motifRefus: res.motif_refus ?? null,
        motifAnnulation: res.motif_annulation ?? null,
        rooms: (res.rooms || []).map((room: ReservationRoomWithDetails) => ({
          id: room.id,
          roomId: room.room_id,
          roomNom: room.room_nom,
          roomCode: room.room_code,
          dateDebut: room.date_debut ? new Date(room.date_debut).toISOString() : '',
          dateFin: room.date_fin ? new Date(room.date_fin).toISOString() : '',
          prixTtcCentimes: room.prix_ttc_centimes,
          cautionCentimes: room.caution_centimes,
          statutCreneau: room.statut_creneau,
        })),
        equipments: (res.equipments || []).map((eq: ReservationEquipmentWithDetails) => ({
          id: eq.id,
          equipmentId: eq.equipment_id,
          equipmentNom: eq.equipment_nom,
          equipmentCode: eq.equipment_code,
          quantite: eq.quantite,
          dateDebut: eq.date_debut ? new Date(eq.date_debut).toISOString() : '',
          dateFin: eq.date_fin ? new Date(eq.date_fin).toISOString() : '',
          prixUnitaireTtcCentimes: eq.prix_unitaire_ttc_centimes,
          prixTotalTtcCentimes: eq.prix_total_ttc_centimes,
          statutPreparation: eq.statut_preparation,
        })),
      })),
      documents: documents.map(doc => ({
        id: doc.id,
        reference: doc.reference,
        type: doc.type,
        nomFichier: doc.nom_fichier,
        mimeType: doc.mime_type,
        tailleOctets: doc.taille_octets,
        checksumSha256: doc.checksum_sha256,
        statutVerification: doc.statut_verification,
        metadata: doc.metadata,
        createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : '',
        updatedAt: doc.updated_at ? new Date(doc.updated_at).toISOString() : '',
      })),
      signatures: signatures.map(sig => ({
        id: sig.id,
        documentId: sig.document_id,
        roleSignataire: sig.role_signataire,
        dateSignature: sig.date_signature ? new Date(sig.date_signature).toISOString() : '',
        ipSignataire: sig.ip_signataire,
        userAgent: sig.user_agent ?? null,
        methodeSignature: sig.methode_signature,
        signatureHash: sig.signature_hash,
        certificatReference: sig.certificat_reference ?? null,
        createdAt: sig.created_at ? new Date(sig.created_at).toISOString() : '',
      })),
    };

    return exportPayload;
  }
}

export const authService = new AuthService();
