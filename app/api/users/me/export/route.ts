import { NextRequest } from 'next/server';
import { authController } from '@/src/backend/modules/auth/auth.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/users/me/export
 * Droit d'accès et de portabilité RGPD (Articles 15 & 20)
 * Export consolidé des données personnelles de l'usager authentifié
 */
export async function GET(req: NextRequest) {
  return authController.exportMe(req);
}
