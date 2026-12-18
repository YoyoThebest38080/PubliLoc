/**
 * =============================================================================
 * PubliLoc — Module Tâches Planifiées / Cron (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 13 : Rappels automatiques J-7
 *
 * Orchestration :
 * - Calcul de la date cible J+7 (ou date explicite passée en paramètre)
 * - Sélection des réservations VALIDEE sans rappel déjà envoyé
 * - Idempotence garantie (vérification et marquage atomique en base)
 * - Envoi des emails via getNotificationSender() (log ou smtp selon commune_config)
 * =============================================================================
 */

import { getNotificationSender } from '../../services/notifications/notification.factory';
import { INotificationSender } from '../../services/notifications/notification.interface';
import { logger } from '../../utils/logger';
import { CronRepository } from './cron.repository';
import {
  ICronRepository,
  RappelJ7ExecutionOptions,
  RappelJ7ItemResult,
  RappelJ7Summary,
  ReservationForRappelJ7,
} from './cron.types';

export function computeTargetDateJ7(
  referenceDate?: string | Date,
  explicitTargetDate?: string,
): string {
  if (explicitTargetDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitTargetDate)) {
    return explicitTargetDate;
  }

  const baseDate = referenceDate ? new Date(referenceDate) : new Date();
  if (isNaN(baseDate.getTime())) {
    throw new Error('Date de référence invalide pour le calcul du rappel J-7');
  }

  const target = new Date(baseDate);
  target.setDate(target.getDate() + 7);
  return target.toISOString().split('T')[0];
}

export class CronService {
  constructor(
    private repository: ICronRepository = new CronRepository(),
    private getSender: () => Promise<INotificationSender> = getNotificationSender,
  ) {}

  /**
   * Exécute le traitement des rappels J-7 :
   * 1. Détermine la date cible à J+7
   * 2. Récupère les réservations éligibles
   * 3. Marque chaque réservation comme traitée de manière atomique (idempotence)
   * 4. Envoie le courriel de rappel au demandeur
   */
  async processRappelsJ7(options: RappelJ7ExecutionOptions = {}): Promise<RappelJ7Summary> {
    const targetDate = computeTargetDateJ7(options.referenceDate, options.targetDate);

    logger.info(
      `[CronService] Démarrage du traitement des rappels J-7 pour la date ${targetDate}`,
      {
        context: 'CronService',
        meta: { targetDate, options },
      },
    );

    const eligibleReservations = await this.repository.findReservationsForRappelJ7(targetDate);
    const results: RappelJ7ItemResult[] = [];
    let sentCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    if (eligibleReservations.length === 0) {
      logger.info(`[CronService] Aucune réservation éligible pour rappel à J-7 (${targetDate})`, {
        context: 'CronService',
        meta: { targetDate },
      });

      return {
        targetDate,
        eligibleReservationsCount: 0,
        sentCount: 0,
        skippedCount: 0,
        errorCount: 0,
        reservations: [],
      };
    }

    const sender = await this.getSender();

    for (const reservation of eligibleReservations) {
      // Vérification atomique / verrouillage anti-doublon
      const marked = await this.repository.markRappelJ7Sent(reservation.id);
      if (!marked) {
        logger.warn(
          `[CronService] Réservation ${reservation.reference} déjà marquée comme notifiée, sautée.`,
          { context: 'CronService', meta: { reservationId: reservation.id } },
        );
        skippedCount++;
        results.push({
          reservationId: reservation.id,
          reference: reservation.reference,
          email: reservation.demandeur.email,
          status: 'SKIPPED_ALREADY_SENT',
        });
        continue;
      }

      try {
        await this.sendRappelEmail(sender, reservation, targetDate);
        sentCount++;
        results.push({
          reservationId: reservation.id,
          reference: reservation.reference,
          email: reservation.demandeur.email,
          status: 'SENT',
        });

        logger.info(
          `[CronService] Rappel J-7 envoyé avec succès pour la réservation ${reservation.reference}`,
          {
            context: 'CronService',
            meta: {
              reservationId: reservation.id,
              reference: reservation.reference,
              email: reservation.demandeur.email,
            },
          },
        );
      } catch (sendError) {
        errorCount++;
        const errorMessage =
          sendError instanceof Error ? sendError.message : "Erreur inconnue lors de l'envoi";

        logger.error(
          `[CronService] Échec d'envoi du rappel J-7 pour ${reservation.reference}: ${errorMessage}`,
          {
            context: 'CronService',
            meta: { reservationId: reservation.id, reference: reservation.reference },
            error: sendError instanceof Error ? sendError : new Error(errorMessage),
          },
        );

        results.push({
          reservationId: reservation.id,
          reference: reservation.reference,
          email: reservation.demandeur.email,
          status: 'ERROR',
          error: errorMessage,
        });
      }
    }

    return {
      targetDate,
      eligibleReservationsCount: eligibleReservations.length,
      sentCount,
      skippedCount,
      errorCount,
      reservations: results,
    };
  }

