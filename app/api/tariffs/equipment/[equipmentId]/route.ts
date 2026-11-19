import { NextRequest } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ equipmentId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  return tariffsController.getEquipmentTariffs(req, context);
}
