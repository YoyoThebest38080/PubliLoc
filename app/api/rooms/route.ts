import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return roomsController.getRooms(req);
}

export async function POST(req: NextRequest) {
  return roomsController.createRoom(req);
}
