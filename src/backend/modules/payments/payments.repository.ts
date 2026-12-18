/**
 * =============================================================================
 * PubliLoc — Module Règlements & Paiements (Repository PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Atomicité transactionnelle stricte (BEGIN ... COMMIT ... ROLLBACK)
 * - Verrouillage pessimiste de la facture (SELECT ... FOR UPDATE)
 * - Contrôle strict des plafonds financiers et mise à jour automatique vers 'PAYEE'
 * - Requêtes préparées paramétrées contre les injections SQL
 * - Jointures optimisées avec invoices, reservations, users et profils
 * =============================================================================
 */

import { PoolClient } from 'pg';
import { getPool, query } from '../../database/pool';
import {
  IPaymentsRepository,
  PaymentWithDetails,
  PaymentEntity,
  CreatePaymentDto,
  PaymentQueryFilters,
  InvoiceSummaryForPayment,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
} from './payments.types';
import { BadRequestError, NotFoundError } from '../../errors/app-error';

export class PaymentsRepository implements IPaymentsRepository {
  /**
   * Création transactionnelle d'un règlement lié à une facture
   * Verrouille la facture, vérifie le solde dû, enregistre le paiement
   * et bascule la facture à 'PAYEE' avec 'date_paiement' si le solde est atteint.
   */
  async createPaymentTransaction(
    data: CreatePaymentDto,
    enregistreParUserId: string,
  ): Promise<PaymentWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Verrouillage pessimiste de la ligne facture pour prévenir tout accès concurrent
      const invoiceRes = await client.query<{
        id: string;
        reference: string;
        montant_ttc_centimes: number;
        statut: string;
        reservation_id: string;
      }>(
        `SELECT id, reference, montant_ttc_centimes, statut, reservation_id 
         FROM invoices 
         WHERE id = $1 
         FOR UPDATE;`,
        [data.invoiceId],
      );

      const invoice = invoiceRes.rows[0];
      if (!invoice) {
        throw new NotFoundError(`La facture [${data.invoiceId}] n'existe pas.`);
      }

      // 2. Vérification du statut de la facture (uniquement EMISE ou EN_RETARD)
      if (invoice.statut === 'PAYEE') {
        throw new BadRequestError(
          `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est déjà intégralement réglée (statut "PAYEE").`,
        );
      }
      if (invoice.statut === 'ANNULEE') {
        throw new BadRequestError(
          `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est annulée (statut "ANNULEE").`,
        );
      }
      if (invoice.statut !== 'EMISE' && invoice.statut !== 'EN_RETARD') {
        throw new BadRequestError(
          `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est au statut "${invoice.statut}". Seules les factures au statut "EMISE" ou "EN_RETARD" peuvent recevoir des règlements.`,
        );
      }

      // 3. Contrôle de positivité stricte du montant
      if (data.montantCentimes <= 0) {
        throw new BadRequestError(
          'Le montant du paiement doit être strictement supérieur à 0 centime.',
        );
      }

      // 4. Calcul de la somme des paiements déjà enregistrés au statut 'VALIDE' (hors 'REMBOURSEMENT')
      const sumRes = await client.query<{ total_valide_centimes: string }>(
        `SELECT COALESCE(SUM(montant_centimes), 0) AS total_valide_centimes
         FROM payments
         WHERE invoice_id = $1
           AND statut = 'VALIDE'
           AND type != 'REMBOURSEMENT';`,
        [data.invoiceId],
      );

      const sommeDejaPayee = parseInt(sumRes.rows[0]?.total_valide_centimes || '0', 10);
      const nouveauTotal = sommeDejaPayee + data.montantCentimes;

      // 5. Contrôle de non-dépassement du montant total dû de la facture
      if (nouveauTotal > invoice.montant_ttc_centimes) {
        const soldeRestant = invoice.montant_ttc_centimes - sommeDejaPayee;
        throw new BadRequestError(
          `Le montant du paiement (${data.montantCentimes} cts) excède le solde restant dû (${soldeRestant} cts) pour la facture [${invoice.reference}] dont le montant total est de ${invoice.montant_ttc_centimes} cts.`,
        );
      }

      // 6. Insertion du paiement dans la table `payments`
      const statutPaiement = data.statut || PAYMENT_STATUSES.VALIDE;
      const insertRes = await client.query<PaymentEntity>(
        `INSERT INTO payments (
          invoice_id,
          type,
          moyen_paiement,
          reference_transaction,
          montant_centimes,
          date_paiement,
          statut,
          enregistre_par_user_id
        ) VALUES (
          $1, $2, $3, $4, $5, COALESCE($6::timestamptz, CURRENT_TIMESTAMP), $7, $8
        )
        RETURNING *;`,
        [
          data.invoiceId,
          data.type,
          data.moyenPaiement,
          data.referenceTransaction || null,
          data.montantCentimes,
          data.datePaiement || null,
          statutPaiement,
          enregistreParUserId,
        ],
      );

      const createdPayment = insertRes.rows[0];

      // 7. Mise à jour automatique de la facture vers 'PAYEE' si solde atteint ou dépassé
      // Applicable pour les règlements de type ACOMPTE ou SOLDE avec statut 'VALIDE'
      if (
        statutPaiement === PAYMENT_STATUSES.VALIDE &&
        (data.type === PAYMENT_TYPES.ACOMPTE || data.type === PAYMENT_TYPES.SOLDE) &&
        nouveauTotal >= invoice.montant_ttc_centimes
      ) {
        await client.query(
          `UPDATE invoices
           SET statut = 'PAYEE',
               date_paiement = COALESCE($2::timestamptz, CURRENT_TIMESTAMP),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1;`,
          [data.invoiceId, data.datePaiement || null],
        );
      }

