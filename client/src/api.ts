// Tiny typed fetch wrapper. Same pattern as Day 30: centralise base
// URL + AbortController + uniform error shape so React code stays clean.
import type { QuakeListResponse, Quake, StatsResponse } from './types';

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const request = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, { signal });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Not JSON — fall through with the status-line message.
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
};

export const api = {
  list: (
    params: { hours?: number; minmag?: number; limit?: number },
    signal?: AbortSignal,
  ) => {
    const q = new URLSearchParams();
    if (params.hours) q.set('hours', String(params.hours));
    if (params.minmag !== undefined) q.set('minmag', String(params.minmag));
    if (params.limit) q.set('limit', String(params.limit));
    return request<QuakeListResponse>(`/api/earthquakes?${q}`, signal);
  },
  byId: (id: string, signal?: AbortSignal) =>
    request<Quake & { payload: unknown }>(`/api/earthquakes/${encodeURIComponent(id)}`, signal),
  stats: (hours: number, signal?: AbortSignal) =>
    request<StatsResponse>(`/api/stats?hours=${hours}`, signal),
  recent: (limit: number, signal?: AbortSignal) =>
    request<{ total: number; hits: Quake[] }>(`/api/recent?limit=${limit}`, signal),
};
