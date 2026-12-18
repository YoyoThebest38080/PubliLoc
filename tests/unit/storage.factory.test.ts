/**
 * =============================================================================
 * Tests Unitaires : Storage Factory (Sélecteur de fournisseur de stockage)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification de la sélection dynamique du fournisseur de stockage :
 * - Fournisseur par défaut 'local' lorsque STORAGE_PROVIDER est absent ou vide
 * - Prise en charge insensible à la casse ('local', 'LOCAL', 'Local')
 * - Rejet explicite avec UNSUPPORTED_STORAGE_PROVIDER pour les fournisseurs inconnus
 * - Factory method createDocumentStorage avec options personnalisées
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import {
  getDocumentStorage,
  createDocumentStorage,
} from '../../src/backend/services/storage/storage.factory';
import { LocalDocumentStorage } from '../../src/backend/services/storage/local.storage';
import { GcsDocumentStorage } from '../../src/backend/services/storage/gcs.storage';
import { AppError } from '../../src/backend/errors/app-error';

describe('Storage Factory Unit Tests', () => {
  const originalEnv = process.env.STORAGE_PROVIDER;

  beforeEach(() => {
    delete process.env.STORAGE_PROVIDER;
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.STORAGE_PROVIDER = originalEnv;
    } else {
      delete process.env.STORAGE_PROVIDER;
    }
  });

  describe('getDocumentStorage', () => {
    it('devrait retourner le fournisseur local par défaut lorsque STORAGE_PROVIDER est indéfini', () => {
      delete process.env.STORAGE_PROVIDER;

      const storage = getDocumentStorage();
      assert.ok(storage instanceof LocalDocumentStorage);
    });

    it('devrait retourner le fournisseur local lorsque STORAGE_PROVIDER est vide ou composé d’espaces', () => {
      process.env.STORAGE_PROVIDER = '   ';

      const storage = getDocumentStorage();
      assert.ok(storage instanceof LocalDocumentStorage);
    });

    it('devrait accepter la valeur "local" indépendamment de la casse', () => {
      for (const val of ['local', 'LOCAL', 'Local', '  local  ']) {
        process.env.STORAGE_PROVIDER = val;
        const storage = getDocumentStorage();
        assert.ok(storage instanceof LocalDocumentStorage);
      }
    });

    it('devrait permettre de surcharger le fournisseur par argument direct', () => {
      process.env.STORAGE_PROVIDER = 'unsupported';
      const storage = getDocumentStorage('local');
      assert.ok(storage instanceof LocalDocumentStorage);
    });

    it('devrait lever une erreur explicite si le fournisseur spécifié est inconnu', () => {
      process.env.STORAGE_PROVIDER = 's3';

      assert.throws(
        () => {
          getDocumentStorage();
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'UNSUPPORTED_STORAGE_PROVIDER');
          assert.ok(
            err.message.includes('Fournisseur de stockage inconnu ou non supporté : "s3"'),
            `Message inattendu : ${err.message}`,
          );
          return true;
        },
      );
    });

    it('devrait retourner le fournisseur GCS lorsque STORAGE_PROVIDER est "gcs"', () => {
      for (const val of ['gcs', 'GCS', 'Gcs', '  gcs  ']) {
        process.env.STORAGE_PROVIDER = val;
        const storage = getDocumentStorage();
        assert.ok(storage instanceof GcsDocumentStorage);
      }
    });

    it('devrait lever une erreur explicite pour tout fournisseur cloud non supporté', () => {
      for (const provider of ['azure', 'aws', 's3', 'custom_ftp']) {
        assert.throws(
          () => {
            getDocumentStorage(provider);
          },
          (err: unknown) => {
            assert(err instanceof AppError);
            assert.strictEqual(err.code, 'UNSUPPORTED_STORAGE_PROVIDER');
            assert.ok(err.message.includes(provider));
            return true;
          },
        );
      }
    });
  });

  describe('createDocumentStorage', () => {
    it('devrait instancier une nouvelle instance de LocalDocumentStorage avec les options passées', () => {
      const customDir = '/tmp/custom-storage-directory';
      const storage = createDocumentStorage('local', { localBaseDir: customDir });

      assert.ok(storage instanceof LocalDocumentStorage);
      assert.strictEqual((storage as LocalDocumentStorage).getBaseDir(), customDir);
    });

    it('devrait instancier une nouvelle instance de GcsDocumentStorage avec les options passées', () => {
      const customBucket = 'custom-test-bucket';
      const storage = createDocumentStorage('gcs', { gcsBucketName: customBucket });

      assert.ok(storage instanceof GcsDocumentStorage);
      assert.strictEqual((storage as GcsDocumentStorage).getBucketName(), customBucket);
    });

    it('devrait lever une erreur explicite si createDocumentStorage est appelé avec un fournisseur invalide', () => {
      assert.throws(
        () => {
          createDocumentStorage('minio');
        },
        (err: unknown) => {
          assert(err instanceof AppError);
          assert.strictEqual(err.code, 'UNSUPPORTED_STORAGE_PROVIDER');
          assert.ok(err.message.includes('minio'));
          return true;
        },
      );
    });
  });
});
