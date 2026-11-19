/**
 * =============================================================================
 * PubliLoc — Interface & Types d'Analyse Antivirus
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Contrat d'interface abstrait pour l'analyse des pièces justificatives et
 * documents téléversés avant écriture physique sur IDocumentStorage.
 * =============================================================================
 */

export interface AntiVirusScanResult {
  /**
   * Indique si le fichier est sain (aucun malware détecté).
   */
  isClean: boolean;

  /**
   * Nom de la signature ou de la menace détectée, si infecté.
   */
  virusName?: string;

  /**
   * Nom du moteur ou scanner ayant réalisé l'analyse (ex: "ClamAV").
   */
  scanner: string;

  /**
   * Temps d'analyse en millisecondes.
   */
  durationMs?: number;
}

export interface AntiVirusScanOptions {
  filename?: string;
  mimeType?: string;
  correlationId?: string;
}

export interface IAntiVirusScanner {
  /**
   * Analyse un buffer mémoire et retourne le résultat de détection.
   * Doit lever AntiVirusUnavailableError si le service est indisponible ou hors-service.
   */
  scan(buffer: Buffer, options?: AntiVirusScanOptions): Promise<AntiVirusScanResult>;

  /**
   * Vérifie la disponibilité / connectivité du scanner antivirus.
   */
  ping?(): Promise<boolean>;
}
