import { NextRequest } from 'next/server';
import { documentsController } from '@/src/backend/modules/documents/documents.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return documentsController.downloadDocument(req, context);
}
