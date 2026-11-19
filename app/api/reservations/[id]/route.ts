import { NextRequest } from 'next/server';
import { reservationsController } from '@/src/backend/modules/reservations/reservations.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return reservationsController.getReservationById(req, context);
}
