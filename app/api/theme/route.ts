import { NextRequest } from 'next/server';
import { themeController } from '@/src/backend/modules/theme/theme.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return themeController.getTheme(req);
}

export async function PATCH(req: NextRequest) {
  return themeController.updateTheme(req);
}

export async function POST(req: NextRequest) {
  return themeController.createTheme(req);
}

export async function DELETE(req: NextRequest) {
  const idFromQuery = req.nextUrl.searchParams.get('id') || req.nextUrl.searchParams.get('themeId');
  if (idFromQuery) {
    return themeController.deleteCustomTheme(req, idFromQuery);
  }
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    // no body
  }
  const id = body?.id || body?.themeId;
  return themeController.deleteCustomTheme(req, id);
}
