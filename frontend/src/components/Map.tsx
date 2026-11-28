import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { RouteOut } from '../lib/types'

export interface MapHospital { id: number; name: string; lat: number; lon: number; rank?: number; confirmed?: boolean }
export interface MapRoute { id: string; primary: boolean; fallback: boolean; coords: [number, number][] } // coords are [lat, lon]
type LL = [number, number]

/** GeoJSON LineString is [lon, lat]; Leaflet wants [lat, lon]. direct_line from the backend is already [lat, lon]. */
export function toMapRoute(r: RouteOut): MapRoute | null {
  if (r.geometry?.coordinates?.length) return { id: r.id, primary: r.is_primary, fallback: false, coords: r.geometry.coordinates.map(([lon, lat]) => [lat, lon] as LL) }
  if (r.direct_line?.length) return { id: r.id, primary: r.is_primary, fallback: true, coords: r.direct_line.map(([lat, lon]) => [lat, lon] as LL) }
  return null
}

const patientIcon = L.divIcon({ className: 'gh-pin', iconSize: [28, 28], iconAnchor: [14, 14],
  html: `<span style="position:relative;display:block;width:28px;height:28px"><span style="position:absolute;inset:0;border-radius:50%;background:#3b82f6;opacity:.25"></span><span style="position:absolute;inset:7px;border-radius:50%;background:#1d4ed8;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span></span>` })
const liveIcon = L.divIcon({ className: 'gh-pin', iconSize: [22, 22], iconAnchor: [11, 11],
  html: `<span style="display:block;width:22px;height:22px;border-radius:50%;background:#C8432F;border:3px solid #fff;box-shadow:0 0 0 4px rgba(200,67,47,.25)"></span>` })
function hospIcon(h: MapHospital, selected: boolean) {
  const size = selected ? 44 : 34, bg = selected ? '#C8432F' : h.confirmed === false ? '#fff' : '#123F3A', fg = selected || h.confirmed !== false ? '#fff' : '#123F3A'
  const border = h.confirmed === false && !selected ? '2px dashed #6b7f7a' : '2px solid #fff'
  const label = h.rank ? `<span style="font:800 ${selected ? 15 : 13}px Manrope Variable,system-ui;color:${fg}">${h.rank}</span>` : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`
  return L.divIcon({ className: 'gh-pin', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
    html: `<span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:${border};box-shadow:0 2px 8px rgba(10,37,34,.45)">${label}</span>` })
}

function Fit({ points, token }: { points: LL[]; token: string }) {
  const map = useMap()
  const first = useRef(true)
  useEffect(() => {  // Leaflet fires _onZoomTransitionEnd after map.remove() if a zoom animation is in flight; ignore it once torn down.
    const m = map as unknown as { _onZoomTransitionEnd: (...a: unknown[]) => void; _mapPane?: unknown }
    const orig = m._onZoomTransitionEnd
    m._onZoomTransitionEnd = function (this: typeof m, ...a: unknown[]) { if (!this._mapPane) return; return orig.apply(this, a) }
  }, [map])
  useEffect(() => {
    try {
      map.invalidateSize()
      if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 14), { animate: !first.current })
      else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 16, animate: !first.current })
    } catch { /* map was torn down mid-update */ }
    first.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, map])
  useEffect(() => {
    const ro = new ResizeObserver(() => { try { map.invalidateSize() } catch { /* unmounted */ } }); ro.observe(map.getContainer())
    return () => { ro.disconnect(); try { map.stop() } catch { /* unmounted */ } }  // cancel in-flight pan/zoom animations before the container is removed
  }, [map])
  return null
}
function Clicks({ onClick }: { onClick: (lat: number, lon: number) => void }) { useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) }); return null }

interface Props {
  patient?: { lat: number; lon: number } | null
  hospitals?: MapHospital[]
  selectedId?: number | null
  onSelect?: (id: number) => void
  routes?: MapRoute[]
  activeRouteId?: string | null
  live?: { lat: number; lon: number } | null
  onPick?: (lat: number, lon: number) => void
  fitToken: string
  fitPoints?: LL[]
  center?: LL
  className?: string
  label?: string
}
export default function GhMap({ patient, hospitals = [], selectedId, onSelect, routes = [], activeRouteId, live, onPick, fitToken, fitPoints, center = [21.2514, 81.6296], className, label }: Props) {
  const pts = useMemo<LL[]>(() => fitPoints ?? [...(patient ? [[patient.lat, patient.lon] as LL] : []), ...hospitals.filter((h) => h.id === selectedId).map((h) => [h.lat, h.lon] as LL)], [fitPoints, patient, hospitals, selectedId])
  return (
    <div className={className} role="region" aria-label={label ?? 'Map'}>
      <MapContainer center={patient ? [patient.lat, patient.lon] : center} zoom={13} scrollWheelZoom className="h-full w-full" zoomControl>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
        <Fit points={pts} token={fitToken} />
        {onPick && <Clicks onClick={onPick} />}
        {[...routes].sort((a, b) => Number(a.primary) - Number(b.primary)).map((r) => {
          const active = activeRouteId ? r.id === activeRouteId : r.primary
          return <Polyline key={r.id} positions={r.coords} pathOptions={{ color: active ? '#123F3A' : '#7BC9B0', weight: active ? 6 : 4, opacity: active ? 0.9 : 0.8, dashArray: r.fallback ? '4 10' : undefined, lineCap: 'round' }} />
        })}
        {hospitals.map((h) => (
          <Marker key={h.id} position={[h.lat, h.lon]} icon={hospIcon(h, h.id === selectedId)} zIndexOffset={h.id === selectedId ? 1000 : 0} eventHandlers={{ click: () => onSelect?.(h.id) }} keyboard>
            <Tooltip direction="top" offset={[0, -14]}>{h.name}{h.confirmed === false ? ' (suitability not confirmed)' : ''}</Tooltip>
          </Marker>
        ))}
        {patient && <Marker position={[patient.lat, patient.lon]} icon={patientIcon} zIndexOffset={900}><Tooltip direction="top" offset={[0, -10]}>Your location</Tooltip></Marker>}
        {live && <Marker position={[live.lat, live.lon]} icon={liveIcon} zIndexOffset={950}><Tooltip direction="top">Shared live location</Tooltip></Marker>}
      </MapContainer>
    </div>
  )
}
