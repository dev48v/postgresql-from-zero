// STEP 3 — Shared pg connection pool + readiness gate.
//
// Three things worth knowing about node-postgres pools:
//
// 1. ALWAYS reuse the same pool. Constructing a new Pool per request
//    burns TCP handshakes; the pool exists exactly to avoid that.
//
// 2. The default max is 10 connections. Render's free Postgres caps
//    you at ~95 concurrent connections shared across ALL clients, so
//    a 10-conn cap per server instance leaves room for psql/admins.
//
// 3. `pool.on('error', ...)` is mandatory in long-running servers.
//    Without it, a backend-side disconnect (e.g. a dropped Render
//    network blip) becomes an uncaught EventEmitter error and
//    crashes the process.
import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (err) => {
  // Don't crash — the pool reconnects on next acquire. Just surface.
  console.error('[pg] idle client error:', err.message);
});

export const waitForReady = async (timeoutMs = 60_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      // `SELECT 1` is the cheapest possible ping — single int, no
      // table access, no plan cache pollution.
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }
  throw new Error(
    `Postgres not ready within ${timeoutMs}ms: ${(lastError as Error)?.message}`,
  );
};
