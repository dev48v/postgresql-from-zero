// STEP 9a — Leaflet marker, sized + coloured by magnitude.
//
// We use a <CircleMarker> instead of an icon-based <Marker> because:
//   1. Radius scales with magnitude — visually communicates severity
//      without legends getting in the way.
//   2. No PNG asset shipping — react-leaflet's default marker icons
//      fight with Vite's asset handling (broken images by default).
//   3. CircleMarker has constant pixel size at any zoom, so dense
//      areas (Pacific Ring of Fire) still show individual quakes.
import { CircleMarker, Popup } from 'react-leaflet';
import { Link } from 'react-router-dom';
import type { Quake } from '../types';

interface Props {
  quake: Quake;
}

const colorFor = (mag: number | null): string => {
  if (mag === null) return '#64748b';
  if (mag >= 6) return '#ef4444';
  if (mag >= 5) return '#f97316';
  if (mag >= 4) return '#f59e0b';
  if (mag >= 3) return '#a3e635';
  if (mag >= 2) return '#22d3ee';
  return '#64748b';
};

// Radius grows exponentially with magnitude — earthquakes' energy
// release does too (Mercalli scale is logarithmic). Mapping that
// onto a linear pixel radius would make M2 invisible next to M6.
const radiusFor = (mag: number | null): number => {
  if (mag === null) return 3;
  return Math.max(3, Math.pow(1.6, mag));
};

export const QuakeMarker = ({ quake }: Props) => (
  <CircleMarker
    center={[quake.latitude, quake.longitude]}
    radius={radiusFor(quake.magnitude)}
    pathOptions={{
      color: colorFor(quake.magnitude),
      fillColor: colorFor(quake.magnitude),
      fillOpacity: 0.55,
      weight: 1.5,
    }}
  >
    <Popup>
      <div className="popup">
        <div className="popup-mag">M {quake.magnitude?.toFixed(1) ?? '—'}</div>
        <div className="popup-place">{quake.place ?? 'Unknown location'}</div>
        <div className="popup-meta">
          {new Date(quake.event_time).toUTCString()}
          {quake.depth_km !== null && ` · depth ${quake.depth_km.toFixed(1)} km`}
        </div>
        <Link to={`/quake/${quake.id}`} className="popup-link">
          Details →
        </Link>
      </div>
    </Popup>
  </CircleMarker>
);
