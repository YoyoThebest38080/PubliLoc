/**
 * =============================================================================
 * PubliLoc — Sélecteur de fournisseur de stockage (Storage Factory)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Sélectionne et instancie l'implémentation active de IDocumentStorage
 * selon la configuration d'environnement (STORAGE_PROVIDER).
 * =============================================================================
 */

import { IDocumentStorage } from './storage.interface';
import { localDocumentStorage, LocalDocumentStorage } from './local.storage';
import { gcsDocumentStorage, GcsDocumentStorage, GcsStorageOptions } from './gcs.storage';
import { AppError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';

export type SupportedStorageProvider = 'local' | 'gcs';

/**
 * Retourne l'implémentation active de stockage selon la variable d'environnement
 * STORAGE_PROVIDER (défaut : 'local' si non définie).
 * Lève une erreur explicite si la valeur spécifiée ne correspond à aucun fournisseur connu.
 */
export function getDocumentStorage(providerOverride?: string): IDocumentStorage {
  const rawProvider = providerOverride ?? process.env.STORAGE_PROVIDER;
  const provider = (rawProvider && rawProvider.trim() !== '')
    ? rawProvider.trim().toLowerCase()
    : 'local';

  switch (provider) {
    case 'local':
      return localDocumentStorage;

    case 'gcs':
      return gcsDocumentStorage;

    default:
      throw new AppError(
        `Fournisseur de stockage inconnu ou non supporté : "${rawProvider}". Fournisseurs supportés : "local", "gcs".`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'UNSUPPORTED_STORAGE_PROVIDER'
      );
  }
}

/**
 * Permet d'instancier un adaptateur de stockage spécifique (utile pour tests ou injection)
 */
export function createDocumentStorage(
  provider: string = 'local',
  options?: {
    localBaseDir?: string;
    gcsBucketName?: string;
    gcsProjectId?: string;
    gcsOptions?: GcsStorageOptions;
  }
): IDocumentStorage {
  const normalized = provider.trim().toLowerCase();

  switch (normalized) {
    case 'local':
      return new LocalDocumentStorage({ baseDir: options?.localBaseDir });

    case 'gcs':
      return new GcsDocumentStorage(
        options?.gcsOptions ?? {
          bucketName: options?.gcsBucketName,
          projectId: options?.gcsProjectId,
        }
      );

    default:
      throw new AppError(
        `Fournisseur de stockage inconnu ou non supporté : "${provider}". Fournisseurs supportés : "local", "gcs".`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'UNSUPPORTED_STORAGE_PROVIDER'
      );
  }
}
