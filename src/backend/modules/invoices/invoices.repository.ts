/**
 * =============================================================================
 * PubliLoc — Module Facturation (Repository PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Atomicité transactionnelle stricte (BEGIN ... COMMIT ... ROLLBACK)
 * - Référence séquentielle incrémentale sans collision via nextval('invoice_reference_seq')
 * - Requêtes préparées paramétrées contre les injections SQL
 * - Jointures optimisées avec les réservations, les usagers et leurs profils
 * =============================================================================
 */

import { getPool, query } from '../../database/pool';
import {
  IInvoicesRepository,
  InvoiceWithDetails,
  CreateInvoiceDto,
  InvoiceQueryFilters,
  InvoiceStatus,
  InvoiceEntity,
} from './invoices.types';
import { NotFoundError } from '../../errors/app-error';

export class InvoicesRepository implements IInvoicesRepository {
  /**
   * Création transactionnelle d'une facture liée à une réservation
   * Génération de la référence séquentielle sans collision : FAC-YYYY-XXXXXX
   */
  async createInvoice(data: CreateInvoiceDto): Promise<InvoiceWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Génération de la référence unique incrémentale dans la transaction
      const seqRes = await client.query<{ nextval: string }>(
        "SELECT nextval('invoice_reference_seq') as nextval;",
      );
      const seqNumber = String(seqRes.rows[0].nextval).padStart(6, '0');
      const currentYear = new Date().getFullYear();
      const reference = `FAC-${currentYear}-${seqNumber}`;

      // 2. Normalisation des dates (format YYYY-MM-DD)
      const dateEmissionStr = data.dateEmission
        ? data.dateEmission.includes('T')
          ? data.dateEmission.split('T')[0]
          : data.dateEmission
        : new Date().toISOString().split('T')[0];

      const dateEcheanceStr = data.dateEcheance.includes('T')
        ? data.dateEcheance.split('T')[0]
        : data.dateEcheance;

      // 3. Insertion de la facture
      const insertRes = await client.query<InvoiceEntity>(
        `
        INSERT INTO invoices (
          reservation_id,
          type_facture,
          reference,
          document_id,
          montant_ht_centimes,
          montant_tva_centimes,
          montant_ttc_centimes,
          statut,
          date_emission,
          date_echeance
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, 'EMISE', $8, $9
        )
        RETURNING *;
        `,
        [
          data.reservationId,
          data.typeFacture,
          reference,
          data.documentId || null,
          data.montantHtCentimes,
          data.montantTvaCentimes,
          data.montantTtcCentimes,
          dateEmissionStr,
          dateEcheanceStr,
        ],
      );

      const createdInvoice = insertRes.rows[0];

      await client.query('COMMIT');

      // 4. Récupération enrichie avec les données de la réservation et du demandeur
      const invoice = await this.getInvoiceById(createdInvoice.id);
      if (!invoice) {
        throw new NotFoundError(`Facture créée [${createdInvoice.id}] introuvable.`);
      }

      return invoice;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Lecture d'une facture par son identifiant unique avec informations de réservation et demandeur
   */
  async getInvoiceById(id: string): Promise<InvoiceWithDetails | null> {
    const res = await query<InvoiceWithDetails>(
      `
      SELECT 
        i.id,
        i.reservation_id,
        i.type_facture,
        i.reference,
        i.document_id,
        i.montant_ht_centimes,
        i.montant_tva_centimes,
        i.montant_ttc_centimes,
        i.statut,
        to_char(i.date_emission, 'YYYY-MM-DD') AS date_emission,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS date_echeance,
        i.date_paiement,
        i.chorus_pro_statut,
        i.chorus_pro_identifiant,
        i.chorus_pro_depot_at,
        i.created_at,
        i.updated_at,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        r.statut AS reservation_statut,
        u.email AS user_email,
        up.prenom AS user_prenom,
        up.nom AS user_nom,
        up.organisation_nom AS user_organisation_nom
      FROM invoices i
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      WHERE i.id = $1;
      `,
      [id],
    );

    return res.rows[0] || null;
  }

