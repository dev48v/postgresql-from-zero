// STEP 2 — Centralised env. Fail fast on boot if a required var is
// missing so we never silently fall back to wrong defaults in prod.
const required = (key: string, fallback?: string): string => {
  const value = process.env[key] ?? fallback;
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
};

// DATABASE_URL: standard libpq connection URL. Format:
//   postgres://user:pass@host:port/dbname
// Render injects this automatically when you attach the managed
// Postgres add-on; local docker-compose provides the same URL.
const databaseUrl = required(
  'DATABASE_URL',
  'postgres://earthquake:earthquake@localhost:5432/earthquake',
);

export const config = {
  port: Number(process.env.PORT ?? 8080),
  databaseUrl,
  // SSL needed for Render managed Postgres (sslmode=require), not for
  // local docker. We auto-detect: any non-localhost host gets TLS on.
  pgSsl: !/localhost|127\.0\.0\.1/.test(databaseUrl),
  // USGS GeoJSON feed base — append all_hour.geojson, all_day.geojson,
  // all_week.geojson, all_month.geojson.
  usgsBase: process.env.USGS_BASE
    ?? 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary',
  // How often to poll USGS for new quakes. Default 60s — USGS publishes
  // updates roughly every minute.
  ingestIntervalMs: Number(process.env.INGEST_INTERVAL_MS ?? 60_000),
  // First-boot backfill: pull this feed once on startup so the DB is
  // not empty. all_month gives ~10–15k records, all_week ~3–5k.
  ingestBackfillFeed: process.env.INGEST_BACKFILL_FEED ?? 'all_week',
  // CORS: empty array = allow any origin (dev convenience).
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
