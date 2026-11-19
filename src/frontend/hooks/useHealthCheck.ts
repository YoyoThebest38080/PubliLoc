'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api-client';
import { HealthCheckResponse } from '../../backend/modules/health/health.types';

export interface HealthState {
  loading: boolean;
  data: HealthCheckResponse | null;
  error: string | null;
  latency: number | null;
  lastChecked: Date | null;
}

export function useHealthCheck() {
  const [retryCount, setRetryCount] = useState(0);
  const [state, setState] = useState<HealthState>({
    loading: true,
    data: null,
    error: null,
    latency: null,
    lastChecked: null,
  });

  const refetch = useCallback(() => {
    setState(prev => ({ ...prev, loading: true, error: null }));
    setRetryCount(c => c + 1);
  }, []);

  useEffect(() => {
    let isCurrent = true;
    const start = performance.now();

    apiClient
      .get<HealthCheckResponse>('/api/health')
      .then(res => {
        if (!isCurrent) return;
        const elapsed = Math.round(performance.now() - start);

        if (res.success && res.data) {
          setState({
            loading: false,
            data: res.data,
            error: null,
            latency: elapsed,
            lastChecked: new Date(),
          });
        } else {
          setState({
            loading: false,
            data: null,
            error: res.error?.message || 'Erreur lors du health check',
            latency: elapsed,
            lastChecked: new Date(),
          });
        }
      })
      .catch((err: unknown) => {
        if (!isCurrent) return;
        const elapsed = Math.round(performance.now() - start);
        setState({
          loading: false,
          data: null,
          error: err instanceof Error ? err.message : 'Erreur réseau',
          latency: elapsed,
          lastChecked: new Date(),
        });
      });

    return () => {
      isCurrent = false;
    };
  }, [retryCount]);

  return { ...state, refetch };
}
