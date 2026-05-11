// STEP 5 — USGS GeoJSON client.
//
// USGS publishes earthquake feeds as GeoJSON FeatureCollections at:
//   https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/<feed>.geojson
//
// Feeds: all_hour, all_day, all_week, all_month, plus filtered
// variants (significant_, m4.5_, etc). We use all_hour for live polls
// and a one-time backfill from all_week on cold start.
//
// Each Feature has:
//   id              — USGS event id (e.g. "us7000nxxx")
//   properties.mag  — magnitude (number | null)
//   properties.place
//   properties.time — ms epoch
//   properties.url
//   properties.alert — "green"|"yellow"|"orange"|"red"|null
//   properties.tsunami — 0|1
//   properties.type — usually "earthquake"
//   properties.status — "reviewed"|"automatic"
//   geometry.coordinates = [longitude, latitude, depth_km]
//
// Two non-obvious bits:
//   - `mag` can be null on tiny events. We keep them as null rather
//     than coerce to 0 — null is meaningful (USGS hasn't assigned one).
//   - `coordinates[2]` can be negative (depth above sea level, e.g.
//     volcanic events). We store as-is.
import { config } from './config.js';

export interface UsgsFeature {
  id: string;
  properties: {
    mag: number | null;
    place: string | null;
    time: number;
    url: string | null;
    alert: 'green' | 'yellow' | 'orange' | 'red' | null;
    tsunami: 0 | 1;
    type: string | null;
    status: string | null;
  };
  geometry: {
    coordinates: [number, number, number];
  };
}

interface UsgsFeed {
  features: UsgsFeature[];
}

export const fetchFeed = async (feed: string): Promise<UsgsFeature[]> => {
  const url = `${config.usgsBase}/${feed}.geojson`;
  // 10s timeout — USGS occasionally hangs during edge-cache cutovers.
  // AbortSignal.timeout is Node 20+; we run Node 22 so this is safe.
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`usgs ${res.status} ${res.statusText} ${url}`);
  }
  const data = (await res.json()) as UsgsFeed;
  return data.features ?? [];
};
