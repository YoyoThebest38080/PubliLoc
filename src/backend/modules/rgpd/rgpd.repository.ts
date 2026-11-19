/**
 * =============================================================================
 * PubliLoc — Module RGPD & Rétention des Données (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 17 du RGPD (Droit à l'effacement / Limitation de conservation)
 * =============================================================================
 */

import { query, getPool } from '../../database/pool';
import { logger } from '../../utils/logger';
import {
  AnonymisationExecutionContext,
  IRgpdRepository,
  RgpdRetentionConfig,
  RgpdStats,
} from './rgpd.types';

export class RgpdRepository implements IRgpdRepository {
  /**
   * Lit la durée de conservation paramétrée sur commune_config (singleton id = 1)
   */
  async getRetentionConfig(): Promise<RgpdRetentionConfig> {
    const res = await query<{
      rgpd_duree_conservation_annees: number;
      updated_at: Date;
      updated_by_user_id: string | null;
    }>(
      `SELECT rgpd_duree_conservation_annees, updated_at, updated_by_user_id 
       FROM commune_config 
       WHERE id = 1 
       LIMIT 1;`
    );

    const row = res.rows[0];
    return {
      dureeConservationAnnees: row?.rgpd_duree_conservation_annees ?? 5,
      updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : undefined,
      updatedByUserId: row?.updated_by_user_id ?? null,
    };
  }

  /**
   * Met à jour la durée de rétention en base
   */
  async updateRetentionConfig(
    years: number,
    adminUserId?: string
  ): Promise<RgpdRetentionConfig> {
    const res = await query<{
      rgpd_duree_conservation_annees: number;
      updated_at: Date;
      updated_by_user_id: string | null;
    }>(
      `UPDATE commune_config
       SET rgpd_duree_conservation_annees = $1,
           updated_at = CURRENT_TIMESTAMP,
           updated_by_user_id = $2
       WHERE id = 1
       RETURNING rgpd_duree_conservation_annees, updated_at, updated_by_user_id;`,
      [years, adminUserId || null]
    );

    const row = res.rows[0];
    return {
      dureeConservationAnnees: row?.rgpd_duree_conservation_annees ?? years,
      updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : undefined,
      updatedByUserId: row?.updated_by_user_id ?? null,
    };
  }

  /**
   * Calcule la date limite de conservation (cutoffDate) selon la durée en années
   */
  private computeCutoffDate(retentionYears: number, referenceDate?: Date): Date {
    const base = referenceDate ? new Date(referenceDate) : new Date();
    const cutoff = new Date(base);
    cutoff.setFullYear(cutoff.getFullYear() - retentionYears);
    return cutoff;
  }

  /**
   * Recherche les identifiants d'utilisateurs éligibles à l'anonymisation RGPD :
   * - Rôle citoyen/usager (exclusion des gestionnaires et administrateurs)
   * - Statut non déjà ANONYMISE
   * - Inactivité supérieure au délai de rétention (dernière connexion ou création < cutoff)
   * - Aucune réservation active ou en cours (BROUILLON, EN_ATTENTE_INSTRUCTION, OPTION_TEMPORAIRE, VALIDEE)
   * - Aucune réservation passée récente dont l'activité est plus récente que le délai de rétention
   * - Aucune facture impayée (EMISE, EN_ATTENTE)
   */
  async findEligibleUserIds(
    retentionYears: number,
    referenceDate?: Date
  ): Promise<string[]> {
    const cutoffDate = this.computeCutoffDate(retentionYears, referenceDate);

    const sql = `
      SELECT u.id
      FROM users u
      WHERE u.role_id NOT IN ('ADMINISTRATEUR', 'GESTIONNAIRE')
        AND u.statut != 'ANONYMISE'
        AND COALESCE(u.last_login_at, u.created_at) < $1
        -- Aucune réservation en cours ou future
        AND NOT EXISTS (
          SELECT 1 
          FROM reservations r 
          WHERE r.user_id = u.id 
            AND r.statut IN ('BROUILLON', 'EN_ATTENTE_INSTRUCTION', 'OPTION_TEMPORAIRE', 'VALIDEE')
        )
        -- Aucune réservation récente (dont la fin ou décision est plus récente que cutoffDate)
        AND NOT EXISTS (
          SELECT 1 
          FROM reservations r 
          WHERE r.user_id = u.id 
            AND COALESCE(r.date_decision, r.created_at) >= $1
        )
        -- Aucune facture en souffrance
        AND NOT EXISTS (
          SELECT 1
          FROM reservations r
          JOIN invoices i ON i.reservation_id = r.id
          WHERE r.user_id = u.id
            AND i.statut IN ('EMISE', 'EN_ATTENTE')
        )
      ORDER BY u.created_at ASC;
    `;

    const res = await query<{ id: string }>(sql, [cutoffDate]);
    return res.rows.map((r) => r.id);
  }

