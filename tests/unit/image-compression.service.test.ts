/**
 * =============================================================================
 * Tests Unitaires : ImageCompressionService (Compression à la volée < 2 Mo)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 *
 * Couverture :
 * 1. Image sous le seuil de 2 Mo : non touchée (buffer et métadonnées intacts)
 * 2. Image au-dessus du seuil : compressée avec succès sous 2 Mo, format préservé
 * 3. Cas limite : rejet avec ValidationError si l'image ne peut être ramenée
 *    sous le seuil sans dégradation excessive (qualité illisible, dimensions absurdes)
 * 4. Préservation stricte des formats d'origine (JPEG, PNG, WebP)
 * 5. Fichiers non-image et formats spéciaux (SVG, fichiers corrompus)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import sharp from 'sharp';
import crypto from 'crypto';
import {
  ImageCompressionService,
  imageCompressionService,
  MAX_IMAGE_SIZE_BYTES,
} from '../../src/backend/modules/documents/image-compression.service';
import { ValidationError } from '../../src/backend/errors/app-error';

/**
 * Génère une image JPEG de test de haute entropie
 */
async function generateHighEntropyJpeg(
  width: number,
  height: number,
  quality: number = 95
): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 3) {
    raw[i] = (i * 13) % 256;
    raw[i + 1] = (i * 29) % 256;
    raw[i + 2] = (i * 43) % 256;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality })
    .toBuffer();
}

/**
 * Génère une image PNG de test
 */
async function generateHighEntropyPng(
  width: number,
  height: number
): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 3) {
    raw[i] = (i * 17) % 256;
    raw[i + 1] = (i * 31) % 256;
    raw[i + 2] = (i * 47) % 256;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

/**
 * Génère une image WebP de test
 */
async function generateHighEntropyWebp(
  width: number,
  height: number,
  quality: number = 95
): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 3) {
    raw[i] = (i * 19) % 256;
    raw[i + 1] = (i * 37) % 256;
    raw[i + 2] = (i * 53) % 256;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .webp({ quality })
    .toBuffer();
}

