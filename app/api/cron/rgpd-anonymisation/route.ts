/**
 * =============================================================================
 * PubliLoc — Route API : Cron Déclenchement Automatique Anonymisation RGPD
 *
 * POST /api/cron/rgpd-anonymisation : Déclenchement automatique planifié
 * Sécurisé par jeton partagé CRON_SECRET en en-tête HTTP
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { rgpdController } from '@/src/backend/modules/rgpd';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return rgpdController.handleCronAnonymisation(req);
}
