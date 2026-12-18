/**
 * =============================================================================
 * PubliLoc — Module Double Authentification (Service Métier MFA / TOTP RFC 6238)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Sécurisation des accès à privilèges (GESTIONNAIRE et ADMINISTRATEUR).
 *
 * Spécifications :
 * - Standard : TOTP RFC 6238 (HMAC-SHA1, 30s, 6 chiffres)
 * - Compatibilité : Google Authenticator, Microsoft Authenticator, Authy, FreeOTP
 * - Chiffrement au repos : AES-256-GCM du secret TOTP via le module encryption.ts
 * - Codes de secours : 8 codes de récupération à usage unique générés par CSPRNG
 * - Restriction de périmètre : GESTIONNAIRE et ADMINISTRATEUR uniquement
 * =============================================================================
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { query } from '../../database/pool';
import { IAuthRepository, authRepository } from './auth.repository';
import {
  JwtUserPayload,
  MfaEnableResponseDto,
  MfaSetupResponseDto,
  MfaStatusResponseDto,
  UserEntity,
  USER_ROLES,
} from './auth.types';
import { encryptSecret, decryptSecret } from '../../utils/encryption';
import { logger } from '../../utils/logger';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../errors/app-error';
import { sessionRevocationService } from './session-revocation.service';

export const BACKUP_CODES_COUNT = 8;
const APP_ISSUER = 'PubliLoc';

/**
 * Générateur de codes de secours à usage unique (CSPRNG).
 * Génère 8 codes distincts de 8 caractères au format XXXX-XXXX (alphabet base32 sans ambiguïté visuelle).
 */
export function generateBackupCodes(count: number = BACKUP_CODES_COUNT): string[] {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const codes: string[] = [];

  for (let i = 0; i < count; i++) {
    let p1 = '';
    let p2 = '';
    for (let j = 0; j < 4; j++) {
      p1 += chars[crypto.randomInt(0, chars.length)];
      p2 += chars[crypto.randomInt(0, chars.length)];
    }
    codes.push(`${p1}-${p2}`);
  }

  return codes;
}

/**
 * Normalise et calcule l'empreinte SHA-256 d'un code de secours pour stockage sécurisé
 */
