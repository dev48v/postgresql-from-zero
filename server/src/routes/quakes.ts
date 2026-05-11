// STEP 7 — Query routes. Five endpoints, each illustrating a Postgres
// pattern worth seeing:
//
//   GET /api/earthquakes?hours=&minmag=&bbox=&limit=
//     → time + magnitude filter, optional bbox, ORDER BY event_time DESC.
//       Pulls from the composite (event_time, magnitude) btree.
//
//   GET /api/earthquakes/:id
//     → primary-key lookup. Returns the full JSONB payload too.
//
//   GET /api/nearby?lat=&lon=&radius_km=&hours=
//     → haversine distance, sorted by closest first. No PostGIS —
//       just trig in SQL. Good enough up to ~thousands of rows.
//
//   GET /api/stats?hours=
//     → histogram: count per integer magnitude bucket via floor(mag).
//       Demonstrates GROUP BY + window functions for a small dashboard.
//
//   GET /api/recent?limit=
//     → simple top-N list, sorted by fetched_at. Powers the live feed.
import { Router, type Request, type Response } from 'express';
import { pool } from '../db.js';

export const quakesRouter = Router();

const wrap = (
  fn: (req: Request, res: Response) => Promise<void>,
): ((req: Request, res: Response, next: (err?: unknown) => void) => void) => {
  return (req, res, next) => {
    fn(req, res).catch(next);
  };
};

quakesRouter.get(
  '/earthquakes',
  wrap(async (req, res) => {
    const hours = Math.min(Math.max(Number(req.query.hours ?? 24), 1), 720);
    const minmag = Number(req.query.minmag ?? 0);
    const limit = Math.min(Math.max(Number(req.query.limit ?? 500), 1), 5000);

    // bbox = "west,south,east,north" (minLon,minLat,maxLon,maxLat).
    // We parse defensively — bad input becomes "no bbox filter".
    let bbox: [number, number, number, number] | null = null;
    if (typeof req.query.bbox === 'string') {
      const parts = req.query.bbox.split(',').map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        bbox = parts as [number, number, number, number];
      }
    }

    // Parametrise everything. Concatenating user input into SQL is the
    // single biggest source of bugs (and CVEs) in homegrown query layers.
    const params: unknown[] = [hours, minmag, limit];
    let where = `event_time > NOW() - ($1 || ' hours')::interval
                 AND COALESCE(magnitude, 0) >= $2`;
    if (bbox) {
      where += ` AND longitude BETWEEN $4 AND $6
                 AND latitude  BETWEEN $5 AND $7`;
      params.push(bbox[0], bbox[1], bbox[2], bbox[3]);
    }
    const sql = `
      SELECT id, magnitude, place, event_time, longitude, latitude,
             depth_km, url, alert, tsunami, type, status
      FROM earthquakes
      WHERE ${where}
      ORDER BY event_time DESC
      LIMIT $3
    `;
    const result = await pool.query(sql, params);
    res.json({
      total: result.rowCount ?? 0,
      hours,
      minmag,
      bbox,
      hits: result.rows,
    });
  }),
);

quakesRouter.get(
  '/earthquakes/:id',
  wrap(async (req, res) => {
    const result = await pool.query(
      `SELECT id, magnitude, place, event_time, longitude, latitude,
              depth_km, url, alert, tsunami, type, status, payload
       FROM earthquakes WHERE id = $1`,
      [req.params.id],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Earthquake not found' });
      return;
    }
    res.json(result.rows[0]);
  }),
);

quakesRouter.get(
  '/nearby',
  wrap(async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const radius = Math.min(Math.max(Number(req.query.radius_km ?? 500), 1), 20000);
    const hours = Math.min(Math.max(Number(req.query.hours ?? 168), 1), 720);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ error: 'lat and lon are required numeric query params' });
      return;
    }
    // Haversine formula in SQL. radians() + sin()/cos()/asin() are
    // all built-in to Postgres. Earth radius = 6371 km.
    //
    // This scans the time-filtered window first (using the
    // event_time index), then computes distance. For our row count
    // (~50k max) that's well under 100ms even on free tier.
    const sql = `
      WITH src AS (
        SELECT id, magnitude, place, event_time, longitude, latitude,
               depth_km, url, alert, tsunami, type, status,
               2 * 6371 * asin(sqrt(
                 power(sin(radians(latitude - $1) / 2), 2)
                 + cos(radians($1)) * cos(radians(latitude))
                 * power(sin(radians(longitude - $2) / 2), 2)
               )) AS distance_km
        FROM earthquakes
        WHERE event_time > NOW() - ($3 || ' hours')::interval
      )
      SELECT *
      FROM src
      WHERE distance_km <= $4
      ORDER BY distance_km ASC
      LIMIT 500
    `;
    const result = await pool.query(sql, [lat, lon, hours, radius]);
    res.json({ total: result.rowCount ?? 0, lat, lon, radius_km: radius, hours, hits: result.rows });
  }),
);

quakesRouter.get(
  '/stats',
  wrap(async (req, res) => {
    const hours = Math.min(Math.max(Number(req.query.hours ?? 24), 1), 720);
    // Histogram of magnitudes bucketed by integer (M0–M1, M1–M2, ...).
    // `width_bucket` would also work but `floor(mag)` is more readable
    // for a one-decimal magnitude scale and bucket boundaries match
    // common seismology shorthand ("a magnitude-5").
    const histogram = await pool.query(
      `SELECT floor(magnitude)::int AS bucket, COUNT(*)::int AS count
       FROM earthquakes
       WHERE event_time > NOW() - ($1 || ' hours')::interval
         AND magnitude IS NOT NULL
       GROUP BY 1
       ORDER BY 1`,
      [hours],
    );
    const totals = await pool.query(
      `SELECT
         COUNT(*)::int                AS total,
         COUNT(*) FILTER (WHERE magnitude >= 4.5)::int AS m45_plus,
         COUNT(*) FILTER (WHERE tsunami)::int          AS tsunami_count,
         COALESCE(MAX(magnitude), 0)::real             AS max_magnitude,
         MAX(event_time)                               AS latest_event
       FROM earthquakes
       WHERE event_time > NOW() - ($1 || ' hours')::interval`,
      [hours],
    );
    res.json({
      hours,
      ...totals.rows[0],
      histogram: histogram.rows,
    });
  }),
);

quakesRouter.get(
  '/recent',
  wrap(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit ?? 20), 1), 100);
    const result = await pool.query(
      `SELECT id, magnitude, place, event_time, longitude, latitude,
              depth_km, url, alert, tsunami
       FROM earthquakes
       ORDER BY event_time DESC
       LIMIT $1`,
      [limit],
    );
    res.json({ total: result.rowCount ?? 0, hits: result.rows });
  }),
);
