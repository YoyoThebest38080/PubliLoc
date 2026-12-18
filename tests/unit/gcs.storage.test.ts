/**
 * =============================================================================
 * Tests Unitaires : GcsDocumentStorage (Google Cloud Storage)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des opérations de stockage cloud Google Cloud Storage :
 * - Écriture sur bucket GCS via le SDK et calcul d'empreinte SHA-256
 * - Format standardisé des URIs "gs://<bucket>/<chemin>"
 * - Signature native v4 d'URL en mode 'redirect'
 * - Absence de readFile (fonctionnement exclusif en mode 'redirect')
 * - Suppression physique idempotente (gestion gracieuse des erreurs 404)
 * - Validation des configurations d'environnement (GCS_BUCKET_NAME, GCS_PROJECT_ID)
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { createHash } from 'crypto';
import type { Storage } from '@google-cloud/storage';
import { GcsDocumentStorage } from '../../src/backend/services/storage/gcs.storage';
import { AppError, ValidationError } from '../../src/backend/errors/app-error';

describe('GcsDocumentStorage Unit Tests', () => {
  const originalBucketName = process.env.GCS_BUCKET_NAME;
  const originalProjectId = process.env.GCS_PROJECT_ID;

  beforeEach(() => {
    delete process.env.GCS_BUCKET_NAME;
    delete process.env.GCS_PROJECT_ID;
  });

  afterEach(() => {
    if (originalBucketName !== undefined) {
      process.env.GCS_BUCKET_NAME = originalBucketName;
    } else {
      delete process.env.GCS_BUCKET_NAME;
    }
    if (originalProjectId !== undefined) {
      process.env.GCS_PROJECT_ID = originalProjectId;
    } else {
      delete process.env.GCS_PROJECT_ID;
    }
  });

  /**
   * Fabrique un client Storage simulé (mock) avec traçabilité des opérations
   */
  function createMockStorage(handlers?: {
    onSave?: (path: string, buffer: Buffer, opts: any) => Promise<void>;
    onGetSignedUrl?: (path: string, cfg: any) => Promise<[string]>;
    onDelete?: (path: string, opts: any) => Promise<any>;
  }) {
    const savedFiles: Map<string, { buffer: Buffer; opts: any }> = new Map();
    const deletedPaths: string[] = [];

    const mockFile = (objectPath: string) => ({
      name: objectPath,
      save: async (buffer: Buffer, opts: any) => {
        savedFiles.set(objectPath, { buffer, opts });
        if (handlers?.onSave) {
          await handlers.onSave(objectPath, buffer, opts);
        }
      },
      getSignedUrl: async (cfg: any) => {
        if (handlers?.onGetSignedUrl) {
          return handlers.onGetSignedUrl(objectPath, cfg);
        }
        return [`https://storage.googleapis.com/test-bucket/${objectPath}?signature=mock`];
      },
      delete: async (opts: any) => {
        deletedPaths.push(objectPath);
        if (handlers?.onDelete) {
          return handlers.onDelete(objectPath, opts);
        }
        return [{}];
      },
    });

    const mockBucket = (bucketName: string) => ({
      name: bucketName,
      file: (objectPath: string) => mockFile(objectPath),
    });

    const client = {
      bucket: (bucketName: string) => mockBucket(bucketName),
    } as unknown as Storage;

    return { client, savedFiles, deletedPaths };
  }

  describe('Configuration et résilience', () => {
    it('devrait lever GCS_CONFIG_ERROR si GCS_BUCKET_NAME est indéfini', () => {
      delete process.env.GCS_BUCKET_NAME;
      const storage = new GcsDocumentStorage();

      assert.throws(
        () => {
          storage.getBucketName();
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'GCS_CONFIG_ERROR');
          assert.ok(err.message.includes('GCS_BUCKET_NAME'));
          return true;
        },
      );
    });

    it('devrait résoudre le nom de bucket depuis l’environnement ou les options du constructeur', () => {
      process.env.GCS_BUCKET_NAME = 'env-bucket-name';
      const storageFromEnv = new GcsDocumentStorage();
      assert.strictEqual(storageFromEnv.getBucketName(), 'env-bucket-name');

      const storageFromOpt = new GcsDocumentStorage({ bucketName: 'explicit-bucket' });
      assert.strictEqual(storageFromOpt.getBucketName(), 'explicit-bucket');
    });

    it('devrait résoudre le project ID optionnel', () => {
      process.env.GCS_PROJECT_ID = 'publiloc-gcp-project';
      const storage = new GcsDocumentStorage();
      assert.strictEqual(storage.getProjectId(), 'publiloc-gcp-project');

      const storageWithExplicit = new GcsDocumentStorage({ projectId: 'custom-proj' });
      assert.strictEqual(storageWithExplicit.getProjectId(), 'custom-proj');
    });

    it('ne doit pas implémenter readFile (exclusivité du mode redirect)', () => {
      const storage = new GcsDocumentStorage({ bucketName: 'my-bucket' });
      assert.strictEqual(
        (storage as any).readFile,
        undefined,
        'GcsDocumentStorage ne doit pas implémenter readFile',
      );
    });
  });

  describe('uploadFile', () => {
    it('devrait transférer le buffer vers GCS, calculer le checksum SHA-256 et formater le storageUri', async () => {
      const { client, savedFiles } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'ville-documents-bucket',
        storageClient: client,
      });

      const fileContent = Buffer.from('Bordereau officiel d’assurance responsabilité civile');
      const expectedSha256 = createHash('sha256').update(fileContent).digest('hex');

      const result = await storage.uploadFile(fileContent, {
        filename: 'assurance_2026.pdf',
        mimeType: 'application/pdf',
        userId: 'user-uuid-1',
        documentType: 'JUSTIFICATIF',
      });

      // Empreinte SHA-256 cohérente avec les autres implémentations
      assert.strictEqual(result.checksumSha256, expectedSha256);

      // Format standard gs://<bucket>/<chemin>
      assert.ok(
        result.storageUri.startsWith('gs://ville-documents-bucket/documents/'),
        `L'URI ${result.storageUri} doit commencer par gs://ville-documents-bucket/documents/`,
      );
      assert.ok(result.storageUri.endsWith('-assurance_2026.pdf'));

      // Vérifie l'envoi physique dans le bucket avec les métadonnées
      assert.strictEqual(savedFiles.size, 1);
      const [savedPath, savedData] = Array.from(savedFiles.entries())[0];
      assert.ok(savedPath.includes('assurance_2026.pdf'));
      assert.deepStrictEqual(savedData.buffer, fileContent);
      assert.strictEqual(savedData.opts.contentType, 'application/pdf');
      assert.strictEqual(savedData.opts.metadata.metadata.checksumSha256, expectedSha256);
      assert.strictEqual(savedData.opts.metadata.metadata.originalFilename, 'assurance_2026.pdf');
    });

    it('devrait assainir les caractères spéciaux du nom de fichier', async () => {
      const { client, savedFiles } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'clean-bucket',
        storageClient: client,
      });

      const fileContent = Buffer.from('Contenu de test');
      const result = await storage.uploadFile(fileContent, {
        filename: '../../../etc/passwd;dangerous! name.pdf',
        mimeType: 'application/pdf',
      });

      assert.ok(!result.storageUri.includes('..'));
      assert.ok(!result.storageUri.includes(';'));
      assert.ok(!result.storageUri.includes('!'));
      assert.ok(result.storageUri.endsWith('dangerous__name.pdf'));
      assert.strictEqual(savedFiles.size, 1);
    });

    it('devrait rejeter un buffer vide avec ValidationError', async () => {
      const { client } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'bucket-test',
        storageClient: client,
      });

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

    it('devrait encapsuler les erreurs du SDK dans une AppError', async () => {
      const { client } = createMockStorage({
        onSave: async () => {
          throw new Error('Connexion réseau interrompue avec Google Cloud');
        },
      });
      const storage = new GcsDocumentStorage({
        bucketName: 'failing-bucket',
        storageClient: client,
      });

      await assert.rejects(
        async () => {
          await storage.uploadFile(Buffer.from('données'), {
            filename: 'fichier.pdf',
            mimeType: 'application/pdf',
          });
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'STORAGE_UPLOAD_ERROR');
          return true;
        },
      );
    });
  });

  describe('getDownloadUrl', () => {
    it('devrait renvoyer une URL signée avec mode "redirect"', async () => {
      let capturedConfig: any = null;
      const { client } = createMockStorage({
        onGetSignedUrl: async (path, cfg) => {
          capturedConfig = { path, ...cfg };
          return [
            `https://storage.googleapis.com/test-bucket/${path}?GoogleAccessId=service-account`,
          ];
        },
      });

      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      const storageUri = 'gs://test-bucket/documents/2026-09/uuid-1234-bail.pdf';
      const result = await storage.getDownloadUrl(storageUri, 1800);

      assert.strictEqual(result.mode, 'redirect');
      assert.ok(result.url.startsWith('https://storage.googleapis.com/test-bucket/'));
      assert.ok(result.url.includes('GoogleAccessId=service-account'));

      // Vérification des paramètres passés au SDK
      assert.strictEqual(capturedConfig.path, 'documents/2026-09/uuid-1234-bail.pdf');
      assert.strictEqual(capturedConfig.version, 'v4');
      assert.strictEqual(capturedConfig.action, 'read');
      assert.ok(capturedConfig.expires > Date.now());
    });

    it('devrait utiliser une expiration par défaut de 900 secondes si non spécifiée', async () => {
      let capturedExpires: number = 0;
      const { client } = createMockStorage({
        onGetSignedUrl: async (_, cfg) => {
          capturedExpires = cfg.expires;
          return ['https://signed-url.com'];
        },
      });

      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      const before = Date.now() + 900 * 1000;
      await storage.getDownloadUrl('gs://test-bucket/doc.pdf');
      const after = Date.now() + 900 * 1000;

      assert.ok(capturedExpires >= before - 1000);
      assert.ok(capturedExpires <= after + 1000);
    });

    it('devrait rejeter une URI non formatée en gs:// avec ValidationError', async () => {
      const { client } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      await assert.rejects(
        async () => {
          await storage.getDownloadUrl('invalid-uri');
        },
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert.ok(err.message.includes("Format d'URI GCS invalide"));
          return true;
        },
      );
    });

    it('devrait rejeter une URI vide avec ValidationError', async () => {
      const { client } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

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

    it('devrait encapsuler les erreurs de génération d’URL signée', async () => {
      const { client } = createMockStorage({
        onGetSignedUrl: async () => {
          throw new Error('Service Account lacks signBlob permission');
        },
      });

      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      await assert.rejects(
        async () => {
          await storage.getDownloadUrl('gs://test-bucket/document.pdf');
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'STORAGE_URL_ERROR');
          return true;
        },
      );
    });
  });

  describe('deleteFile', () => {
    it('devrait supprimer l’objet du bucket GCS avec succès', async () => {
      const { client, deletedPaths } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      const storageUri = 'gs://test-bucket/documents/2026-09/delete-me.pdf';
      await storage.deleteFile(storageUri);

      assert.strictEqual(deletedPaths.length, 1);
      assert.strictEqual(deletedPaths[0], 'documents/2026-09/delete-me.pdf');
    });

    it('devrait être idempotent et ignorer les erreurs 404 / Not Found', async () => {
      const notFoundError = new Error('No such object: test-bucket/doc.pdf');
      (notFoundError as any).code = 404;

      const { client } = createMockStorage({
        onDelete: async () => {
          throw notFoundError;
        },
      });

      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      await assert.doesNotReject(async () => {
        await storage.deleteFile('gs://test-bucket/doc.pdf');
      });
    });

    it('ne devrait rien faire si storageUri est vide ou indéfini', async () => {
      const { client, deletedPaths } = createMockStorage();
      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      await storage.deleteFile('');
      await storage.deleteFile('   ');

      assert.strictEqual(deletedPaths.length, 0);
    });

    it('devrait propager les erreurs serveur GCS non 404 sous forme d’AppError', async () => {
      const serverError = new Error('GCS 503 Backend Error');
      (serverError as any).code = 503;

      const { client } = createMockStorage({
        onDelete: async () => {
          throw serverError;
        },
      });

      const storage = new GcsDocumentStorage({
        bucketName: 'test-bucket',
        storageClient: client,
      });

      await assert.rejects(
        async () => {
          await storage.deleteFile('gs://test-bucket/important.pdf');
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'STORAGE_DELETE_ERROR');
          return true;
        },
      );
    });
  });
});
