import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ equipmentId: string; tariffId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  return tariffsController.getEquipmentTariffById(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return tariffsController.updateEquipmentTariff(req, context);
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  return tariffsController.deactivateEquipmentTariff(req, context);
}