      await client.query('COMMIT');

      // 8. Récupération enrichie du paiement créé avec les métadonnées de facture et réservation
      const paymentWithDetails = await this.getPaymentById(createdPayment.id);
      if (!paymentWithDetails) {
        throw new NotFoundError(`Règlement créé [${createdPayment.id}] introuvable.`);
      }

      return paymentWithDetails;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Lecture d'un paiement par son identifiant avec jointures complètes
   */
  async getPaymentById(id: string): Promise<PaymentWithDetails | null> {
    const res = await query<PaymentWithDetails>(
      `SELECT
        p.id,
        p.invoice_id,
        p.type,
        p.moyen_paiement,
        p.reference_transaction,
        p.montant_centimes,
        p.date_paiement,
        p.statut,
        p.enregistre_par_user_id,
        p.created_at,
        i.reference AS invoice_reference,
        i.statut AS invoice_statut,
        i.montant_ttc_centimes AS invoice_montant_ttc_centimes,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS invoice_date_echeance,
        r.id AS reservation_id,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        u.email AS user_email,
        up.nom AS user_nom,
        up.prenom AS user_prenom,
        gest.email AS enregistre_par_email
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.id
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      LEFT JOIN users gest ON p.enregistre_par_user_id = gest.id
      WHERE p.id = $1;`,
      [id],
    );

    return res.rows[0] || null;
  }

  /**
   * Liste des paiements associés à une facture donnée
   */
  async getPaymentsByInvoiceId(invoiceId: string): Promise<PaymentWithDetails[]> {
    const res = await query<PaymentWithDetails>(
      `SELECT
        p.id,
        p.invoice_id,
        p.type,
        p.moyen_paiement,
        p.reference_transaction,
        p.montant_centimes,
        p.date_paiement,
        p.statut,
        p.enregistre_par_user_id,
        p.created_at,
        i.reference AS invoice_reference,
        i.statut AS invoice_statut,
        i.montant_ttc_centimes AS invoice_montant_ttc_centimes,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS invoice_date_echeance,
        r.id AS reservation_id,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        u.email AS user_email,
        up.nom AS user_nom,
        up.prenom AS user_prenom,
        gest.email AS enregistre_par_email
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.id
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      LEFT JOIN users gest ON p.enregistre_par_user_id = gest.id
      WHERE p.invoice_id = $1
      ORDER BY p.date_paiement DESC, p.created_at DESC;`,
      [invoiceId],
    );

    return res.rows;
  }

  /**
   * Liste globale des paiements avec filtres optionnels
   */
  async getAllPayments(filters?: PaymentQueryFilters): Promise<PaymentWithDetails[]> {
    let sql = `
      SELECT
        p.id,
        p.invoice_id,
        p.type,
        p.moyen_paiement,
        p.reference_transaction,
        p.montant_centimes,
        p.date_paiement,
        p.statut,
        p.enregistre_par_user_id,
        p.created_at,
        i.reference AS invoice_reference,
        i.statut AS invoice_statut,
        i.montant_ttc_centimes AS invoice_montant_ttc_centimes,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS invoice_date_echeance,
        r.id AS reservation_id,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        u.email AS user_email,
        up.nom AS user_nom,
        up.prenom AS user_prenom,
        gest.email AS enregistre_par_email
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.id
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      LEFT JOIN users gest ON p.enregistre_par_user_id = gest.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.invoiceId) {
      params.push(filters.invoiceId);
      sql += ` AND p.invoice_id = $${params.length}`;
    }
    if (filters?.statut) {
      params.push(filters.statut);
      sql += ` AND p.statut = $${params.length}`;
    }
    if (filters?.type) {
      params.push(filters.type);
      sql += ` AND p.type = $${params.length}`;
    }

    sql += ' ORDER BY p.date_paiement DESC, p.created_at DESC;';

    const res = await query<PaymentWithDetails>(sql, params);
    return res.rows;
  }

  /**
   * Récupère le résumé d'une facture pour contrôles préalables
   */
  async getInvoiceSummaryForPayment(
    invoiceId: string,
    client?: PoolClient,
  ): Promise<InvoiceSummaryForPayment | null> {
    const q = client ? client.query.bind(client) : query;
    const res = await q<InvoiceSummaryForPayment>(
      `SELECT
        i.id,
        i.reference,
        i.montant_ttc_centimes,
        i.statut,
        r.id AS reservation_id,
        r.reference AS reservation_reference,
        r.user_id AS reservation_user_id
      FROM invoices i
      JOIN reservations r ON i.reservation_id = r.id
      WHERE i.id = $1;`,
      [invoiceId],
    );

    return res.rows[0] || null;
  }

  /**
   * Récupère la somme des paiements 'VALIDE' (hors 'REMBOURSEMENT') sur une facture
   */
  async getSumValidePaymentsByInvoiceId(invoiceId: string, client?: PoolClient): Promise<number> {
    const q = client ? client.query.bind(client) : query;
    const res = await q<{ total: string }>(
      `SELECT COALESCE(SUM(montant_centimes), 0) AS total
       FROM payments
       WHERE invoice_id = $1
         AND statut = 'VALIDE'
         AND type != 'REMBOURSEMENT';`,
      [invoiceId],
    );

    return parseInt(res.rows[0]?.total || '0', 10);
  }
}

export const paymentsRepository = new PaymentsRepository();
