import { NextRequest } from 'next/server';
import { reservationsController } from '@/src/backend/modules/reservations/reservations.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/reservations/revenus
 * Statistiques des recettes de location et des tendances de réservation (Phase 15).
 * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR.
 */
export async function GET(req: NextRequest) {
  return reservationsController.getReservationsRevenus(req);
}
