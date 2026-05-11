export interface Quake {
  id: string;
  magnitude: number | null;
  place: string | null;
  event_time: string;
  longitude: number;
  latitude: number;
  depth_km: number | null;
  url: string | null;
  alert: 'green' | 'yellow' | 'orange' | 'red' | null;
  tsunami: boolean;
  type: string | null;
  status: string | null;
}

export interface QuakeListResponse {
  total: number;
  hours: number;
  minmag: number;
  bbox: [number, number, number, number] | null;
  hits: Quake[];
}

export interface StatsResponse {
  hours: number;
  total: number;
  m45_plus: number;
  tsunami_count: number;
  max_magnitude: number;
  latest_event: string | null;
  histogram: { bucket: number; count: number }[];
}