describe('ImageCompressionService Unit Tests', () => {
  const service = new ImageCompressionService();

  describe('Images sous le seuil de 2 Mo', () => {
    it('devrait retourner le buffer intact sans compression pour un JPEG < 2 Mo', async () => {
      const smallJpeg = await generateHighEntropyJpeg(400, 300, 75);
      assert.ok(smallJpeg.length < MAX_IMAGE_SIZE_BYTES, 'L’image initiale doit être < 2 Mo');

      const result = await service.compressIfNeeded(smallJpeg, 'image/jpeg', 'small.jpg');

      assert.strictEqual(result.wasCompressed, false);
      assert.strictEqual(result.buffer, smallJpeg);
      assert.strictEqual(result.tailleOctets, smallJpeg.length);
      assert.strictEqual(result.mimeType, 'image/jpeg');
    });

    it('devrait retourner le buffer intact sans compression pour un PNG < 2 Mo', async () => {
      const smallPng = await generateHighEntropyPng(300, 200);
      assert.ok(smallPng.length < MAX_IMAGE_SIZE_BYTES);

      const result = await service.compressIfNeeded(smallPng, 'image/png', 'icon.png');

      assert.strictEqual(result.wasCompressed, false);
      assert.strictEqual(result.buffer, smallPng);
      assert.strictEqual(result.tailleOctets, smallPng.length);
      assert.strictEqual(result.mimeType, 'image/png');
    });

    it('devrait ignorer les fichiers non-images même s’ils dépassent 2 Mo', async () => {
      const largePdf = Buffer.alloc(3 * 1024 * 1024, 0x20); // 3 Mo de texte factice

      const result = await service.compressIfNeeded(
        largePdf,
        'application/pdf',
        'document.pdf'
      );

      assert.strictEqual(result.wasCompressed, false);
      assert.strictEqual(result.buffer, largePdf);
      assert.strictEqual(result.tailleOctets, largePdf.length);
    });
  });

  describe('Images au-dessus du seuil de 2 Mo', () => {
    it('devrait compresser un JPEG volumineux (> 3 Mo) sous 2 Mo en préservant le format JPEG', async () => {
      // 2500x2000 avec forte entropie produit ~5-7 Mo de JPEG
      const bigJpeg = await generateHighEntropyJpeg(2500, 2000, 98);
      assert.ok(
        bigJpeg.length > MAX_IMAGE_SIZE_BYTES,
        `Taille initiale ${bigJpeg.length} doit être > ${MAX_IMAGE_SIZE_BYTES}`
      );

      const result = await service.compressIfNeeded(
        bigJpeg,
        'image/jpeg',
        'photo_salle_hd.jpg'
      );

      assert.strictEqual(result.wasCompressed, true);
      assert.ok(
        result.buffer.length <= MAX_IMAGE_SIZE_BYTES,
        `Taille compressée ${result.buffer.length} doit être <= ${MAX_IMAGE_SIZE_BYTES}`
      );
      assert.strictEqual(result.tailleOctets, result.buffer.length);

      // Vérifier que le format est resté JPEG et est lisible
      const metadata = await sharp(result.buffer).metadata();
      assert.strictEqual(metadata.format, 'jpeg');
      assert.ok(metadata.width && metadata.width >= 800, 'La dimension doit rester exploitable');
    });

    it('devrait compresser un WebP volumineux (> 2 Mo) sous 2 Mo en préservant le format WebP', async () => {
      const bigWebp = await generateHighEntropyWebp(2500, 2000, 98);
      assert.ok(
        bigWebp.length > MAX_IMAGE_SIZE_BYTES,
        `Taille WebP initiale ${bigWebp.length} doit être > 2 Mo`
      );

      const result = await service.compressIfNeeded(
        bigWebp,
        'image/webp',
        'etat_des_lieux.webp'
      );

      assert.strictEqual(result.wasCompressed, true);
      assert.ok(result.buffer.length <= MAX_IMAGE_SIZE_BYTES);
      assert.strictEqual(result.tailleOctets, result.buffer.length);

      const metadata = await sharp(result.buffer).metadata();
      assert.strictEqual(metadata.format, 'webp');
    });
  });

  describe('Cas limite et dégradation excessive', () => {
    it('devrait rejeter l’upload si l’image ne peut être ramenée sous le seuil dans des conditions raisonnables', async () => {
      // Image JPEG 1200x1200 de haute entropie
      const image = await generateHighEntropyJpeg(1200, 1200, 95);

      // En configurant un seuil très strict (ex. 50 Ko) qui ne peut être atteint
      // sans descendre sous la qualité min (50) et la dimension min (800px)
      await assert.rejects(
        async () => {
          await service.compressIfNeeded(image, 'image/jpeg', 'test_extreme.jpg', {
            maxSizeBytes: 50 * 1024, // 50 Ko
            minQuality: 50,
            minDimension: 800,
          });
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(
            err.message,
            /ne peut pas être compressée sous ce seuil sans dégradation excessive/
          );
          return true;
        }
      );
    });

    it('devrait rejeter les images vectorielles SVG dépassant 2 Mo avec un message explicite', async () => {
      const largeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><!-- ${'A'.repeat(
        2.2 * 1024 * 1024
      )} --></svg>`;
      const svgBuffer = Buffer.from(largeSvg);

      await assert.rejects(
        async () => {
          await service.compressIfNeeded(svgBuffer, 'image/svg+xml', 'plan.svg');
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(
            err.message,
            /Les images vectorielles SVG dépassant 2 Mo ne peuvent pas être recompressées/
          );
          return true;
        }
      );
    });

    it('devrait rejeter les fichiers image corrompus avec un ValidationError', async () => {
      const corruptBuffer = Buffer.alloc(2.5 * 1024 * 1024, 0xff); // Buffer invalide > 2 Mo

      await assert.rejects(
        async () => {
          await service.compressIfNeeded(
            corruptBuffer,
            'image/jpeg',
            'corrompu.jpg'
          );
        },
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /invalide ou corrompu/);
          return true;
        }
      );
    });
  });
});
