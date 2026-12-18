/**
 * =============================================================================
 * PubliLoc — Module Tâches Planifiées / Cron (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 13 : Rappels automatiques J-7
 *
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * Source de vérité : table reservations & reservation_rooms
 * =============================================================================
 */

import { query } from '../../database/pool';
import { ICronRepository, ReservationForRappelJ7 } from './cron.types';

export class CronRepository implements ICronRepository {
  constructor(private dbQuery: typeof query = query) {}

  /**
   * Recherche les réservations au statut VALIDEE dont un créneau démarre à la date cible
   * (J-7 par rapport au jour de l'événement) et n'ayant pas encore reçu de rappel.
   */
  async findReservationsForRappelJ7(targetDateStr: string): Promise<ReservationForRappelJ7[]> {
    const reservationsRes = await this.dbQuery<{
      id: string;
      reference: string;
      titre_evenement: string;
      nature_evenement: string;
      statut: string;
      montant_total_ttc_centimes: number;
      caution_totale_centimes: number;
      rappel_j7_envoye_at: Date | null;
      user_id: string;
      user_email: string;
      user_prenom: string | null;
      user_nom: string | null;
    }>(
      `
      SELECT DISTINCT
        r.id,
        r.reference,
        r.titre_evenement,
        r.nature_evenement,
        r.statut,
        r.montant_total_ttc_centimes,
        r.caution_totale_centimes,
        r.rappel_j7_envoye_at,
        u.id AS user_id,
        u.email AS user_email,
        u.prenom AS user_prenom,
        u.nom AS user_nom
      FROM reservations r
      JOIN users u ON u.id = r.user_id
      JOIN reservation_rooms rr ON rr.reservation_id = r.id
      WHERE r.statut = 'VALIDEE'
        AND r.rappel_j7_envoye_at IS NULL
        AND rr.statut_creneau = 'CONFIRME'
        AND (
          DATE(rr.date_debut) = $1::date
          OR DATE(rr.date_debut AT TIME ZONE 'Europe/Paris') = $1::date
        )
      ORDER BY r.id ASC;
      `,
      [targetDateStr],
    );

    if (reservationsRes.rows.length === 0) {
      return [];
    }

    const reservationIds = reservationsRes.rows.map(r => r.id);

    const roomsRes = await this.dbQuery<{
      id: string;
      reservation_id: string;
      room_id: string;
      date_debut: Date;
      date_fin: Date;
      statut_creneau: string;
      room_nom: string | null;
    }>(
      `
      SELECT
        rr.id,
        rr.reservation_id,
        rr.room_id,
        rr.date_debut,
        rr.date_fin,
        rr.statut_creneau,
        ro.nom AS room_nom
      FROM reservation_rooms rr
      LEFT JOIN rooms ro ON ro.id = rr.room_id
      WHERE rr.reservation_id = ANY($1::uuid[])
        AND rr.statut_creneau = 'CONFIRME'
      ORDER BY rr.date_debut ASC;
      `,
      [reservationIds],
    );

    const roomsByReservationId = new Map<
      string,
      Array<{
        id: string;
        roomId: string;
        nom: string;
        dateDebut: Date;
        dateFin: Date;
        statutCreneau: string;
      }>
    >();

    for (const row of roomsRes.rows) {
      const list = roomsByReservationId.get(row.reservation_id) || [];
      list.push({
        id: row.id,
        roomId: row.room_id,
        nom: row.room_nom || 'Salle municipale',
        dateDebut: new Date(row.date_debut),
        dateFin: new Date(row.date_fin),
        statutCreneau: row.statut_creneau,
      });
      roomsByReservationId.set(row.reservation_id, list);
    }

    return reservationsRes.rows.map(row => ({
      id: row.id,
      reference: row.reference,
      titre_evenement: row.titre_evenement,
      nature_evenement: row.nature_evenement,
      statut: row.statut,
      montant_total_ttc_centimes: Number(row.montant_total_ttc_centimes || 0),
      caution_totale_centimes: Number(row.caution_totale_centimes || 0),
      rappel_j7_envoye_at: row.rappel_j7_envoye_at ? new Date(row.rappel_j7_envoye_at) : null,
      demandeur: {
        id: row.user_id,
        email: row.user_email,
        prenom: row.user_prenom,
        nom: row.user_nom,
      },
      rooms: roomsByReservationId.get(row.id) || [],
    }));
  }

  /**
   * Marque atomiquement le rappel J-7 comme envoyé.
   * Retourne true si la mise à jour a été effectuée, false si déjà marqué (idempotence).
   */
  async markRappelJ7Sent(reservationId: string, sentAt: Date = new Date()): Promise<boolean> {
    const res = await this.dbQuery<{ id: string }>(
      `
      UPDATE reservations
      SET rappel_j7_envoye_at = $2, updated_at = NOW()
      WHERE id = $1 AND rappel_j7_envoye_at IS NULL
      RETURNING id;
      `,
      [reservationId, sentAt],
    );

    return res.rows.length > 0;
  }
}
