/**
 * =============================================================================
 * Route API : /api/pdp-providers
 *
 * GET : Consultation du catalogue des plateformes PDP (ADMINISTRATEUR)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { pdpProvidersController } from '@/src/backend/modules/pdp-providers/pdp-providers.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return pdpProvidersController.getAll(req);
}
