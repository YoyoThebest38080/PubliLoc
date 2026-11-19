import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return roomsController.getRoomById(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return roomsController.updateRoom(req, context);
}

export async function DELETE(req: NextRequest, context: Context) {
  return roomsController.deactivateRoom(req, context);
}
