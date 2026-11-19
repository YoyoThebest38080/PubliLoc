import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return tariffsController.getRoomTariffsBatch(req);
}
