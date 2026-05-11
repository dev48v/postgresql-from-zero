// Detail page for a single quake. Mini map + all USGS metadata +
// raw JSON payload toggle.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet';
import { api, ApiError } from '../api';
import type { Quake } from '../types';

export const Detail = () => {
  const { id } = useParams<{ id: string }>();
  const [quake, setQuake] = useState<(Quake & { payload?: unknown }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPayload, setShowPayload] = useState(false);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setError(null);
    api
      .byId(id, controller.signal)
      .then(setQuake)
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof ApiError ? err.message : 'Failed to load earthquake');
      });
    return () => controller.abort();
  }, [id]);

  if (error) return <div className="error">{error}</div>;
  if (!quake) return <div className="muted detail-loading">Loading…</div>;

  return (
    <article className="detail">
      <Link to="/" className="detail-back">
        ← Back to map
      </Link>
      <div className="detail-header">
        <span className="detail-mag">M {quake.magnitude?.toFixed(1) ?? '—'}</span>
        <h1>{quake.place ?? 'Unknown location'}</h1>
        <div className="detail-time">{new Date(quake.event_time).toUTCString()}</div>
      </div>

      <div className="detail-map-wrap">
        <MapContainer
          center={[quake.latitude, quake.longitude]}
          zoom={5}
          scrollWheelZoom={false}
          className="detail-map"
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://carto.com">CARTO</a> &copy; OpenStreetMap'
            subdomains="abcd"
          />
          <CircleMarker
            center={[quake.latitude, quake.longitude]}
            radius={Math.max(8, (quake.magnitude ?? 1) * 4)}
            pathOptions={{ color: '#06b6d4', fillColor: '#06b6d4', fillOpacity: 0.5 }}
          />
        </MapContainer>
      </div>

      <dl className="detail-meta-grid">
        <dt>Coordinates</dt>
        <dd>{quake.latitude.toFixed(4)}, {quake.longitude.toFixed(4)}</dd>

        <dt>Depth</dt>
        <dd>{quake.depth_km !== null ? `${quake.depth_km.toFixed(1)} km` : '—'}</dd>

        <dt>Type</dt>
        <dd>{quake.type ?? '—'}</dd>

        <dt>Status</dt>
        <dd>{quake.status ?? '—'}</dd>

        <dt>USGS alert</dt>
        <dd>
          {quake.alert ? (
            <span className={`pill pill-${quake.alert}`}>{quake.alert}</span>
          ) : '—'}
        </dd>

        <dt>Tsunami flag</dt>
        <dd>{quake.tsunami ? 'Yes' : 'No'}</dd>

        <dt>USGS event id</dt>
        <dd><code>{quake.id}</code></dd>

        {quake.url && (
          <>
            <dt>USGS page</dt>
            <dd>
              <a href={quake.url} target="_blank" rel="noreferrer noopener">
                {quake.url} ↗
              </a>
            </dd>
          </>
        )}
      </dl>

      <button
        className="payload-toggle"
        onClick={() => setShowPayload((v) => !v)}
        type="button"
      >
        {showPayload ? 'Hide' : 'Show'} raw USGS payload
      </button>
      {showPayload && (
        <pre className="payload-json">
          {JSON.stringify(quake.payload, null, 2)}
        </pre>
      )}
    </article>
  );
};
