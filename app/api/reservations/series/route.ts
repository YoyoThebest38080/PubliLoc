import { NextRequest } from 'next/server';
import { reservationsController } from '@/src/backend/modules/reservations/reservations.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return reservationsController.createSeries(req);
}

export async function GET(req: NextRequest) {
  return reservationsController.getUserSeries(req);
}
