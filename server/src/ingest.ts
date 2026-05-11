// STEP 6 — Ingestion job. Pulls USGS, UPSERTs into Postgres.
//
// The pattern here is the canonical Postgres bulk-UPSERT:
//   INSERT ... VALUES ... ON CONFLICT (id) DO UPDATE SET ...
//
// Why UPSERT instead of INSERT?
//   USGS frequently REVISES events — a quake's magnitude or location
//   can change once human reviewers confirm seismograph readings.
//   Re-ingesting must update the existing row, not error or duplicate.
//
// Why UNNEST instead of one INSERT per row?
//   One INSERT per row = one round trip per row = 200ms × N quakes.
//   UNNEST + array params = one round trip total. For all_week
//   (~5000 quakes) this is the difference between 16 minutes and 1s.
import { pool } from './db.js';
import { fetchFeed, type UsgsFeature } from './usgs.js';

const upsertSql = `
INSERT INTO earthquakes (
  id, magnitude, place, event_time, longitude, latitude, depth_km,
  url, alert, tsunami, type, status, payload
)
SELECT
  unnest($1::text[]),
  unnest($2::real[]),
  unnest($3::text[]),
  unnest($4::timestamptz[]),
  unnest($5::double precision[]),
  unnest($6::double precision[]),
  unnest($7::double precision[]),
  unnest($8::text[]),
  unnest($9::text[]),
  unnest($10::boolean[]),
  unnest($11::text[]),
  unnest($12::text[]),
  unnest($13::jsonb[])
ON CONFLICT (id) DO UPDATE SET
  magnitude  = EXCLUDED.magnitude,
  place      = EXCLUDED.place,
  event_time = EXCLUDED.event_time,
  longitude  = EXCLUDED.longitude,
  latitude   = EXCLUDED.latitude,
  depth_km   = EXCLUDED.depth_km,
  url        = EXCLUDED.url,
  alert      = EXCLUDED.alert,
  tsunami    = EXCLUDED.tsunami,
  type       = EXCLUDED.type,
  status     = EXCLUDED.status,
  payload    = EXCLUDED.payload,
  fetched_at = NOW()
RETURNING (xmax = 0) AS inserted
`;

export const ingestFeed = async (feed: string): Promise<{ total: number; inserted: number; updated: number }> => {
  const features = await fetchFeed(feed);
  if (features.length === 0) {
    return { total: 0, inserted: 0, updated: 0 };
  }

  // Build 13 parallel arrays — one per column. Slightly tedious but
  // it's the price of UNNEST batching. We allocate up-front for clarity.
  const cols = {
    id: [] as string[],
    mag: [] as (number | null)[],
    place: [] as (string | null)[],
    eventTime: [] as Date[],
    lon: [] as number[],
    lat: [] as number[],
    depth: [] as (number | null)[],
    url: [] as (string | null)[],
    alert: [] as (string | null)[],
    tsunami: [] as boolean[],
    type: [] as (string | null)[],
    status: [] as (string | null)[],
    payload: [] as string[],
  };

  for (const f of features) {
    const [lon, lat, depth] = f.geometry?.coordinates ?? [NaN, NaN, NaN];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    cols.id.push(f.id);
    cols.mag.push(f.properties.mag);
    cols.place.push(f.properties.place);
    cols.eventTime.push(new Date(f.properties.time));
    cols.lon.push(lon);
    cols.lat.push(lat);
    cols.depth.push(Number.isFinite(depth) ? depth : null);
    cols.url.push(f.properties.url);
    cols.alert.push(f.properties.alert);
    cols.tsunami.push(f.properties.tsunami === 1);
    cols.type.push(f.properties.type);
    cols.status.push(f.properties.status);
    cols.payload.push(JSON.stringify(f));
  }

  const result = await pool.query<{ inserted: boolean }>(upsertSql, [
    cols.id, cols.mag, cols.place, cols.eventTime, cols.lon, cols.lat,
    cols.depth, cols.url, cols.alert, cols.tsunami, cols.type,
    cols.status, cols.payload,
  ]);

  // RETURNING (xmax = 0) is the standard idiom for "was this row
  // newly inserted (xmax=0) or updated (xmax!=0)". Useful for
  // observability — knowing if the feed is fresh data or revisions.
  const inserted = result.rows.filter((r) => r.inserted).length;
  return { total: result.rowCount ?? 0, inserted, updated: (result.rowCount ?? 0) - inserted };
};

let timer: NodeJS.Timeout | null = null;

export const startIngestionLoop = (intervalMs: number, feed = 'all_hour'): void => {
  // Run once immediately so the DB has fresh data without waiting
  // for the first interval tick.
  const tick = async (): Promise<void> => {
    try {
      const t0 = Date.now();
      const stats = await ingestFeed(feed);
      console.log(
        `[ingest] ${feed}: total=${stats.total} inserted=${stats.inserted} updated=${stats.updated} (${Date.now() - t0}ms)`,
      );
    } catch (err) {
      // Don't kill the loop on a single failure. USGS occasionally
      // 5xx during edge-cache flushes — next tick will recover.
      console.error('[ingest] tick failed:', (err as Error).message);
    }
  };
  void tick();
  timer = setInterval(tick, intervalMs);
};

export const stopIngestionLoop = (): void => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};
