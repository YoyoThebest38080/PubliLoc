/**
 * =============================================================================
 * Route API : /api/payment-providers/[id]
 *
 * GET   : Consultation détaillée d'un prestataire (ADMINISTRATEUR)
 * PATCH : Mise à jour de l'activation et configuration (ADMINISTRATEUR)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import {
  paymentProvidersController,
  RouteContext,
} from '@/src/backend/modules/payment-providers/payment-providers.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: RouteContext) {
  return paymentProvidersController.getById(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return paymentProvidersController.patchProvider(req, context);
}
