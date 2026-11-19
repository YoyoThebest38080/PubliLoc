import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  return tariffsController.getSeasonById(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return tariffsController.updateSeason(req, context);
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  return tariffsController.deactivateSeason(req, context);
}
