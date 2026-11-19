/**
 * =============================================================================
 * PubliLoc — Implémentation du stockage Google Cloud Storage (GCS)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Stocke les documents et pièces justificatives dans un bucket Google Cloud Storage.
 * Fournit :
 * - Stockage persistant avec URI au format officiel "gs://<bucket>/<chemin>"
 * - Calcul d'intégrité SHA-256 (conforme aux exigences transverses)
 * - Mode 'redirect' avec URLs signées v4 natives à durée limitée
 * - Suppression d'objets idempotente (sans erreur si l'objet n'existe pas)
 * - Initialisation paresseuse (lazy initialization) du client SDK @google-cloud/storage
 * =============================================================================
 */

import { Storage, Bucket } from '@google-cloud/storage';
import { createHash, randomUUID } from 'crypto';
import path from 'path';
import {
  DownloadUrlResult,
  IDocumentStorage,
  UploadFileMetadata,
  UploadResult,
} from './storage.interface';
import { AppError, ValidationError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';
import { logger } from '../../utils/logger';

export interface GcsStorageOptions {
  bucketName?: string;
  projectId?: string;
  storageClient?: Storage;
}

export class GcsDocumentStorage implements IDocumentStorage {
  private customBucketName?: string;
  private customProjectId?: string;
  private storageClient?: Storage;

  constructor(options?: GcsStorageOptions) {
    if (options?.bucketName) {
      this.customBucketName = options.bucketName;
    }
    if (options?.projectId) {
      this.customProjectId = options.projectId;
    }
    if (options?.storageClient) {
      this.storageClient = options.storageClient;
    }
  }

  /**
   * Résout le nom du bucket GCS cible.
   * Priorité : option injectée > variable d'environnement GCS_BUCKET_NAME
   */
  public getBucketName(): string {
    const bucketName = this.customBucketName ?? process.env.GCS_BUCKET_NAME;
    if (!bucketName || bucketName.trim() === '') {
      throw new AppError(
        "La variable d'environnement GCS_BUCKET_NAME est requise pour utiliser le fournisseur de stockage Google Cloud Storage.",
        HttpStatus.INTERNAL_SERVER_ERROR,
        'GCS_CONFIG_ERROR'
      );
    }
    return bucketName.trim();
  }

  /**
   * Résout le projet GCP cible si configuré.
   */
  public getProjectId(): string | undefined {
    const projectId = this.customProjectId ?? process.env.GCS_PROJECT_ID;
    return projectId && projectId.trim() !== '' ? projectId.trim() : undefined;
  }

  /**
   * Retourne l'instance du client Storage (initialisation paresseuse).
   */
  public getClient(): Storage {
    if (!this.storageClient) {
      const projectId = this.getProjectId();
      this.storageClient = new Storage({
        ...(projectId ? { projectId } : {}),
      });
    }
    return this.storageClient;
  }

  /**
   * Retourne la référence au bucket Google Cloud Storage.
   */
  public getBucket(bucketNameOverride?: string): Bucket {
    const bucketName = bucketNameOverride ?? this.getBucketName();
    return this.getClient().bucket(bucketName);
  }

  /**
   * Décompose et valide une URI de stockage sous forme "gs://<bucket>/<chemin>".
   */
  public parseStorageUri(storageUri: string): { bucketName: string; objectPath: string } {
    const trimmed = storageUri.trim();
    const match = trimmed.match(/^gs:\/\/([^/]+)\/(.+)$/);
    if (!match) {
      throw new ValidationError(
        `Format d'URI GCS invalide : "${storageUri}". Format attendu : "gs://<bucket>/<chemin>"`
      );
    }
    return {
      bucketName: match[1],
      objectPath: match[2],
    };
  }

  /**
   * Transfère un buffer binaire vers le bucket GCS et calcule son empreinte SHA-256.
   */
  async uploadFile(
    buffer: Buffer,
    metadata: UploadFileMetadata
  ): Promise<UploadResult> {
    if (!buffer || buffer.length === 0) {
      throw new ValidationError('Le contenu du fichier est vide ou invalide.');
    }

    const checksumSha256 = createHash('sha256').update(buffer).digest('hex');

    const cleanFilename = path
      .basename(metadata.filename || 'document')
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const now = new Date();
    const yearMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const objectPath = `documents/${yearMonth}/${randomUUID()}-${cleanFilename}`;

    const bucketName = this.getBucketName();
    const bucket = this.getBucket(bucketName);
    const file = bucket.file(objectPath);

    try {
      await file.save(buffer, {
        contentType: metadata.mimeType,
        resumable: false,
        metadata: {
          contentType: metadata.mimeType,
          metadata: {
            originalFilename: metadata.filename,
            checksumSha256,
            userId: metadata.userId || '',
            documentType: metadata.documentType || '',
            ...(metadata.customMetadata || {}),
          },
        },
      });
    } catch (error: unknown) {
      logger.error('Échec du téléversement du document vers Google Cloud Storage', {
        context: 'GcsDocumentStorage.uploadFile',
        error: error instanceof Error ? error : new Error(String(error)),
        meta: {
          bucketName,
          objectPath,
          sizeBytes: buffer.length,
        },
      });
      throw new AppError(
        'Impossible de transférer le fichier vers Google Cloud Storage.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_UPLOAD_ERROR'
      );
    }

    const storageUri = `gs://${bucketName}/${objectPath}`;

    logger.info('Fichier transféré avec succès sur Google Cloud Storage', {
      context: 'GcsDocumentStorage.uploadFile',
      meta: {
        storageUri,
        mimeType: metadata.mimeType,
        sizeBytes: buffer.length,
        checksumSha256,
      },
    });

    return {
      storageUri,
      checksumSha256,
    };
  }

  /**
   * Génère une URL signée native à durée limitée pour le téléchargement direct (mode 'redirect').
   */
  async getDownloadUrl(
    storageUri: string,
    expirationSeconds: number = 900
  ): Promise<DownloadUrlResult> {
    if (!storageUri || storageUri.trim() === '') {
      throw new ValidationError("L'URI de stockage est manquante ou invalide.");
    }

    const { bucketName, objectPath } = this.parseStorageUri(storageUri);
    const bucket = this.getBucket(bucketName);
    const file = bucket.file(objectPath);

    const validExpiration =
      typeof expirationSeconds === 'number' && expirationSeconds > 0
        ? expirationSeconds
        : 900;

    try {
      const [signedUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + validExpiration * 1000,
      });

      return {
        url: signedUrl,
        mode: 'redirect',
      };
    } catch (error: unknown) {
      logger.error("Échec de la génération de l'URL signée Google Cloud Storage", {
        context: 'GcsDocumentStorage.getDownloadUrl',
        error: error instanceof Error ? error : new Error(String(error)),
        meta: { storageUri, bucketName, objectPath },
      });
      throw new AppError(
        "Impossible de générer l'URL d'accès au document sur Google Cloud Storage.",
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_URL_ERROR'
      );
    }
  }

  /**
   * Supprime un objet du bucket GCS (idempotent si l'objet n'existe déjà plus).
   */
  async deleteFile(storageUri: string): Promise<void> {
    if (!storageUri || storageUri.trim() === '') {
      return;
    }

    const { bucketName, objectPath } = this.parseStorageUri(storageUri);
    const bucket = this.getBucket(bucketName);
    const file = bucket.file(objectPath);

    try {
      await file.delete({ ignoreNotFound: true });
      logger.info('Fichier supprimé de Google Cloud Storage', {
        context: 'GcsDocumentStorage.deleteFile',
        meta: { storageUri },
      });
    } catch (error: any) {
      if (
        error?.code === 404 ||
        error?.status === 404 ||
        (typeof error?.message === 'string' && error.message.includes('Not Found'))
      ) {
        return;
      }
      logger.error('Échec de la suppression du fichier sur Google Cloud Storage', {
        context: 'GcsDocumentStorage.deleteFile',
        error: error instanceof Error ? error : new Error(String(error)),
        meta: { storageUri },
      });
      throw new AppError(
        'Impossible de supprimer le fichier de Google Cloud Storage.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_DELETE_ERROR'
      );
    }
  }
}

export const gcsDocumentStorage = new GcsDocumentStorage();
