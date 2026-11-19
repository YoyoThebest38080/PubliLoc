/**
 * =============================================================================
 * Route API : /api/pdp-providers/[id]
 *
 * GET   : Consultation détaillée d'une plateforme PDP (ADMINISTRATEUR)
 * PATCH : Mise à jour de l'activation et configuration (ADMINISTRATEUR)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import {
  pdpProvidersController,
  RouteContext,
} from '@/src/backend/modules/pdp-providers/pdp-providers.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: RouteContext) {
  return pdpProvidersController.getById(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return pdpProvidersController.patchProvider(req, context);
}
