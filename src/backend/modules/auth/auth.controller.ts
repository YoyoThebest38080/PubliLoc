/**
 * =============================================================================
 * PubliLoc — Module Authentification (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { AuthService, authService } from './auth.service';
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  mfaChallengeSchema,
  mfaEnableSchema,
  mfaDisableSchema,
  quickLoginSchema,
} from './auth.schemas';
import { isQuickLoginEnabled } from './quick-login.config';
import { mfaService, MfaService } from './mfa.service';
import { validateRequestBody } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { checkRateLimit } from '../../middlewares/rate-limit.middleware';
import { authenticate, extractToken, AUTH_COOKIE_NAME } from '../../middlewares/auth.middleware';
import { isProduction } from '../../config/env.config';

const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;

export class AuthController {
  constructor(
    private service: AuthService = authService,
    private mfa: MfaService = mfaService,
  ) {}

  /**
   * Configure le cookie de session HTTP-Only sécurisé
   */
  private setAuthCookie(response: NextResponse, token: string): void {
    response.cookies.set({
      name: AUTH_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'lax',
      path: '/',
      maxAge: SEVEN_DAYS_SECONDS,
    });
  }

  /**
   * Efface le cookie de session
   */
  private clearAuthCookie(response: NextResponse): void {
    response.cookies.set({
      name: AUTH_COOKIE_NAME,
      value: '',
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }

  /**
   * Inscription d'un nouvel usager
   * POST /api/auth/register
   */
  async register(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const input = await validateRequestBody(req, registerSchema);
      const authResult = await this.service.register(input, correlationId);

      const response = NextResponse.json(
        {
          success: true,
          data: authResult,
        },
        { status: 201 },
      );

      if (authResult.token) {
        this.setAuthCookie(response, authResult.token);
      }
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.register');
    }
  }

  /**
   * Connexion usager
   * POST /api/auth/login
   */
  async login(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const input = await validateRequestBody(req, loginSchema);
      const authResult = await this.service.login(input, correlationId);

      const response = NextResponse.json({
        success: true,
        data: authResult,
      });

      if (authResult.token) {
        this.setAuthCookie(response, authResult.token);
      }

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.login');
    }
  }

  /**
   * Connexion rapide hors production (strictement inexistante en production -> 404)
   * POST /api/auth/quick-login
   */
  async quickLogin(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    if (!isQuickLoginEnabled()) {
      const response = NextResponse.json(
        {
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'Ressource introuvable',
          },
        },
        { status: 404 },
      );
      return withCorrelationHeader(response, correlationId);
    }

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const input = await validateRequestBody(req, quickLoginSchema);
      const authResult = await this.service.quickLogin(input.role_id, correlationId);

      const response = NextResponse.json({
        success: true,
        data: authResult,
      });

      if (authResult.token) {
        this.setAuthCookie(response, authResult.token);
      }

      response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.quickLogin');
    }
  }

  /**
   * Finalisation de connexion avec défi second facteur (MFA Ticket + Code TOTP / Secours)
   * POST /api/auth/login/mfa
   */
  async completeMfaLogin(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const input = await validateRequestBody(req, mfaChallengeSchema);
      const authResult = await this.service.completeMfaLogin(
        input.mfaTicket,
        input.code,
        correlationId,
      );

      const response = NextResponse.json({
        success: true,
        data: authResult,
      });

      if (authResult.token) {
        this.setAuthCookie(response, authResult.token);
      }

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.completeMfaLogin');
    }
  }

  /**
   * Consultation du statut MFA de l'utilisateur connecté
   * GET /api/auth/mfa/status
   */
  async getMfaStatus(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const status = await this.mfa.getStatus(authUser.sub);

      const response = NextResponse.json({
        success: true,
        data: status,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.getMfaStatus');
    }
  }

  /**
   * Étape 1 : Préparation de l'enrôlement MFA (génération secret, URI otpauth, QR Code)
   * POST /api/auth/mfa/setup
   * Réservé aux comptes GESTIONNAIRE et ADMINISTRATEUR
   */
  async setupMfa(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const setupData = await this.mfa.setupMfa(authUser);

      const response = NextResponse.json({
        success: true,
        data: setupData,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.setupMfa');
    }
  }

  /**
   * Étape 2 : Activation définitive du second facteur après confirmation du premier code TOTP
   * POST /api/auth/mfa/enable
   */
  async enableMfa(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || undefined;

      const input = await validateRequestBody(req, mfaEnableSchema);
      const result = await this.mfa.enableMfa(authUser.sub, input.secret, input.code, {
        correlationId,
        ipAddress: clientIp,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.enableMfa');
    }
  }

  /**
   * Désactivation volontaire du MFA par l'utilisateur connecté (confirmation mot de passe requise)
   * POST /api/auth/mfa/disable
   */
  async disableMfa(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || undefined;

      const input = await validateRequestBody(req, mfaDisableSchema);
      const result = await this.mfa.disableMfa(authUser.sub, input.currentPassword, {
        correlationId,
        ipAddress: clientIp,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.disableMfa');
    }
  }

  /**
   * Déconnexion usager
   * POST /api/auth/logout
   */
  async logout(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // Invalidation immédiate du jeton de session dans la liste de révocation
      const token = extractToken(req);
      if (token) {
        await this.service.revokeToken(token, 'LOGOUT', correlationId);
      }

      const response = NextResponse.json({
        success: true,
        message: 'Déconnexion effectuée avec succès',
      });

      this.clearAuthCookie(response);
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.logout');
    }
  }

  /**
   * Consultation du profil de l'utilisateur connecté
   * GET /api/auth/me
   */
  async me(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const user = await this.service.getCurrentUser(authUser.sub, correlationId);

      const response = NextResponse.json({
        success: true,
        data: {
          ...user,
          user,
        },
      });

      // Étanchéité absolue de l'authentification : interdiction formelle de cache
      response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.me');
    }
  }

  /**
   * Changement de mot de passe obligatoire ou volontaire
   * POST /api/auth/change-password
   * Accepte un JWT de portée limitée (PASSWORD_CHANGE_ONLY) ou complète
   */
  async changePassword(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      // Authentification autorisant expressément le jeton à portée limitée
      const authUser = authenticate(req, { allowLimitedScope: true });

      const input = await validateRequestBody(req, changePasswordSchema);
      const authResult = await this.service.changePassword(authUser.sub, input, correlationId);

      const response = NextResponse.json({
        success: true,
        data: authResult,
        message: 'Mot de passe mis à jour avec succès',
      });

      if (authResult.token) {
        this.setAuthCookie(response, authResult.token);
      }
      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.changePassword');
    }
  }

  /**
   * Export RGPD de l'ensemble des données personnelles de l'utilisateur connecté
   * GET /api/users/me/export
   * Strictement réservé au titulaire du compte authentifié (aucun accès aux tiers)
   */
  async exportMe(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const authUser = authenticate(req);
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || undefined;

      const exportData = await this.service.exportUserData(authUser.sub, {
        correlationId,
        ip: clientIp,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: exportData,
      });

      // En-têtes stricts de confidentialité et de sécurité RGPD
      response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');
      response.headers.set(
        'Content-Disposition',
        `attachment; filename="export-rgpd-${authUser.sub}.json"`,
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AuthController.exportMe');
    }
  }
}

export const authController = new AuthController();
