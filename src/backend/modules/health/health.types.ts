export interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  version: string;
  services: {
    api: {
      status: 'up' | 'down';
    };
    database: {
      status: 'up' | 'down' | 'unreachable' | 'degraded';
      latencyMs?: number;
      type: 'PostgreSQL';
      error?: string;
    };
    cache: {
      status: 'ready' | 'degraded';
      type: string;
    };
    queue: {
      status: 'ready';
      type: string;
    };
  };
  system: {
    nodeVersion: string;
    memoryUsageMb: {
      rss: number;
      heapTotal: number;
      heapUsed: number;
    };
  };
}
