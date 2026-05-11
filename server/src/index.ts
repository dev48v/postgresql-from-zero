// STEP 8 — Express bootstrap. Wires routes, CORS, healthchecks,
// ingestion loop, and graceful shutdown together.
//
// Lifecycle on startup:
//   1. Build the Express app (sync, fast).
//   2. Bind the HTTP listener immediately so /healthz responds to
//      Render's port-scan probe even while Postgres is still warming.
//   3. In the background, wait for Postgres, run any missing
//      migrations, do the cold-start backfill, then start the
//      periodic ingestion loop.
import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import { config } from './config.js';
import { pool, waitForReady } from './db.js';
import { quakesRouter } from './routes/quakes.js';
import { ingestFeed, startIngestionLoop, stopIngestionLoop } from './ingest.js';

const app = express();

app.use(
  cors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : true,
  }),
);
app.use(express.json());

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

let pgReady = false;
app.get('/readyz', async (_req, res) => {
  if (!pgReady) {
    res.status(503).json({ status: 'pending', reason: 'postgres not ready' });
    return;
  }
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', postgres: true });
  } catch {
    res.status(503).json({ status: 'degraded', postgres: false });
  }
});

app.use('/api', quakesRouter);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
};
app.use(errorHandler);

const server = app.listen(config.port, () => {
  console.log(`API listening on port ${config.port}`);
});

// Background warm-up: wait for PG, then backfill once, then start
// the recurring ingestion loop. Failures here are logged but don't
// kill the process — the operator can restart PG and /readyz will flip.
const warmup = async (): Promise<void> => {
  await waitForReady();
  pgReady = true;
  console.log('Postgres ready');

  try {
    console.log(`[ingest] cold-start backfill from ${config.ingestBackfillFeed}...`);
    const stats = await ingestFeed(config.ingestBackfillFeed);
    console.log(
      `[ingest] backfill done: total=${stats.total} inserted=${stats.inserted} updated=${stats.updated}`,
    );
  } catch (err) {
    console.error('[ingest] backfill failed:', (err as Error).message);
  }

  startIngestionLoop(config.ingestIntervalMs);
};

warmup().catch((err) => {
  console.error('Warmup failed:', err.message);
});

const shutdown = (signal: string): void => {
  console.log(`Received ${signal}, closing server`);
  stopIngestionLoop();
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
