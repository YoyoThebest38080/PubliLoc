import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  getQuickLoginAccountEmail,
  getQuickLoginProfiles,
  isQuickLoginEnabled,
} from '../../src/backend/modules/auth/quick-login.config';
import { AuthService } from '../../src/backend/modules/auth/auth.service';
import { AuthController } from '../../src/backend/modules/auth/auth.controller';
import { IAuthRepository, UserWithProfile } from '../../src/backend/modules/auth/auth.repository';
import { USER_ROLES, UserRole } from '../../src/backend/modules/auth/auth.types';
import { ForbiddenError, NotFoundError } from '../../src/backend/errors/app-error';
import { AUTH_COOKIE_NAME } from '../../src/backend/middlewares/auth.middleware';
import { closePool } from '../../src/backend/database/pool';

function buildFakeUser(roleId: UserRole, statut: 'ACTIF' | 'SUSPENDU' = 'ACTIF'): UserWithProfile {
  const email = getQuickLoginAccountEmail(roleId);
  const now = new Date();
  return {
    user: {
      id: `00000000-0000-4000-8000-00000000000${roleId === 'CITOYEN' ? '1' : roleId === 'GESTIONNAIRE' ? '2' : '3'}`,
      email,
      password_hash: '$2a$12$fakehashnotusedforquicklogin',
      franceconnect_sub: null,
      role_id: roleId,
      statut,
      must_change_password: false,
      consent_rgpd_at: now,
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      created_at: now,
      updated_at: now,
    },
    profile: {
      user_id: `00000000-0000-4000-8000-00000000000${roleId === 'CITOYEN' ? '1' : roleId === 'GESTIONNAIRE' ? '2' : '3'}`,
      profile_type: 'PARTICULIER_RESIDENT',
      nom: 'Test',
      prenom: roleId,
      organisation_nom: null,
      numero_siret: null,
      telephone: '0600000000',
      adresse_ligne1: '1 Rue de la Mairie',
      adresse_ligne2: null,
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
      justificatif_domicile_valide: true,
      justificatif_domicile_doc_id: null,
      justificatif_domicile_date: now,
      created_at: now,
      updated_at: now,
    },
  };
}

function buildMockRepo(usersByEmail: Record<string, UserWithProfile>): {
  repo: IAuthRepository;
  updatedLoginUserIds: string[];
} {
  const updatedLoginUserIds: string[] = [];
  const repo: IAuthRepository = {
    async findByEmail(email: string) {
      return usersByEmail[email.toLowerCase().trim()] ?? null;
    },
    async findById(id: string) {
      return Object.values(usersByEmail).find((u) => u.user.id === id) ?? null;
    },
    async createUser() {
      throw new Error('Not implemented in mock');
    },
    async updateLastLogin(userId: string) {
      updatedLoginUserIds.push(userId);
    },
    async updatePassword() {
      throw new Error('Not implemented in mock');
    },
    async roleExists() {
      return true;
    },
  };
  return { repo, updatedLoginUserIds };
}

