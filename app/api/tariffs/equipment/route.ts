import { NextRequest, NextResponse } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'MISSING_EQUIPMENT_ID',
        message:
          'Veuillez spécifier l’identifiant du matériel dans l’URL : /api/tariffs/equipment/:equipmentId',
      },
    },
    { status: 400 },
  );
}

export async function POST(req: NextRequest) {
  return tariffsController.createEquipmentTariff(req);
}
