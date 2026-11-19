/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Repository)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Persistence sécurisée PostgreSQL de l'historique des dépôts
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  ChorusProTransmissionEntity,
  ChorusProInvoiceStatus,
} from './chorus-pro.types';

export type { ChorusProTransmissionEntity };

export interface IChorusProRepository {
  createTransmission(data: {
    invoiceId: string;
    numeroFacture: string;
    identifiantFactureCpp?: string | null;
    statut: ChorusProInvoiceStatus;
    motifRejet?: string | null;
    codeRetourChorus?: string | null;
    xmlFacturx?: string | null;
    reponseBrute?: Record<string, unknown> | null;
    transmisParUserId?: string | null;
    dateDepot?: Date | null;
  }): Promise<ChorusProTransmissionEntity>;

  updateTransmission(
    id: string,
    data: {
      identifiantFactureCpp?: string | null;
      statut?: ChorusProInvoiceStatus;
      motifRejet?: string | null;
      codeRetourChorus?: string | null;
      reponseBrute?: Record<string, unknown> | null;
      derniereSynchroAt?: Date | null;
    }
  ): Promise<ChorusProTransmissionEntity | null>;

  getLatestTransmissionByInvoiceId(
    invoiceId: string
  ): Promise<ChorusProTransmissionEntity | null>;

  getTransmissionById(id: string): Promise<ChorusProTransmissionEntity | null>;

  getAllTransmissionsByInvoiceId(
    invoiceId: string
  ): Promise<ChorusProTransmissionEntity[]>;

  updateInvoiceChorusStatus(
    invoiceId: string,
    statut: ChorusProInvoiceStatus,
    identifiantFactureCpp?: string | null,
    dateDepot?: Date | null
  ): Promise<void>;
}

export class ChorusProRepository implements IChorusProRepository {
  async createTransmission(data: {
    invoiceId: string;
    numeroFacture: string;
    identifiantFactureCpp?: string | null;
    statut: ChorusProInvoiceStatus;
    motifRejet?: string | null;
    codeRetourChorus?: string | null;
    xmlFacturx?: string | null;
    reponseBrute?: Record<string, unknown> | null;
    transmisParUserId?: string | null;
    dateDepot?: Date | null;
  }): Promise<ChorusProTransmissionEntity> {
    const res = await query<ChorusProTransmissionEntity>(
      `INSERT INTO chorus_pro_transmissions (
        invoice_id,
        numero_facture,
        identifiant_facture_cpp,
        statut,
        motif_rejet,
        code_retour_chorus,
        xml_facturx,
        reponse_brute,
        transmis_par_user_id,
        date_depot,
        derniere_synchro_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)
      RETURNING *;`,
      [
        data.invoiceId,
        data.numeroFacture,
        data.identifiantFactureCpp ?? null,
        data.statut,
        data.motifRejet ?? null,
        data.codeRetourChorus ?? null,
        data.xmlFacturx ?? null,
        data.reponseBrute ? JSON.stringify(data.reponseBrute) : null,
        data.transmisParUserId ?? null,
        data.dateDepot ?? null,
      ]
    );

    return res.rows[0];
  }

  async updateTransmission(
    id: string,
    data: {
      identifiantFactureCpp?: string | null;
      statut?: ChorusProInvoiceStatus;
      motifRejet?: string | null;
      codeRetourChorus?: string | null;
      reponseBrute?: Record<string, unknown> | null;
      derniereSynchroAt?: Date | null;
    }
  ): Promise<ChorusProTransmissionEntity | null> {
    const fields: string[] = ['updated_at = CURRENT_TIMESTAMP'];
    const params: unknown[] = [id];
    let idx = 2;

    if (data.identifiantFactureCpp !== undefined) {
      fields.push(`identifiant_facture_cpp = $${idx++}`);
      params.push(data.identifiantFactureCpp);
    }
    if (data.statut !== undefined) {
      fields.push(`statut = $${idx++}`);
      params.push(data.statut);
    }
    if (data.motifRejet !== undefined) {
      fields.push(`motif_rejet = $${idx++}`);
      params.push(data.motifRejet);
    }
    if (data.codeRetourChorus !== undefined) {
      fields.push(`code_retour_chorus = $${idx++}`);
      params.push(data.codeRetourChorus);
    }
    if (data.reponseBrute !== undefined) {
      fields.push(`reponse_brute = $${idx++}`);
      params.push(data.reponseBrute ? JSON.stringify(data.reponseBrute) : null);
    }
    if (data.derniereSynchroAt !== undefined) {
      fields.push(`derniere_synchro_at = $${idx++}`);
      params.push(data.derniereSynchroAt);
    }

    const res = await query<ChorusProTransmissionEntity>(
      `UPDATE chorus_pro_transmissions
       SET ${fields.join(', ')}
       WHERE id = $1
       RETURNING *;`,
      params
    );

    return res.rows[0] || null;
  }

  async getLatestTransmissionByInvoiceId(
    invoiceId: string
  ): Promise<ChorusProTransmissionEntity | null> {
    const res = await query<ChorusProTransmissionEntity>(
      `SELECT * FROM chorus_pro_transmissions
       WHERE invoice_id = $1
       ORDER BY created_at DESC
       LIMIT 1;`,
      [invoiceId]
    );

    return res.rows[0] || null;
  }

  async getTransmissionById(
    id: string
  ): Promise<ChorusProTransmissionEntity | null> {
    const res = await query<ChorusProTransmissionEntity>(
      `SELECT * FROM chorus_pro_transmissions WHERE id = $1;`,
      [id]
    );

    return res.rows[0] || null;
  }

  async getAllTransmissionsByInvoiceId(
    invoiceId: string
  ): Promise<ChorusProTransmissionEntity[]> {
    const res = await query<ChorusProTransmissionEntity>(
      `SELECT * FROM chorus_pro_transmissions
       WHERE invoice_id = $1
       ORDER BY created_at DESC;`,
      [invoiceId]
    );

    return res.rows;
  }

  async updateInvoiceChorusStatus(
    invoiceId: string,
    statut: ChorusProInvoiceStatus,
    identifiantFactureCpp?: string | null,
    dateDepot?: Date | null
  ): Promise<void> {
    const fields: string[] = [`chorus_pro_statut = $2`, `updated_at = CURRENT_TIMESTAMP`];
    const params: unknown[] = [invoiceId, statut];
    let idx = 3;

    if (identifiantFactureCpp !== undefined) {
      fields.push(`chorus_pro_identifiant = $${idx++}`);
      params.push(identifiantFactureCpp);
    }
    if (dateDepot !== undefined) {
      fields.push(`chorus_pro_depot_at = $${idx++}`);
      params.push(dateDepot);
    }

    await query(
      `UPDATE invoices
       SET ${fields.join(', ')}
       WHERE id = $1;`,
      params
    );
  }
}

export const chorusProRepository = new ChorusProRepository();
