import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ roomId: string; tariffId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  return tariffsController.getRoomTariffById(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return tariffsController.updateRoomTariff(req, context);
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  return tariffsController.deactivateRoomTariff(req, context);
}