describe('Connexion rapide hors production (quick-login)', () => {
  after(async () => {
    await closePool();
  });

  describe('isQuickLoginEnabled & getQuickLoginProfiles', () => {
    it('retourne toujours false en production même si ENABLE_QUICK_LOGIN=true', () => {
      assert.equal(
        isQuickLoginEnabled({ NODE_ENV: 'production', ENABLE_QUICK_LOGIN: 'true' }),
        false
      );
      assert.equal(
        isQuickLoginEnabled({ NODE_ENV: 'prod', ENABLE_QUICK_LOGIN: 'true' }),
        false
      );
      assert.equal(
        isQuickLoginEnabled({
          NODE_ENV: 'development',
          APP_ENV: 'production',
          ENABLE_QUICK_LOGIN: 'true',
        }),
        false
      );
      assert.deepEqual(
        getQuickLoginProfiles({ NODE_ENV: 'production', ENABLE_QUICK_LOGIN: 'true' }),
        []
      );
    });

    it('retourne false si NODE_ENV est absent ou si ENABLE_QUICK_LOGIN n’est pas "true"', () => {
      assert.equal(isQuickLoginEnabled({ ENABLE_QUICK_LOGIN: 'true' }), false);
      assert.equal(isQuickLoginEnabled({ NODE_ENV: 'development' }), false);
      assert.equal(
        isQuickLoginEnabled({ NODE_ENV: 'development', ENABLE_QUICK_LOGIN: 'false' }),
        false
      );
      assert.equal(
        isQuickLoginEnabled({ NODE_ENV: 'test', ENABLE_QUICK_LOGIN: '' }),
        false
      );
    });

    it('retourne les 3 profils sans email ni mot de passe hors production avec ENABLE_QUICK_LOGIN=true', () => {
      for (const envName of ['development', 'test', 'staging']) {
        const envMap = { NODE_ENV: envName, ENABLE_QUICK_LOGIN: 'true' };
        assert.equal(isQuickLoginEnabled(envMap), true);

        const profiles = getQuickLoginProfiles(envMap);
        assert.equal(profiles.length, 3);
        assert.deepEqual(
          profiles.map((p) => p.role_id),
          [USER_ROLES.CITOYEN, USER_ROLES.GESTIONNAIRE, USER_ROLES.ADMINISTRATEUR]
        );
        for (const p of profiles) {
          assert.equal('email' in p, false);
          assert.equal('password' in p, false);
        }
      }
    });
  });

  describe('AuthService.quickLogin', () => {
    it('lève NotFoundError (404) en production même si ENABLE_QUICK_LOGIN=true', async () => {
      const citoyen = buildFakeUser(USER_ROLES.CITOYEN);
      const { repo } = buildMockRepo({ [citoyen.user.email]: citoyen });
      const service = new AuthService(repo);

      await assert.rejects(
        () =>
          service.quickLogin(USER_ROLES.CITOYEN, 'corr-prod', {
            NODE_ENV: 'production',
            ENABLE_QUICK_LOGIN: 'true',
          }),
        (err: unknown) => err instanceof NotFoundError && err.statusCode === 404
      );
    });

    it('connecte chacun des 3 profils sans mot de passe hors production quand ENABLE_QUICK_LOGIN=true', async () => {
      const citoyen = buildFakeUser(USER_ROLES.CITOYEN);
      const gestionnaire = buildFakeUser(USER_ROLES.GESTIONNAIRE);
      const admin = buildFakeUser(USER_ROLES.ADMINISTRATEUR);
      const { repo, updatedLoginUserIds } = buildMockRepo({
        [citoyen.user.email]: citoyen,
        [gestionnaire.user.email]: gestionnaire,
        [admin.user.email]: admin,
      });
      const service = new AuthService(repo);
      const nonProdEnv = { NODE_ENV: 'development', ENABLE_QUICK_LOGIN: 'true' };

      for (const role of [USER_ROLES.CITOYEN, USER_ROLES.GESTIONNAIRE, USER_ROLES.ADMINISTRATEUR]) {
        const res = await service.quickLogin(role, `corr-${role}`, nonProdEnv);
        assert.ok(res.token);
        assert.equal(res.user?.roleId, role);

        const decoded = service.verifyToken(res.token);
        assert.equal(decoded.role, role);
        assert.equal(decoded.scope, 'FULL');
      }

      assert.equal(updatedLoginUserIds.length, 3);
    });

    it('lève NotFoundError si le compte de démonstration n’est pas présent en base', async () => {
      const { repo } = buildMockRepo({});
      const service = new AuthService(repo);

      await assert.rejects(
        () =>
          service.quickLogin(USER_ROLES.CITOYEN, 'corr-missing', {
            NODE_ENV: 'development',
            ENABLE_QUICK_LOGIN: 'true',
          }),
        (err: unknown) => err instanceof NotFoundError && err.statusCode === 404
      );
    });

    it('lève ForbiddenError si le compte de démonstration est suspendu', async () => {
      const suspended = buildFakeUser(USER_ROLES.GESTIONNAIRE, 'SUSPENDU');
      const { repo } = buildMockRepo({ [suspended.user.email]: suspended });
      const service = new AuthService(repo);

      await assert.rejects(
        () =>
          service.quickLogin(USER_ROLES.GESTIONNAIRE, 'corr-suspended', {
            NODE_ENV: 'development',
            ENABLE_QUICK_LOGIN: 'true',
          }),
        (err: unknown) => err instanceof ForbiddenError && err.statusCode === 403
      );
    });
  });

  describe('AuthController.quickLogin', () => {
    it('retourne 404 lorsque ENABLE_QUICK_LOGIN est absent ou en production', async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevFlag = process.env.ENABLE_QUICK_LOGIN;
      const mutableEnv = process.env as Record<string, string | undefined>;

      try {
        const citoyen = buildFakeUser(USER_ROLES.CITOYEN);
        const { repo } = buildMockRepo({ [citoyen.user.email]: citoyen });
        const controller = new AuthController(new AuthService(repo));

        mutableEnv.NODE_ENV = 'production';
        mutableEnv.ENABLE_QUICK_LOGIN = 'true';
        const reqProd = new NextRequest('http://localhost:3000/api/auth/quick-login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ role_id: USER_ROLES.CITOYEN }),
        });
        const resProd = await controller.quickLogin(reqProd);
        assert.equal(resProd.status, 404);

        mutableEnv.NODE_ENV = 'development';
        delete mutableEnv.ENABLE_QUICK_LOGIN;
        const reqDisabled = new NextRequest('http://localhost:3000/api/auth/quick-login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ role_id: USER_ROLES.CITOYEN }),
        });
        const resDisabled = await controller.quickLogin(reqDisabled);
        assert.equal(resDisabled.status, 404);
      } finally {
        mutableEnv.NODE_ENV = prevNodeEnv;
        if (prevFlag === undefined) {
          delete mutableEnv.ENABLE_QUICK_LOGIN;
        } else {
          mutableEnv.ENABLE_QUICK_LOGIN = prevFlag;
        }
      }
    });

    it('retourne 200 et pose le cookie HttpOnly hors production lorsque ENABLE_QUICK_LOGIN=true', async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevFlag = process.env.ENABLE_QUICK_LOGIN;
      const mutableEnv = process.env as Record<string, string | undefined>;

      try {
        const admin = buildFakeUser(USER_ROLES.ADMINISTRATEUR);
        const { repo } = buildMockRepo({ [admin.user.email]: admin });
        const controller = new AuthController(new AuthService(repo));

        mutableEnv.NODE_ENV = 'development';
        mutableEnv.ENABLE_QUICK_LOGIN = 'true';

        const req = new NextRequest('http://localhost:3000/api/auth/quick-login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ role_id: USER_ROLES.ADMINISTRATEUR }),
        });
        const res = await controller.quickLogin(req);
        assert.equal(res.status, 200);

        const body = (await res.json()) as {
          success: boolean;
          data?: { token?: string; user?: { roleId?: string } };
        };
        assert.equal(body.success, true);
        assert.equal(body.data?.user?.roleId, USER_ROLES.ADMINISTRATEUR);
        assert.ok(body.data?.token);

        const cookie = res.cookies.get(AUTH_COOKIE_NAME);
        assert.ok(cookie);
        assert.equal(cookie.httpOnly, true);
        assert.equal(cookie.value, body.data.token);
      } finally {
        mutableEnv.NODE_ENV = prevNodeEnv;
        if (prevFlag === undefined) {
          delete mutableEnv.ENABLE_QUICK_LOGIN;
        } else {
          mutableEnv.ENABLE_QUICK_LOGIN = prevFlag;
        }
      }
    });
  });

  describe('Étanchéité du code client /connexion', () => {
    it('ne contient aucun mot de passe ni email de démonstration codé en dur côté client', () => {
      const clientFiles = [
        path.resolve(process.cwd(), 'app/connexion/page.tsx'),
        path.resolve(process.cwd(), 'app/connexion/LoginClient.tsx'),
        path.resolve(process.cwd(), 'app/connexion/QuickLoginPanel.tsx'),
      ];

      const forbiddenLiterals = [
        'Demo2026!PubliLoc',
        'camille.vial@gmail.com',
        'agent.fetes@mairie-ida.fr',
        'admin.dsi@mairie-ida.fr',
      ];

      for (const filePath of clientFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        for (const literal of forbiddenLiterals) {
          assert.equal(
            content.includes(literal),
            false,
            `Identifiant sensible détecté dans ${path.basename(filePath)} : ${literal}`
          );
        }
      }
    });
  });
});
