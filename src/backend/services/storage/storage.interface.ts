/**
 * =============================================================================
 * PubliLoc — Abstraction du stockage physique de documents
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Interface indépendante du support de stockage (cloud ou sur site)
 * permettant d'interchanger les fournisseurs sans modifier le reste du système.
 * =============================================================================
 */

export interface UploadFileMetadata {
  filename: string;
  mimeType: string;
  userId?: string | null;
  documentType?: string | null;
  customMetadata?: Record<string, string>;
}

export interface UploadResult {
  storageUri: string;
  checksumSha256: string;
}

export type DownloadMode = 'redirect' | 'proxy';

export interface DownloadUrlResult {
  url: string;
  mode: DownloadMode;
}

export interface IDocumentStorage {
  /**
   * Transfère un fichier binaire vers l'infrastructure de stockage
   * et calcule son empreinte d'intégrité SHA-256.
   */
  uploadFile(
    buffer: Buffer,
    metadata: UploadFileMetadata
  ): Promise<UploadResult>;

  /**
   * Obtient l'URL de téléchargement et indique le mode de distribution :
   * - 'redirect' : URL externe ou signée vers laquelle le client est redirigé (cloud)
   * - 'proxy' : URL applicative interne où l'application sert directement le fichier (stockage local)
   */
  getDownloadUrl(
    storageUri: string,
    expirationSeconds?: number
  ): Promise<DownloadUrlResult>;

  /**
   * Supprime physiquement le document de l'infrastructure de stockage.
   */
  deleteFile(storageUri: string): Promise<void>;

  /**
   * Lecture binaire du fichier (utile pour le mode proxy / stockage local).
   */
  readFile?(storageUri: string): Promise<Buffer>;
}
