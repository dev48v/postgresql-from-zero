// STEP 9b — Live stats panel. Polls /api/stats and draws a tiny SVG
// bar chart of the magnitude histogram. Zero charting deps — for a
// 0-to-9 bucket histogram, hand-rolled SVG is ~30 lines vs a 100KB
// chart library.
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { StatsResponse } from '../types';

interface Props {
  hours: number;
}

export const StatsPanel = ({ hours }: Props) => {
  const [stats, setStats] = useState<StatsResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const tick = (): void => {
      api
        .stats(hours, controller.signal)
        .then(setStats)
        .catch((err: unknown) => {
          if ((err as Error).name === 'AbortError') return;
          // Soft-fail: a single stats poll failure just shows stale data.
        });
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [hours]);

  if (!stats) return <div className="muted stats-loading">Loading stats…</div>;

  const maxBucket = Math.max(1, ...stats.histogram.map((b) => b.count));
  const buckets = Array.from({ length: 8 }, (_, i) => {
    const found = stats.histogram.find((b) => b.bucket === i);
    return { bucket: i, count: found?.count ?? 0 };
  });

  return (
    <div className="stats">
      <div className="stat-grid">
        <Stat label="Total" value={stats.total.toLocaleString()} />
        <Stat label="M4.5+" value={stats.m45_plus.toLocaleString()} accent />
        <Stat label="Tsunami flags" value={stats.tsunami_count.toLocaleString()} />
        <Stat label="Max magnitude" value={stats.max_magnitude.toFixed(1)} />
      </div>
      <div className="histogram-title">Magnitude histogram (M0 – M7+)</div>
      <svg viewBox="0 0 320 90" className="histogram" preserveAspectRatio="xMidYMid meet">
        {buckets.map((b, i) => {
          const w = 36;
          const x = i * (w + 4) + 4;
          const h = (b.count / maxBucket) * 70;
          return (
            <g key={b.bucket}>
              <rect
                x={x}
                y={80 - h}
                width={w}
                height={h}
                rx={3}
                fill="#06b6d4"
                opacity={0.7}
              />
              <text x={x + w / 2} y={88} textAnchor="middle" className="hist-label">
                M{b.bucket}
              </text>
              <text x={x + w / 2} y={80 - h - 4} textAnchor="middle" className="hist-count">
                {b.count > 0 ? b.count : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const Stat = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={`stat ${accent ? 'stat-accent' : ''}`}>
    <div className="stat-value">{value}</div>
    <div className="stat-label">{label}</div>
  </div>
);
