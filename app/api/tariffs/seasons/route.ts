import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return tariffsController.getSeasons(req);
}

export async function POST(req: NextRequest) {
  return tariffsController.createSeason(req);
}
