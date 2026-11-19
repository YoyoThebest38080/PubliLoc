/**
 * =============================================================================
 * PubliLoc — Module Authentification (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { getPool, query } from '../../database/pool';
import { UserEntity, UserProfileEntity, UserRole, UserStatus, ProfileType } from './auth.types';

export interface CreateUserData {
  email: string;
  passwordHash: string;
  roleId: UserRole;
  statut?: UserStatus;
  mustChangePassword?: boolean;
  profile?: {
    profileType: ProfileType;
    nom: string;
    prenom: string;
    organisationNom?: string;
    numeroSiret?: string;
    telephone: string;
    adresseLigne1: string;
    adresseLigne2?: string;
    codePostal: string;
    ville: string;
  };
}

export interface UserWithProfile {
  user: UserEntity;
  profile?: UserProfileEntity;
}

export interface IAuthRepository {
  findByEmail(email: string): Promise<UserWithProfile | null>;
  findById(id: string): Promise<UserWithProfile | null>;
  createUser(data: CreateUserData): Promise<UserWithProfile>;
  updateLastLogin(userId: string): Promise<void>;
  updatePassword(userId: string, newPasswordHash: string): Promise<UserWithProfile>;
  roleExists(roleId: string): Promise<boolean>;
  enableMfa?(
    userId: string,
    encryptedSecret: string,
    backupCodes: Array<{ code_hash: string; used_at: string | null }>
  ): Promise<void>;
  disableMfa?(userId: string): Promise<void>;
  updateBackupCodes?(
    userId: string,
    backupCodes: Array<{ code_hash: string; used_at: string | null }>
  ): Promise<void>;
}

export class AuthRepository implements IAuthRepository {
  /**
   * Recherche un utilisateur par son email normalisé (avec son profil si existant)
   */
  async findByEmail(email: string): Promise<UserWithProfile | null> {
    const userRes = await query<UserEntity>(
      'SELECT * FROM users WHERE email = $1 LIMIT 1',
      [email.toLowerCase().trim()]
    );

    if (userRes.rows.length === 0) {
      return null;
    }

    const user = userRes.rows[0];
    const profileRes = await query<UserProfileEntity>(
      'SELECT * FROM user_profiles WHERE user_id = $1 LIMIT 1',
      [user.id]
    );

    return {
      user,
      profile: profileRes.rows[0] ?? undefined,
    };
  }

  /**
   * Recherche un utilisateur par son identifiant unique UUID
   */
  async findById(id: string): Promise<UserWithProfile | null> {
    const userRes = await query<UserEntity>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1',
      [id]
    );

    if (userRes.rows.length === 0) {
      return null;
    }

    const user = userRes.rows[0];
    const profileRes = await query<UserProfileEntity>(
      'SELECT * FROM user_profiles WHERE user_id = $1 LIMIT 1',
      [user.id]
    );

    return {
      user,
      profile: profileRes.rows[0] ?? undefined,
    };
  }

  /**
   * Crée un utilisateur (et son profil optionnel) au sein d'une transaction atomique
   */
  async createUser(data: CreateUserData): Promise<UserWithProfile> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const insertUserSql = `
        INSERT INTO users (
          email,
          password_hash,
          role_id,
          statut,
          must_change_password,
          consent_rgpd_at,
          consent_rgpd_version
        )
        VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, 'v1.0')
        RETURNING *;
      `;

      const userRes = await client.query<UserEntity>(insertUserSql, [
        data.email.toLowerCase().trim(),
        data.passwordHash,
        data.roleId,
        data.statut || 'ACTIF',
        data.mustChangePassword ?? false,
      ]);

      const newUser = userRes.rows[0];
      let newProfile: UserProfileEntity | undefined = undefined;

      if (data.profile) {
        const insertProfileSql = `
          INSERT INTO user_profiles (
            user_id,
            profile_type,
            nom,
            prenom,
            organisation_nom,
            numero_siret,
            telephone,
            adresse_ligne1,
            adresse_ligne2,
            code_postal,
            ville
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING *;
        `;

        const profileRes = await client.query<UserProfileEntity>(insertProfileSql, [
          newUser.id,
          data.profile.profileType,
          data.profile.nom.trim(),
          data.profile.prenom.trim(),
          data.profile.organisationNom?.trim() || null,
          data.profile.numeroSiret?.trim() || null,
          data.profile.telephone.trim(),
          data.profile.adresseLigne1.trim(),
          data.profile.adresseLigne2?.trim() || null,
          data.profile.codePostal.trim(),
          data.profile.ville.trim(),
        ]);

        newProfile = profileRes.rows[0];
      }

      await client.query('COMMIT');

      return {
        user: newUser,
        profile: newProfile,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Met à jour la date de dernière connexion de l'utilisateur
   */
  async updateLastLogin(userId: string): Promise<void> {
    await query(
      'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
      [userId]
    );
  }

  /**
   * Met à jour le mot de passe d'un utilisateur et réinitialise must_change_password à false
   */
  async updatePassword(userId: string, newPasswordHash: string): Promise<UserWithProfile> {
    const userRes = await query<UserEntity>(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *;`,
      [newPasswordHash, userId]
    );

    if (userRes.rows.length === 0) {
      throw new Error(`Utilisateur avec l'ID [${userId}] introuvable`);
    }

    const user = userRes.rows[0];
    const profileRes = await query<UserProfileEntity>(
      'SELECT * FROM user_profiles WHERE user_id = $1 LIMIT 1',
      [user.id]
    );

    return {
      user,
      profile: profileRes.rows[0] ?? undefined,
    };
  }

  /**
   * Vérifie qu'un rôle existe bien dans la table `roles`
   */
  async roleExists(roleId: string): Promise<boolean> {
    const res = await query(
      'SELECT 1 FROM roles WHERE id = $1 LIMIT 1',
      [roleId]
    );
    return res.rows.length > 0;
  }

  /**
   * Active la double authentification sur un compte avec secret chiffré et codes de secours
   */
  async enableMfa(
    userId: string,
    encryptedSecret: string,
    backupCodes: Array<{ code_hash: string; used_at: string | null }>
  ): Promise<void> {
    await query(
      `UPDATE users
       SET mfa_enabled = TRUE,
           mfa_secret = $1,
           mfa_backup_codes = $2,
           mfa_enrolled_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3;`,
      [encryptedSecret, JSON.stringify(backupCodes), userId]
    );
  }

  /**
   * Désactive la double authentification sur un compte (volontaire ou administrative)
   */
  async disableMfa(userId: string): Promise<void> {
    await query(
      `UPDATE users
       SET mfa_enabled = FALSE,
           mfa_secret = NULL,
           mfa_backup_codes = '[]'::jsonb,
           mfa_enrolled_at = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1;`,
      [userId]
    );
  }

  /**
   * Met à jour la liste des codes de secours (consommation à usage unique)
   */
  async updateBackupCodes(
    userId: string,
    backupCodes: Array<{ code_hash: string; used_at: string | null }>
  ): Promise<void> {
    await query(
      `UPDATE users
       SET mfa_backup_codes = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2;`,
      [JSON.stringify(backupCodes), userId]
    );
  }
}

export const authRepository = new AuthRepository();
