/**
 * Unit Tests: ThemeService
 * Verifies that the ThemeService delegates to the repository, defaults to Theme #1 ('lisledabeau')
 * without any client-side/local storage dependency, and properly validates and persists theme changes.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ThemeService,
  DEFAULT_THEME_ID,
  VALID_THEME_IDS,
} from '../../src/backend/modules/theme/theme.service';
import {
  IThemeRepository,
  ThemeAuditLogParams,
} from '../../src/backend/modules/theme/theme.repository';
import { ValidationError } from '../../src/backend/errors/app-error';

describe('ThemeService Unit Tests', () => {
  it('should return default theme #1 (lisledabeau) when database has no configuration', async () => {
    const mockRepo = {
      getActiveThemeId: async () => null,
      setActiveThemeId: async () => null,
      recordAuditLog: async () => {},
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);
    const result = await service.getActiveTheme('test-cid');

    assert.strictEqual(result.themeId, DEFAULT_THEME_ID);
    assert.strictEqual(result.themeId, 'lisledabeau');
    assert.strictEqual(result.source, 'default');
  });

  it('should return configured theme from repository when valid in database', async () => {
    const mockRepo = {
      getActiveThemeId: async () => 'ocean',
      setActiveThemeId: async () => null,
      recordAuditLog: async () => {},
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);
    const result = await service.getActiveTheme('test-cid');

    assert.strictEqual(result.themeId, 'ocean');
    assert.strictEqual(result.source, 'database');
  });

  it('should fallback to default theme #1 if database returns an unknown theme id', async () => {
    const mockRepo = {
      getActiveThemeId: async () => 'non_existent_theme_999',
      setActiveThemeId: async () => null,
      recordAuditLog: async () => {},
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);
    const result = await service.getActiveTheme('test-cid');

    assert.strictEqual(result.themeId, DEFAULT_THEME_ID);
    assert.strictEqual(result.source, 'default');
  });

  it('should cache theme in memory and serve subsequent calls without re-querying repository until cleared', async () => {
    let callCount = 0;
    const mockRepo = {
      getActiveThemeId: async () => {
        callCount++;
        return 'ocean';
      },
      setActiveThemeId: async () => null,
      recordAuditLog: async () => {},
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);

    // Premier appel : doit interroger le repository
    const res1 = await service.getActiveTheme('test-cid-1');
    assert.strictEqual(res1.themeId, 'ocean');
    assert.strictEqual(callCount, 1);

    // Deuxième appel immédiat : doit être servi depuis le cache mémoire (aucun appel repo supplémentaire)
    const res2 = await service.getActiveTheme('test-cid-2');
    assert.strictEqual(res2.themeId, 'ocean');
    assert.strictEqual(callCount, 1);

    // Invalidation manuelle du cache
    service.clearCache();

    // Troisième appel après invalidation : doit interroger à nouveau le repository
    const res3 = await service.getActiveTheme('test-cid-3');
    assert.strictEqual(res3.themeId, 'ocean');
    assert.strictEqual(callCount, 2);
  });

  it('should validate all 16 theme IDs as valid', () => {
    assert.strictEqual(VALID_THEME_IDS.length, 16);
    const expected = [
      'lisledabeau',
      'ocean',
      'terroirs',
      'moderne',
      'provence',
      'foret',
      'republique',
      'contraste',
      'officiel',
      'bleu_republicain',
      'ecologie_nature',
      'energie_citoyenne',
      'terracotta_patrimoine',
      'azur_moderne',
      'nuit_minerale',
      'ebene_or',
    ];
    for (const id of expected) {
      assert.ok(VALID_THEME_IDS.includes(id as any), `Theme ${id} must be in VALID_THEME_IDS`);
    }
  });

  it('should throw ValidationError when setting an invalid theme ID', async () => {
    const mockRepo = {
      getActiveThemeId: async () => 'lisledabeau',
      setActiveThemeId: async () => null,
      recordAuditLog: async () => {},
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);

    await assert.rejects(
      async () => {
        await service.setActiveTheme('invalid_theme_xyz');
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        return true;
      },
    );
  });

  it('should successfully update theme, clear cache, and record audit log', async () => {
    let updatedThemeId = '';
    let auditLogRecorded: ThemeAuditLogParams | null = null;

    const mockRepo = {
      getActiveThemeId: async () => updatedThemeId || 'lisledabeau',
      setActiveThemeId: async (themeId: string) => {
        updatedThemeId = themeId;
        return { active_theme_id: themeId, updated_at: '2026-09-20T10:00:00Z' };
      },
      recordAuditLog: async (params: ThemeAuditLogParams) => {
        auditLogRecorded = params;
      },
    } as unknown as IThemeRepository;

    const service = new ThemeService(mockRepo);

    // Initial cache populate
    const initial = await service.getActiveTheme('cid-1');
    assert.strictEqual(initial.themeId, 'lisledabeau');

    // Update to new theme 'officiel'
    const updateResult = await service.setActiveTheme('officiel', {
      correlationId: 'cid-update',
      adminUser: {
        sub: 'admin-user-uuid',
        email: 'admin@publiloc.fr',
        role: 'ADMINISTRATEUR',
      } as any,
      ipAddress: '192.168.1.100',
    });

    assert.strictEqual(updateResult.themeId, 'officiel');
    assert.strictEqual(updateResult.source, 'database');

    // Cache should be invalidated: subsequent getActiveTheme returns 'officiel'
    const afterUpdate = await service.getActiveTheme('cid-2');
    assert.strictEqual(afterUpdate.themeId, 'officiel');

    // Audit log must have been recorded
    assert.ok(auditLogRecorded !== null);
    assert.strictEqual((auditLogRecorded as ThemeAuditLogParams).action, 'ACTION_ADMIN');
    assert.strictEqual((auditLogRecorded as ThemeAuditLogParams).entiteType, 'CONFIGURATION');
    assert.strictEqual(
      (auditLogRecorded as ThemeAuditLogParams).details.previousThemeId,
      'lisledabeau',
    );
    assert.strictEqual((auditLogRecorded as ThemeAuditLogParams).details.newThemeId, 'officiel');
  });

  describe('ThemeService Custom Themes Management', () => {
    const sampleCustomDbTheme = {
      id: 'custom_printemps',
      nom: 'Printemps & Fleurs',
      description: 'Thème printanier',
      is_institutionnel: false,
      is_high_contrast: false,
      is_default: false,
      variables_css: {
        variables: {
          '--theme-primary': '#10b981',
          '--theme-background': '#f0fdf4',
          '--theme-card-bg': '#ffffff',
          '--theme-text-primary': '#064e3b',
        },
        typography: {
          headingFont: 'Montserrat',
          bodyFont: 'Inter',
          headingWeight: 'bold',
        },
        components: {
          borderRadius: '16px',
          buttonRadius: '8px',
          buttonStyle: 'solid',
        },
      },
      created_at: new Date(),
      updated_at: new Date(),
    };

    const mockAdminUser = {
      sub: 'admin-123',
      email: 'admin@publiloc.fr',
      role: 'ADMINISTRATEUR',
    } as any;

    it('should successfully create a custom theme and log audit entry', async () => {
      let createdThemeData: any = null;
      let auditLogged: any = null;

      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async (p: any) => {
          auditLogged = p;
        },
        getThemeById: async (id: string) => (id === 'custom_printemps' ? null : null),
        createTheme: async (data: any) => {
          createdThemeData = data;
          return {
            id: data.id,
            nom: data.nom,
            description: data.description ?? null,
            is_institutionnel: false,
            is_high_contrast: false,
            is_default: false,
            variables_css: data.variables_css,
            created_at: new Date(),
            updated_at: new Date(),
          };
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      const result = await service.createCustomTheme(
        {
          name: 'Printemps & Fleurs',
          description: 'Thème printanier',
          variables: {
            '--theme-primary': '#10b981',
            '--theme-background': '#f0fdf4',
          },
        },
        {
          adminUser: mockAdminUser,
          correlationId: 'cid-create-1',
          ipAddress: '127.0.0.1',
        },
      );

      assert.ok(result);
      assert.strictEqual(result.name, 'Printemps & Fleurs');
      assert.strictEqual(result.isInstitutionnel, false);
      assert.strictEqual(createdThemeData?.is_institutionnel, false);
      assert.strictEqual(auditLogged?.action, 'ACTION_ADMIN');
      assert.strictEqual(auditLogged?.details?.action, 'CREATE_CUSTOM_THEME');
    });

    it('should reject creating a theme with an empty or missing name', async () => {
      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async () => {},
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createCustomTheme({ name: '', variables: {} });
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          return true;
        },
      );
    });

    it('should reject creating a custom theme that collides with an institutional theme ID', async () => {
      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async () => {},
        getThemeById: async () => null,
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      await assert.rejects(
        async () => {
          await service.createCustomTheme({
            id: 'lisledabeau',
            name: 'Lisle dabeau Fake',
            variables: {},
          });
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /réservé/);
          return true;
        },
      );
    });

    it('should reject modifying an institutional theme', async () => {
      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async () => {},
        getThemeById: async (id: string) => {
          if (id === 'officiel') {
            return {
              id: 'officiel',
              nom: 'Officiel',
              description: 'Thème officiel',
              is_institutionnel: true,
              is_high_contrast: false,
              is_default: false,
              variables_css: {},
              created_at: new Date(),
              updated_at: new Date(),
            };
          }
          return null;
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      await assert.rejects(
        async () => {
          await service.updateCustomTheme('officiel', { name: 'New Name' });
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /institutionnel/);
          return true;
        },
      );
    });

    it('should successfully update a custom theme and log audit entry', async () => {
      let updatedData: any = null;
      let auditLogged: any = null;

      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async (p: any) => {
          auditLogged = p;
        },
        getThemeById: async (id: string) => {
          if (id === sampleCustomDbTheme.id) {
            return sampleCustomDbTheme;
          }
          return null;
        },
        updateTheme: async (id: string, data: any) => {
          updatedData = data;
          return {
            ...sampleCustomDbTheme,
            nom: data.nom || sampleCustomDbTheme.nom,
            variables_css: (data.variables_css as any) || sampleCustomDbTheme.variables_css,
          };
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      const result = await service.updateCustomTheme(
        sampleCustomDbTheme.id,
        {
          name: 'Printemps & Fleurs Édité',
          variables: {
            '--theme-primary': '#059669',
          },
        },
        {
          adminUser: mockAdminUser,
          correlationId: 'cid-update-1',
          ipAddress: '127.0.0.1',
        },
      );

      assert.strictEqual(result.name, 'Printemps & Fleurs Édité');
      assert.strictEqual(updatedData?.nom, 'Printemps & Fleurs Édité');
      assert.strictEqual(auditLogged?.details?.action, 'UPDATE_CUSTOM_THEME');
    });

    it('should reject deleting an institutional theme', async () => {
      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau',
        setActiveThemeId: async () => null,
        recordAuditLog: async () => {},
        getThemeById: async (id: string) => {
          if (id === 'republique') {
            return {
              id: 'republique',
              nom: 'République',
              description: 'Thème officiel',
              is_institutionnel: true,
              is_high_contrast: false,
              is_default: false,
              variables_css: {},
              created_at: new Date(),
              updated_at: new Date(),
            };
          }
          return null;
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      await assert.rejects(
        async () => {
          await service.deleteCustomTheme('republique');
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /institutionnel/);
          return true;
        },
      );
    });

    it('should reject deleting the currently active theme', async () => {
      const mockRepo = {
        getActiveThemeId: async () => 'custom_printemps',
        setActiveThemeId: async () => null,
        recordAuditLog: async () => {},
        getThemeById: async (id: string) => {
          if (id === 'custom_printemps') {
            return sampleCustomDbTheme;
          }
          return null;
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      await assert.rejects(
        async () => {
          await service.deleteCustomTheme('custom_printemps');
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /actif/);
          return true;
        },
      );
    });

    it('should successfully delete an inactive custom theme and log audit entry', async () => {
      let deletedThemeId: string | null = null;
      let auditLogged: any = null;

      const mockRepo = {
        getActiveThemeId: async () => 'lisledabeau', // Different from custom_printemps
        setActiveThemeId: async () => null,
        recordAuditLog: async (p: any) => {
          auditLogged = p;
        },
        getThemeById: async (id: string) => {
          if (id === 'custom_printemps') {
            return sampleCustomDbTheme;
          }
          return null;
        },
        deleteTheme: async (id: string) => {
          deletedThemeId = id;
          return true;
        },
      } as unknown as IThemeRepository;

      const service = new ThemeService(mockRepo);

      const res = await service.deleteCustomTheme('custom_printemps', {
        adminUser: mockAdminUser,
        correlationId: 'cid-delete-1',
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(res.themeId, 'custom_printemps');
      assert.strictEqual(deletedThemeId, 'custom_printemps');
      assert.strictEqual(auditLogged?.details?.action, 'DELETE_CUSTOM_THEME');
    });
  });
});
