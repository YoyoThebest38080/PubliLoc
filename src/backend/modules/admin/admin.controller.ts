/**
 * =============================================================================
 * PubliLoc — Module Administration (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Sécurité RBAC & Traçabilité Immédiate
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { AdminService, adminService } from './admin.service';
import { adminCreateUserSchema } from './admin.schemas';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import { validateRequestBody } from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { mfaService } from '../auth/mfa.service';

export class AdminController {
  constructor(private service: AdminService = adminService) {}

  /**
   * Création administrative d'un nouvel agent (GESTIONNAIRE ou ADMINISTRATEUR)
   * POST /api/admin/users
   * Protégé exclusivement par requireAdministrateur
   */
  async createUser(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Seul un ADMINISTRATEUR authentifié est autorisé
      const adminUser = requireAdministrateur(req);

      // 2. Validation stricte du schéma de données entrant
      const input = await validateRequestBody(req, adminCreateUserSchema);

      // 3. Extraction des métadonnées de connexion pour audit
      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      // 4. Exécution du provisioning avec mot de passe temporaire robuste et audit_logs
      const result = await this.service.createUser(input, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      // 5. Réponse HTTP 201 contenant l'utilisateur et le mot de passe temporaire en clair (unique restitution)
      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: 201 },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AdminController.createUser');
    }
  }

  /**
   * Consultation des comptes utilisateurs par un ADMINISTRATEUR
   * GET /api/admin/users
   */
  async getUsers(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const users = await this.service.listUsers();

      const response = NextResponse.json({
        success: true,
        data: users,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AdminController.getUsers');
    }
  }

  /**
   * Déconnexion administrative forcée d'un utilisateur (invalidation de toutes ses sessions actives)
   * POST /api/admin/users/[id]/revoke-sessions ou POST /api/admin/users/revoke-sessions
   * Réservé exclusivement à ADMINISTRATEUR
   */
  async forceLogoutUser(req: NextRequest, targetUserIdFromRoute?: string): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      let targetUserId = targetUserIdFromRoute;
      if (!targetUserId) {
        try {
          const body = (await req.json()) as { userId?: string };
          targetUserId = body?.userId;
        } catch {
          // Si corps absent, targetUserId restera indéfini
        }
      }

      if (!targetUserId) {
        return handleControllerError(
          new Error("L'identifiant de l'utilisateur cible est obligatoire"),
          correlationId,
          'AdminController.forceLogoutUser',
        );
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      const result = await this.service.forceLogoutUser(targetUserId, {
        adminUser,
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: result.message,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AdminController.forceLogoutUser');
    }
  }

  /**
   * Réinitialisation administrative forcée du MFA d'un compte GESTIONNAIRE
   * POST /api/admin/users/[id]/mfa/reset
   * Réservé exclusivement au rôle ADMINISTRATEUR
   */
  async resetUserMfa(req: NextRequest, targetUserId: string): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const adminUser = requireAdministrateur(req);

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      const result = await mfaService.adminResetMfa(targetUserId, adminUser, {
        correlationId,
        ipAddress,
        userAgent,
      });

      const response = NextResponse.json({
        success: true,
        data: result,
        message: result.message,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'AdminController.resetUserMfa');
    }
  }
}

export const adminController = new AdminController();
