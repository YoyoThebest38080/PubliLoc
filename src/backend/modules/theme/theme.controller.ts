import { NextRequest, NextResponse } from 'next/server';
import { ThemeService, themeService } from './theme.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { checkRateLimit } from '../../middlewares/rate-limit.middleware';
import { ValidationError } from '../../errors/app-error';

export class ThemeController {
  constructor(private service: ThemeService = themeService) {}

  /**
   * GET /api/theme
   * Consultation du thème actif pour l'ensemble des usagers
   */
  async getTheme(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const themeConfig = await this.service.getActiveTheme(correlationId);

      const response = NextResponse.json({
        success: true,
        data: themeConfig,
      });

      // Optimisation HTTP Cache (donnée publique institutionnelle sans donnée personnelle)
      response.headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ThemeController.getTheme');
    }
  }

  /**
   * PATCH /api/theme
   * Mise à jour du thème actif
   * Strictement réservé aux profils ADMINISTRATEUR
   */
  async updateTheme(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Strictement réservé à l'administrateur
      const adminUser = requireAdministrateur(req);

      // 2. Extraction du corps de requête
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Format du corps de la requête JSON invalide');
      }

      if (!body || typeof body !== 'object' || !('themeId' in body)) {
        throw new ValidationError("Le paramètre 'themeId' est requis.");
      }

      const { themeId } = body as { themeId: unknown };
      if (typeof themeId !== 'string') {
        throw new ValidationError("Le paramètre 'themeId' doit être une chaîne de caractères.");
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Web';

      // 3. Exécution métier
      const result = await this.service.setActiveTheme(themeId, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: 'Thème actif mis à jour avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ThemeController.updateTheme');
    }
  }

  /**
   * POST /api/theme
   * Création d'un thème personnalisé
   * Strictement réservé aux profils ADMINISTRATEUR
   */
  async createTheme(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      let body: any;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Format du corps de la requête JSON invalide');
      }

      if (!body || typeof body !== 'object') {
        throw new ValidationError('Données de thème invalides');
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Web';

      const result = await this.service.createCustomTheme(body, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json(
        {
          success: true,
          data: result,
          message: 'Thème personnalisé créé avec succès',
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ThemeController.createTheme');
    }
  }

  /**
   * PUT /api/theme/[id]
   * Modification d'un thème personnalisé
   * Strictement réservé aux profils ADMINISTRATEUR
   */
  async updateCustomTheme(req: NextRequest, themeId: string): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      let body: any;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Format du corps de la requête JSON invalide');
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Web';

      const result = await this.service.updateCustomTheme(themeId, body, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: 'Thème personnalisé mis à jour avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ThemeController.updateCustomTheme');
    }
  }

  /**
   * DELETE /api/theme/[id] ou DELETE /api/theme?id=...
   * Suppression d'un thème personnalisé (rejeté pour les thèmes institutionnels)
   * Strictement réservé aux profils ADMINISTRATEUR
   */
  async deleteCustomTheme(req: NextRequest, themeId: string): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'PubliLoc Web';

      const result = await this.service.deleteCustomTheme(themeId, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: 'Thème personnalisé supprimé avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'ThemeController.deleteCustomTheme');
    }
  }
}

export const themeController = new ThemeController();
