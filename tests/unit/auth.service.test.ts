/**
 * =============================================================================
 * Tests Unitaires : AuthService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import { AuthService } from '../../src/backend/modules/auth/auth.service';
import {
  IAuthRepository,
  CreateUserData,
  UserWithProfile,
} from '../../src/backend/modules/auth/auth.repository';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../src/backend/errors/app-error';
import { UserRole } from '../../src/backend/modules/auth/auth.types';

describe('AuthService Unit Tests', () => {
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
            id: 'user-uuid-' + Math.random().toString(36).substring(2, 9),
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
        if (!found) {
          throw new Error('User not found');
        }
        found.user.password_hash = newPasswordHash;
        found.user.must_change_password = false;
        found.user.updated_at = new Date();
        return found;
      },
      roleExists: async (_roleId: string) => true,
    };
  };

  it('should hash password and register a new user successfully without storing plain password', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    const plainPassword = 'SuperPassword123!';
    const result = await service.register({
      email: 'citoyen.test@publiloc.fr',
      password: plainPassword,
      consentRgpd: true,
    });

    assert.ok(result.user.id);
    assert.strictEqual(result.user.email, 'citoyen.test@publiloc.fr');
    assert.strictEqual(result.user.roleId, 'CITOYEN');
    assert.strictEqual(result.user.statut, 'ACTIF');
    assert.ok(result.token);

    // Vérifie que l'utilisateur en base a bien son mot de passe haché et jamais en clair
    const stored = await mockRepo.findByEmail('citoyen.test@publiloc.fr');
    assert.ok(stored);
    assert.notStrictEqual(stored.user.password_hash, plainPassword);
    const matches = await bcrypt.compare(plainPassword, stored.user.password_hash!);
    assert.strictEqual(matches, true);
  });

  it('should always assign CITOYEN role even if caller injects another role in registration payload', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    // Simulation d'une injection de rôle malveillante par un appelant
    const maliciousInput = {
      email: 'fake.admin@publiloc.fr',
      password: 'SuperPassword123!',
      consentRgpd: true,
      role: 'ADMINISTRATEUR',
    };

    const result = await service.register(maliciousInput as unknown as any);

    assert.strictEqual(result.user.roleId, 'CITOYEN');
    const stored = await mockRepo.findByEmail('fake.admin@publiloc.fr');
    assert.ok(stored);
    assert.strictEqual(stored.user.role_id, 'CITOYEN');
  });

  it('should throw ConflictError if email is already registered', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    await service.register({
      email: 'existant@publiloc.fr',
      password: 'Password123!',
      consentRgpd: true,
    });

    await assert.rejects(
      async () => {
        await service.register({
          email: 'EXISTANT@publiloc.fr', // Doit être insensible à la casse
          password: 'AnotherPassword456!',
          consentRgpd: true,
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.strictEqual(err.statusCode, 409);
        return true;
      },
    );
  });

  it('should login successfully with valid credentials and return JWT token', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    await service.register({
      email: 'citoyen.auth@publiloc.fr',
      password: 'SecretPassword99!',
      consentRgpd: true,
    });

    const loginResult = await service.login({
      email: 'citoyen.auth@publiloc.fr',
      password: 'SecretPassword99!',
    });

    assert.ok(loginResult.token);
    assert.strictEqual(loginResult.user!.email, 'citoyen.auth@publiloc.fr');
    assert.strictEqual(loginResult.user!.roleId, 'CITOYEN');

    // Vérifie le token JWT généré
    const decoded = service.verifyToken(loginResult.token!);
    assert.strictEqual(decoded.email, 'citoyen.auth@publiloc.fr');
    assert.strictEqual(decoded.role, 'CITOYEN');
    assert.strictEqual(decoded.statut, 'ACTIF');
  });

  it('should throw UnauthorizedError when password does not match', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    await service.register({
      email: 'user@publiloc.fr',
      password: 'CorrectPassword123!',
      consentRgpd: true,
    });

    await assert.rejects(
      async () => {
        await service.login({
          email: 'user@publiloc.fr',
          password: 'WrongPassword456!',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.strictEqual(err.statusCode, 401);
        return true;
      },
    );
  });

  it('should throw UnauthorizedError when email is not found', async () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    await assert.rejects(
      async () => {
        await service.login({
          email: 'inconnu@publiloc.fr',
          password: 'SomePassword123!',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.strictEqual(err.statusCode, 401);
        return true;
      },
    );
  });

  it('should throw ForbiddenError when user account is suspended', async () => {
    const hashed = await bcrypt.hash('Password123!', 10);
    const mockRepo = createMockRepo([
      {
        user: {
          id: 'suspended-user-id',
          email: 'suspendu@publiloc.fr',
          password_hash: hashed,
          franceconnect_sub: null,
          role_id: 'CITOYEN' as UserRole,
          statut: 'SUSPENDU',
          must_change_password: false,
          consent_rgpd_at: new Date(),
          consent_rgpd_version: 'v1.0',
          last_login_at: null,
          anonymized_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      },
    ]);

    const service = new AuthService(mockRepo);

    await assert.rejects(
      async () => {
        await service.login({
          email: 'suspendu@publiloc.fr',
          password: 'Password123!',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.strictEqual(err.statusCode, 403);
        return true;
      },
    );
  });

  it('should throw UnauthorizedError when verifying an invalid or tampered JWT', () => {
    const mockRepo = createMockRepo();
    const service = new AuthService(mockRepo);

    assert.throws(
      () => {
        service.verifyToken('un.faux.token.invalide');
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        return true;
      },
    );
  });

  it('should issue a restricted scope (PASSWORD_CHANGE_ONLY) JWT when must_change_password = true upon login', async () => {
    const service = new AuthService();
    const hashed = await service.hashPassword('TempPass123!');
    const mockRepo = createMockRepo([
      {
        user: {
          id: 'user-temp-1',
          email: 'agent.temp@publiloc.fr',
          password_hash: hashed,
          franceconnect_sub: null,
          role_id: 'GESTIONNAIRE' as UserRole,
          statut: 'ACTIF',
          must_change_password: true,
          consent_rgpd_at: new Date(),
          consent_rgpd_version: 'v1.0',
          last_login_at: null,
          anonymized_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      },
    ]);

    const serviceWithMock = new AuthService(mockRepo);
    const loginResult = await serviceWithMock.login({
      email: 'agent.temp@publiloc.fr',
      password: 'TempPass123!',
    });

    assert.strictEqual(loginResult.user!.mustChangePassword, true);
    // Vérification du token décodé
    const decoded = serviceWithMock.verifyToken(loginResult.token!);
    assert.strictEqual(decoded.scope, 'PASSWORD_CHANGE_ONLY');
    assert.strictEqual(decoded.mustChangePassword, true);
  });

  it('should successfully change password, update hash, reset must_change_password to false, and return full scope JWT', async () => {
    const service = new AuthService();
    const tempHashed = await service.hashPassword('TempPass123!');
    const mockRepo = createMockRepo([
      {
        user: {
          id: 'user-temp-2',
          email: 'agent.provisionne@publiloc.fr',
          password_hash: tempHashed,
          franceconnect_sub: null,
          role_id: 'ADMINISTRATEUR' as UserRole,
          statut: 'ACTIF',
          must_change_password: true,
          consent_rgpd_at: new Date(),
          consent_rgpd_version: 'v1.0',
          last_login_at: null,
          anonymized_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      },
    ]);

    const serviceWithMock = new AuthService(mockRepo);
    const result = await serviceWithMock.changePassword('user-temp-2', {
      currentPassword: 'TempPass123!',
      newPassword: 'NewDefinitivePass999!',
    });

    assert.strictEqual(result.user.mustChangePassword, false);
    const decoded = serviceWithMock.verifyToken(result.token);
    assert.strictEqual(decoded.scope, 'FULL');
    assert.strictEqual(decoded.mustChangePassword, false);

    // Vérifier que le nouveau mot de passe fonctionne désormais pour se connecter
    const newLogin = await serviceWithMock.login({
      email: 'agent.provisionne@publiloc.fr',
      password: 'NewDefinitivePass999!',
    });
    assert.strictEqual(newLogin.user!.mustChangePassword, false);
    const decodedNew = serviceWithMock.verifyToken(newLogin.token!);
    assert.strictEqual(decodedNew.scope, 'FULL');
  });

  it('should throw UnauthorizedError when current password is wrong during changePassword', async () => {
    const service = new AuthService();
    const tempHashed = await service.hashPassword('TempPass123!');
    const mockRepo = createMockRepo([
      {
        user: {
          id: 'user-temp-3',
          email: 'agent.err@publiloc.fr',
          password_hash: tempHashed,
          franceconnect_sub: null,
          role_id: 'GESTIONNAIRE' as UserRole,
          statut: 'ACTIF',
          must_change_password: true,
          consent_rgpd_at: new Date(),
          consent_rgpd_version: 'v1.0',
          last_login_at: null,
          anonymized_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      },
    ]);

    const serviceWithMock = new AuthService(mockRepo);
    await assert.rejects(
      async () => {
        await serviceWithMock.changePassword('user-temp-3', {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewDefinitivePass999!',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.strictEqual((err as UnauthorizedError).statusCode, 401);
        return true;
      },
    );
  });
});
