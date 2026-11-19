/**
 * =============================================================================
 * PubliLoc — Route API : Déclenchement Manuel Anonymisation RGPD (/api/admin/rgpd/anonymisation)
 *
 * POST /api/admin/rgpd/anonymisation : Déclenchement manuel forcé (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { rgpdController } from '@/src/backend/modules/rgpd';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return rgpdController.handleManualAnonymisation(req);
}
