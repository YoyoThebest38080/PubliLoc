/**
 * =============================================================================
 * PubliLoc — Route API : Politique de Rétention RGPD (/api/admin/rgpd)
 *
 * GET   /api/admin/rgpd : Consultation stats & durée de rétention (requireAdministrateur)
 * PATCH /api/admin/rgpd : Mise à jour de la durée de rétention (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { rgpdController } from '@/src/backend/modules/rgpd';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return rgpdController.getStats(req);
}

export async function PATCH(req: NextRequest) {
  return rgpdController.updateConfig(req);
}
