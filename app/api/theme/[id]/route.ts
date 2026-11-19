import { NextRequest } from 'next/server';
import { themeController } from '@/src/backend/modules/theme/theme.controller';

export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return themeController.updateCustomTheme(req, id);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return themeController.updateCustomTheme(req, id);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return themeController.deleteCustomTheme(req, id);
}
