// STEP 4 — Migration runner. ONE migration here; in a bigger app you'd
// reach for a real tool (knex, drizzle-kit, node-pg-migrate). For a
// learning project, a hand-rolled `CREATE TABLE IF NOT EXISTS` is
// honest about what's happening.
//
// Schema design choices:
//   - `id` = the USGS event id (TEXT). Reusing their id makes our
//     bulk UPSERT idempotent — re-ingesting the same feed never
//     creates duplicates.
//   - `magnitude REAL` not NUMERIC: magnitude is a measurement with
//     ~2 decimals of precision; REAL is 4 bytes vs NUMERIC's 16.
//   - `time TIMESTAMPTZ`: USGS publishes ms-epoch; we convert to
//     timestamptz so range queries use a proper btree index.
//   - `longitude / latitude / depth_km` as DOUBLE PRECISION because
//     we'll be doing trig math (haversine) on them.
//   - `payload JSONB` keeps the original USGS feature so we can
//     surface extra fields without a schema migration.
import { pool, waitForReady } from '../db.js';

const sql = `
CREATE TABLE IF NOT EXISTS earthquakes (
  id          TEXT        PRIMARY KEY,
  magnitude   REAL,
  place       TEXT,
  event_time  TIMESTAMPTZ NOT NULL,
  longitude   DOUBLE PRECISION NOT NULL,
  latitude    DOUBLE PRECISION NOT NULL,
  depth_km    DOUBLE PRECISION,
  url         TEXT,
  alert       TEXT,
  tsunami     BOOLEAN     NOT NULL DEFAULT FALSE,
  type        TEXT,
  status      TEXT,
  payload     JSONB       NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The two most common query shapes:
--   "give me everything from the last N hours, magnitude > X"
--   "give me everything in this bbox, magnitude > X"
-- Both filter by event_time + magnitude. A composite btree on those
-- two columns lets Postgres satisfy WHERE + ORDER BY from the index
-- alone, no sort step needed.
CREATE INDEX IF NOT EXISTS earthquakes_time_mag_idx
  ON earthquakes (event_time DESC, magnitude DESC);

-- Bbox queries scan latitude + longitude together. A composite index
-- (lat, lon) is fine for our scale (~50k rows max) — we don't need
-- GiST or PostGIS here. Postgres can use a btree range scan on the
-- leading column and filter on the trailing one.
CREATE INDEX IF NOT EXISTS earthquakes_lat_lon_idx
  ON earthquakes (latitude, longitude);
`;

const run = async (): Promise<void> => {
  console.log(`Connecting to ${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':***@')}`);
  await waitForReady();
  await pool.query(sql);
  console.log('Schema applied (earthquakes table + indexes).');
  await pool.end();
};

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
