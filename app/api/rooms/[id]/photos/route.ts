import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return roomsController.getRoomPhotos(req, context);
}

export async function POST(req: NextRequest, context: Context) {
  return roomsController.addRoomPhoto(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return roomsController.reorderPhotos(req, context);
}
