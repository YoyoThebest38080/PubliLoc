/**
 * =============================================================================
 * PubliLoc — Erreurs du Service Antivirus
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Gère les rejets explicites d'upload en cas d'infection ou d'indisponibilité.
 * =============================================================================
 */

import { AppError, ValidationError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';

/**
 * Erreur levée lorsqu'une menace, un virus ou un malware est détecté dans un fichier téléversé.
 * Hérite de ValidationError -> Résolu en HTTP 422 (UNPROCESSABLE_ENTITY).
 * Empêche toute écriture physique définitive sur IDocumentStorage.
 */
export class AntiVirusInfectedError extends ValidationError {
  public readonly virusName?: string;

  constructor(virusName?: string, message?: string) {
    const detail = virusName ? ` (menace détectée : ${virusName})` : '';
    super(
      message ||
        `Le document téléversé a été rejeté car il contient un fichier malveillant ou infecté${detail}.`,
    );
    this.virusName = virusName;
  }
}

/**
 * Erreur levée lorsque le service d'analyse antivirus est inaccessible, en timeout ou arrêté.
 * Résolu en HTTP 503 (SERVICE_UNAVAILABLE) par défaut pour signaler l'indisponibilité du service,
 * tout en appliquant la politique Fail-Closed (rejet prudent sans contournement silencieux).
 */
export class AntiVirusUnavailableError extends AppError {
  constructor(
    message = "Le service d'analyse antivirus est temporairement indisponible. Par mesure de sécurité, le téléversement du document ne peut être validé. Veuillez réessayer ultérieurement.",
    details?: unknown,
  ) {
    super(message, HttpStatus.SERVICE_UNAVAILABLE, 'ANTIVIRUS_UNAVAILABLE', details);
  }
}
