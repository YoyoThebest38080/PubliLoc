import { NextRequest } from 'next/server';
import { technicalTasksController } from '@/src/backend/modules/technical-tasks/technical-tasks.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return technicalTasksController.getAllTasks(req);
}

export async function POST(req: NextRequest) {
  return technicalTasksController.createTask(req);
}
