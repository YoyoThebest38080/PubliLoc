import { NextRequest } from 'next/server';
import { reservationsController } from '@/src/backend/modules/reservations/reservations.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  return reservationsController.cloturerReservation(req, context);
}

export async function POST(req: NextRequest, context: Context) {
  return reservationsController.cloturerReservation(req, context);
}
