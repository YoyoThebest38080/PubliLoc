/**
 * =============================================================================
 * PubliLoc — Module Cache Tuiles OpenStreetMap (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Endpoints :
 * - GET /api/tiles/[z]/[x]/[y] : Proxy de tuiles cartographiques avec cache 1 an
 * - POST /api/tiles/purge : Purge du cache réservée à ADMINISTRATEUR
 * - GET /api/tiles/purge : Statistiques du cache réservées à ADMINISTRATEUR
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { TileCacheService, tileCacheService } from './tiles.service';
import { requireAdministrateur } from '../../middlewares/auth.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { ValidationError, BadRequestError } from '../../errors/app-error';

export class TilesController {
  constructor(private service: TileCacheService = tileCacheService) {}

  /**
   * GET /api/tiles/[z]/[x]/[y]
   * Proxy de tuile OpenStreetMap avec cache 1 an sur IDocumentStorage.
   * Accepte format brut ou extension .png (ex: /api/tiles/16/33421/22415 ou .../22415.png)
   */
  async getTile(
    req: NextRequest,
    params: { z: string; x: string; y: string },
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const rawZ = params.z?.trim();
      const rawX = params.x?.trim();
      const rawY = params.y?.trim()?.replace(/\.png$/i, '');

      const z = Number(rawZ);
      const x = Number(rawX);
      const y = Number(rawY);

      if (isNaN(z) || isNaN(x) || isNaN(y)) {
        throw new BadRequestError(
          'Les paramètres de tuile (z, x, y) doivent être des nombres entiers.',
        );
      }

      const result = await this.service.getTile(z, x, y, correlationId);

      const response = new NextResponse(new Uint8Array(result.buffer), {
        status: 200,
        headers: {
          'Content-Type': result.mimeType,
          'Content-Length': String(result.buffer.length),
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Cache-Status': result.fromCache ? 'HIT' : 'MISS',
          'X-Cached-At': result.cachedAt.toISOString(),
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TilesController.getTile');
    }
  }

  /**
   * POST /api/tiles/purge
   * Purge manuelle intégrale du cache de tuiles cartographiques.
   * Strictement réservée au rôle ADMINISTRATEUR.
   */
  async purgeCache(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const purgeResult = await this.service.purgeCache(correlationId);

      const response = NextResponse.json({
        success: true,
        message: 'Le cache des tuiles OpenStreetMap a été purgé avec succès.',
        data: purgeResult,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TilesController.purgeCache');
    }
  }

  /**
   * GET /api/tiles/purge
   * Récupération des statistiques du cache de tuiles (nombre, volume, dates).
   * Strictement réservée au rôle ADMINISTRATEUR.
   */
  async getStats(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      requireAdministrateur(req);

      const stats = await this.service.getStats(correlationId);

      const response = NextResponse.json({
        success: true,
        data: stats,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'TilesController.getStats');
    }
  }
}

export const tilesController = new TilesController();
