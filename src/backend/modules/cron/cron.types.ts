/**
 * =============================================================================
 * PubliLoc — Module Tâches Planifiées / Cron (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 13 : Rappels automatiques J-7
 * =============================================================================
 */

export interface ReservationForRappelJ7 {
  id: string;
  reference: string;
  titre_evenement: string;
  nature_evenement: string;
  statut: string;
  montant_total_ttc_centimes: number;
  caution_totale_centimes: number;
  rappel_j7_envoye_at: Date | null;
  demandeur: {
    id: string;
    email: string;
    prenom: string | null;
    nom: string | null;
  };
  rooms: Array<{
    id: string;
    roomId: string;
    nom: string;
    dateDebut: Date;
    dateFin: Date;
    statutCreneau: string;
  }>;
}

export interface RappelJ7ExecutionOptions {
  /**
   * Date de référence (par défaut : date courante).
   * La date cible calculée sera referenceDate + 7 jours.
   */
  referenceDate?: string | Date;

  /**
   * Date cible explicite au format YYYY-MM-DD.
   * Si fournie, elle surcharge le calcul automatique J+7.
   */
  targetDate?: string;
}

export interface RappelJ7ItemResult {
  reservationId: string;
  reference: string;
  email: string;
  status: 'SENT' | 'SKIPPED_ALREADY_SENT' | 'ERROR';
  error?: string;
}

export interface RappelJ7Summary {
  targetDate: string;
  eligibleReservationsCount: number;
  sentCount: number;
  skippedCount: number;
  errorCount: number;
  reservations: RappelJ7ItemResult[];
}

export interface ICronRepository {
  findReservationsForRappelJ7(targetDateStr: string): Promise<ReservationForRappelJ7[]>;
  markRappelJ7Sent(reservationId: string, sentAt?: Date): Promise<boolean>;
}