  /**
   * Récupère les métriques de statistiques d'anonymisation
   */
  async getStats(retentionYears: number, referenceDate?: Date): Promise<RgpdStats> {
    const cutoffDate = this.computeCutoffDate(retentionYears, referenceDate);

    // 1. Nombre de comptes actifs
    const activeRes = await query<{ count: string }>(
      `SELECT COUNT(*) as count FROM users WHERE statut = 'ACTIF';`
    );
    const comptesActifs = parseInt(activeRes.rows[0]?.count || '0', 10);

    // 2. Nombre de comptes déjà anonymisés
    const anonRes = await query<{ count: string }>(
      `SELECT COUNT(*) as count FROM users WHERE statut = 'ANONYMISE';`
    );
    const comptesAnonymises = parseInt(anonRes.rows[0]?.count || '0', 10);

    // 3. Nombre de comptes éligibles
    const eligibleIds = await this.findEligibleUserIds(retentionYears, referenceDate);
    const comptesEligibles = eligibleIds.length;

    // 4. Date de dernière exécution d'anonymisation
    const auditRes = await query<{ created_at: Date }>(
      `SELECT created_at 
       FROM audit_logs 
       WHERE action = 'ANONYMISATION' 
       ORDER BY created_at DESC 
       LIMIT 1;`
    );
    const derniereExecution = auditRes.rows[0]?.created_at
      ? new Date(auditRes.rows[0].created_at).toISOString()
      : null;

    return {
      dureeConservationAnnees: retentionYears,
      comptesActifs,
      comptesEligibles,
      comptesAnonymises,
      dateLimiteInactivite: cutoffDate.toISOString(),
      derniereExecution,
    };
  }

  /**
   * Exécute l'anonymisation atomique d'un utilisateur éligible :
   * 1. users: email technique, hash/franceconnect NULL, statut 'ANONYMISE', anonymized_at
   * 2. user_profiles: données nominatives et adresses remplacées, justificatif détaché
   * 3. notifications: purge des notifications nominatives
   * 4. documents: purge des justificatifs personnels
   * 5. audit_logs: consignation immuable SANS données personnelles
   * 6. Données comptables et réservations : préservées sans altération
   */
  async anonymizeUser(
    userId: string,
    context: AnonymisationExecutionContext
  ): Promise<boolean> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const anonymizedEmail = `anonymise-${userId}@anonymise.publiloc.local`;

      // 1. Mise à jour de la table users
      const updateUsersRes = await client.query(
        `UPDATE users
         SET email = $1,
             password_hash = NULL,
             franceconnect_sub = NULL,
             statut = 'ANONYMISE',
             anonymized_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND statut != 'ANONYMISE';`,
        [anonymizedEmail, userId]
      );

      if ((updateUsersRes.rowCount ?? 0) === 0) {
        // Déjà anonymisé ou inexistant
        await client.query('ROLLBACK');
        return false;
      }

      // 2. Mise à jour du profil usager (user_profiles)
      await client.query(
        `UPDATE user_profiles
         SET nom = 'Anonyme',
             prenom = 'Utilisateur',
             organisation_nom = NULL,
             numero_siret = NULL,
             telephone = '0000000000',
             adresse_ligne1 = 'Adresse anonymisée',
             adresse_ligne2 = NULL,
             code_postal = '00000',
             ville = 'Ville anonymisée',
             justificatif_domicile_valide = FALSE,
             justificatif_domicile_doc_id = NULL,
             justificatif_domicile_date = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1;`,
        [userId]
      );

      // 3. Purge des notifications personnelles
      await client.query(
        `DELETE FROM notifications WHERE user_id = $1;`,
        [userId]
      );

