import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; photoId: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  return roomsController.updateRoomPhoto(req, context);
}

export async function DELETE(req: NextRequest, context: Context) {
  return roomsController.deleteRoomPhoto(req, context);
}
