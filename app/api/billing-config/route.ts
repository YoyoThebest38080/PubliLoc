/**
 * =============================================================================
 * PubliLoc — Route API : Configuration Facturation & Paiement (/api/billing-config)
 *
 * GET   /api/billing-config : Consultation (requireAdministrateur)
 * PATCH /api/billing-config : Mise à jour partielle (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { billingConfigController } from '@/src/backend/modules/billing-config/billing-config.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return billingConfigController.getConfig(req);
}

export async function PATCH(req: NextRequest) {
  return billingConfigController.updateConfig(req);
}
