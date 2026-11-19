import { NextRequest } from 'next/server';
import { tilesController } from '@/src/backend/modules/tiles/tiles.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return tilesController.purgeCache(req);
}

export async function GET(req: NextRequest) {
  return tilesController.getStats(req);
}
