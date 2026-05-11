# PostgreSQL From Zero — Earthquake Tracker

Day 31 of TechFromZero. A live earthquake tracker built on **PostgreSQL 16**, ingesting the **USGS Earthquake GeoJSON feed** every 60 seconds, with a Vite + React + Leaflet frontend.

UPSERT-by-id idempotent ingestion, bulk array writes via `UNNEST`, btree indexes tuned for time + magnitude + bbox queries, haversine distance in pure SQL, faceted live stats — every Postgres trick you'd actually reach for in production.

---

## Quick start

You need Docker. That's it.

```bash
git clone https://github.com/dev48v/postgresql-from-zero
cd postgresql-from-zero

# 1. Start Postgres + API (migrates + backfills + starts ingest loop)
docker compose up -d

# 2. Run the React client (separate terminal)
npm install --workspace=client
npm run dev:client
# open http://localhost:5173
```

The API listens on `http://localhost:8080`; Vite proxies `/api` to it during dev.

---

## What's in here

```
postgresql-from-zero/
├── server/                Node 22 + TypeScript + Express + pg 8
│   └── src/
│       ├── config.ts       env loading + Render SSL auto-detect
│       ├── db.ts           shared pg Pool + ready gate
│       ├── usgs.ts         USGS GeoJSON feed client
│       ├── ingest.ts       bulk UPSERT via UNNEST + 60s interval loop
│       ├── routes/quakes.ts five endpoints (list, byId, nearby, stats, recent)
│       ├── scripts/migrate.ts schema + indexes (idempotent)
│       └── index.ts        Express bootstrap + healthz/readyz
├── client/                Vite + React 19 + react-leaflet 5
│   └── src/
│       ├── pages/Home.tsx   Leaflet map + filter bar + stats + recent feed
│       ├── pages/Detail.tsx mini map + USGS metadata + raw payload toggle
│       ├── components/QuakeMarker.tsx CircleMarker sized by magnitude
│       ├── components/StatsPanel.tsx zero-dep SVG bar chart
│       └── api.ts            typed fetch wrapper
├── Dockerfile             production multi-stage (Node only — PG separate)
├── docker-compose.yml     local: postgres:16-alpine + api
└── render.yaml            Render Blueprint (managed PG + Docker web)
```

---

## Step-by-step build

Each commit on `main` is one self-contained concept:

1. **Monorepo skeleton** — npm workspaces, `.gitignore`
2. **Server scaffold** — Express + TypeScript + env config
3. **pg Pool + ready gate** — shared client, idle-error guard, `SELECT 1` poll
4. **Schema migration** — `earthquakes` table + composite indexes
5. **USGS GeoJSON client** — typed Feature interface + 10s AbortSignal timeout
6. **Bulk UPSERT ingester** — 13 parallel UNNEST arrays, ON CONFLICT DO UPDATE
7. **Query routes** — list / byId / nearby (haversine) / stats (histogram) / recent
8. **Express bootstrap** — healthz, readyz, async warmup, graceful shutdown
9. **Vite + React + Leaflet client** — router, typed API, CircleMarker map
10. **Detail page + stats panel** — full USGS metadata + SVG histogram
11. **Docker + Compose + render.yaml** — managed PG + Docker web, prod-ready
12. **README** — this file

---

## API reference

| Endpoint | What it does |
|----------|--------------|
| `GET /api/earthquakes?hours=&minmag=&bbox=&limit=` | Filtered list. `bbox` = `west,south,east,north`. |
| `GET /api/earthquakes/:id` | One quake by USGS event id, including raw payload. |
| `GET /api/nearby?lat=&lon=&radius_km=&hours=` | Haversine distance in SQL; sorted closest first. |
| `GET /api/stats?hours=` | Totals + magnitude histogram for the window. |
| `GET /api/recent?limit=` | Latest N quakes regardless of magnitude. |
| `GET /healthz` | Liveness — returns 200 once the process binds its port. |
| `GET /readyz` | Readiness — returns 200 once Postgres is reachable. |

---

## Why these choices

- **`ON CONFLICT (id) DO UPDATE`** — USGS revises quakes (magnitudes refined by human reviewers). Idempotent UPSERT survives re-ingestion and revisions in one statement.
- **UNNEST over per-row INSERT** — One round trip for the whole batch vs N round trips. ~5000-quake backfill: 1 second vs 16 minutes.
- **Composite `(event_time DESC, magnitude DESC)` index** — Satisfies the "last N hours, magnitude ≥ X, sorted recent-first" query from the index alone (no sort step).
- **No PostGIS** — At 50k rows the haversine formula in SQL is fine. PostGIS adds complexity (extension, GiST indexes) you don't need until you're doing polygon intersections.
- **`REAL` not `NUMERIC` for magnitude** — Magnitude has ~2 decimals of precision. REAL is 4 bytes vs NUMERIC's 16; on a 50k-row table that's ~600 KB saved.
- **`payload JSONB`** — Keep the original USGS Feature so we can surface new fields without a schema migration.
- **API binds port immediately, warmup runs async** — Render's port-scan probe times out after 10 min; we don't want a slow PG cold-start to register as a deploy failure.

---

## Deployment

**Frontend** → Vercel. `VITE_API_URL` env var points at the Render backend.

**Backend** → Render free Web (Docker) + Render free managed Postgres. The Blueprint in `render.yaml` provisions both and wires `DATABASE_URL` automatically. The migration runs on every container start (idempotent), then the backfill from `all_week` populates the table, then the 60s polling loop keeps it fresh.

---

## What you'll learn reading this

- The canonical Postgres UPSERT (`INSERT ... ON CONFLICT DO UPDATE`)
- Bulk-loading patterns with `UNNEST` and parallel arrays
- Composite-index design for time-series query shapes
- How to express haversine distance in pure SQL
- pg connection pooling and the idle-error pattern
- How to size a Leaflet `CircleMarker` so a logarithmic scale reads visually
- React URL-state patterns with `useSearchParams` for shareable dashboards
