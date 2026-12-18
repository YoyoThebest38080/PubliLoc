import { IThemeRepository, themeRepository } from './theme.repository';
import { CreateCustomThemeInput, ThemeConfigDto, UpdateCustomThemeInput } from './theme.types';
import { logger } from '../../utils/logger';
import { ValidationError, NotFoundError } from '../../errors/app-error';
import { JwtUserPayload } from '../auth/auth.types';
import {
  ThemeComponentStyles,
  ThemeDefinition,
  ThemeTypography,
  ThemeVariables,
} from '@/src/ui/theme/theme.types';
import { DEFAULT_THEME_ID, getThemeById, THEMES } from '@/src/ui/theme/themes.config';
import { DbTheme } from '../../database/types/schema.types';

export { DEFAULT_THEME_ID };

export const VALID_THEME_IDS = [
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
] as const;

export type ValidThemeId = (typeof VALID_THEME_IDS)[number];

export interface ThemeUpdateContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Mappe une ligne PostgreSQL themes vers l'interface complète ThemeDefinition
 */
export function mapDbThemeToThemeDefinition(row: DbTheme): ThemeDefinition {
  const css = (row.variables_css || {}) as Record<string, any>;

  const variables: ThemeVariables = {
    '--theme-primary': css['--theme-primary'] || css.variables?.['--theme-primary'] || '#056839',
    '--theme-primary-hover':
      css['--theme-primary-hover'] || css.variables?.['--theme-primary-hover'] || '#044e2b',
    '--theme-primary-light':
      css['--theme-primary-light'] || css.variables?.['--theme-primary-light'] || '#ecfdf5',
    '--theme-primary-foreground':
      css['--theme-primary-foreground'] ||
      css.variables?.['--theme-primary-foreground'] ||
      '#ffffff',
    '--theme-primary-border':
      css['--theme-primary-border'] || css.variables?.['--theme-primary-border'] || '#a7f3d0',
    '--theme-accent': css['--theme-accent'] || css.variables?.['--theme-accent'] || '#d97706',
    '--theme-accent-light':
      css['--theme-accent-light'] || css.variables?.['--theme-accent-light'] || '#fef3c7',
    '--theme-accent-foreground':
      css['--theme-accent-foreground'] || css.variables?.['--theme-accent-foreground'] || '#92400e',
    '--theme-ring': css['--theme-ring'] || css.variables?.['--theme-ring'] || '#056839',
    '--theme-secondary':
      css['--theme-secondary'] || css.variables?.['--theme-secondary'] || '#0d9488',
    '--theme-secondary-hover':
      css['--theme-secondary-hover'] || css.variables?.['--theme-secondary-hover'] || '#0f766e',
    '--theme-background':
      css['--theme-background'] || css.variables?.['--theme-background'] || '#f8fafc',
    '--theme-card-bg': css['--theme-card-bg'] || css.variables?.['--theme-card-bg'] || '#ffffff',
    '--theme-text-primary':
      css['--theme-text-primary'] || css.variables?.['--theme-text-primary'] || '#0f172a',
    '--theme-text-secondary':
      css['--theme-text-secondary'] || css.variables?.['--theme-text-secondary'] || '#64748b',
    '--theme-border': css['--theme-border'] || css.variables?.['--theme-border'] || '#e2e8f0',
    '--theme-header-bg':
      css['--theme-header-bg'] || css.variables?.['--theme-header-bg'] || '#ffffff',
    '--theme-footer-bg':
      css['--theme-footer-bg'] || css.variables?.['--theme-footer-bg'] || '#064e3b',
    '--theme-footer-text':
      css['--theme-footer-text'] || css.variables?.['--theme-footer-text'] || '#f8fafc',
  };

  const typography: ThemeTypography = {
    headingFont: css.typography?.headingFont || 'Plus Jakarta Sans',
    bodyFont: css.typography?.bodyFont || 'Plus Jakarta Sans',
    headingWeight: css.typography?.headingWeight || 'bold',
  };

  const components: ThemeComponentStyles = {
    borderRadius: css.components?.borderRadius || '12px',
    buttonRadius: css.components?.buttonRadius || '8px',
    buttonStyle: css.components?.buttonStyle || 'solid',
    cardStyle: css.components?.cardStyle || 'bordered',
    badgeStyle: css.components?.badgeStyle || 'pill',
    sidebarStyle: css.components?.sidebarStyle || 'dark',
    headerStyle: css.components?.headerStyle || 'clean-white',
    footerStyle: css.components?.footerStyle || 'dark',
  };

  const previewColors = {
    primary: css.previewColors?.primary || variables['--theme-primary'],
    secondary: css.previewColors?.secondary || variables['--theme-secondary'],
    accent: css.previewColors?.accent || variables['--theme-accent'],
    background: css.previewColors?.background || variables['--theme-background'],
    cardBg: css.previewColors?.cardBg || variables['--theme-card-bg'],
    textPrimary: css.previewColors?.textPrimary || variables['--theme-text-primary'],
  };

  return {
    id: row.id,
    name: row.nom,
    subtitle: css.subtitle || row.description || '',
    description: row.description || '',
    isHighContrast: row.is_high_contrast,
    isDefault: row.is_default,
    isDark: Boolean(css.isDark),
    isInstitutionnel: row.is_institutionnel !== false,
    previewColors,
    variables,
    typography,
    components,
    municipalEntity: css.municipalEntity || {
      name: 'Ma Collectivité',
      department: 'Collectivité Territoriale',
      region: 'République Française',
      tagline: 'Cadre de vie, proximité et dynamisme communal',
    },
  };
}

