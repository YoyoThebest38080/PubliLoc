import { NextRequest } from 'next/server';
import { roomsController } from '@/src/backend/modules/rooms/rooms.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; photoId: string }> };

export async function POST(req: NextRequest, context: Context) {
  return roomsController.setPrimaryPhoto(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return roomsController.setPrimaryPhoto(req, context);
}
