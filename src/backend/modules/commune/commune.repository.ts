/**
 * =============================================================================
 * PubliLoc — Module Configuration Communale & Contenus Légaux (Repository)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès strict à la table singleton commune_config (id = 1) et audit_logs
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  CommuneConfigEntity,
  OpeningHoursSlot,
  UpdateCommuneConfigInput,
} from './commune.types';

export interface AuditLogParams {
  action: string;
  entiteType: string;
  entiteId: string;
  userId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export class CommuneRepository {
  /**
   * Récupère la configuration singleton de la collectivité
   */
  async getConfig(): Promise<CommuneConfigEntity> {
    const res = await query<CommuneConfigEntity>(
      `SELECT
         id,
         nom_commune,
         code_postal,
         siret,
         adresse,
         telephone,
         email_contact,
         logo_doc_id,
         active_theme_id,
         delai_min_reservation_jours,
         delai_annulation_sans_frais_jours,
         duree_validite_option_heures,
         rgpd_duree_conservation_annees,
         reglement_general_doc_id,
         conditions_generales_texte,
         mentions_legales_texte,
         COALESCE(horaires_accueil, '[]'::jsonb) AS horaires_accueil,
         horaires_remarques,
         donnees_personnelles_texte,
         accessibilite_texte,
         COALESCE(accessibilite_statut, 'partiellement_conforme') AS accessibilite_statut
       FROM commune_config
       WHERE id = 1;`
    );

    if (res.rows.length === 0) {
      throw new Error('Configuration communale introuvable (id = 1).');
    }

    const row = res.rows[0];
    // S'assurer que horaires_accueil est bien un array en mémoire
    if (typeof row.horaires_accueil === 'string') {
      try {
        row.horaires_accueil = JSON.parse(row.horaires_accueil);
      } catch {
        row.horaires_accueil = [];
      }
    }

    return row;
  }

  /**
   * Met à jour les champs de la configuration communale
   */
  async updateConfig(input: UpdateCommuneConfigInput): Promise<CommuneConfigEntity> {
    const updates: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (input.nomCommune !== undefined) {
      updates.push(`nom_commune = $${idx++}`);
      values.push(input.nomCommune.trim());
    }
    if (input.codePostal !== undefined) {
      updates.push(`code_postal = $${idx++}`);
      values.push(input.codePostal.trim());
    }
    if (input.siret !== undefined) {
      updates.push(`siret = $${idx++}`);
      values.push(input.siret.trim());
    }
    if (input.adresse !== undefined) {
      updates.push(`adresse = $${idx++}`);
      values.push(input.adresse.trim());
    }
    if (input.telephone !== undefined) {
      updates.push(`telephone = $${idx++}`);
      values.push(input.telephone.trim());
    }
    if (input.emailContact !== undefined) {
      updates.push(`email_contact = $${idx++}`);
      values.push(input.emailContact.trim());
    }
    if (input.horairesAccueil !== undefined) {
      updates.push(`horaires_accueil = $${idx++}::jsonb`);
      values.push(JSON.stringify(input.horairesAccueil));
    }
    if (input.horairesRemarques !== undefined) {
      updates.push(`horaires_remarques = $${idx++}`);
      values.push(input.horairesRemarques.trim());
    }
    if (input.mentionsLegalesTexte !== undefined) {
      updates.push(`mentions_legales_texte = $${idx++}`);
      values.push(input.mentionsLegalesTexte);
    }
    if (input.donneesPersonnellesTexte !== undefined) {
      updates.push(`donnees_personnelles_texte = $${idx++}`);
      values.push(input.donneesPersonnellesTexte);
    }
    if (input.accessibiliteTexte !== undefined) {
      updates.push(`accessibilite_texte = $${idx++}`);
      values.push(input.accessibiliteTexte);
    }
    if (input.accessibiliteStatut !== undefined) {
      updates.push(`accessibilite_statut = $${idx++}`);
      values.push(input.accessibiliteStatut);
    }
    if (input.conditionsGeneralesTexte !== undefined) {
      updates.push(`conditions_generales_texte = $${idx++}`);
      values.push(input.conditionsGeneralesTexte);
    }
    if (input.reglementGeneralDocId !== undefined) {
      updates.push(`reglement_general_doc_id = $${idx++}`);
      values.push(input.reglementGeneralDocId);
    }

    if (updates.length > 0) {
      const sql = `UPDATE commune_config SET ${updates.join(', ')} WHERE id = 1;`;
      await query(sql, values);
    }

    return this.getConfig();
  }

  /**
   * Enregistre l'action administrative dans la table audit_logs
   */
  async recordAuditLog(params: AuditLogParams): Promise<void> {
    await query(
      `INSERT INTO audit_logs (
         action, entite_type, entite_id, user_id, details, ip_address, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        params.action,
        params.entiteType,
        params.entiteId,
        params.userId,
        JSON.stringify(params.details),
        params.ipAddress || '127.0.0.1',
        params.userAgent || 'PubliLoc API',
      ]
    );
  }
}

export const communeRepository = new CommuneRepository();