  /**
   * Liste des factures d'une réservation donnée
   */
  async getInvoicesByReservationId(reservationId: string): Promise<InvoiceWithDetails[]> {
    const res = await query<InvoiceWithDetails>(
      `
      SELECT 
        i.id,
        i.reservation_id,
        i.type_facture,
        i.reference,
        i.document_id,
        i.montant_ht_centimes,
        i.montant_tva_centimes,
        i.montant_ttc_centimes,
        i.statut,
        to_char(i.date_emission, 'YYYY-MM-DD') AS date_emission,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS date_echeance,
        i.date_paiement,
        i.chorus_pro_statut,
        i.chorus_pro_identifiant,
        i.chorus_pro_depot_at,
        i.created_at,
        i.updated_at,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        r.statut AS reservation_statut,
        u.email AS user_email,
        up.prenom AS user_prenom,
        up.nom AS user_nom,
        up.organisation_nom AS user_organisation_nom
      FROM invoices i
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      WHERE i.reservation_id = $1
      ORDER BY i.created_at DESC;
      `,
      [reservationId],
    );

    return res.rows;
  }

  /**
   * Liste des factures d'un usager (via jointure sur reservations.user_id)
   */
  async getInvoicesByUserId(userId: string): Promise<InvoiceWithDetails[]> {
    const res = await query<InvoiceWithDetails>(
      `
      SELECT 
        i.id,
        i.reservation_id,
        i.type_facture,
        i.reference,
        i.document_id,
        i.montant_ht_centimes,
        i.montant_tva_centimes,
        i.montant_ttc_centimes,
        i.statut,
        to_char(i.date_emission, 'YYYY-MM-DD') AS date_emission,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS date_echeance,
        i.date_paiement,
        i.chorus_pro_statut,
        i.chorus_pro_identifiant,
        i.chorus_pro_depot_at,
        i.created_at,
        i.updated_at,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        r.statut AS reservation_statut,
        u.email AS user_email,
        up.prenom AS user_prenom,
        up.nom AS user_nom,
        up.organisation_nom AS user_organisation_nom
      FROM invoices i
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      WHERE r.user_id = $1
      ORDER BY i.created_at DESC;
      `,
      [userId],
    );

    return res.rows;
  }

  /**
   * Liste globale des factures avec filtres optionnels
   */
  async getAllInvoices(filters?: InvoiceQueryFilters): Promise<InvoiceWithDetails[]> {
    let sql = `
      SELECT 
        i.id,
        i.reservation_id,
        i.type_facture,
        i.reference,
        i.document_id,
        i.montant_ht_centimes,
        i.montant_tva_centimes,
        i.montant_ttc_centimes,
        i.statut,
        to_char(i.date_emission, 'YYYY-MM-DD') AS date_emission,
        to_char(i.date_echeance, 'YYYY-MM-DD') AS date_echeance,
        i.date_paiement,
        i.chorus_pro_statut,
        i.chorus_pro_identifiant,
        i.chorus_pro_depot_at,
        i.created_at,
        i.updated_at,
        r.reference AS reservation_reference,
        r.titre_evenement AS reservation_titre_evenement,
        r.user_id AS reservation_user_id,
        r.statut AS reservation_statut,
        u.email AS user_email,
        up.prenom AS user_prenom,
        up.nom AS user_nom,
        up.organisation_nom AS user_organisation_nom
      FROM invoices i
      JOIN reservations r ON i.reservation_id = r.id
      JOIN users u ON r.user_id = u.id
      LEFT JOIN user_profiles up ON u.id = up.user_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.reservationId) {
      params.push(filters.reservationId);
      sql += ` AND i.reservation_id = $${params.length}`;
    }
    if (filters?.userId) {
      params.push(filters.userId);
      sql += ` AND r.user_id = $${params.length}`;
    }
    if (filters?.statut) {
      params.push(filters.statut);
      sql += ` AND i.statut = $${params.length}`;
    }
    if (filters?.typeFacture) {
      params.push(filters.typeFacture);
      sql += ` AND i.type_facture = $${params.length}`;
    }

    sql += ' ORDER BY i.created_at DESC;';

    const res = await query<InvoiceWithDetails>(sql, params);
    return res.rows;
  }

  /**
   * Mise à jour du statut d'une facture
   */
  async updateInvoiceStatus(id: string, statut: InvoiceStatus): Promise<InvoiceWithDetails> {
    await query(
      `
      UPDATE invoices
      SET statut = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2;
      `,
      [statut, id],
    );

    const updated = await this.getInvoiceById(id);
    if (!updated) {
      throw new NotFoundError(`Facture [${id}] introuvable.`);
    }
    return updated;
  }
}

export const invoicesRepository = new InvoicesRepository();
