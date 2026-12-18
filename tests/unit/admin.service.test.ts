/**
 * =============================================================================
 * Tests Unitaires : Module Administration & Provisioning Sécurisé
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Sécurité RBAC & Traçabilité Immédiate (audit_logs)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import {
  AdminService,
  generateSecureTemporaryPassword,
} from '../../src/backend/modules/admin/admin.service';
import { adminCreateUserSchema } from '../../src/backend/modules/admin/admin.schemas';
import {
  IAuthRepository,
  CreateUserData,
  UserWithProfile,
} from '../../src/backend/modules/auth/auth.repository';
import { ConflictError } from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Admin Service & Schemas Unit Tests', () => {
  const adminUserPayload = {
    sub: 'admin-uuid-test-1',
    email: 'admin@publiloc.fr',
    role: USER_ROLES.ADMINISTRATEUR,
    statut: 'ACTIF' as const,
  };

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
            id: 'agent-uuid-' + Math.random().toString(36).substring(2, 9),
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
      updateLastLogin: async () => {},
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
      roleExists: async () => true,
    };
  };

  describe('generateSecureTemporaryPassword', () => {
    it('should generate a robust password of at least 16 characters', () => {
      const pwd = generateSecureTemporaryPassword(16);
      assert.strictEqual(pwd.length, 16);
      // Vérification de la présence des 4 classes de caractères
      assert.match(pwd, /[A-Z]/, 'Must contain uppercase');
      assert.match(pwd, /[a-z]/, 'Must contain lowercase');
      assert.match(pwd, /[0-9]/, 'Must contain digits');
      assert.match(pwd, /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/, 'Must contain special chars');
    });

    it('should generate unique non-repeating passwords (CSPRNG)', () => {
      const p1 = generateSecureTemporaryPassword();
      const p2 = generateSecureTemporaryPassword();
      assert.notStrictEqual(p1, p2);
    });
  });

  describe('adminCreateUserSchema (Zod Validation)', () => {
    it('should accept valid GESTIONNAIRE input', () => {
      const input = {
        email: 'gestionnaire.salles@publiloc.fr',
        role: 'GESTIONNAIRE',
        nom: 'Dupont',
        prenom: 'Claire',
        service: 'Direction des Bâtiments et Salles Communales',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, true);
    });

    it('should accept valid ADMINISTRATEUR input', () => {
      const input = {
        email: 'admin.adjoint@publiloc.fr',
        role: 'ADMINISTRATEUR',
        nom: 'Martin',
        prenom: 'Alexandre',
        service: 'Direction Générale des Services',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, true);
    });

    it('should reject CITOYEN role', () => {
      const input = {
        email: 'citoyen.frauduleux@publiloc.fr',
        role: 'CITOYEN',
        nom: 'Martin',
        prenom: 'Alexandre',
        service: 'Service Municipal',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, false);
      if (!result.success) {
        const roleIssue = result.error.issues.find(i => i.path.includes('role'));
        assert.ok(roleIssue, 'Should have a validation error on role');
      }
    });

    it('should reject arbitrary unknown role', () => {
      const input = {
        email: 'unknown@publiloc.fr',
        role: 'SUPERADMIN',
        nom: 'Martin',
        prenom: 'Alexandre',
        service: 'Service DGS',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, false);
    });

    it('should reject empty or invalid email', () => {
      const input = {
        email: 'not-an-email',
        role: 'GESTIONNAIRE',
        nom: 'Dupont',
        prenom: 'Claire',
        service: 'Service des Salles',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, false);
    });

    it('should reject missing agent profile fields (nom, prenom, service)', () => {
      const input = {
        email: 'agent@publiloc.fr',
        role: 'GESTIONNAIRE',
      };
      const result = adminCreateUserSchema.safeParse(input);
      assert.strictEqual(result.success, false);
      if (!result.success) {
        assert.strictEqual(result.error.issues.length >= 3, true);
      }
    });
  });

  describe('AdminService.createUser', () => {
    it('should provision an agent with must_change_password=true and valid temporary password', async () => {
      const mockRepo = createMockRepo();
      const service = new AdminService(mockRepo);

      let auditLogCaptured: any = null;
      service.insertAuditLog = async params => {
        auditLogCaptured = params;
        return {
          id: 'audit-123',
          correlation_id: params.correlationId,
          user_id: params.adminUserId,
          ip_address: params.ipAddress,
          user_agent: params.userAgent,
          action: params.action,
          entite_type: params.entiteType,
          entite_id: params.entiteId,
          details: params.details,
          created_at: new Date(),
        };
      };

      const result = await service.createUser(
        {
          email: 'agent.service@publiloc.fr',
          role: 'GESTIONNAIRE',
          nom: 'Lefebvre',
          prenom: 'Sophie',
          service: 'Logistique & Festivités',
        },
        {
          adminUser: adminUserPayload,
          correlationId: 'corr-test-1',
          ipAddress: '192.168.1.50',
          userAgent: 'Mozilla/5.0 TestAgent',
        },
      );

      // 1. Vérification de l'utilisateur créé
      assert.ok(result.user.id, 'User must have an ID');
      assert.strictEqual(result.user.email, 'agent.service@publiloc.fr');
      assert.strictEqual(result.user.roleId, 'GESTIONNAIRE');
      assert.strictEqual(result.user.statut, 'ACTIF');
      assert.strictEqual(result.user.mustChangePassword, true);
      assert.strictEqual(result.user.nom, 'Lefebvre');
      assert.strictEqual(result.user.prenom, 'Sophie');
      assert.strictEqual(result.user.service, 'Logistique & Festivités');

      // 2. Vérification du mot de passe temporaire
      assert.ok(result.temporaryPassword, 'Temporary password must be returned');
      assert.strictEqual(result.temporaryPassword.length, 16);

      // 3. Vérification du hachage dans le repository
      const created = await mockRepo.findByEmail('agent.service@publiloc.fr');
      assert.ok(created);
      assert.strictEqual(created.user.must_change_password, true);
      assert.notStrictEqual(created.user.password_hash, result.temporaryPassword);
      const isMatch = await bcrypt.compare(result.temporaryPassword, created.user.password_hash!);
      assert.strictEqual(
        isMatch,
        true,
        'Bcrypt hash in database must match temporary plain password',
      );

      // 4. Vérification de la journalisation dans audit_logs
      assert.ok(auditLogCaptured);
      assert.strictEqual(auditLogCaptured.adminUserId, 'admin-uuid-test-1');
      assert.strictEqual(auditLogCaptured.action, 'ACTION_ADMIN');
      assert.strictEqual(auditLogCaptured.entiteType, 'UTILISATEUR');
      assert.strictEqual(auditLogCaptured.entiteId, result.user.id);
      assert.strictEqual(
        (auditLogCaptured.details as Record<string, unknown>).role,
        'GESTIONNAIRE',
      );
      assert.strictEqual(
        (auditLogCaptured.details as Record<string, unknown>).mustChangePassword,
        true,
      );
    });

    it('should throw ConflictError when email already exists', async () => {
      const mockRepo = createMockRepo();
      await mockRepo.createUser({
        email: 'existant@publiloc.fr',
        passwordHash: 'hash',
        roleId: 'GESTIONNAIRE',
      });

      const service = new AdminService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createUser(
            {
              email: 'existant@publiloc.fr',
              role: 'GESTIONNAIRE',
              nom: 'Doublon',
              prenom: 'Marc',
              service: 'Services Généraux',
            },
            {
              adminUser: adminUserPayload,
            },
          );
        },
        (err: unknown) => {
          assert.ok(err instanceof ConflictError);
          assert.strictEqual(err.statusCode, 409);
          return true;
        },
      );
    });
  });
});