  private async sendRappelEmail(
    sender: INotificationSender,
    reservation: ReservationForRappelJ7,
    targetDate: string,
  ): Promise<void> {
    const demandeurNomComplet =
      [reservation.demandeur.prenom, reservation.demandeur.nom].filter(Boolean).join(' ') ||
      'Usager';

    const subject = `[PubliLoc] Rappel : votre réservation ${reservation.reference} a lieu dans 7 jours`;

    const roomsDetailsText = reservation.rooms
      .map(
        r =>
          `- ${r.nom} : du ${new Date(r.dateDebut).toLocaleString('fr-FR', {
            dateStyle: 'full',
            timeStyle: 'short',
            timeZone: 'Europe/Paris',
          })} au ${new Date(r.dateFin).toLocaleString('fr-FR', {
            dateStyle: 'full',
            timeStyle: 'short',
            timeZone: 'Europe/Paris',
          })}`,
      )
      .join('\n');

    const roomsDetailsHtml = reservation.rooms
      .map(
        r => `
        <li style="margin-bottom: 8px;">
          <strong>${r.nom}</strong> : du ${new Date(r.dateDebut).toLocaleString('fr-FR', {
            dateStyle: 'full',
            timeStyle: 'short',
            timeZone: 'Europe/Paris',
          })} au ${new Date(r.dateFin).toLocaleString('fr-FR', {
            dateStyle: 'full',
            timeStyle: 'short',
            timeZone: 'Europe/Paris',
          })}
        </li>
      `,
      )
      .join('');

    const text = `Bonjour ${demandeurNomComplet},

Ceci est un rappel automatique de la mairie concernant votre réservation validée (Réf. : ${reservation.reference}) pour l'événement "${reservation.titre_evenement}".

Votre occupation des locaux débute dans exactement 7 jours (${targetDate}).

Créneaux réservés :
${roomsDetailsText}

Rappels importants pour le bon déroulement de votre mise à disposition :
1. Pièces et justificatifs : Assurez-vous d'avoir transmis l'ensemble de vos documents requis (assurance responsabilité civile, attestation, etc.).
2. Caution : Vérifiez que votre chèque ou dépôt de garantie est bien provisionné et remis au service gestionnaire.
3. État des lieux d'entrée : Veuillez vous présenter à l'heure convenue avec l'agent communal pour établir contradictoirement l'état des lieux d'entrée et la remise des clés.
4. Consultation : Vous pouvez retrouver l'ensemble des détails de votre dossier et consulter vos états des lieux directement sur votre espace usager "Mes réservations".

Pour toute question ou aménagement d'horaire, merci de contacter le service gestionnaire de votre commune.

Cordialement,
Le Service Fêtes, Cérémonies et Logistique — PubliLoc`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
        <div style="border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px;">
          <h2 style="color: #1e40af; margin: 0; font-size: 20px;">PubliLoc — Rappel de votre réservation à J-7</h2>
          <p style="color: #64748b; margin: 4px 0 0 0; font-size: 14px;">Référence : <strong>${reservation.reference}</strong></p>
        </div>

        <p style="font-size: 15px; line-height: 1.5;">Bonjour <strong>${demandeurNomComplet}</strong>,</p>

        <p style="font-size: 15px; line-height: 1.5;">
          Votre réservation pour l'événement <strong>« ${reservation.titre_evenement} »</strong> débutera dans <strong>7 jours</strong>.
        </p>

        <div style="background-color: #f8fafc; border-left: 4px solid #2563eb; padding: 14px 16px; margin: 20px 0; border-radius: 0 6px 6px 0;">
          <h4 style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Créneaux et Salles :</h4>
          <ul style="margin: 0; padding-left: 20px; color: #334155; font-size: 14px; line-height: 1.6;">
            ${roomsDetailsHtml}
          </ul>
        </div>

        <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">
          <h4 style="margin: 0 0 8px 0; color: #166534; font-size: 14px;">Consignes et Formalités :</h4>
          <ul style="margin: 0; padding-left: 20px; color: #15803d; font-size: 13px; line-height: 1.5;">
            <li><strong>Assurance et pièces</strong> : Vérifiez la validité de votre attestation responsabilité civile déposée.</li>
            <li><strong>Caution</strong> : Assurez-vous de la conformité du dépôt de garantie convenu.</li>
            <li><strong>État des lieux entrant</strong> : Présentez-vous à l'heure convenue avec l'agent municipal pour la remise des clés.</li>
          </ul>
        </div>

        <p style="font-size: 13px; color: #64748b; line-height: 1.4; border-top: 1px solid #e2e8f0; padding-top: 16px; margin-top: 24px;">
          Vous pouvez à tout moment consulter votre réservation et vos comptes rendus d'état des lieux depuis votre espace usager PubliLoc.
        </p>

        <p style="font-size: 13px; color: #64748b; margin: 0;">
          Cordialement,<br />
          <strong>Le Service Gestion des Salles et Équipements</strong>
        </p>
      </div>
    `;

    await sender.send({
      to: reservation.demandeur.email,
      subject,
      text,
      html,
      metadata: {
        reservationId: reservation.id,
        reference: reservation.reference,
        type: 'RAPPEL_J7',
        targetDate,
      },
    });
  }
}

export const cronService = new CronService();
