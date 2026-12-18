/**
 * =============================================================================
 * Tests Unitaires : MfaService (TOTP RFC 6238 & Codes de Secours)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Sécurisation des rôles à privilèges (GESTIONNAIRE et ADMINISTRATEUR).
 * =============================================================================
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import { generateSecret, generateSync } from 'otplib';
import {
  MfaService,
  BACKUP_CODES_COUNT,
  generateBackupCodes,
  hashBackupCode,
} from '../../src/backend/modules/auth/mfa.service';
import {
  IAuthRepository,
  CreateUserData,
  UserWithProfile,
} from '../../src/backend/modules/auth/auth.repository';
import { encryptSecret } from '../../src/backend/utils/encryption';
import {
  ForbiddenError,
  UnauthorizedError,
  BadRequestError,
} from '../../src/backend/errors/app-error';
import { JwtUserPayload, UserEntity, USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('MfaService Unit Tests', () => {
  before(() => {
    process.env.APP_ENCRYPTION_KEY =
      process.env.APP_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  const createMockRepo = (initialUsers: UserWithProfile[] = []): IAuthRepository => {
    const users = [...initialUsers];

    return {
      findByEmail: async (email: string) => {
        return users.find(u => u.user.email.toLowerCase() === email.toLowerCase()) || null;
      },
      findById: async (id: string) => {
        return users.find(u => u.user.id === id) || null;
      },
      createUser: async (data: CreateUserData) => {
        const newUser: UserWithProfile = {
          user: {
            id: 'user-' + Math.random().toString(36).substring(2, 9),
            email: data.email,
            password_hash: data.passwordHash,
            franceconnect_sub: null,
            role_id: data.roleId,
            statut: data.statut || 'ACTIF',
            must_change_password: data.mustChangePassword ?? false,
            consent_rgpd_at: new Date(),
            consent_rgpd_version: 'v1.0',
            last_login_at: null,
            anonymized_at: null,
            mfa_enabled: false,
            mfa_secret: null,
            mfa_backup_codes: [],
            mfa_enrolled_at: null,
            created_at: new Date(),
            updated_at: new Date(),
          },
        };
        users.push(newUser);
        return newUser;
      },
      updateLastLogin: async (userId: string) => {
        const found = users.find(u => u.user.id === userId);
        if (found) {
          found.user.last_login_at = new Date();
        }
      },
      updatePassword: async (userId: string, newPasswordHash: string) => {
        const found = users.find(u => u.user.id === userId);
        if (!found) throw new Error('User not found');
        found.user.password_hash = newPasswordHash;
        return found;
      },
      roleExists: async () => true,
      enableMfa: async (userId, encryptedSecret, backupCodes) => {
        const found = users.find(u => u.user.id === userId);
        if (found) {
          found.user.mfa_enabled = true;
          found.user.mfa_secret = encryptedSecret;
          found.user.mfa_backup_codes = backupCodes;
          found.user.mfa_enrolled_at = new Date();
        }
      },
      disableMfa: async userId => {
        const found = users.find(u => u.user.id === userId);
        if (found) {
          found.user.mfa_enabled = false;
          found.user.mfa_secret = null;
          found.user.mfa_backup_codes = [];
          found.user.mfa_enrolled_at = null;
        }
      },
      updateBackupCodes: async (userId, backupCodes) => {
        const found = users.find(u => u.user.id === userId);
        if (found) {
          found.user.mfa_backup_codes = backupCodes;
        }
      },
    };
  };

  it('should generate 8 CSPRNG backup codes with XXXX-XXXX format and correct hashing', () => {
    const codes = generateBackupCodes();
    assert.strictEqual(codes.length, BACKUP_CODES_COUNT);
    assert.strictEqual(codes.length, 8);

    // Unicité des 8 codes
    const unique = new Set(codes);
    assert.strictEqual(unique.size, 8);

    // Format XXXX-XXXX
    for (const code of codes) {
      assert.match(
        code,
        /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/,
      );
    }

    // Hachage normalisé SHA-256
    const hash1 = hashBackupCode(codes[0]);
    const hash2 = hashBackupCode(codes[0].toLowerCase());
    const hash3 = hashBackupCode(codes[0].replace('-', ''));
    assert.strictEqual(hash1, hash2);
    assert.strictEqual(hash1, hash3);
    assert.strictEqual(hash1.length, 64);
  });

  it('should generate TOTP setup data with secret, otpauth URL and QR code for GESTIONNAIRE', async () => {
    const gestUserEntity: UserEntity = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'gestionnaire@publiloc.fr',
      password_hash: 'hash',
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: false,
      mfa_secret: null,
      mfa_backup_codes: [],
      mfa_enrolled_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: gestUserEntity }]);
    const service = new MfaService(mockRepo);

    const gestUser: JwtUserPayload = {
      sub: gestUserEntity.id,
      email: gestUserEntity.email,
      role: 'GESTIONNAIRE',
      statut: 'ACTIF',
    };

    const setup = await service.setupMfa(gestUser);
    assert.ok(setup.secret);
    assert.ok(setup.secret.length >= 16);
    assert.ok(setup.otpauthUrl.startsWith('otpauth://totp/'));
    assert.ok(setup.otpauthUrl.includes('gestionnaire%40publiloc.fr'));
    assert.ok(setup.otpauthUrl.includes('issuer=PubliLoc'));
    assert.ok(setup.qrCodeDataUrl.startsWith('data:image/png;base64,'));
  });

  it('should reject MFA setup if user role is CITOYEN (strictly reserved to privileged roles)', async () => {
    const mockRepo = createMockRepo();
    const service = new MfaService(mockRepo);

    const citoyenUser: JwtUserPayload = {
      sub: '33333333-3333-4333-8333-333333333333',
      email: 'citoyen@publiloc.fr',
      role: 'CITOYEN',
      statut: 'ACTIF',
    };

    await assert.rejects(
      async () => {
        await service.setupMfa(citoyenUser);
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.ok(err.message.includes('GESTIONNAIRE et ADMINISTRATEUR'));
        return true;
      },
    );
  });

  it('should successfully enable MFA when valid confirmation TOTP code is provided and return 8 backup codes', async () => {
    const secret = generateSecret();
    const userEntity: UserEntity = {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'gestionnaire.mfa@publiloc.fr',
      password_hash: await bcrypt.hash('Password123!', 10),
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: false,
      mfa_secret: null,
      mfa_backup_codes: [],
      mfa_enrolled_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: userEntity }]);
    const service = new MfaService(mockRepo);

    // Génération du code TOTP valide à l'instant T
    const validCode = generateSync({ secret });

    const result = await service.enableMfa(userEntity.id, secret, validCode);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.backupCodes.length, 8);

    // Vérifier l'état en base de données : secret chiffré et codes stockés
    const updated = await mockRepo.findById(userEntity.id);
    assert.strictEqual(updated?.user.mfa_enabled, true);
    assert.ok(updated?.user.mfa_secret?.startsWith('enc:v1:'));
    assert.strictEqual(updated?.user.mfa_backup_codes?.length, 8);
  });

  it('should reject MFA activation if confirmation code is invalid', async () => {
    const secret = generateSecret();
    const userEntity: UserEntity = {
      id: '44444444-4444-4444-8444-444444444444',
      email: 'gestionnaire.badcode@publiloc.fr',
      password_hash: await bcrypt.hash('Password123!', 10),
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: userEntity }]);
    const service = new MfaService(mockRepo);

    await assert.rejects(
      async () => {
        await service.enableMfa(userEntity.id, secret, '000000');
      },
      (err: unknown) => {
        assert.ok(err instanceof BadRequestError);
        assert.ok(err.message.includes('invalide'));
        return true;
      },
    );
  });

  it('should verify valid TOTP login code and reject invalid TOTP code', async () => {
    const rawSecret = generateSecret();
    const encryptedSecret = encryptSecret(rawSecret);

    const userEntity: UserEntity = {
      id: '55555555-5555-4555-8555-555555555555',
      email: 'admin.mfa@publiloc.fr',
      password_hash: 'hashed',
      franceconnect_sub: null,
      role_id: 'ADMINISTRATEUR',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: true,
      mfa_secret: encryptedSecret,
      mfa_backup_codes: [],
      mfa_enrolled_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: userEntity }]);
    const service = new MfaService(mockRepo);

    const validTotp = generateSync({ secret: rawSecret });

    const validResult = await service.verifyLoginCode(userEntity, validTotp);
    assert.strictEqual(validResult.success, true);
    assert.strictEqual(validResult.isBackupCode, false);

    const invalidResult = await service.verifyLoginCode(userEntity, '999999');
    assert.strictEqual(invalidResult.success, false);
  });

  it('should accept backup code on login and mark it as consumed (one-time use)', async () => {
    const rawSecret = generateSecret();
    const encryptedSecret = encryptSecret(rawSecret);
    const backupPlainCode = 'K7PQ-9MNX';
    const hashedCode = hashBackupCode(backupPlainCode);

    const userEntity: UserEntity = {
      id: '66666666-6666-4666-8666-666666666666',
      email: 'gest.backup@publiloc.fr',
      password_hash: 'hashed',
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: true,
      mfa_secret: encryptedSecret,
      mfa_backup_codes: [{ code_hash: hashedCode, used_at: null }],
      mfa_enrolled_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: userEntity }]);
    const service = new MfaService(mockRepo);

    // 1ère utilisation : acceptée
    const result1 = await service.verifyLoginCode(userEntity, backupPlainCode);
    assert.strictEqual(result1.success, true);
    assert.strictEqual(result1.isBackupCode, true);

    // Vérification que le code a été marqué utilisé
    const updated = await mockRepo.findById('66666666-6666-4666-8666-666666666666');
    assert.ok(updated?.user.mfa_backup_codes?.[0].used_at);

    // 2ème utilisation : rejetée
    const result2 = await service.verifyLoginCode(updated!.user, backupPlainCode);
    assert.strictEqual(result2.success, false);
  });

  it('should allow user to voluntarily disable MFA with valid password and reject with wrong password', async () => {
    const plainPassword = 'CurrentPassword123!';
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const userEntity: UserEntity = {
      id: '77777777-7777-4777-8777-777777777777',
      email: 'gest.disable@publiloc.fr',
      password_hash: passwordHash,
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: true,
      mfa_secret: 'enc:secret',
      mfa_backup_codes: [],
      mfa_enrolled_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: userEntity }]);
    const service = new MfaService(mockRepo);

    // Échec mot de passe erroné
    await assert.rejects(
      async () => {
        await service.disableMfa(userEntity.id, 'WrongPassword');
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.ok(err.message.includes('incorrect'));
        return true;
      },
    );

    // Succès mot de passe correct
    const result = await service.disableMfa(userEntity.id, plainPassword);
    assert.strictEqual(result.success, true);

    const afterDisable = await mockRepo.findById(userEntity.id);
    assert.strictEqual(afterDisable?.user.mfa_enabled, false);
    assert.strictEqual(afterDisable?.user.mfa_secret, null);
  });

  it('should allow ADMINISTRATEUR to force-reset GESTIONNAIRE MFA with strict RBAC protections', async () => {
    const adminUser: JwtUserPayload = {
      sub: '88888888-8888-4888-8888-888888888888',
      email: 'admin.super@publiloc.fr',
      role: 'ADMINISTRATEUR',
      statut: 'ACTIF',
    };

    const gestUser: UserEntity = {
      id: '99999999-9999-4999-8999-999999999999',
      email: 'gest.target@publiloc.fr',
      password_hash: 'hash',
      franceconnect_sub: null,
      role_id: 'GESTIONNAIRE',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: true,
      mfa_secret: 'enc:secret',
      mfa_backup_codes: [],
      mfa_enrolled_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    const otherAdminUser: UserEntity = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'admin.target@publiloc.fr',
      password_hash: 'hash',
      franceconnect_sub: null,
      role_id: 'ADMINISTRATEUR',
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date(),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      mfa_enabled: true,
      mfa_secret: 'enc:secret',
      mfa_backup_codes: [],
      mfa_enrolled_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockRepo = createMockRepo([{ user: gestUser }, { user: otherAdminUser }]);
    const service = new MfaService(mockRepo);

    // 1. Succès : ADMINISTRATEUR réinitialise un GESTIONNAIRE
    const resetResult = await service.adminResetMfa(
      '99999999-9999-4999-8999-999999999999',
      adminUser,
    );
    assert.strictEqual(resetResult.success, true);
    assert.strictEqual(resetResult.targetUserId, '99999999-9999-4999-8999-999999999999');

    const updatedGest = await mockRepo.findById('99999999-9999-4999-8999-999999999999');
    assert.strictEqual(updatedGest?.user.mfa_enabled, false);

    // 2. Interdiction d'auto-réinitialisation par l'administrateur
    await assert.rejects(
      async () => {
        await service.adminResetMfa('88888888-8888-4888-8888-888888888888', adminUser);
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.ok(err.message.includes('désactiver son propre MFA'));
        return true;
      },
    );

    // 3. Interdiction de réinitialiser un autre ADMINISTRATEUR
    await assert.rejects(
      async () => {
        await service.adminResetMfa('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', adminUser);
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.ok(err.message.includes('ne s’applique qu’aux comptes GESTIONNAIRE'));
        return true;
      },
    );

    // 4. Interdiction si l'appelant n'est pas ADMINISTRATEUR (ex: GESTIONNAIRE)
    const gestCaller: JwtUserPayload = {
      sub: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      email: 'gest.caller@publiloc.fr',
      role: 'GESTIONNAIRE',
      statut: 'ACTIF',
    };
    await assert.rejects(
      async () => {
        await service.adminResetMfa('99999999-9999-4999-8999-999999999999', gestCaller);
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.ok(err.message.includes('strictement réservée au rôle ADMINISTRATEUR'));
        return true;
      },
    );
  });
});