      // 4. Purge des justificatifs personnels sensibles téléversés
      await client.query(
        `UPDATE documents
         SET statut_verification = 'PURGE',
             metadata = jsonb_set(
               COALESCE(metadata, '{}'::jsonb),
               '{rgpd_purged}',
               'true'::jsonb,
               true
             ),
             updated_at = CURRENT_TIMESTAMP
         WHERE uploader_user_id = $1
           AND type IN ('JUSTIFICATIF_DOMICILE', 'ATTESTATION_ASSURANCE');`,
        [userId]
      );

      // 5. Journalisation d'audit SANS AUCUNE DONNÉE PERSONNELLE
      const auditDetails = {
        modeDeclenchement: context.mode,
        retentionAnnees: context.retentionYears,
        anonymizedAt: new Date().toISOString(),
        userId,
      };

      await client.query(
        `INSERT INTO audit_logs (
           correlation_id,
           user_id,
           ip_address,
           user_agent,
           action,
           entite_type,
           entite_id,
           details,
           created_at
         ) VALUES ($1, $2, $3, $4, 'ANONYMISATION', 'UTILISATEUR', $5, $6, CURRENT_TIMESTAMP);`,
        [
          context.correlationId || null,
          context.adminUserId || null,
          context.ipAddress || '127.0.0.1',
          context.userAgent || 'PubliLoc Core RGPD Service',
          userId,
          JSON.stringify(auditDetails),
        ]
      );

      await client.query('COMMIT');

      logger.info('Compte usager anonymisé conformément au RGPD', {
        context: 'RgpdRepository.anonymizeUser',
        correlationId: context.correlationId || undefined,
        meta: {
          userId,
          mode: context.mode,
        },
      });

      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Échec de la transaction d’anonymisation RGPD pour l’usager', {
        context: 'RgpdRepository.anonymizeUser',
        correlationId: context.correlationId || undefined,
        meta: { userId },
        error: error instanceof Error ? error : new Error(String(error)),
      });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Consigne une modification de configuration administrative dans audit_logs
   */
  async recordConfigAuditLog(params: {
    userId: string | null;
    action: string;
    entiteType: string;
    entiteId: string;
    details: Record<string, unknown>;
    correlationId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<void> {
    await query(
      `INSERT INTO audit_logs (
         correlation_id, user_id, ip_address, user_agent, action, entite_type, entite_id, details, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP);`,
      [
        params.correlationId || null,
        params.userId,
        params.ipAddress || '127.0.0.1',
        params.userAgent || 'PubliLoc API',
        params.action,
        params.entiteType,
        params.entiteId,
        JSON.stringify(params.details),
      ]
    );
  }

  /**
   * Récupère la synthèse comptable et historique de réservation rattachée à un utilisateur
   * Permet de vérifier la préservation des données non identifiantes
   */
  async getUserAccountingSummary(userId: string): Promise<{
    userId: string;
    reservationsCount: number;
    invoicesCount: number;
    paymentsCount: number;
    totalAmountTtcCentimes: number;
    references: string[];
  }> {
    const res = await query<{
      reservations_count: string;
      invoices_count: string;
      payments_count: string;
      total_ttc_centimes: string;
      references: string[] | null;
    }>(
      `SELECT
         COUNT(DISTINCT r.id) as reservations_count,
         COUNT(DISTINCT i.id) as invoices_count,
         COUNT(DISTINCT p.id) as payments_count,
         COALESCE(SUM(r.montant_total_ttc_centimes), 0) as total_ttc_centimes,
         ARRAY_AGG(DISTINCT r.reference) FILTER (WHERE r.reference IS NOT NULL) as references
       FROM users u
       LEFT JOIN reservations r ON r.user_id = u.id
       LEFT JOIN invoices i ON i.reservation_id = r.id
       LEFT JOIN payments p ON p.invoice_id = i.id
       WHERE u.id = $1
       GROUP BY u.id;`,
      [userId]
    );

    const row = res.rows[0];
    return {
      userId,
      reservationsCount: parseInt(row?.reservations_count || '0', 10),
      invoicesCount: parseInt(row?.invoices_count || '0', 10),
      paymentsCount: parseInt(row?.payments_count || '0', 10),
      totalAmountTtcCentimes: parseInt(row?.total_ttc_centimes || '0', 10),
      references: row?.references || [],
    };
  }
}

export const rgpdRepository = new RgpdRepository();
