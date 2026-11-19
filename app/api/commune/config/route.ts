import { NextRequest } from 'next/server';
import { communeController } from '@/src/backend/modules/commune/commune.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/commune/config
 * Consultation publique des coordonnées institutionnelles, horaires et textes légaux
 */
export async function GET(req: NextRequest) {
  return communeController.getPublicConfig(req);
}
