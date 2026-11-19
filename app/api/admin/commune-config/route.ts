import { NextRequest } from 'next/server';
import { communeController } from '@/src/backend/modules/commune/commune.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/commune-config
 * Consultation de la configuration administrative communale (Réservé ADMINISTRATEUR)
 */
export async function GET(req: NextRequest) {
  return communeController.getAdminConfig(req);
}

/**
 * PATCH /api/admin/commune-config
 * Mise à jour des coordonnées, horaires et textes légaux (Réservé ADMINISTRATEUR)
 */
export async function PATCH(req: NextRequest) {
  return communeController.updateAdminConfig(req);
}
