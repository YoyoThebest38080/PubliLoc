import { NextRequest } from 'next/server';
import { payfipController } from '@/src/backend/modules/payments/payfip.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return payfipController.handleNotification(req);
}

export async function GET(req: NextRequest) {
  return payfipController.handleNotification(req);
}
