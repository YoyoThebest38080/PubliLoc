/**
 * =============================================================================
 * PubliLoc — Module Cache Tuiles OpenStreetMap (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Respect strict de la politique d'utilisation des serveurs de tuiles OpenStreetMap :
 * 1. En-tête User-Agent explicite et représentatif de l'application
 * 2. Pas de téléchargement massif (bulk download) ni pré-chargement systématique
 * 3. Cache local/cloud robuste d'une durée de 1 an
 * 4. Aucune opération de lecture produisant un effet de bord en écriture
 * 5. Purge manuelle par un administrateur système
 * =============================================================================
 */

import { IDocumentStorage } from '../../services/storage/storage.interface';
import { getDocumentStorage } from '../../services/storage/storage.factory';
import { ITileCacheRepository, tileCacheRepository } from './tiles.repository';
import { TileResult, TileCacheStats, PurgeResult } from './tiles.types';
import { logger } from '../../utils/logger';
import { ValidationError, AppError, NotFoundError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';

export const OSM_USER_AGENT = 'PubliLoc/1.0 (+https://publiloc.fr; contact: technique@publiloc.fr)';

// Durée de validité du cache : 1 an (365 jours en millisecondes)
export const TILE_CACHE_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export class TileCacheService {
  constructor(
    private storage: IDocumentStorage = getDocumentStorage(),
    private repository: ITileCacheRepository = tileCacheRepository,
    private fetchFn: typeof fetch = fetch,
  ) {}

  /**
   * Valide rigoureusement les coordonnées Slippy Map OSM (z, x, y)
   * Le niveau de zoom z standard d'OSM est compris entre 0 et 19 inclus.
   * x et y doivent être des entiers compris entre 0 et 2^z - 1.
   */
  validateCoordinates(z: number, x: number, y: number): void {
    if (!Number.isInteger(z) || z < 0 || z > 19) {
      throw new ValidationError(
        `Niveau de zoom z invalide (${z}). Attendu : entier entre 0 et 19.`,
      );
    }

    const maxCoord = Math.pow(2, z);
    if (!Number.isInteger(x) || x < 0 || x >= maxCoord) {
      throw new ValidationError(
        `Coordonnée x invalide (${x}) pour le zoom ${z}. Attendu : 0 <= x < ${maxCoord}.`,
      );
    }

    if (!Number.isInteger(y) || y < 0 || y >= maxCoord) {
      throw new ValidationError(
        `Coordonnée y invalide (${y}) pour le zoom ${z}. Attendu : 0 <= y < ${maxCoord}.`,
      );
    }
  }

  /**
   * Lit le buffer d'une tuile depuis l'abstraction IDocumentStorage
   */
  private async readTileFromStorage(storageUri: string): Promise<Buffer> {
    if (typeof this.storage.readFile === 'function') {
      return await this.storage.readFile(storageUri);
    }

    const downloadInfo = await this.storage.getDownloadUrl(storageUri);
    const res = await this.fetchFn(downloadInfo.url);
    if (!res.ok) {
      throw new AppError(
        'Impossible de récupérer le fichier de la tuile depuis le stockage.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_READ_FAILED',
      );
    }
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  /**
   * Récupère une tuile OSM en cache ou la télécharge depuis les serveurs officiels
   * Conformité :
   * - En cas de HIT dans l'année : AUCUN effet de bord en écriture (lecture pure).
   * - En cas de MISS ou tuile expirée (> 1 an) : téléchargement avec User-Agent requis, stockage et mise en cache.
   */
  async getTile(z: number, x: number, y: number, correlationId?: string): Promise<TileResult> {
    this.validateCoordinates(z, x, y);

    const now = Date.now();
    const cachedEntry = await this.repository.findByCoordinates(z, x, y);

    // 1. Vérification du cache existant
    if (cachedEntry) {
      const cacheAgeMs = now - cachedEntry.cached_at.getTime();
      const isFresh = cacheAgeMs >= 0 && cacheAgeMs < TILE_CACHE_TTL_MS;

      if (isFresh) {
        try {
          const buffer = await this.readTileFromStorage(cachedEntry.storage_uri);
          logger.debug('Tuile servie depuis le cache (HIT)', {
            correlationId,
            context: 'TileCacheService.getTile',
            meta: { z, x, y, cacheAgeDays: Math.floor(cacheAgeMs / (24 * 3600 * 1000)) },
          });

          // Lecture pure : AUCUN effet de bord en écriture
          return {
            buffer,
            mimeType: 'image/png',
            fromCache: true,
            cachedAt: cachedEntry.cached_at,
          };
        } catch (readError) {
          logger.warn(
            'Fichier de tuile manquant sur le stockage malgré présence en base, re-téléchargement',
            {
              correlationId,
              context: 'TileCacheService.getTile',
              meta: { z, x, y, storageUri: cachedEntry.storage_uri },
            },
          );
          // On continue vers le rafraîchissement
        }
      } else {
        logger.info('Tuile expirée (> 1 an), rafraîchissement depuis OpenStreetMap', {
          correlationId,
          context: 'TileCacheService.getTile',
          meta: { z, x, y, cachedAt: cachedEntry.cached_at },
        });
      }
    }

    // 2. Téléchargement depuis OpenStreetMap (MISS ou tuile expirée)
    const osmUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    logger.debug('Téléchargement de tuile OpenStreetMap avec User-Agent identifié', {
      correlationId,
      context: 'TileCacheService.getTile',
      meta: { osmUrl, userAgent: OSM_USER_AGENT },
    });

    let osmResponse: Response;
    try {
      osmResponse = await this.fetchFn(osmUrl, {
        headers: {
          'User-Agent': OSM_USER_AGENT,
          Accept: 'image/png,image/*;q=0.8',
        },
      });
    } catch (networkError) {
      // Si OSM est injoignable mais qu'on dispose d'une tuile expirée, on la sert en dégradation gracieuse
      if (cachedEntry) {
        try {
          const buffer = await this.readTileFromStorage(cachedEntry.storage_uri);
          logger.warn('OSM injoignable, service de la tuile périmée de secours', {
            correlationId,
            context: 'TileCacheService.getTile',
            meta: { z, x, y },
          });
          return {
            buffer,
            mimeType: 'image/png',
            fromCache: true,
            cachedAt: cachedEntry.cached_at,
          };
        } catch {
          // Continuer vers l'erreur
        }
      }

      logger.error('Erreur réseau lors de la sollicitation des serveurs OSM', {
        correlationId,
        context: 'TileCacheService.getTile',
        error: networkError instanceof Error ? networkError : new Error(String(networkError)),
        meta: { z, x, y },
      });
      throw new AppError(
        'Impossible de contacter les serveurs de tuiles OpenStreetMap.',
        HttpStatus.BAD_GATEWAY,
        'OSM_UPSTREAM_UNREACHABLE',
      );
    }

    if (!osmResponse.ok) {
      // Traitement des codes d'erreur OSM
      if (osmResponse.status === 404) {
        throw new NotFoundError(`Tuile OSM inexistante pour les coordonnées ${z}/${x}/${y}.`);
      }

      // Si OSM limite le débit (429) et qu'on a une tuile expirée en cache, on la sert
      if (cachedEntry) {
        try {
          const buffer = await this.readTileFromStorage(cachedEntry.storage_uri);
          return {
            buffer,
            mimeType: 'image/png',
            fromCache: true,
            cachedAt: cachedEntry.cached_at,
          };
        } catch {
          // Continuer vers l'erreur
        }
      }

      throw new AppError(
        `Le serveur OpenStreetMap a répondu avec le statut HTTP ${osmResponse.status}.`,
        osmResponse.status === 429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY,
        'OSM_UPSTREAM_ERROR',
      );
    }

    const arrayBuffer = await osmResponse.arrayBuffer();
    const tileBuffer = Buffer.from(arrayBuffer);
    const cachedAtDate = new Date();

    // 3. Stockage physique via IDocumentStorage
    const uploadResult = await this.storage.uploadFile(tileBuffer, {
      filename: `osm_tile_${z}_${x}_${y}.png`,
      mimeType: 'image/png',
      documentType: 'OSM_TILE',
      customMetadata: {
        tileZ: String(z),
        tileX: String(x),
        tileY: String(y),
        cachedAt: cachedAtDate.toISOString(),
        source: 'OpenStreetMap',
      },
    });

    // 4. Nettoyage de l'ancien fichier physique si remplacement d'une tuile expirée
    if (cachedEntry && cachedEntry.storage_uri !== uploadResult.storageUri) {
      try {
        await this.storage.deleteFile(cachedEntry.storage_uri);
      } catch (delError) {
        logger.debug('Nettoyage ancienne tuile ignoré', {
          context: 'TileCacheService.getTile',
          meta: { oldUri: cachedEntry.storage_uri },
        });
      }
    }

    // 5. Enregistrement des métadonnées et horodatage dans la table dédiée
    await this.repository.save({
      z,
      x,
      y,
      storage_uri: uploadResult.storageUri,
      taille_octets: tileBuffer.length,
      checksum_sha256: uploadResult.checksumSha256,
      cached_at: cachedAtDate,
    });

    logger.info('Tuile OSM téléchargée et mise en cache pour 1 an', {
      correlationId,
      context: 'TileCacheService.getTile',
      meta: { z, x, y, tailleOctets: tileBuffer.length, storageUri: uploadResult.storageUri },
    });

    return {
      buffer: tileBuffer,
      mimeType: 'image/png',
      fromCache: false,
      cachedAt: cachedAtDate,
    };
  }

  /**
   * Purge complète du cache de tuiles (réservée à ADMINISTRATEUR)
   * Supprime les entrées de métadonnées et les fichiers physiques associés sur IDocumentStorage.
   */
  async purgeCache(correlationId?: string): Promise<PurgeResult> {
    logger.info('Lancement de la purge manuelle du cache des tuiles OpenStreetMap', {
      correlationId,
      context: 'TileCacheService.purgeCache',
    });

    const entries = await this.repository.deleteAll();
    let freedBytes = 0;
    let purgedCount = 0;

    for (const entry of entries) {
      try {
        await this.storage.deleteFile(entry.storage_uri);
        freedBytes += entry.taille_octets;
        purgedCount++;
      } catch (err: unknown) {
        logger.warn('Échec de la suppression physique du fichier de tuile', {
          correlationId,
          context: 'TileCacheService.purgeCache',
          meta: {
            storageUri: entry.storage_uri,
            error: err instanceof Error ? err.message : String(err),
          },
        });
      }
    }

    logger.info('Purge du cache de tuiles OSM achevée avec succès', {
      correlationId,
      context: 'TileCacheService.purgeCache',
      meta: { purgedCount, freedBytes },
    });

    return {
      purgedCount,
      freedBytes,
    };
  }

  /**
   * Consultation des statistiques d'occupation du cache
   */
  async getStats(correlationId?: string): Promise<TileCacheStats> {
    return await this.repository.getStats();
  }
}

export const tileCacheService = new TileCacheService();
