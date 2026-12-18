/**
 * =============================================================================
 * PubliLoc — Module Documents : Service de compression d'images à la volée
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 *
 * Objectif :
 * - Intercepter les téléversements d'images (MIME image/*) dépassant 2 Mo (2 097 152 octets)
 * - Appliquer une recompression progressive sans dégradation excessive :
 *   1. Réduction de la qualité d'encodage à pleine résolution d'origine
 *   2. Si nécessaire, redimensionnement progressif en conservant strictement le format d'origine (JPEG, PNG, WebP)
 * - Cas limite : Si l'image ne peut être ramenée sous 2 Mo dans des conditions raisonnables
 *   (qualité < 50 ou dimensions absurdement réduites < 800px), rejet explicite avec ValidationError
 * - Fidélité des métadonnées : taille_octets et checksum_sha256 portent sur le buffer compressé final
 * =============================================================================
 */

import sharp, { Metadata } from 'sharp';
import { ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 Mo = 2 097 152 octets
export const MIN_ACCEPTABLE_QUALITY = 50; // Seuil sous lequel les artefacts compromettent la lisibilité
export const MIN_ACCEPTABLE_DIMENSION = 800; // Plus petite dimension autorisée pour le grand axe (garantit la valeur probante)
export const MIN_SCALE_FACTOR = 0.35; // Facteur d'échelle minimal

export interface ImageCompressionOptions {
  maxSizeBytes?: number;
  minQuality?: number;
  minDimension?: number;
  minScaleFactor?: number;
  correlationId?: string;
}

export interface ImageCompressionResult {
  buffer: Buffer;
  mimeType: string;
  tailleOctets: number;
  wasCompressed: boolean;
  format?: string;
  width?: number;
  height?: number;
}

export class ImageCompressionService {
  /**
   * Vérifie si le type MIME correspond à une image
   */
  public isImage(mimeType: string): boolean {
    return typeof mimeType === 'string' && mimeType.toLowerCase().startsWith('image/');
  }

  /**
   * Compresse à la volée une image si elle dépasse le seuil défini (2 Mo par défaut)
   */
  async compressIfNeeded(
    buffer: Buffer,
    mimeType: string,
    filename?: string,
    options?: ImageCompressionOptions,
  ): Promise<ImageCompressionResult> {
    const maxBytes = options?.maxSizeBytes ?? MAX_IMAGE_SIZE_BYTES;

    // Si ce n'est pas une image ou si elle est déjà sous le seuil maximal, aucun traitement
    if (!this.isImage(mimeType) || buffer.length <= maxBytes) {
      return {
        buffer,
        mimeType,
        tailleOctets: buffer.length,
        wasCompressed: false,
      };
    }

    const minQuality = options?.minQuality ?? MIN_ACCEPTABLE_QUALITY;
    const minDimension = options?.minDimension ?? MIN_ACCEPTABLE_DIMENSION;
    const minScaleFactor = options?.minScaleFactor ?? MIN_SCALE_FACTOR;

    logger.info('Compression à la volée initiée pour image dépassant le seuil de 2 Mo', {
      context: 'ImageCompressionService.compressIfNeeded',
      correlationId: options?.correlationId,
      meta: {
        filename,
        originalSizeBytes: buffer.length,
        maxSizeBytes: maxBytes,
        mimeType,
      },
    });

    let meta: Metadata;
    try {
      meta = await sharp(buffer).metadata();
    } catch {
      throw new ValidationError('Le fichier image téléversé est invalide ou corrompu.');
    }

    const format = meta.format;
    if (!format) {
      throw new ValidationError("Format d'image non reconnu pour la compression.");
    }

    // Gestion spécifique des formats non compressibles ou vectoriels
    if (format === 'svg') {
      throw new ValidationError(
        'Les images vectorielles SVG dépassant 2 Mo ne peuvent pas être recompressées automatiquement.',
      );
    }

    const supportedFormats = ['jpeg', 'png', 'webp', 'tiff'];
    if (!supportedFormats.includes(format)) {
      throw new ValidationError(
        `Le format d'image "${format}" n'est pas pris en charge pour la recompression automatique.`,
      );
    }

    const origW = meta.width ?? 0;
    const origH = meta.height ?? 0;

    const encodeWithParams = async (w?: number, h?: number, q: number = 80): Promise<Buffer> => {
      let pipeline = sharp(buffer).rotate();
      if (w && h) {
        pipeline = pipeline.resize(w, h, { fit: 'inside', withoutEnlargement: true });
      }

      switch (format) {
        case 'jpeg':
          return pipeline.jpeg({ quality: q, mozjpeg: true }).toBuffer();
        case 'png':
          return pipeline.png({ quality: q, compressionLevel: 9, effort: 7 }).toBuffer();
        case 'webp':
          return pipeline.webp({ quality: q, effort: 4 }).toBuffer();
        case 'tiff':
          return pipeline.tiff({ quality: q }).toBuffer();
        default:
          throw new ValidationError(`Format "${format}" non supporté pour la compression.`);
      }
    };

    // --- Étape 1 : Réduction de la qualité d'encodage à résolution d'origine (100%) ---
    const qualitySteps = [85, 75, 65, 55, minQuality].filter(
      (q, idx, arr) => q >= minQuality && arr.indexOf(q) === idx,
    );

    for (const q of qualitySteps) {
      const candidate = await encodeWithParams(undefined, undefined, q);
      if (candidate.length <= maxBytes) {
        logger.info('Image compressée avec succès par réduction de qualité d’encodage', {
          context: 'ImageCompressionService.compressIfNeeded',
          correlationId: options?.correlationId,
          meta: {
            filename,
            originalSizeBytes: buffer.length,
            compressedSizeBytes: candidate.length,
            ratio: (candidate.length / buffer.length).toFixed(3),
            quality: q,
            dimensions: `${origW}x${origH}`,
            format,
          },
        });
        return {
          buffer: candidate,
          mimeType,
          tailleOctets: candidate.length,
          wasCompressed: true,
          format,
          width: origW,
          height: origH,
        };
      }
    }

    // --- Étape 2 : Redimensionnement progressif + qualité si la qualité seule ne suffit pas ---
    const scaleSteps = [0.85, 0.7, 0.55, 0.4];

    for (const scale of scaleSteps) {
      if (scale < minScaleFactor) break;

      let targetW = Math.round(origW * scale);
      let targetH = Math.round(origH * scale);
      const maxSide = Math.max(targetW, targetH);

      // Ne pas descendre en-dessous des dimensions minimales raisonnables
      if (maxSide < minDimension) {
        if (Math.max(origW, origH) > minDimension) {
          const ratio = origW / (origH || 1);
          if (origW >= origH) {
            targetW = minDimension;
            targetH = Math.round(minDimension / ratio);
          } else {
            targetH = minDimension;
            targetW = Math.round(minDimension * ratio);
          }
        } else {
          // L'image d'origine était déjà inférieure à minDimension, on ne peut pas redimensionner
          break;
        }
      }

      const scaledQualities = [75, 60, minQuality].filter(
        (q, idx, arr) => q >= minQuality && arr.indexOf(q) === idx,
      );

      for (const q of scaledQualities) {
        const candidate = await encodeWithParams(targetW, targetH, q);
        if (candidate.length <= maxBytes) {
          logger.info('Image compressée avec succès par redimensionnement progressif et qualité', {
            context: 'ImageCompressionService.compressIfNeeded',
            correlationId: options?.correlationId,
            meta: {
              filename,
              originalSizeBytes: buffer.length,
              compressedSizeBytes: candidate.length,
              ratio: (candidate.length / buffer.length).toFixed(3),
              scale,
              quality: q,
              dimensions: `${targetW}x${targetH}`,
              format,
            },
          });
          return {
            buffer: candidate,
            mimeType,
            tailleOctets: candidate.length,
            wasCompressed: true,
            format,
            width: targetW,
            height: targetH,
          };
        }
      }

      // Si on a atteint les dimensions minimales garanties, ne pas itérer plus loin
      if (Math.max(targetW, targetH) <= minDimension) {
        break;
      }
    }

    // --- Étape 3 : Cas limite — Impossible de ramener sous 2 Mo dans des conditions raisonnables ---
    logger.warn(
      "Rejet de l'image : impossible de ramener sous 2 Mo dans des conditions raisonnables",
      {
        context: 'ImageCompressionService.compressIfNeeded',
        correlationId: options?.correlationId,
        meta: {
          filename,
          originalSizeBytes: buffer.length,
          maxSizeBytes: maxBytes,
          minQuality,
          minDimension,
        },
      },
    );

    throw new ValidationError(
      "L'image dépasse la limite de 2 Mo et ne peut pas être compressée sous ce seuil sans dégradation excessive de sa lisibilité ou de ses dimensions (inutilisable comme pièce justificative ou preuve).",
    );
  }
}

export const imageCompressionService = new ImageCompressionService();
