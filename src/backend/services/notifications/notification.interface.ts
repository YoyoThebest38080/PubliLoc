/**
 * =============================================================================
 * PubliLoc — Abstraction du Service de Notification (Courriels & Alertes)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Interface indépendante du fournisseur d'envoi (SMTP, Cloud, API tierce, Log)
 * permettant d'interchanger les implémentations sans impacter la logique métier.
 * =============================================================================
 */

/**
 * Message de notification prêt à être expédié
 */
export interface NotificationMessage {
  /**
   * Adresse email du destinataire
   */
  to: string;

  /**
   * Objet / Sujet du courriel
   */
  subject: string;

  /**
   * Corps du message au format texte brut (obligatoire)
   */
  text: string;

  /**
   * Corps du message au format HTML (optionnel)
   */
  html?: string;

  /**
   * Métadonnées applicatives ou de traçabilité optionnelles
   */
  metadata?: Record<string, unknown>;
}

/**
 * Résultat normalisé de l'envoi d'une notification
 */
export interface NotificationResult {
  /**
   * Succès ou échec de la prise en charge par le fournisseur
   */
  success: boolean;

  /**
   * Identifiant unique du message attribué par le fournisseur ou l'application
   */
  messageId?: string;

  /**
   * Message d'erreur normalisé en cas d'échec
   */
  error?: string;

  /**
   * Horodatage ISO-8601 de l'envoi
   */
  timestamp: string;

  /**
   * Nom du fournisseur ayant traité l'envoi
   */
  provider: string;
}

/**
 * Contrat de service pour tout expéditeur de notifications
 */
export interface INotificationSender {
  /**
   * Nom identifiant le fournisseur (ex: 'log', 'smtp', 'sendgrid')
   */
  readonly providerName: string;

  /**
   * Expédie une notification
   */
  send(message: NotificationMessage): Promise<NotificationResult>;
}
