/**
 * =============================================================================
 * PubliLoc — Module Administration (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * =============================================================================
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { IAuthRepository, authRepository } from '../auth/auth.repository';
import { query } from '../../database/pool';
import { ConflictError, NotFoundError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { AdminCreateUserInput } from './admin.schemas';
import { AdminCreateUserResult, AuditLogRecord } from './admin.types';
import { JwtUserPayload } from '../auth/auth.types';
import { sessionRevocationService } from '../auth/session-revocation.service';

const BCRYPT_ROUNDS = 12;

/**
 * Générateur de mot de passe temporaire aléatoire cryptographiquement robuste (CSPRNG).
 * N'utilise JAMAIS Math.random().
 * Garantit au moins 2 majuscules, 2 minuscules, 2 chiffres et 2 caractères spéciaux.
 */
export function generateSecureTemporaryPassword(length: number = 16): string {
  const uppercase = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowercase = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';
  const all = uppercase + lowercase + digits + symbols;

  const characters: string[] = [
    uppercase[crypto.randomInt(0, uppercase.length)],
    uppercase[crypto.randomInt(0, uppercase.length)],
    lowercase[crypto.randomInt(0, lowercase.length)],
    lowercase[crypto.randomInt(0, lowercase.length)],
    digits[crypto.randomInt(0, digits.length)],
    digits[crypto.randomInt(0, digits.length)],
    symbols[crypto.randomInt(0, symbols.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  for (let i = characters.length; i < length; i++) {
    characters.push(all[crypto.randomInt(0, all.length)]);
  }

  // Mélange Fisher-Yates cryptographiquement impartial
  for (let i = characters.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = characters[i];
    characters[i] = characters[j];
    characters[j] = temp;
  }

  return characters.join('');
}

export interface ProvisionContext {
  adminUser: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export class AdminService {
  constructor(private authRepo: IAuthRepository = authRepository) {}

  /**
   * Provisionne un compte agent (GESTIONNAIRE ou ADMINISTRATEUR) avec un mot de passe temporaire robuste.
   * - Enregistre l'utilisateur avec must_change_password = true et statut = 'ACTIF'.
   * - Journalise l'opération dans la table audit_logs.
   * - Le mot de passe temporaire en clair est retourné exclusivement dans le résultat de cet appel.
   */
  async createUser(
    input: AdminCreateUserInput,
    context: ProvisionContext,
  ): Promise<AdminCreateUserResult> {
    const normalizedEmail = input.email.toLowerCase().trim();

    // 1. Vérifier l'unicité de l'email
    const existing = await this.authRepo.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('Un compte existe déjà avec cette adresse email');
    }

    // 2. Générer un mot de passe temporaire robuste et le hacher
    const temporaryPassword = generateSecureTemporaryPassword(16);
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);

    // 3. Créer le compte utilisateur en base avec statut = 'ACTIF' et must_change_password = true
    const { user: createdUser } = await this.authRepo.createUser({
      email: normalizedEmail,
      passwordHash,
      roleId: input.role,
      statut: 'ACTIF',
      mustChangePassword: true,
    });

    // 4. Journaliser l'opération dans audit_logs
    const auditDetails = {
      action: 'PROVISION_USER',
      role: input.role,
      roleAttribué: input.role,
      compteCreeId: createdUser.id,
      email: normalizedEmail,
      agent: {
        nom: input.nom.trim(),
        prenom: input.prenom.trim(),
        service: input.service.trim(),
      },
      mustChangePassword: true,
    };

    await this.insertAuditLog({
      correlationId: context.correlationId || null,
      adminUserId: context.adminUser.sub,
      ipAddress: context.ipAddress || null,
      userAgent: context.userAgent || null,
      action: 'ACTION_ADMIN',
      entiteType: 'UTILISATEUR',
      entiteId: createdUser.id,
      details: auditDetails,
    });

    // 5. Logging sécurisé de traçabilité (le mot de passe en clair n'est JAMAIS loggé)
    logger.info("Création administrative d'un compte agent réussie", {
      correlationId: context.correlationId,
      context: 'AdminService.createUser',
      meta: {
        adminUserId: context.adminUser.sub,
        createdUserId: createdUser.id,
        email: normalizedEmail,
        role: input.role,
        service: input.service.trim(),
        mustChangePassword: true,
      },
    });

    return {
      user: {
        id: createdUser.id,
        email: createdUser.email,
        roleId: createdUser.role_id,
        statut: createdUser.statut,
        mustChangePassword: Boolean(createdUser.must_change_password),
        nom: input.nom.trim(),
        prenom: input.prenom.trim(),
        service: input.service.trim(),
        createdAt: createdUser.created_at
          ? new Date(createdUser.created_at).toISOString()
          : new Date().toISOString(),
      },
      temporaryPassword,
      instructions:
        "Ce mot de passe temporaire doit être transmis à l'agent par un canal sécurisé. Il sera forcé de le renouveler lors de sa première connexion.",
    };
  }

  /**
   * Insère une trace d'audit immuable dans la table audit_logs
   */
  async insertAuditLog(params: {
    correlationId: string | null;
    adminUserId: string;
    ipAddress: string | null;
    userAgent: string | null;
    action: string;
    entiteType: string;
    entiteId: string;
    details: Record<string, unknown>;
  }): Promise<AuditLogRecord> {
    const sql = `
      INSERT INTO audit_logs (
        correlation_id,
        user_id,
        ip_address,
        user_agent,
        action,
        entite_type,
        entite_id,
        details,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
      RETURNING *;
    `;

    const res = await query<AuditLogRecord>(sql, [
      params.correlationId,
      params.adminUserId,
      params.ipAddress,
      params.userAgent,
      params.action,
      params.entiteType,
      params.entiteId,
      JSON.stringify(params.details),
    ]);

    return res.rows[0];
  }

  /**
   * Liste les comptes utilisateurs pour l'interface d'administration système
   */
  async listUsers(options?: { limit?: number; offset?: number }) {
    const limit = options?.limit || 100;
    const offset = options?.offset || 0;

    const sql = `
      SELECT u.id, u.email, u.role_id, u.statut, u.must_change_password, u.mfa_enabled,
             u.last_login_at, u.created_at,
             p.nom, p.prenom, p.organisation_nom
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      ORDER BY u.created_at DESC
      LIMIT $1 OFFSET $2;
    `;

    const res = await query<{
      id: string;
      email: string;
      role_id: string;
      statut: string;
      must_change_password: boolean;
      mfa_enabled: boolean | null;
      last_login_at: Date | null;
      created_at: Date;
      nom: string | null;
      prenom: string | null;
      organisation_nom: string | null;
    }>(sql, [limit, offset]);

    return res.rows.map(r => ({
      id: r.id,
      email: r.email,
      roleId: r.role_id,
      statut: r.statut,
      mustChangePassword: Boolean(r.must_change_password),
      mfaEnabled: Boolean(r.mfa_enabled),
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      nom: r.nom || '',
      prenom: r.prenom || '',
      organisationNom: r.organisation_nom || null,
    }));
  }

  /**
   * Action de déconnexion administrative forcée d'un usager
   * Invalide immédiatement l'ensemble de ses sessions actives
   */
  async forceLogoutUser(
    targetUserId: string,
    context: ProvisionContext,
  ): Promise<{ success: boolean; message: string; targetUserId: string }> {
    // 1. Vérification de l'existence de l'utilisateur
    const user = await this.authRepo.findById(targetUserId);
    if (!user) {
      throw new NotFoundError('Utilisateur cible introuvable');
    }

    // 2. Invalidation de toutes les sessions actives via la table de révocation et le cache O(1)
    await sessionRevocationService.revokeAllUserSessions(
      targetUserId,
      'ADMIN_FORCE_LOGOUT',
      context.correlationId,
    );

    // 3. Traçabilité dans audit_logs
    await this.insertAuditLog({
      correlationId: context.correlationId || null,
      adminUserId: context.adminUser.sub,
      ipAddress: context.ipAddress || null,
      userAgent: context.userAgent || null,
      action: 'ACTION_ADMIN',
      entiteType: 'UTILISATEUR',
      entiteId: targetUserId,
      details: {
        action: 'ADMIN_FORCE_LOGOUT',
        targetUserId,
        targetEmail: user.user.email,
        targetRole: user.user.role_id,
        motif: 'Déconnexion administrative forcée de toutes les sessions actives',
      },
    });

    logger.info('Déconnexion administrative forcée exécutée avec succès', {
      correlationId: context.correlationId,
      context: 'AdminService.forceLogoutUser',
      meta: {
        adminUserId: context.adminUser.sub,
        targetUserId,
        targetEmail: user.user.email,
      },
    });

    return {
      success: true,
      message: `Toutes les sessions actives de l’utilisateur [${user.user.email}] ont été révoquées.`,
      targetUserId,
    };
  }
}

export const adminService = new AdminService();
