import { NextRequest, NextResponse } from 'next/server';
import { tariffsController } from '@/src/backend/modules/tariffs/tariffs.controller';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'MISSING_ROOM_ID',
        message:
          'Veuillez spécifier l’identifiant de la salle dans l’URL : /api/tariffs/rooms/:roomId',
      },
    },
    { status: 400 },
  );
}

export async function POST(req: NextRequest) {
  return tariffsController.createRoomTariff(req);
}
