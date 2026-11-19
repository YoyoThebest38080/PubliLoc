/**
 * =============================================================================
 * PubliLoc — Module RGPD & Rétention des Données (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 17 du RGPD (Droit à l'effacement / Limitation de conservation)
 * =============================================================================
 */

export interface RgpdRetentionConfig {
  dureeConservationAnnees: number;
  updatedAt?: string;
  updatedByUserId?: string | null;
}

export interface RgpdStats {
  dureeConservationAnnees: number;
  comptesActifs: number;
  comptesEligibles: number;
  comptesAnonymises: number;
  dateLimiteInactivite: string;
  derniereExecution: string | null;
}

export interface AnonymisationItemResult {
  userId: string;
  success: boolean;
  error?: string;
}

export interface RgpdAnonymisationResult {
  totalEligibles: number;
  totalAnonymises: number;
  totalErreurs: number;
  mode: 'AUTOMATIQUE' | 'MANUEL';
  executedAt: string;
  retentionAnnees: number;
  dateLimiteInactivite: string;
  details: AnonymisationItemResult[];
}

export interface AnonymisationExecutionContext {
  mode: 'AUTOMATIQUE' | 'MANUEL';
  retentionYears: number;
  adminUserId?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  referenceDate?: Date;
}

export interface IRgpdRepository {
  getRetentionConfig(): Promise<RgpdRetentionConfig>;
  updateRetentionConfig(years: number, adminUserId?: string): Promise<RgpdRetentionConfig>;
  getStats(retentionYears: number, referenceDate?: Date): Promise<RgpdStats>;
  findEligibleUserIds(retentionYears: number, referenceDate?: Date): Promise<string[]>;
  anonymizeUser(userId: string, context: AnonymisationExecutionContext): Promise<boolean>;
  recordConfigAuditLog(params: {
    userId: string | null;
    action: string;
    entiteType: string;
    entiteId: string;
    details: Record<string, unknown>;
    correlationId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<void>;
  getUserAccountingSummary(userId: string): Promise<{
    userId: string;
    reservationsCount: number;
    invoicesCount: number;
    paymentsCount: number;
    totalAmountTtcCentimes: number;
    references: string[];
  }>;
}
