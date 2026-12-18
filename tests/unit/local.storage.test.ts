/**
 * =============================================================================
 * Tests Unitaires : LocalDocumentStorage
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des opérations de stockage local sur disque :
 * - Écriture physique de fichiers et calcul du checksum SHA-256
 * - Génération d'URI stable 'local://<chemin>'
 * - Mode 'proxy' retourné pour getDownloadUrl
 * - Lecture binaire (readFile) et suppression physique (deleteFile)
 * - Protection stricte contre la traversée de répertoire (Path Traversal)
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { LocalDocumentStorage } from '../../src/backend/services/storage/local.storage';
import { AppError, NotFoundError, ValidationError } from '../../src/backend/errors/app-error';

describe('LocalDocumentStorage Unit Tests', () => {
  let tempDir: string;
  let storage: LocalDocumentStorage;

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'publiloc-storage-test-'));
    storage = new LocalDocumentStorage({ baseDir: tempDir });
  });

  afterEach(async () => {
    if (tempDir && fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
  });

  describe('uploadFile', () => {
    it('devrait stocker un fichier binaire sur disque et calculer son empreinte SHA-256', async () => {
      const fileContent = Buffer.from('Contenu officiel de la convention de location');
      const expectedSha256 = createHash('sha256').update(fileContent).digest('hex');

      const result = await storage.uploadFile(fileContent, {
        filename: 'convention_2026.pdf',
        mimeType: 'application/pdf',
        userId: 'user-uuid-1',
        documentType: 'CONVENTION',
      });

      assert.strictEqual(result.checksumSha256, expectedSha256);
      assert.ok(
        result.storageUri.startsWith('local://documents/'),
        `L'URI ${result.storageUri} doit commencer par local://documents/`,
      );
      assert.ok(result.storageUri.endsWith('-convention_2026.pdf'));

      // Vérifie l'écriture effective sur le système de fichiers
      const diskBuffer = await storage.readFile(result.storageUri);
      assert.deepStrictEqual(diskBuffer, fileContent);
    });

    it('devrait assainir les noms de fichiers et neutraliser les tentatives de traversée de chemin', async () => {
      const fileContent = Buffer.from('Attestation de responsabilité civile');
      const result = await storage.uploadFile(fileContent, {
        filename: '../../../../etc/shadow',
        mimeType: 'application/pdf',
      });

      assert.ok(result.storageUri.endsWith('-shadow'));
      assert.ok(!result.storageUri.includes('..'));

      // Le fichier doit être situé strictement à l'intérieur de tempDir
      const diskPath = storage.resolvePathFromUri(result.storageUri);
      assert.ok(diskPath.startsWith(path.resolve(tempDir)));
    });

    it('devrait lever une erreur de validation si le buffer est vide', async () => {
      await assert.rejects(
        async () => {
          await storage.uploadFile(Buffer.alloc(0), {
            filename: 'vide.pdf',
            mimeType: 'application/pdf',
          });
        },
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert.strictEqual(err.message, 'Le contenu du fichier est vide ou invalide.');
          return true;
        },
      );
    });
  });

  describe('getDownloadUrl', () => {
    it('devrait retourner le mode "proxy" avec l’URL applicative interne', async () => {
      const fileContent = Buffer.from('Document d’assurance');
      const upload = await storage.uploadFile(fileContent, {
        filename: 'assurance.pdf',
        mimeType: 'application/pdf',
      });

      const downloadResult = await storage.getDownloadUrl(upload.storageUri, 900);

      assert.strictEqual(downloadResult.mode, 'proxy');
      assert.ok(
        downloadResult.url.startsWith('/api/documents/raw?uri='),
        `L'URL ${downloadResult.url} doit commencer par /api/documents/raw?uri=`,
      );
      assert.ok(downloadResult.url.includes(encodeURIComponent(upload.storageUri)));
    });

    it('devrait lever une erreur si le storageUri est vide', async () => {
      await assert.rejects(
        async () => {
          await storage.getDownloadUrl('');
        },
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert.strictEqual(err.message, "L'URI de stockage est manquante ou invalide.");
          return true;
        },
      );
    });

    it('devrait lever NotFoundError si le fichier n’existe pas sur le disque', async () => {
      await assert.rejects(
        async () => {
          await storage.getDownloadUrl('local://documents/inexistant.pdf');
        },
        (err: unknown) => {
          assert(err instanceof NotFoundError);
          assert.strictEqual(
            err.message,
            'Le document demandé est introuvable sur le stockage local.',
          );
          return true;
        },
      );
    });
  });

  describe('readFile', () => {
    it('devrait lire le contenu binaire exact du fichier stocké', async () => {
      const originalBuffer = Buffer.from('Justificatif de domicile certifié');
      const upload = await storage.uploadFile(originalBuffer, {
        filename: 'justificatif.pdf',
        mimeType: 'application/pdf',
      });

      const readBuffer = await storage.readFile(upload.storageUri);
      assert.deepStrictEqual(readBuffer, originalBuffer);
    });

    it('devrait lever NotFoundError si le fichier n’existe pas', async () => {
      await assert.rejects(
        async () => {
          await storage.readFile('local://documents/fantome.pdf');
        },
        (err: unknown) => {
          assert(err instanceof NotFoundError);
          assert.strictEqual(err.message, 'Le fichier est introuvable sur le disque local.');
          return true;
        },
      );
    });

    it('devrait bloquer les traversées de répertoire avec une erreur FORBIDDEN', async () => {
      await assert.rejects(
        async () => {
          await storage.readFile('local://../../../../etc/passwd');
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(
            err.message,
            'Accès refusé : tentative de traversée de répertoire détectée dans l’URI de stockage.',
          );
          return true;
        },
      );
    });
  });

  describe('deleteFile', () => {
    it('devrait supprimer physiquement le fichier sur disque', async () => {
      const fileContent = Buffer.from('Brouillon à supprimer');
      const upload = await storage.uploadFile(fileContent, {
        filename: 'brouillon.pdf',
        mimeType: 'application/pdf',
      });

      // Le fichier existe avant suppression
      assert.strictEqual((await storage.readFile(upload.storageUri)).length, fileContent.length);

      // Suppression
      await storage.deleteFile(upload.storageUri);

      // Le fichier ne doit plus exister
      await assert.rejects(async () => {
        await storage.readFile(upload.storageUri);
      }, NotFoundError);
    });

    it('devrait être idempotente et ne pas lever d’erreur si le fichier est déjà absent', async () => {
      await assert.doesNotReject(async () => {
        await storage.deleteFile('local://documents/deja-supprime.pdf');
      });
    });
  });
});
