import { NextRequest } from 'next/server';
import { technicalTasksController } from '@/src/backend/modules/technical-tasks/technical-tasks.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  return technicalTasksController.changeStatus(req, context);
}
