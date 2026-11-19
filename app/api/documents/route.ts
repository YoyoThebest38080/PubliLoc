import { NextRequest } from 'next/server';
import { documentsController } from '@/src/backend/modules/documents/documents.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return documentsController.getDocuments(req);
}

export async function POST(req: NextRequest) {
  return documentsController.createDocument(req);
}
