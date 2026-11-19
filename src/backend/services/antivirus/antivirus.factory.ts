/**
 * =============================================================================
 * PubliLoc — Sélecteur de Scanner Antivirus (AntiVirus Factory)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Fournit l'instance active du scanner antivirus selon l'environnement.
 * =============================================================================
 */

import { IAntiVirusScanner } from './antivirus.interface';
import { ClamAvScanner, ClamAvScannerOptions } from './clamav.scanner';

export type SupportedAntiVirusProvider = 'clamav';

export const defaultClamAvScanner = new ClamAvScanner();

let customScannerInstance: IAntiVirusScanner | null = null;

/**
 * Configure une instance de scanner personnalisée (utile pour les tests d'intégration ou mocks)
 */
export function setAntiVirusScannerInstance(scanner: IAntiVirusScanner | null): void {
  customScannerInstance = scanner;
}

/**
 * Retourne le scanner antivirus actif pour le projet.
 * Par défaut : ClamAvScanner.
 */
export function getAntiVirusScanner(options?: ClamAvScannerOptions): IAntiVirusScanner {
  if (customScannerInstance) {
    return customScannerInstance;
  }
  if (options) {
    return new ClamAvScanner(options);
  }
  return defaultClamAvScanner;
}