export class ThemeService {
  private cachedTheme: { config: ThemeConfigDto; expiresAt: number } | null = null;
  private readonly CACHE_TTL_MS = 60 * 1000; // 60 secondes de cache mémoire vive

  constructor(private repository: IThemeRepository = themeRepository) {}

  /**
   * Invalide explicitement le cache en mémoire vive
   */
  clearCache(): void {
    this.cachedTheme = null;
  }

  /**
   * Récupère la liste intégrale des thèmes (institutionnels et personnalisés).
   * La base de données PostgreSQL est la source de vérité.
   * En cas d'indisponibilité, themes.config.ts sert de secours.
   */
  async getAllThemes(correlationId?: string): Promise<ThemeDefinition[]> {
    try {
      if (this.repository.getAllThemes) {
        const rows = await this.repository.getAllThemes();
        if (rows && rows.length > 0) {
          return rows.map(mapDbThemeToThemeDefinition);
        }
      }
    } catch (err) {
      logger.warn('Error fetching all themes from repository, falling back to static THEMES', {
        correlationId,
        context: 'ThemeService.getAllThemes',
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
    return THEMES;
  }

  /**
   * Récupère la définition d'un thème par son ID (base de données, puis fallback statique)
   */
  async getThemeDefinitionById(
    themeId: string,
    correlationId?: string,
  ): Promise<ThemeDefinition | null> {
    try {
      if (this.repository.getThemeById) {
        const row = await this.repository.getThemeById(themeId);
        if (row) {
          return mapDbThemeToThemeDefinition(row);
        }
      }
    } catch (err) {
      logger.warn('Error fetching theme by ID from repository', {
        correlationId,
        context: 'ThemeService.getThemeDefinitionById',
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
    return getThemeById(themeId) || null;
  }

  /**
   * Récupère la configuration du thème actif avec la définition complète et les thèmes disponibles
   */
  async getActiveTheme(correlationId?: string, skipCache = false): Promise<ThemeConfigDto> {
    const now = Date.now();
    if (!skipCache && this.cachedTheme && now < this.cachedTheme.expiresAt) {
      return this.cachedTheme.config;
    }

    try {
      const dbThemeId = await this.repository.getActiveThemeId();
      if (dbThemeId) {
        const allThemes = await this.getAllThemes(correlationId);
        const activeDef =
          allThemes.find(t => t.id === dbThemeId) || THEMES.find(t => t.id === dbThemeId);
        if (activeDef) {
          logger.info(`Loaded active theme: ${dbThemeId}`, {
            correlationId,
            context: 'ThemeService',
          });
          const result: ThemeConfigDto = {
            themeId: dbThemeId,
            source: 'database',
            activeTheme: activeDef,
            availableThemes: allThemes,
          };
          this.cachedTheme = { config: result, expiresAt: now + this.CACHE_TTL_MS };
          return result;
        }
      }
    } catch (error) {
      logger.error('Error fetching theme configuration from repository', {
        correlationId,
        context: 'ThemeService',
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }

    // Valeur de repli de secours : Thème #1 ('lisledabeau')
    const fallback: ThemeConfigDto = {
      themeId: DEFAULT_THEME_ID,
      source: 'default',
      activeTheme: getThemeById(DEFAULT_THEME_ID),
      availableThemes: THEMES,
    };
    this.cachedTheme = { config: fallback, expiresAt: now + this.CACHE_TTL_MS };
    return fallback;
  }

  /**
   * Active un thème pour la commune (dans commune_config)
   */
  async setActiveTheme(themeId: string, context?: ThemeUpdateContext): Promise<ThemeConfigDto> {
    if (!themeId || typeof themeId !== 'string') {
      throw new ValidationError("L'identifiant du thème est obligatoire.");
    }

    const trimmedThemeId = themeId.trim();

    // Vérifier l'existence en base ou dans les thèmes valides connus
    const themeInDb = this.repository.getThemeById
      ? await this.repository.getThemeById(trimmedThemeId)
      : null;
    if (!themeInDb && !(VALID_THEME_IDS as readonly string[]).includes(trimmedThemeId)) {
      throw new ValidationError(`Thème invalide : '${themeId}'. Le thème spécifié n'existe pas.`);
    }

    const previousTheme = await this.getActiveTheme(context?.correlationId, true);
    const userId =
      context?.adminUser?.sub || (context?.adminUser as unknown as { id?: string })?.id || null;

    const updated = await this.repository.setActiveThemeId(trimmedThemeId, userId);
    if (!updated) {
      throw new NotFoundError(
        'Configuration communale introuvable. La ligne de configuration id = 1 doit être présente.',
      );
    }

    this.clearCache();

    // Journalisation réglementaire dans audit_logs
    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: '1',
        userId,
        details: {
          action: 'UPDATE_ACTIVE_THEME',
          previousThemeId: previousTheme.themeId,
          newThemeId: trimmedThemeId,
          adminEmail: context?.adminUser?.email,
          updatedAt: updated.updated_at,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn('Échec non-bloquant de la journalisation d’audit pour le changement de thème', {
        context: 'ThemeService.setActiveTheme',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info(`Thème actif mis à jour avec succès : ${trimmedThemeId}`, {
      correlationId: context?.correlationId,
      context: 'ThemeService.setActiveTheme',
      meta: {
        previousThemeId: previousTheme.themeId,
        newThemeId: trimmedThemeId,
        adminEmail: context?.adminUser?.email,
      },
    });

    const allThemes = await this.getAllThemes(context?.correlationId);
    const activeDef =
      allThemes.find(t => t.id === updated.active_theme_id) ||
      getThemeById(updated.active_theme_id);

    return {
      themeId: updated.active_theme_id,
      source: 'database',
      updatedAt: updated.updated_at,
      activeTheme: activeDef,
      availableThemes: allThemes,
    };
  }

  /**
   * Crée un nouveau thème personnalisé (réservé aux administrateurs)
   */
  async createCustomTheme(
    input: CreateCustomThemeInput,
    context?: ThemeUpdateContext,
  ): Promise<ThemeDefinition> {
    if (!input.name || typeof input.name !== 'string' || input.name.trim().length < 2) {
      throw new ValidationError('Le nom du thème est obligatoire (au moins 2 caractères).');
    }

    const trimmedName = input.name.trim();

    // Génération ou validation de l'identifiant
    let themeId = (input.id || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

    if (!themeId) {
      const slug = trimmedName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      themeId = `custom_${slug || 'theme'}_${Math.random().toString(36).substring(2, 6)}`;
    }

    if (themeId.length > 50) {
      themeId = themeId.substring(0, 50);
    }

    // Vérifier l'unicité de l'identifiant
    const existing = this.repository.getThemeById
      ? await this.repository.getThemeById(themeId)
      : null;
    if (existing || (VALID_THEME_IDS as readonly string[]).includes(themeId)) {
      throw new ValidationError(
        `L'identifiant « ${themeId} » est réservé ou un thème portant cet identifiant existe déjà.`,
      );
    }

    // Couleurs primaires et variables par défaut
    const primary = input.variables['--theme-primary'] || input.previewColors?.primary || '#056839';
    const secondary =
      input.variables['--theme-secondary'] || input.previewColors?.secondary || '#0d9488';
    const accent = input.variables['--theme-accent'] || input.previewColors?.accent || '#d97706';
    const background =
      input.variables['--theme-background'] || input.previewColors?.background || '#f8fafc';
    const cardBg = input.variables['--theme-card-bg'] || input.previewColors?.cardBg || '#ffffff';
    const textPrimary =
      input.variables['--theme-text-primary'] || input.previewColors?.textPrimary || '#0f172a';

    const fullVariables: ThemeVariables = {
      '--theme-primary': primary,
      '--theme-primary-hover': input.variables['--theme-primary-hover'] || primary,
      '--theme-primary-light': input.variables['--theme-primary-light'] || '#ecfdf5',
      '--theme-primary-foreground': input.variables['--theme-primary-foreground'] || '#ffffff',
      '--theme-primary-border': input.variables['--theme-primary-border'] || '#a7f3d0',
      '--theme-accent': accent,
      '--theme-accent-light': input.variables['--theme-accent-light'] || '#fef3c7',
      '--theme-accent-foreground': input.variables['--theme-accent-foreground'] || '#92400e',
      '--theme-ring': input.variables['--theme-ring'] || primary,
      '--theme-secondary': secondary,
      '--theme-secondary-hover': input.variables['--theme-secondary-hover'] || secondary,
      '--theme-background': background,
      '--theme-card-bg': cardBg,
      '--theme-text-primary': textPrimary,
      '--theme-text-secondary': input.variables['--theme-text-secondary'] || '#64748b',
      '--theme-border': input.variables['--theme-border'] || '#e2e8f0',
      '--theme-header-bg': input.variables['--theme-header-bg'] || cardBg,
      '--theme-footer-bg': input.variables['--theme-footer-bg'] || '#0f172a',
      '--theme-footer-text': input.variables['--theme-footer-text'] || '#f8fafc',
      ...input.variables,
    };

    const typography: ThemeTypography = {
      headingFont: input.typography?.headingFont || 'Plus Jakarta Sans',
      bodyFont: input.typography?.bodyFont || 'Plus Jakarta Sans',
      headingWeight: input.typography?.headingWeight || 'bold',
    };

    const components: ThemeComponentStyles = {
      borderRadius: input.components?.borderRadius || '12px',
      buttonRadius: input.components?.buttonRadius || '8px',
      buttonStyle: input.components?.buttonStyle || 'solid',
      cardStyle: input.components?.cardStyle || 'bordered',
      badgeStyle: input.components?.badgeStyle || 'pill',
      sidebarStyle: input.components?.sidebarStyle || 'dark',
      headerStyle: input.components?.headerStyle || 'clean-white',
      footerStyle: input.components?.footerStyle || 'dark',
    };

    const previewColors = {
      primary,
      secondary,
      accent,
      background,
      cardBg,
      textPrimary,
    };

    const subtitle = input.subtitle?.trim() || 'Thème personnalisé communal';
    const description = input.description?.trim() || '';
    const municipalEntity = input.municipalEntity || {
      name: 'Commune PubliLoc',
      department: 'Collectivité locale',
      region: 'France',
      tagline: 'Espaces & équipements au service des usagers',
    };

    const variablesCssPayload: Record<string, unknown> = {
      ...fullVariables,
      variables: fullVariables,
      typography,
      components,
      previewColors,
      subtitle,
      municipalEntity,
      isDark: Boolean(input.isDark),
    };

    const createdDbTheme = await this.repository.createTheme({
      id: themeId,
      nom: trimmedName,
      description,
      is_high_contrast: Boolean(input.isHighContrast),
      is_default: false,
      is_institutionnel: false,
      variables_css: variablesCssPayload,
    });

    this.clearCache();

    // Audit log
    const userId =
      context?.adminUser?.sub || (context?.adminUser as unknown as { id?: string })?.id || null;

    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: themeId,
        userId,
        details: {
          action: 'CREATE_CUSTOM_THEME',
          themeId,
          themeName: trimmedName,
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn('Échec d’enregistrement du log d’audit lors de la création de thème', {
        context: 'ThemeService.createCustomTheme',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info(`Thème personnalisé créé avec succès : ${themeId}`, {
      correlationId: context?.correlationId,
      context: 'ThemeService.createCustomTheme',
    });

    return mapDbThemeToThemeDefinition(createdDbTheme);
  }

  /**
   * Modifie un thème personnalisé existant
   */
  async updateCustomTheme(
    themeId: string,
    input: UpdateCustomThemeInput,
    context?: ThemeUpdateContext,
  ): Promise<ThemeDefinition> {
    if (!themeId || typeof themeId !== 'string') {
      throw new ValidationError("L'identifiant du thème est obligatoire.");
    }

    const existing = await this.repository.getThemeById(themeId.trim());
    if (!existing) {
      throw new NotFoundError(`Le thème « ${themeId} » est introuvable.`);
    }

    if (
      existing.is_institutionnel ||
      (VALID_THEME_IDS as readonly string[]).includes(themeId.trim())
    ) {
      throw new ValidationError(
        'Les thèmes institutionnels officiels sont protégés et ne peuvent pas être modifiés directement. Veuillez dupliquer ou créer un thème personnalisé.',
      );
    }

    const currentCss = (existing.variables_css || {}) as Record<string, any>;
    const currentVars = (currentCss.variables || currentCss) as Record<string, string>;

    const updatedVariables: ThemeVariables = {
      ...currentVars,
      ...(input.variables || {}),
    } as ThemeVariables;

    const typography: ThemeTypography = {
      headingFont:
        input.typography?.headingFont || currentCss.typography?.headingFont || 'Plus Jakarta Sans',
      bodyFont:
        input.typography?.bodyFont || currentCss.typography?.bodyFont || 'Plus Jakarta Sans',
      headingWeight:
        input.typography?.headingWeight || currentCss.typography?.headingWeight || 'bold',
    };

    const components: ThemeComponentStyles = {
      borderRadius: input.components?.borderRadius || currentCss.components?.borderRadius || '12px',
      buttonRadius: input.components?.buttonRadius || currentCss.components?.buttonRadius || '8px',
      buttonStyle: input.components?.buttonStyle || currentCss.components?.buttonStyle || 'solid',
      cardStyle: input.components?.cardStyle || currentCss.components?.cardStyle || 'bordered',
      badgeStyle: input.components?.badgeStyle || currentCss.components?.badgeStyle || 'pill',
      sidebarStyle: input.components?.sidebarStyle || currentCss.components?.sidebarStyle || 'dark',
      headerStyle:
        input.components?.headerStyle || currentCss.components?.headerStyle || 'clean-white',
      footerStyle: input.components?.footerStyle || currentCss.components?.footerStyle || 'dark',
    };

    const previewColors = {
      primary:
        input.previewColors?.primary ||
        updatedVariables['--theme-primary'] ||
        currentCss.previewColors?.primary ||
        '#056839',
      secondary:
        input.previewColors?.secondary ||
        updatedVariables['--theme-secondary'] ||
        currentCss.previewColors?.secondary ||
        '#0d9488',
      accent:
        input.previewColors?.accent ||
        updatedVariables['--theme-accent'] ||
        currentCss.previewColors?.accent ||
        '#d97706',
      background:
        input.previewColors?.background ||
        updatedVariables['--theme-background'] ||
        currentCss.previewColors?.background ||
        '#f8fafc',
      cardBg:
        input.previewColors?.cardBg ||
        updatedVariables['--theme-card-bg'] ||
        currentCss.previewColors?.cardBg ||
        '#ffffff',
      textPrimary:
        input.previewColors?.textPrimary ||
        updatedVariables['--theme-text-primary'] ||
        currentCss.previewColors?.textPrimary ||
        '#0f172a',
    };

    const variablesCssPayload: Record<string, unknown> = {
      ...updatedVariables,
      variables: updatedVariables,
      typography,
      components,
      previewColors,
      subtitle: input.subtitle !== undefined ? input.subtitle : currentCss.subtitle,
      municipalEntity: input.municipalEntity || currentCss.municipalEntity,
      isDark: input.isDark !== undefined ? Boolean(input.isDark) : Boolean(currentCss.isDark),
    };

    const updated = await this.repository.updateTheme(existing.id, {
      nom: input.name ? input.name.trim() : existing.nom,
      description: input.description !== undefined ? input.description : existing.description,
      is_high_contrast:
        input.isHighContrast !== undefined
          ? Boolean(input.isHighContrast)
          : existing.is_high_contrast,
      variables_css: variablesCssPayload,
    });

    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour le thème « ${themeId} »`);
    }

    this.clearCache();

    // Audit log
    const userId =
      context?.adminUser?.sub || (context?.adminUser as unknown as { id?: string })?.id || null;

    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: existing.id,
        userId,
        details: {
          action: 'UPDATE_CUSTOM_THEME',
          themeId: existing.id,
          themeName: updated.nom,
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn('Échec d’audit lors de la modification de thème', {
        context: 'ThemeService.updateCustomTheme',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    return mapDbThemeToThemeDefinition(updated);
  }

  /**
   * Supprime un thème personnalisé.
   * La suppression des 16 thèmes institutionnels est strictement interdite (service + trigger SQL).
   * La suppression du thème actuellement actif est également interdite.
   */
  async deleteCustomTheme(
    themeId: string,
    context?: ThemeUpdateContext,
  ): Promise<{ success: boolean; themeId: string }> {
    if (!themeId || typeof themeId !== 'string') {
      throw new ValidationError("L'identifiant du thème est obligatoire.");
    }

    const trimmedThemeId = themeId.trim();

    // 1. Vérification contre la suppression des thèmes institutionnels officiels
    if ((VALID_THEME_IDS as readonly string[]).includes(trimmedThemeId)) {
      throw new ValidationError(
        'Les thèmes institutionnels officiels de PubliLoc sont protégés et ne peuvent pas être supprimés.',
      );
    }

    const existing = await this.repository.getThemeById(trimmedThemeId);
    if (!existing) {
      throw new NotFoundError(`Le thème « ${themeId} » est introuvable.`);
    }

    if (existing.is_institutionnel) {
      throw new ValidationError(
        'Les thèmes institutionnels officiels de PubliLoc sont protégés et ne peuvent pas être supprimés.',
      );
    }

    // 2. Vérification contre la suppression du thème actuellement actif
    const activeThemeId = await this.repository.getActiveThemeId();
    if (trimmedThemeId === activeThemeId) {
      throw new ValidationError(
        'Impossible de supprimer le thème actuellement actif. Veuillez activer un autre thème au préalable.',
      );
    }

    // 3. Suppression en base de données
    const deleted = await this.repository.deleteTheme(trimmedThemeId);
    if (!deleted) {
      throw new NotFoundError(`Le thème « ${themeId} » n’a pas pu être supprimé.`);
    }

    this.clearCache();

    // 4. Journalisation réglementaire dans audit_logs
    const userId =
      context?.adminUser?.sub || (context?.adminUser as unknown as { id?: string })?.id || null;

    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: trimmedThemeId,
        userId,
        details: {
          action: 'DELETE_CUSTOM_THEME',
          themeId: trimmedThemeId,
          themeName: existing.nom,
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn('Échec d’audit lors de la suppression de thème', {
        context: 'ThemeService.deleteCustomTheme',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }

    logger.info(`Thème personnalisé supprimé avec succès : ${trimmedThemeId}`, {
      correlationId: context?.correlationId,
      context: 'ThemeService.deleteCustomTheme',
    });

    return { success: true, themeId: trimmedThemeId };
  }
}

export const themeService = new ThemeService();