export function hashBackupCode(code: string): string {
  const normalized = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export interface MfaAuditContext {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export class MfaService {
  constructor(private repo: IAuthRepository = authRepository) {}

  /**
   * Vérifie que le rôle de l'utilisateur est éligible au second facteur (GESTIONNAIRE ou ADMINISTRATEUR)
   */
  private assertEligibleRole(role: string): void {
    if (role !== USER_ROLES.GESTIONNAIRE && role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'La double authentification (MFA) est réservée aux comptes à privilèges (GESTIONNAIRE et ADMINISTRATEUR).',
      );
    }
  }

  /**
   * Étape 1 : Préparation de l'enrôlement MFA (Lecture pure sans effet de bord en écriture).
   * Génère un secret TOTP éphémère, l'URI otpauth et le QR code correspondant.
   */
  async setupMfa(userPayload: JwtUserPayload): Promise<MfaSetupResponseDto> {
    this.assertEligibleRole(userPayload.role);

    const userWithProfile = await this.repo.findById(userPayload.sub);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    // 1. Génération d'un secret TOTP conforme RFC 6238 (32 caractères base32)
    const secret = generateSecret();

    // 2. Construction de l'URI otpauth pour applications d'authentification
    const otpauthUrl = generateURI({
      issuer: APP_ISSUER,
      label: userPayload.email,
      secret,
    });

    // 3. Génération du QR Code au format Data URL PNG
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    logger.info('Préparation de l’enrôlement MFA TOTP initiée', {
      context: 'MfaService.setupMfa',
      meta: { userId: userPayload.sub, role: userPayload.role },
    });

    return {
      secret,
      qrCodeDataUrl,
      otpauthUrl,
    };
  }

  /**
   * Étape 2 : Confirmation et activation définitive du second facteur sur le compte.
   * Valide le premier code TOTP saisi, chiffre le secret avec AES-256-GCM, et génère 8 codes de secours.
   */
  async enableMfa(
    userId: string,
    secret: string,
    verificationCode: string,
    context?: MfaAuditContext,
  ): Promise<MfaEnableResponseDto> {
    const userWithProfile = await this.repo.findById(userId);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user } = userWithProfile;
    this.assertEligibleRole(user.role_id);

    // 1. Validation du code TOTP saisi avec tolérance de temps standard
    const trimmedCode = verificationCode.trim();
    const verification = verifySync({
      token: trimmedCode,
      secret: secret.trim(),
    });

    if (!verification.valid) {
      logger.warn('Échec d’activation MFA : code TOTP incorrect ou expiré', {
        correlationId: context?.correlationId,
        context: 'MfaService.enableMfa',
        meta: { userId },
      });
      throw new BadRequestError(
        'Code de vérification TOTP invalide ou expiré. Veuillez vérifier l’heure de votre appareil.',
      );
    }

    // 2. Chiffrement du secret au repos avec AES-256-GCM
    const encryptedSecret = encryptSecret(secret.trim());

    // 3. Génération des 8 codes de secours à usage unique
    const plainBackupCodes = generateBackupCodes(BACKUP_CODES_COUNT);
    const backupCodesPayload = plainBackupCodes.map(code => ({
      code_hash: hashBackupCode(code),
      used_at: null,
    }));

    // 4. Persistance atomique en base de données
    if (this.repo.enableMfa) {
      await this.repo.enableMfa(userId, encryptedSecret, backupCodesPayload);
    }

    // 5. Audit log de sécurité
    try {
      await query(
        `INSERT INTO audit_logs (action, entite_type, entite_id, user_id, details, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7);`,
        [
          'MODIFICATION',
          'UTILISATEUR',
          userId,
          userId,
          JSON.stringify({
            action: 'MFA_ENABLE',
            status: 'SUCCESS',
            backupCodesGenerated: BACKUP_CODES_COUNT,
            timestamp: new Date().toISOString(),
          }),
          context?.ipAddress || null,
          context?.userAgent || null,
        ],
      );
    } catch (auditErr) {
      logger.warn('Échec non-bloquant de l’audit log pour l’activation MFA', {
        context: 'MfaService.enableMfa',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info('Double authentification activée avec succès', {
      correlationId: context?.correlationId,
      context: 'MfaService.enableMfa',
      meta: { userId, role: user.role_id },
    });

    return {
      success: true,
      message: 'La double authentification a été activée avec succès sur votre compte.',
      backupCodes: plainBackupCodes,
    };
  }

  /**
   * Vérifie un code fourni lors d'une connexion (TOTP 6 chiffres ou code de secours à usage unique)
   */
  async verifyLoginCode(
    user: UserEntity,
    code: string,
  ): Promise<{ success: boolean; isBackupCode: boolean }> {
    if (!user.mfa_enabled || !user.mfa_secret) {
      return { success: false, isBackupCode: false };
    }

    const cleanCode = code.trim();

    // 1. Tenter la vérification TOTP standard si le format est 6 chiffres
    if (/^[0-9]{6}$/.test(cleanCode)) {
      try {
        const decryptedSecret = decryptSecret(user.mfa_secret);
        const totpResult = verifySync({
          token: cleanCode,
          secret: decryptedSecret,
        });

        if (totpResult.valid) {
          return { success: true, isBackupCode: false };
        }
      } catch (err) {
        logger.error('Erreur lors du déchiffrement du secret TOTP pour connexion', {
          context: 'MfaService.verifyLoginCode',
          meta: { userId: user.id },
          error: err instanceof Error ? err : new Error(String(err)),
        });
      }
    }

    // 2. Si échec TOTP, vérifier si le code correspond à l'un des 8 codes de secours
    const backupCodes: Array<{ code_hash: string; used_at: string | null }> = Array.isArray(
      user.mfa_backup_codes,
    )
      ? [...user.mfa_backup_codes]
      : [];

    const computedHash = hashBackupCode(cleanCode);
    const matchingIndex = backupCodes.findIndex(
      b => b.code_hash === computedHash && b.used_at === null,
    );

    if (matchingIndex !== -1) {
      // Consommation irréversible du code de secours à usage unique
      backupCodes[matchingIndex] = {
        ...backupCodes[matchingIndex],
        used_at: new Date().toISOString(),
      };

      if (this.repo.updateBackupCodes) {
        await this.repo.updateBackupCodes(user.id, backupCodes);
      }

      logger.info('Code de secours MFA consommé avec succès', {
        context: 'MfaService.verifyLoginCode',
        meta: { userId: user.id, backupIndex: matchingIndex },
      });

      return { success: true, isBackupCode: true };
    }

    return { success: false, isBackupCode: false };
  }

  /**
   * Désactivation volontaire du second facteur par l'utilisateur lui-même (confirmation mot de passe)
   */
  async disableMfa(
    userId: string,
    currentPassword: string,
    context?: MfaAuditContext,
  ): Promise<{ success: boolean; message: string }> {
    const userWithProfile = await this.repo.findById(userId);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user } = userWithProfile;

    if (!user.password_hash) {
      throw new UnauthorizedError('Mot de passe requis');
    }

    // Vérification du mot de passe actuel
    const isPasswordValid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isPasswordValid) {
      logger.warn('Tentative de désactivation MFA avec mot de passe erroné', {
        correlationId: context?.correlationId,
        context: 'MfaService.disableMfa',
        meta: { userId },
      });
      throw new UnauthorizedError('Mot de passe actuel incorrect');
    }

    // Désactivation
    if (this.repo.disableMfa) {
      await this.repo.disableMfa(userId);
    }

    // Audit log
    try {
      await query(
        `INSERT INTO audit_logs (action, entite_type, entite_id, user_id, details, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7);`,
        [
          'MODIFICATION',
          'UTILISATEUR',
          userId,
          userId,
          JSON.stringify({
            action: 'MFA_DISABLE_VOLUNTARY',
            status: 'SUCCESS',
            timestamp: new Date().toISOString(),
          }),
          context?.ipAddress || null,
          context?.userAgent || null,
        ],
      );
    } catch (auditErr) {
      logger.warn('Échec audit log désactivation MFA', {
        context: 'MfaService.disableMfa',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info('Double authentification désactivée volontairement', {
      correlationId: context?.correlationId,
      context: 'MfaService.disableMfa',
      meta: { userId },
    });

    return {
      success: true,
      message: 'La double authentification a été désactivée.',
    };
  }

  /**
   * Réinitialisation administrative forcée du second facteur par un ADMINISTRATEUR.
   * Contraintes de sécurité impératives :
   * - L'appelant DOIT être un ADMINISTRATEUR.
   * - La cible DOIT être un GESTIONNAIRE.
   * - Un administrateur ne peut JAMAIS utiliser cette route pour désactiver son propre MFA
   *   (il doit utiliser sa propre route avec mot de passe).
   * - Invalide immédiatement l'ensemble des sessions actives de la cible.
   */
  async adminResetMfa(
    targetUserId: string,
    adminUser: JwtUserPayload,
    context?: MfaAuditContext,
  ): Promise<{ success: boolean; message: string; targetUserId: string }> {
    if (adminUser.role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'Accès refusé : la réinitialisation forcée du MFA est strictement réservée au rôle ADMINISTRATEUR.',
      );
    }

    if (targetUserId === adminUser.sub) {
      throw new ForbiddenError(
        'Un administrateur ne peut pas désactiver son propre MFA par réinitialisation administrative forcée. Veuillez utiliser la désactivation volontaire avec votre mot de passe.',
      );
    }

    const targetUserWithProfile = await this.repo.findById(targetUserId);
    if (!targetUserWithProfile) {
      throw new NotFoundError('Utilisateur cible introuvable');
    }

    const { user: targetUser } = targetUserWithProfile;

    if (targetUser.role_id === USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'La réinitialisation administrative forcée du MFA ne s’applique qu’aux comptes GESTIONNAIRE. Les comptes administrateurs ne peuvent pas être réinitialisés de cette manière.',
      );
    }

    // 1. Désactivation en base
    if (this.repo.disableMfa) {
      await this.repo.disableMfa(targetUserId);
    }

    // 2. Invalidation immédiate de toutes les sessions actives de la cible
    await sessionRevocationService.revokeAllUserSessions(
      targetUserId,
      'ADMIN_FORCE_LOGOUT',
      context?.correlationId,
    );

    // 3. Traçabilité dans audit_logs
    try {
      await query(
        `INSERT INTO audit_logs (action, entite_type, entite_id, user_id, details, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7);`,
        [
          'ACTION_ADMIN',
          'UTILISATEUR',
          targetUserId,
          adminUser.sub,
          JSON.stringify({
            action: 'ADMIN_MFA_RESET',
            adminUserId: adminUser.sub,
            adminEmail: adminUser.email,
            targetUserId,
            targetEmail: targetUser.email,
            targetRole: targetUser.role_id,
            reason:
              'Réinitialisation forcée de la double authentification pour perte totale d’accès',
            timestamp: new Date().toISOString(),
          }),
          context?.ipAddress || null,
          context?.userAgent || null,
        ],
      );
    } catch (auditErr) {
      logger.warn('Échec audit log réinitialisation administrative MFA', {
        context: 'MfaService.adminResetMfa',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info('Réinitialisation administrative du MFA exécutée avec succès', {
      correlationId: context?.correlationId,
      context: 'MfaService.adminResetMfa',
      meta: {
        adminId: adminUser.sub,
        targetUserId,
        targetEmail: targetUser.email,
      },
    });

    return {
      success: true,
      message: `La double authentification du compte gestionnaire [${targetUser.email}] a été réinitialisée. Toutes ses sessions actives ont été invalidées.`,
      targetUserId,
    };
  }

  /**
   * Consultation du statut MFA d'un utilisateur (enrôlé ou non, codes restants)
   */
  async getStatus(userId: string): Promise<MfaStatusResponseDto> {
    const userWithProfile = await this.repo.findById(userId);
    if (!userWithProfile) {
      throw new NotFoundError('Utilisateur introuvable');
    }

    const { user } = userWithProfile;
    const backupCodes: Array<{ code_hash: string; used_at: string | null }> = Array.isArray(
      user.mfa_backup_codes,
    )
      ? user.mfa_backup_codes
      : [];

    const remainingBackupCodesCount = backupCodes.filter(b => b.used_at === null).length;

    return {
      mfaEnabled: Boolean(user.mfa_enabled),
      enrolledAt: user.mfa_enrolled_at ? new Date(user.mfa_enrolled_at).toISOString() : null,
      remainingBackupCodesCount,
    };
  }
}

export const mfaService = new MfaService();
