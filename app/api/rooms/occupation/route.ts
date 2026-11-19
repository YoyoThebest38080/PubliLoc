import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/rooms/occupation
 * Consultation du taux d'occupation des salles communales
 * Réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
 */
export async function GET(req: NextRequest) {
  return roomsController.getRoomsOccupation(req);
}
