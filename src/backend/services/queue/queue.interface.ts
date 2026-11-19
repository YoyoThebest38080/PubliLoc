export interface JobOptions {
  delayMs?: number;
  attempts?: number;
  priority?: number;
}

export interface Job<T = unknown> {
  id: string;
  name: string;
  data: T;
  createdAt: Date;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface IQueueService {
  enqueue<T>(jobName: string, data: T, options?: JobOptions): Promise<string>;
  process<T>(jobName: string, handler: (data: T) => Promise<void>): void;
}
