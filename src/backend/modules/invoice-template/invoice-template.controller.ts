/**
 * =============================================================================
 * PubliLoc — Module Gabarit de Facturation (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/invoice-template : Réservé aux gestionnaires et administrateurs (requireGestionnaire)
 * - PATCH /api/invoice-template : Réservé strictement aux administrateurs (requireAdministrateur)
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  InvoiceTemplateService,
  invoiceTemplateService,
} from './invoice-template.service';
import {
  requireAdministrateur,
  requireGestionnaire,
} from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { ValidationError } from '../../errors/app-error';

export class InvoiceTemplateController {
  constructor(
    private service: InvoiceTemplateService = invoiceTemplateService
  ) {}

  /**
   * GET /api/invoice-template
   * Consultation du gabarit légal d'émission des factures
   * Accessible aux profils GESTIONNAIRE et ADMINISTRATEUR
   */
  async getTemplate(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Gestionnaire ou Administrateur
      requireGestionnaire(req);

      // 2. Récupération de la configuration
      const template = await this.service.getTemplateConfig(correlationId);

      const response = NextResponse.json({
        success: true,
        data: template,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoiceTemplateController.getTemplate'
      );
    }
  }

  /**
   * PATCH /api/invoice-template
   * Mise à jour des coordonnées légales et mentions du gabarit
   * Réservé exclusivement aux profils ADMINISTRATEUR
   */
  async updateTemplate(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // 1. Contrôle d'accès RBAC : Seul l'Administrateur peut modifier ces données légales
      const adminUser = requireAdministrateur(req);

      // 2. Extraction du corps de la requête
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError('Format du corps de la requête JSON invalide');
      }

      const ipAddress =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Unknown';

      // 3. Exécution du service métier
      const updatedTemplate = await this.service.updateTemplateConfig(
        body as Record<string, unknown>,
        {
          adminUser,
          correlationId,
          ipAddress,
          userAgent,
        }
      );

      const response = NextResponse.json({
        success: true,
        data: updatedTemplate,
        message: 'Gabarit de facturation mis à jour avec succès',
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'InvoiceTemplateController.updateTemplate'
      );
    }
  }
}

export const invoiceTemplateController = new InvoiceTemplateController();
