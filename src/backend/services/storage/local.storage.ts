/**
 * =============================================================================
 * PubliLoc — Implémentation du stockage local sur disque
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Stocke les fichiers sur le système de fichiers local sous un répertoire dédié.
 * Fournit :
 * - Stockage persistant avec URI au format stable "local://<chemin-relatif>"
 * - Calcul d'intégrité SHA-256
 * - Mode 'proxy' pour la distribution sans URL signée distante
 * - Protection stricte contre la traversée de répertoire (Path Traversal)
 * =============================================================================
 */

import { createHash, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DownloadUrlResult,
  IDocumentStorage,
  UploadFileMetadata,
  UploadResult,
} from './storage.interface';
import { AppError, NotFoundError, ValidationError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';
import { logger } from '../../utils/logger';

export interface LocalStorageOptions {
  baseDir?: string;
}

export class LocalDocumentStorage implements IDocumentStorage {
  private customBaseDir?: string;

  constructor(options?: LocalStorageOptions) {
    if (options?.baseDir) {
      this.customBaseDir = options.baseDir;
    }
  }

  /**
   * Résout et retourne le répertoire racine de stockage local.
   * Priorité : option injectée > variable d'environnement LOCAL_STORAGE_DIR > fallback './storage/documents'
   */
  public getBaseDir(): string {
    const configuredDir =
      this.customBaseDir ??
      process.env.LOCAL_STORAGE_DIR ??
      path.join(process.cwd(), 'storage', 'documents');

    return path.resolve(configuredDir);
  }

  /**
   * Enregistre un fichier binaire sur le disque local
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
    const relativePath = path.join('documents', yearMonth, `${randomUUID()}-${cleanFilename}`);
    const baseDir = this.getBaseDir();
    const absolutePath = path.resolve(baseDir, relativePath);

    // Sécurité anti-traversée de répertoire
    this.assertWithinBaseDir(absolutePath, baseDir);

    await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.promises.writeFile(absolutePath, buffer);

    // Normalisation des séparateurs pour l'URI
    const normalizedRelativePath = relativePath.split(path.sep).join('/');
    const storageUri = `local://${normalizedRelativePath}`;

    logger.info('Fichier stocké avec succès sur le système de fichiers local', {
      context: 'LocalDocumentStorage.uploadFile',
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
   * Fournit l'URL de téléchargement interne en mode 'proxy'
   */
  async getDownloadUrl(
    storageUri: string,
    _expirationSeconds?: number
  ): Promise<DownloadUrlResult> {
    if (!storageUri || storageUri.trim() === '') {
      throw new ValidationError("L'URI de stockage est manquante ou invalide.");
    }

    // Vérifie que le fichier ciblé est accessible sur disque
    const absolutePath = this.resolvePathFromUri(storageUri);
    try {
      await fs.promises.access(absolutePath, fs.constants.R_OK);
    } catch {
      throw new NotFoundError('Le document demandé est introuvable sur le stockage local.');
    }

    // Pour le stockage local, l'application agit comme mandataire (proxy)
    const relativeUri = encodeURIComponent(storageUri.trim());
    const proxyUrl = `/api/documents/raw?uri=${relativeUri}`;

    return {
      url: proxyUrl,
      mode: 'proxy',
    };
  }

  /**
   * Supprime un fichier du stockage local
   */
  async deleteFile(storageUri: string): Promise<void> {
    if (!storageUri || storageUri.trim() === '') {
      return;
    }

    try {
      const absolutePath = this.resolvePathFromUri(storageUri);
      await fs.promises.unlink(absolutePath);
      logger.info('Fichier supprimé du stockage local', {
        context: 'LocalDocumentStorage.deleteFile',
        meta: { storageUri },
      });
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        // Le fichier est déjà absent, opération idempotente
        return;
      }
      throw new AppError(
        'Impossible de supprimer le fichier du stockage local.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_DELETE_ERROR'
      );
    }
  }

  /**
   * Lit le contenu binaire du fichier depuis le disque local
   */
  async readFile(storageUri: string): Promise<Buffer> {
    const absolutePath = this.resolvePathFromUri(storageUri);
    try {
      return await fs.promises.readFile(absolutePath);
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundError('Le fichier est introuvable sur le disque local.');
      }
      throw new AppError(
        'Erreur lors de la lecture du fichier sur le disque local.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'STORAGE_READ_ERROR'
      );
    }
  }

  /**
   * Résout de façon sécurisée le chemin absolu à partir d'un URI "local://..."
   */
  public resolvePathFromUri(storageUri: string): string {
    const trimmedUri = storageUri.trim();
    let relativePath: string;

    if (trimmedUri.startsWith('local://')) {
      relativePath = trimmedUri.slice('local://'.length);
    } else {
      relativePath = trimmedUri;
    }

    const baseDir = this.getBaseDir();
    const absolutePath = path.resolve(baseDir, relativePath);

    this.assertWithinBaseDir(absolutePath, baseDir);

    return absolutePath;
  }

  private assertWithinBaseDir(targetPath: string, baseDir: string): void {
    const relative = path.relative(baseDir, targetPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new AppError(
        'Accès refusé : tentative de traversée de répertoire détectée dans l’URI de stockage.',
        HttpStatus.FORBIDDEN,
        'PATH_TRAVERSAL_DETECTED'
      );
    }
  }
}

export const localDocumentStorage = new LocalDocumentStorage();
