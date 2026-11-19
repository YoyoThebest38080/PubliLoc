/**
 * =============================================================================
 * Route API : /api/payment-providers
 *
 * GET : Consultation du catalogue des prestataires de paiement (ADMINISTRATEUR)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { paymentProvidersController } from '@/src/backend/modules/payment-providers/payment-providers.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return paymentProvidersController.getAll(req);
}
