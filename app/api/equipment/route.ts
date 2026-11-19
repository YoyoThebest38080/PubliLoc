import { NextRequest } from 'next/server';
import { equipmentController } from '@/src/backend/modules/equipment/equipment.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return equipmentController.getEquipment(req);
}

export async function POST(req: NextRequest) {
  return equipmentController.createEquipment(req);
}
