import { NextRequest } from 'next/server';
import { tilesController } from '@/src/backend/modules/tiles/tiles.controller';

export const dynamic = 'force-dynamic';

type Context = {
  params: Promise<{
    z: string;
    x: string;
    y: string;
  }>;
};

export async function GET(req: NextRequest, context: Context) {
  const params = await context.params;
  return tilesController.getTile(req, params);
}
