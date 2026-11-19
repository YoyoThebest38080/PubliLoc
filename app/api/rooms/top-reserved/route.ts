import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

/**
 * GET /api/rooms/top-reserved
 * Top des salles communales les plus réservées sur une période donnée.
 * Réservé exclusivement au profil ADMINISTRATEUR.
 */
export async function GET(req: NextRequest) {
  return roomsController.getTopReservedRooms(req);
}
