// STEP 10 — Home page. Leaflet map + filter bar + stats panel + recent list.
//
// URL state again drives everything (?hours=&minmag=) so a link to a
// "last 24h, M4.5+" view is shareable.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import { api, ApiError } from '../api';
import { QuakeMarker } from '../components/QuakeMarker';
import { StatsPanel } from '../components/StatsPanel';
import type { QuakeListResponse } from '../types';

const HOUR_OPTIONS = [1, 6, 24, 72, 168, 720];

export const Home = () => {
  const [params, setParams] = useSearchParams();
  const hours = Number(params.get('hours') ?? 24);
  const minmag = Number(params.get('minmag') ?? 2.5);

  const [data, setData] = useState<QuakeListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api
      .list({ hours, minmag, limit: 2000 }, controller.signal)
      .then(setData)
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof ApiError ? err.message : 'Failed to load earthquakes');
      });
    // Re-poll every 60s so the map updates with new quakes.
    const id = setInterval(() => {
      api
        .list({ hours, minmag, limit: 2000 })
        .then(setData)
        .catch(() => {
          // Silent on intermittent failure — UI already has previous data.
        });
    }, 60_000);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [hours, minmag]);

  const setParam = (key: string, value: string): void => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: false });
  };

  const recent = useMemo(() => (data?.hits ?? []).slice(0, 8), [data]);

  return (
    <div className="home">
      <div className="filter-bar">
        <div className="filter-group">
          <label>Window</label>
          <div className="filter-pills">
            {HOUR_OPTIONS.map((h) => (
              <button
                key={h}
                onClick={() => setParam('hours', String(h))}
                className={hours === h ? 'pill-btn active' : 'pill-btn'}
                type="button"
              >
                {h < 24 ? `${h}h` : `${h / 24}d`}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <label>Min magnitude: <strong>{minmag.toFixed(1)}</strong></label>
          <input
            type="range"
            min={0}
            max={7}
            step={0.5}
            value={minmag}
            onChange={(e) => setParam('minmag', e.target.value)}
          />
        </div>
        <div className="filter-meta">
          {data && (
            <>
              <strong>{data.total}</strong> events
              {data.total === 2000 && <span className="muted"> (cap)</span>}
            </>
          )}
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="layout">
        <div className="map-wrap">
          <MapContainer
            center={[20, 0]}
            zoom={2}
            scrollWheelZoom
            className="map"
            worldCopyJump
          >
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://carto.com">CARTO</a> &copy; OpenStreetMap'
              subdomains="abcd"
            />
            <MapAutoFit hits={data?.hits ?? []} />
            {(data?.hits ?? []).map((q) => (
              <QuakeMarker key={q.id} quake={q} />
            ))}
          </MapContainer>
        </div>

        <aside className="sidebar">
          <StatsPanel hours={hours} />
          <h3 className="recent-title">Recent events</h3>
          <ul className="recent-list">
            {recent.map((q) => (
              <li key={q.id}>
                <Link to={`/quake/${q.id}`} className="recent-link">
                  <span
                    className="recent-mag"
                    style={{ background: magColor(q.magnitude) }}
                  >
                    M {q.magnitude?.toFixed(1) ?? '—'}
                  </span>
                  <span className="recent-place">{q.place ?? 'Unknown'}</span>
                  <span className="recent-time">{relTime(q.event_time)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
};

const magColor = (mag: number | null): string => {
  if (mag === null) return '#475569';
  if (mag >= 6) return '#ef4444';
  if (mag >= 5) return '#f97316';
  if (mag >= 4) return '#f59e0b';
  if (mag >= 3) return '#84cc16';
  if (mag >= 2) return '#06b6d4';
  return '#475569';
};

const relTime = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

interface FitProps {
  hits: { latitude: number; longitude: number }[];
}

// Re-fits the map bounds when the result set changes, but only on
// significant set changes (first load) — avoids constant zoom thrash
// every 60s poll. Skips when there are no hits or only one (would
// produce nonsensical zoom-to-point).
const MapAutoFit = ({ hits }: FitProps) => {
  const map = useMap();
  useEffect(() => {
    if (hits.length < 2) return;
    // Only fit on the FIRST data arrival, not on every refresh.
    // Without this guard, the user can't pan/zoom without it
    // snapping back two seconds later.
    const alreadyMoved = (map.getZoom() ?? 0) > 2;
    if (alreadyMoved) return;
    const bounds = hits.map((h) => [h.latitude, h.longitude] as [number, number]);
    map.fitBounds(bounds, { padding: [40, 40] });
    // We intentionally exclude `map` from deps — it's stable from useMap().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits.length]);
  return null;
};
