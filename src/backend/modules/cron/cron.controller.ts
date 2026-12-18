/**
 * =============================================================================
 * PubliLoc — Module Tâches Planifiées / Cron (Contrôleur API Next.js)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 13 : Rappels automatiques J-7
 *
 * Route protégée par jeton secret partagé (CRON_SECRET) :
 * - POST /api/cron/rappels-j7
 * - En-tête supporté : `Authorization: Bearer <CRON_SECRET>` ou `X-Cron-Secret: <CRON_SECRET>`
 * - Traçabilité X-Correlation-Id et gestion centralisée des erreurs
 * =============================================================================
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { UnauthorizedError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { logger } from '../../utils/logger';
import { CronService, cronService } from './cron.service';
import { RappelJ7ExecutionOptions } from './cron.types';

export function extractCronToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  const customHeader = req.headers.get('x-cron-secret') || req.headers.get('X-Cron-Secret');
  if (customHeader && customHeader.trim()) {
    return customHeader.trim();
  }

  return null;
}

export function isTokenValid(
  providedToken: string | null,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret || expectedSecret.trim() === '') {
    return false;
  }
  if (!providedToken || providedToken.trim() === '') {
    return false;
  }

  const bufProvided = Buffer.from(providedToken.trim());
  const bufExpected = Buffer.from(expectedSecret.trim());

  if (bufProvided.length !== bufExpected.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufProvided, bufExpected);
}

export class CronController {
  constructor(private service: CronService = cronService) {}

  /**
   * POST /api/cron/rappels-j7
   * Déclenche la recherche et l'envoi des rappels pour les réservations à J-7.
   */
  async handleRappelsJ7(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const providedToken = extractCronToken(req);
      const expectedSecret = process.env.CRON_SECRET;

      if (!isTokenValid(providedToken, expectedSecret)) {
        logger.warn("[CronController] Tentative d'accès non autorisée au cron des rappels J-7", {
          correlationId,
          context: 'CronController',
          meta: { hasToken: Boolean(providedToken), isSecretConfigured: Boolean(expectedSecret) },
        });

        throw new UnauthorizedError(
          'Accès non autorisé : jeton de déclenchement cron manquant ou invalide.',
        );
      }

      let options: RappelJ7ExecutionOptions = {};
      try {
        const text = await req.text();
        if (text && text.trim().length > 0) {
          const body = JSON.parse(text);
          if (typeof body === 'object' && body !== null) {
            options = {
              referenceDate: body.referenceDate,
              targetDate: body.targetDate,
            };
          }
        }
      } catch (parseError) {
        logger.debug(
          '[CronController] Corps de requête vide ou non-JSON, utilisation des paramètres par défaut',
          {
            correlationId,
            context: 'CronController',
          },
        );
      }

      const result = await this.service.processRappelsJ7(options);

      const response = NextResponse.json(
        {
          success: true,
          data: result,
        },
        { status: HttpStatus.OK },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error) {
      return handleControllerError(error, correlationId, 'CronController');
    }
  }
}

export const cronController = new CronController();
