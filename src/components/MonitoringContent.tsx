import { Fragment, useState, useEffect, useMemo, useRef, useCallback, useId } from 'react'
import { useAuth } from '../context/AuthContext'
import { MapContainer, TileLayer, Marker, Polyline, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import s from './MonitoringContent.module.css'
import md from './UsersModal.module.css'   // modal de confirmación (mismo diseño que el resto de vistas)
import { API } from '../config'
import Toast from './Toast'
import { fmtDateTime } from '../utils/tripFormat'
import TripDrawer from './TripDrawer'

// Fix leaflet default icons
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const REFRESH_MS = 300_000

// ── Tipos ──────────────────────────────────────────────────────────────────────
interface Stop {
  stop_order: number
  name: string
  address: string
  lat: number
  lng: number
  scheduled_arrival?: string | null
  status?: string | null
}

export interface Trip {
  id: string
  displayId: number
  folio: string
  tripStatus: string
  vehicleName: string
  vehiclePlate: string
  routeName: string
  clientId: string
  clientName: string
  driverId: string
  driverName: string
  employeeNumber: string
  photoUrl: string | null
  protocolName: string
  scheduledDeparture: string | null
  realDeparture: string | null
  etaPlanned: string | null
  eta: string | null
  departureDelayMin: number | null
  delayedStops: number
  doneStops: number
  totalStops: number
  phase: string | null
  lastLatitude: number | null
  lastLongitude: number | null
  lastSpeedKmh: number | null
  lastPositionAt: string | null
  riskScore: number
  openEvents: number
  status: string          // display_status
  onSchedule: boolean
  hideInMin: number | null   // solo viajes completados/cancelados: minutos que faltan para ocultarse
}


// ── Lectura segura de la respuesta ─────────────────────────────────────────────
const str = (v: unknown, d = ''): string => (v === null || v === undefined ? d : String(v))
const nul = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const num = (v: unknown, d = 0): number => { const n = Number(v); return Number.isFinite(n) ? n : d }
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function normalizeTrip(r: Record<string, unknown>): Trip {
  return {
    id:                str(r.id),
    displayId:         num(r.display_id),
    folio:             str(r.folio, '—'),
    tripStatus:        str(r.trip_status),
    vehicleName:       str(r.vehicle_name),
    vehiclePlate:      str(r.vehicle_plate),
    routeName:         str(r.route_name),
    clientId:          str(r.client_id),
    clientName:        str(r.client_name),
    driverId:          str(r.driver_id),
    driverName:        str(r.driver_name, 'Sin operador'),
    employeeNumber:    str(r.employee_number),
    photoUrl:          nul(r.photo_url),
    protocolName:      str(r.protocol_name),
    scheduledDeparture: nul(r.scheduled_departure),
    realDeparture:     nul(r.real_departure),
    etaPlanned:        nul(r.eta_planned),
    eta:               nul(r.eta),
    departureDelayMin: numOrNull(r.departure_delay_min),
    // El backend lo devuelve como "delay_stops"; se acepta también "delayed_stops"
    delayedStops:      num(r.delay_stops ?? r.delayed_stops),
    doneStops:         num(r.done_stops),
    totalStops:        num(r.total_stops),
    phase:             nul(r.phase),
    lastLatitude:      numOrNull(r.last_latitude),
    lastLongitude:     numOrNull(r.last_longitude),
    lastSpeedKmh:      numOrNull(r.last_speed_kmh),
    lastPositionAt:    nul(r.last_position_at),
    riskScore:         Math.max(0, Math.min(100, num(r.risk_score))),
    openEvents:        num(r.open_events),
    status:            str(r.display_status, 'in_progress'),
    onSchedule:        r.on_schedule === true || Number(r.on_schedule) === 1,
    hideInMin:         numOrNull(r.hide_in_min),
  }
}

// ── Estados ────────────────────────────────────────────────────────────────────
type Tone = 'green' | 'red' | 'amber' | 'blue' | 'orange'

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  pending:     { label: 'Pendiente de salida', tone: 'amber'  },
  at_risk:     { label: 'En riesgo',           tone: 'red'    },
  logistic:    { label: 'Logístico',           tone: 'green'  },
  unloading:   { label: 'Descarga',            tone: 'orange' },
  in_progress: { label: 'En curso',            tone: 'blue'   },
  completed:   { label: 'Completado',          tone: 'green'  },
  cancelled:   { label: 'Cancelado',           tone: 'red'    },
}

const TRIP_STATUS_LABEL: Record<string, string> = {
  scheduled:   'Programado',
  in_progress: 'En curso',
  completed:   'Completado',
  cancelled:   'Cancelado',
}

const fmtHideIn = (min: number) =>
  min <= 1 ? 'Se ocultará en menos de 1 min' : `Se ocultará en ~${min} min`

// Viajes que el usuario quitó manualmente del tablero (se guardan en este navegador)
const dismissedKey = (username?: string) => `monitoring:dismissed:${username ?? ''}`
function readDismissed(key: string): Set<string> {
  try {
    const arr = JSON.parse(localStorage.getItem(key) ?? '[]')
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
  } catch { return new Set() }
}
function writeDismissed(key: string, ids: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...ids])) } catch { /* almacenamiento no disponible */ }
}

function statusMeta(status: string): { label: string; tone: Tone } {
  if (STATUS_META[status]) return STATUS_META[status]
  const label = status.replace(/_/g, ' ')
  return { label: label.charAt(0).toUpperCase() + label.slice(1), tone: 'blue' }
}

const riskTone = (r: number): Tone => (r >= 50 ? 'red' : r >= 25 ? 'amber' : 'green')

const STATUS_ORDER = ['pending', 'in_progress', 'at_risk', 'logistic', 'unloading', 'completed', 'cancelled']

interface FilterOption { value: string; label: string }

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: FilterOption[]; onChange: (v: string) => void }) {
  const current = options.find(o => o.value === value)
  return (
    <div className={`${s.fbtn} ${value ? s.fbtnOn : ''}`}>
      <span className={s.fbtnText}>{current ? <><span className={s.fbtnKey}>{label}:</span> {current.label}</> : label}</span>
      {!value && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>}
      <select className={s.fbtnNative} aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">Todos</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {value && (
        <button type="button" className={s.fbtnClear} aria-label={`Quitar filtro de ${label.toLowerCase()}`} onClick={() => onChange('')}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      )}
    </div>
  )
}

function FilterDate({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const text = value ? value.split('-').reverse().join('/') : ''
  return (
    <div className={`${s.fbtn} ${value ? s.fbtnOn : ''}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
      <span className={s.fbtnText}>{value ? <><span className={s.fbtnKey}>Fecha:</span> {text}</> : 'Fecha'}</span>
      <input className={s.fbtnNative} type="date" aria-label="Fecha de salida programada" value={value} onChange={e => onChange(e.target.value)} />
      {value && (
        <button type="button" className={s.fbtnClear} aria-label="Quitar filtro de fecha" onClick={() => onChange('')}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      )}
    </div>
  )
}

// ── Iconos ─────────────────────────────────────────────────────────────────────
const P = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const IconSearch  = () => <svg {...P}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
const IconShield  = () => <svg {...P} width={14} height={14}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
const IconChevron = ({ open }: { open: boolean }) => (
  <svg {...P} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><path d="m6 9 6 6 6-6" /></svg>
)
const IconWarn    = () => <svg {...P} width={14} height={14}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></svg>
const IconPlay    = () => <svg {...P} width={15} height={15}><polygon points="5 3 19 12 5 21 5 3" /></svg>
const IconClose   = () => <svg {...P} width={20} height={20}><path d="M18 6 6 18M6 6l12 12" /></svg>
const IconAlert   = () => <svg {...P} width={14} height={14}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>

// ── Iconos Leaflet ─────────────────────────────────────────────────────────────
const makeStopIcon = (n: number, done: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="
      width:28px;height:28px;border-radius:50%;
      background:${done ? '#6b7280' : '#22c55e'};
      color:#fff;font-weight:700;font-size:12px;
      display:flex;align-items:center;justify-content:center;
      border:2px solid ${done ? '#4b5563' : '#16a34a'};
      box-shadow:0 2px 6px rgba(0,0,0,.45);
    ">${n}</div>`,
  })

const vehicleIcon = L.divIcon({
  className: '',
  iconSize: [52, 52],
  iconAnchor: [26, 26],
  html: `<div style="position:relative;width:52px;height:52px;">
    <style>
      @keyframes rosPulse{0%{transform:scale(.55);opacity:.75}100%{transform:scale(1.7);opacity:0}}
      .ros-pulse{animation:rosPulse 1.8s ease-out infinite}
      @media (prefers-reduced-motion: reduce){.ros-pulse{animation:none;opacity:.35}}
    </style>
    <span class="ros-pulse" style="position:absolute;inset:0;border-radius:50%;background:rgba(37,99,235,.55);"></span>
    <div style="
      position:absolute;inset:6px;border-radius:50%;
      background:#2563eb;border:3px solid #fff;
      display:flex;align-items:center;justify-content:center;
      box-shadow:0 0 0 2px #1d4ed8,0 4px 12px rgba(0,0,0,.55);
    ">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
      </svg>
    </div>
  </div>`,
})

// Color de la línea que une las paradas (cámbialo aquí si prefieres otro)
const ROUTE_COLOR = '#7c3aed'

// Encuadra todos los puntos (paradas + vehículo) una sola vez al abrir el mapa.
// No se vuelve a ejecutar con cada actualización de GPS, para no quitarle el zoom al usuario.
function FitAll({ points }: { points: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length === 0) return
    map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 16 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

// Parada: hover muestra el nombre, click hace zoom hacia ella
function StopMarker({ stop, index, done }: { stop: Stop; index: number; done: boolean }) {
  const map = useMap()
  const n = stop.stop_order || index + 1
  return (
    <Marker
      position={[stop.lat, stop.lng]}
      icon={makeStopIcon(n, done)}
      zIndexOffset={1000}
      eventHandlers={{
        click: () => map.flyTo([stop.lat, stop.lng], 17, { duration: 0.8 }),
      }}
    >
      <Tooltip direction="top" offset={[0, -14]}>
        <strong>{n}. {stop.name || 'Parada'}</strong>
        {stop.scheduled_arrival && <><br />Llegada prog. {stop.scheduled_arrival.slice(11, 16)}</>}
      </Tooltip>
    </Marker>
  )
}

// ── Panel de mapa ──────────────────────────────────────────────────────────────
// ── Paradas del viaje (compartido por la vista de mapa y la de ruta) ───────────
const isStopDone = (p: Stop, i: number, doneStops: number) =>
  p.status === 'done' || p.status === 'completed' || i < doneStops

function useTripStops(tripId: string, doneStops: number, token: string | null, enabled: boolean, refreshKey = 0) {
  const [stops, setStops] = useState<Stop[] | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetch(`${API}/monitoring/${tripId}/stops`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (cancelled) return
        if (json === null) { setStops(prev => prev ?? []); return }   // error: conserva lo ya cargado
        const raw: Record<string, unknown>[] = Array.isArray(json?.data) ? json.data
          : Array.isArray(json) ? json : []
        const list: Stop[] = raw.map(r => ({
          stop_order:        Number(r.stop_sequence ?? r.stop_order ?? r.order ?? 0),
          name:              String(r.name ?? r.point_name ?? ''),
          address:           String(r.address ?? ''),
          lat:               Number(r.lat ?? r.latitude),
          lng:               Number(r.lng ?? r.longitude),
          scheduled_arrival: r.scheduled_arrival as string | null ?? null,
          status:            r.status as string | null ?? null,
        })).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))
          .sort((a, b) => a.stop_order - b.stop_order)
        setStops(list)
      })
      .catch(() => { if (!cancelled) setStops(prev => prev ?? []) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [tripId, doneStops, token, enabled, refreshKey])

  return { stops, loading }
}

// ── Geometría para la línea de tiempo ──────────────────────────────────────────
type LatLng = [number, number]
const toRad = (d: number) => (d * Math.PI) / 180

// Distancia en línea recta (no por carretera)
function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

// Qué tan avanzado (0–1) está el punto p sobre el segmento a→b
function projectT(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos(toRad(a[0]))
  const bx = (b[1] - a[1]) * k, by = b[0] - a[0]
  const px = (p[1] - a[1]) * k, py = p[0] - a[0]
  const len2 = bx * bx + by * by
  return len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2))
}

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`)

function fmtDuration(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return ''
  const t = Math.round(min)
  if (t < 60) return `${t} min`
  if (t < 1440) { const h = Math.floor(t / 60), m = t % 60; return m ? `${h} h ${m} min` : `${h} h` }
  const hrs = Math.round(t / 60), d = Math.floor(hrs / 24), h = hrs % 24
  return h ? `${d} d ${h} h` : `${d} d`
}

function minutesBetween(a?: string | null, b?: string | null): number {
  if (!a || !b) return 0
  const x = new Date(a).getTime(), y = new Date(b).getTime()
  return Number.isFinite(x) && Number.isFinite(y) ? (y - x) / 60000 : 0
}

// ── Vista de ruta: línea de tiempo horizontal ──────────────────────────────────
function RouteTimeline({ trip, stops, loading }: { trip: Trip; stops: Stop[] | null; loading: boolean }) {
  if (loading) return <div className={s.routeEmpty}>Cargando ruta…</div>
  if (!stops || stops.length === 0) return <div className={s.routeEmpty}>Este viaje no tiene paradas registradas</div>

  const done = stops.map((p, i) => isStopDone(p, i, trip.doneStops))
  const nextIdx = done.findIndex(d => !d)            // -1 = todas completadas
  const nextStop = nextIdx >= 0 ? stops[nextIdx] : null
  const pts = stops.map(p => [p.lat, p.lng] as LatLng)
  const veh: LatLng | null = trip.lastLatitude !== null && trip.lastLongitude !== null
    ? [trip.lastLatitude, trip.lastLongitude] : null

  // Dónde está el vehículo: entre la última parada hecha y la siguiente
  let seg: { index: number; t: number; kmPrev: number; kmNext: number } | null = null
  let note: string | null = null
  if (veh) {
    if (nextIdx > 0) {
      const a = pts[nextIdx - 1], b = pts[nextIdx]
      seg = { index: nextIdx - 1, t: projectT(veh, a, b), kmPrev: haversineKm(veh, a), kmNext: haversineKm(veh, b) }
    } else if (nextIdx === 0) {
      note = `Vehículo a ~${fmtKm(haversineKm(veh, pts[0]))} del primer punto`
    } else {
      const last = stops[stops.length - 1]
      const km = haversineKm(veh, pts[pts.length - 1])
      const lastName = last.name || 'la última parada'
      note = km < 0.2
        ? `Todas las paradas completadas · vehículo en ${lastName}`
        : `Todas las paradas completadas · vehículo a ~${fmtKm(km)} de ${lastName}`
    }
  }

  return (
    <div className={s.routeView}>
      <div className={s.routeTop}>
        {nextStop
          ? <span>Siguiente punto: <strong>{nextStop.name || `Parada ${nextIdx + 1}`}</strong>
              {nextStop.scheduled_arrival && <> · Llegada prog. <strong>{fmtDateTime(nextStop.scheduled_arrival)}</strong></>}</span>
          : <span>Todas las paradas completadas</span>}
      </div>

      <div className={s.routeScroll}>
        <div className={s.routeTrack}>
          {stops.map((p, i) => {
            const cls = done[i] ? s.stopDone : i === nextIdx ? s.stopNext : s.stopPending
            const isLast = i === stops.length - 1
            const hasVeh = !isLast && seg?.index === i
            const fill = !isLast && done[i + 1] ? 100 : hasVeh && seg ? Math.round(seg.t * 100) : 0
            const mins = isLast ? 0 : minutesBetween(p.scheduled_arrival, stops[i + 1].scheduled_arrival)
            return (
              <Fragment key={i}>
                <div className={s.stopCol}>
                  <span className={`${s.stopCircle} ${cls}`}>{p.stop_order || i + 1}</span>
                  <span className={s.stopName} title={p.name}>{p.name || `Parada ${i + 1}`}</span>
                  {p.scheduled_arrival && (
                    <span className={s.stopTime}>{i === 0 ? 'Salida' : 'Llegada'} {fmtDateTime(p.scheduled_arrival)}</span>
                  )}
                </div>

                {!isLast && (
                  <div className={`${s.seg} ${hasVeh ? s.segVeh : ''}`}>
                    <div className={s.segTrack}>
                      <div className={`${s.segFill} ${done[i + 1] ? s.fillDone : s.fillNext}`} style={{ width: `${fill}%` }} />
                      {hasVeh && <span className={s.segDot} style={{ left: `${fill}%` }} title="Vehículo" />}
                    </div>
                    <span className={s.segLabel} title="Distancia en línea recta · tiempo planeado entre paradas">
                      ~{fmtKm(haversineKm(pts[i], pts[i + 1]))}{mins > 0 && ` · ${fmtDuration(mins)}`}
                    </span>
                    {hasVeh && seg && (
                      <div className={s.segInfo}>
                        <span>A ~{fmtKm(seg.kmPrev)} del punto anterior</span>
                        <span>A ~{fmtKm(seg.kmNext)} del siguiente punto</span>
                      </div>
                    )}
                  </div>
                )}
              </Fragment>
            )
          })}
        </div>
      </div>

      {note && <div className={s.routeNote}>{note}</div>}
    </div>
  )
}

// ── Panel de mapa (recibe las paradas ya cargadas) ─────────────────────────────
function TripMapView({ trip, stops, loadingStops }: { trip: Trip; stops: Stop[] | null; loadingStops: boolean }) {

  const hasPos = trip.lastLatitude !== null && trip.lastLongitude !== null
  if (!hasPos) {
    return <div className={s.mapEmpty}>Sin posición GPS registrada para este viaje</div>
  }

  const center: [number, number] = [trip.lastLatitude!, trip.lastLongitude!]
  // La línea de ruta une SOLO las paradas; el vehículo se mueve aparte sobre el mapa
  const polyline: [number, number][] = stops ? stops.map(p => [p.lat, p.lng] as [number, number]) : []

  // El "status" de /stops es de puntualidad (on_time, late…), no indica si ya se visitó.
  // Una parada cuenta como hecha si el status lo dice, o si está entre las primeras
  // `doneStops` del viaje (el contador viene de GET /monitoring).
  const isDone = (p: Stop, i: number) => isStopDone(p, i, trip.doneStops)

  // Next stop: first stop not done
  const nextStop = stops?.find((p, i) => !isDone(p, i))

  return (
    <div className={s.mapWrapper}>
      {/* Barra superior: siguiente punto */}
      {nextStop && (
        <div className={s.mapTopBar}>
          <span className={s.mapTopLabel}>Siguiente punto:</span>
          <span className={s.mapTopName}>{nextStop.name}</span>
          {nextStop.scheduled_arrival && (
            <><span className={s.mapTopSep}>·</span>
            <span>Llegada prog. {nextStop.scheduled_arrival.slice(11, 16)}</span></>
          )}
        </div>
      )}

      {/* Mapa */}
      {loadingStops
        ? <div className={s.mapLoading}>Cargando mapa…</div>
        : (
          <MapContainer
            center={center}
            zoom={14}
            className={s.map}
            zoomControl={true}
            attributionControl={true}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            />

            <FitAll points={[...(stops?.map(p => [p.lat, p.lng] as [number, number]) ?? []), center]} />

            {/* Línea de ruta: contorno blanco + línea de color para que resalte */}
            {polyline.length > 1 && (
              <>
                <Polyline positions={polyline} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.9 }} />
                <Polyline positions={polyline} pathOptions={{ color: ROUTE_COLOR, weight: 5, opacity: 1 }} />
              </>
            )}

            {/* Paradas numeradas (hover: nombre · click: zoom) */}
            {stops?.map((p, i) => (
              <StopMarker key={i} stop={p} index={i} done={isDone(p, i)} />
            ))}

            {/* Vehículo */}
            <Marker position={center} icon={vehicleIcon} zIndexOffset={2000} interactive={false}>
              <Tooltip permanent direction="bottom" offset={[0, 24]}>
                Vehículo{trip.lastSpeedKmh !== null && ` · ${trip.lastSpeedKmh} km/h`}
              </Tooltip>
            </Marker>
          </MapContainer>
        )
      }

      {/* Leyenda velocidad */}
      {trip.lastSpeedKmh !== null && (
        <div className={s.mapFooter}>
          <span>{trip.lastSpeedKmh} km/h</span>
          {trip.lastPositionAt && <span>· Posición: {fmtDateTime(trip.lastPositionAt)}</span>}
        </div>
      )}
    </div>
  )
}

// ── Subcomponentes ─────────────────────────────────────────────────────────────
// Aislado para que el contador de segundos no vuelva a pintar toda la lista cada segundo
function Updated({ lastOk, failed }: { lastOk: number | null; failed: boolean }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  if (lastOk === null) return <>Cargando…</>
  const secs = Math.max(0, Math.round((now - lastOk) / 1000))
  const txt = secs < 60 ? `${secs} s` : `${Math.floor(secs / 60)} min`
  return <>{failed ? `Sin conexión · último dato hace ${txt}` : `Actualizado hace ${txt}`}</>
}

function Avatar({ name, url }: { name: string; url: string | null }) {
  const [broken, setBroken] = useState(false)
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'
  if (url && /^https?:\/\//i.test(url) && !broken) {
    return <img className={s.avatar} src={url} alt="" loading="lazy" onError={() => setBroken(true)} />
  }
  return <span className={`${s.avatar} ${s.avatarFallback}`} aria-hidden="true">{initials}</span>
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={s.detail}>
      <span className={s.detailLabel}>{label}</span>
      <span className={s.detailValue}>{children}</span>
    </div>
  )
}

// ── Columnas configurables ─────────────────────────────────────────────────────
type ColKey = 'viaje' | 'operador' | 'estado' | 'protocolo' | 'horario' | 'acciones'

const ALL_COLS: { key: ColKey; label: string }[] = [
  { key: 'viaje',     label: 'Viaje'          },
  { key: 'operador',  label: 'Operador'        },
  { key: 'estado',    label: 'Estado y riesgo' },
  { key: 'protocolo', label: 'Protocolo'       },
  { key: 'horario',   label: 'Horario'         },
  { key: 'acciones',  label: 'Acciones'        },
]

const DEFAULT_COLS = new Set<ColKey>(['viaje','operador','estado','protocolo','horario','acciones'])

const COL_WIDTHS: Record<ColKey, string> = {
  viaje:     'minmax(170px, 1.15fr)',
  operador:  'minmax(150px, 1fr)',
  estado:    'minmax(260px, 1.5fr)',
  protocolo: 'minmax(120px, 0.8fr)',
  horario:   'minmax(140px, 0.85fr)',
  acciones:  '140px',
}

const COL_STORAGE_KEY = 'monitoring_visible_cols'

function readSavedCols(): Set<ColKey> {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY)
    if (!raw) return DEFAULT_COLS
    const parsed: ColKey[] = JSON.parse(raw)
    const valid = parsed.filter(k => ALL_COLS.some(c => c.key === k))
    return valid.length > 0 ? new Set(valid) : DEFAULT_COLS
  } catch { return DEFAULT_COLS }
}

function saveCols(cols: Set<ColKey>) {
  try { localStorage.setItem(COL_STORAGE_KEY, JSON.stringify([...cols])) } catch {}
}

// ── Componente selector de columnas ───────────────────────────────────────────
function ColPicker({ visible, onChange }: { visible: Set<ColKey>; onChange: (next: Set<ColKey>) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const uid = useId()

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const toggle = (key: ColKey) => {
    const next = new Set(visible)
    if (next.has(key)) {
      if (next.size === 1) return // al menos 1 columna siempre visible
      next.delete(key)
    } else {
      next.add(key)
    }
    saveCols(next)
    onChange(next)
  }

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        title="Mostrar u ocultar columnas"
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`${s.colBtn} ${open ? s.colBtnOn : ''}`}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M15 3v18" />
        </svg>
        Columnas
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d={open ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>

      {open && (
        <div role="listbox" aria-multiselectable="true" aria-label="Columnas visibles" className={s.colMenu}>
          <p className={s.colMenuTitle}>Columnas visibles</p>
          {ALL_COLS.map(col => {
            const checked = visible.has(col.key)
            const id = `${uid}-${col.key}`
            return (
              <label key={col.key} htmlFor={id} role="option" aria-selected={checked} className={s.colItem}>
                <input id={id} type="checkbox" checked={checked} onChange={() => toggle(col.key)} />
                {col.label}
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

function TripRow({ trip, open, onToggle, onSelect, selected, token, refreshKey, canStart, onStart, onDismiss, visibleCols }: { trip: Trip; open: boolean; onToggle: () => void; onSelect: () => void; selected: boolean; token: string | null; refreshKey: number; canStart: boolean; onStart: (t: Trip) => void; onDismiss: (id: string) => void; visibleCols: Set<ColKey> }) {
  const [detailTab, setDetailTab] = useState<'map' | 'route'>('map')
  const { stops, loading: loadingStops } = useTripStops(trip.id, trip.doneStops, token, open, refreshKey)
  const meta = statusMeta(trip.status)
  const risk = riskTone(trip.riskScore)
  const atRisk = trip.status === 'at_risk'
  const late = (trip.departureDelayMin ?? 0) > 0
  const panelId = `trip-detail-${trip.id}`
  const progress = trip.totalStops > 0 ? Math.round((trip.doneStops / trip.totalStops) * 100) : 0

  return (
    <li id={`trip-row-${trip.id}`} className={`${s.row} ${atRisk ? s.rowRisk : ''} ${selected ? s.rowSelected : ''}`}>
      <div
        className={`${s.rowMain} ${s.rowClickable}`}
        onClick={e => { if (!(e.target as HTMLElement).closest('button, a, input, select')) onSelect() }}
      >
        {/* Viaje */}
        {visibleCols.has('viaje') && (
          <div className={s.cell}>
            <div className={s.stack}>
              <span className={s.folio}>
                <button type="button" className={s.folioBtn} onClick={onSelect} aria-label={`Ver información del viaje ${trip.folio}`}>{trip.folio}</button>
                {atRisk && <span className={s.warn} title="Viaje en riesgo"><IconWarn /></span>}
              </span>
              <span className={s.sub}>#{String(trip.displayId).padStart(3, '0')} · {trip.clientName || '—'}</span>
              <span className={s.mono}>{[trip.vehicleName, trip.vehiclePlate].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ')}</span>
            </div>
          </div>
        )}

        {/* Operador */}
        {visibleCols.has('operador') && (
          <div className={s.cell}>
            <Avatar name={trip.driverName} url={trip.photoUrl} />
            <div className={s.stack}>
              <span className={s.name}>{trip.driverName}</span>
              <span className={s.mono}>{trip.employeeNumber || '—'}</span>
            </div>
          </div>
        )}

        {/* Estado y riesgo */}
        {visibleCols.has('estado') && (
          <div className={`${s.cell} ${s.cellCol}`}>
            <div className={s.statusRow}>
              <span className={`${s.pill} ${s[`tone_${meta.tone}`]}`}><i className={s.dot} />{meta.label}</span>
              <span
                className={`${s.riskChip} ${s[`text_${risk}`]}`}
                title="Nivel de riesgo del viaje"
                role="meter"
                aria-label="Riesgo"
                aria-valuenow={trip.riskScore}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                Riesgo {trip.riskScore}%
              </span>
            </div>
            <div className={s.riskLine}>
              <div className={s.bar} role="progressbar" aria-label="Avance del viaje" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className={`${s.barFill} ${progress >= 100 ? s.fill_green : s.fill_dark}`} style={{ width: `${progress}%` }} />
              </div>
              <span className={s.stopsText}>{trip.totalStops > 0 ? `${trip.doneStops} de ${trip.totalStops} paradas` : 'Sin paradas'}</span>
            </div>
            {trip.hideInMin !== null && (
              <div className={s.closedRow}>
              <span
                className={`${s.closedNote} ${trip.tripStatus === 'cancelled' ? s.closedRed : s.closedGreen}`}
                title="Los viajes terminados o cancelados se quitan de esta lista pasados 30 minutos"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
                </svg>
                {fmtHideIn(trip.hideInMin)}
              </span>
              <button
                type="button"
                className={s.hideBtn}
                title="Quitar este viaje del tablero ahora"
                aria-label={`Quitar el viaje ${trip.folio} del tablero`}
                onClick={() => onDismiss(trip.id)}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                Quitar
              </button>
              </div>
            )}
          </div>
        )}

        {/* Protocolo */}
        {visibleCols.has('protocolo') && (
          <div className={s.cell}>
            <div className={s.stack}>
              <span className={s.proto}><IconShield />{trip.protocolName || 'Sin protocolo'}</span>
              {trip.openEvents > 0 && (
                <span className={s.events}>{trip.openEvents} {trip.openEvents === 1 ? 'evento abierto' : 'eventos abiertos'}</span>
              )}
            </div>
          </div>
        )}

        {/* Horario */}
        {visibleCols.has('horario') && (
          <div className={`${s.cell} ${s.cellCol} ${s.cellTimes}`}>
            <dl className={s.times}>
              <dt>Programada</dt><dd>{fmtDateTime(trip.scheduledDeparture)}</dd>
              <dt>Real</dt>
              <dd className={late ? s.text_amber : undefined}>
                {fmtDateTime(trip.realDeparture)}
                {late && trip.realDeparture && <small> +{trip.departureDelayMin} min</small>}
              </dd>
              <dt>ETA</dt><dd className={s.eta}>{fmtDateTime(trip.eta)}</dd>
            </dl>
            {!trip.onSchedule && <span className={s.offPlan}><IconAlert />Fuera de horario</span>}
          </div>
        )}

        {/* Acciones */}
        {visibleCols.has('acciones') && (
          <div className={`${s.cell} ${s.actions}`}>
            {canStart && trip.tripStatus === 'scheduled' && (
              <button
                type="button"
                className={s.startBtn}
                aria-label={`Iniciar viaje ${trip.folio}`}
                onClick={() => onStart(trip)}
              >
                <IconPlay />
                Iniciar
              </button>
            )}
            <button
              type="button"
              className={s.expandBtn}
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={open ? `Ocultar detalle del viaje ${trip.folio}` : `Ver detalle del viaje ${trip.folio}`}
              onClick={onToggle}
            >
              <IconChevron open={open} />
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className={s.panelOuter} id={panelId}>
          {/* Tabs */}
          <div className={s.tabBar}>
            <button
              type="button"
              className={`${s.tab} ${detailTab === 'map' ? s.tabActive : ''}`}
              onClick={() => setDetailTab('map')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/>
                <line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>
              </svg>
              Vista de Mapa
            </button>
            <button
              type="button"
              className={`${s.tab} ${detailTab === 'route' ? s.tabActive : ''}`}
              onClick={() => setDetailTab('route')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>
              </svg>
              Vista de Ruta
            </button>
          </div>

          {/* Contenido de la pestaña activa */}
          {detailTab === 'map' && (
            <TripMapView trip={trip} stops={stops} loadingStops={loadingStops} />
          )}

          {detailTab === 'route' && (
            <>
            <RouteTimeline trip={trip} stops={stops} loading={loadingStops} />
            <div className={s.panel}>
              <Detail label="Ruta">{trip.routeName || '—'}</Detail>
              <Detail label="Paradas">
                {trip.doneStops} de {trip.totalStops} ({progress}%)
                {trip.delayedStops > 0 && <em className={s.text_red}> · {trip.delayedStops} con retraso</em>}
              </Detail>
              <Detail label="ETA">
                {fmtDateTime(trip.eta)}
                {trip.etaPlanned && trip.eta && trip.etaPlanned !== trip.eta && <small> (planeada {fmtDateTime(trip.etaPlanned)})</small>}
              </Detail>
              <Detail label="Última posición">
                {trip.lastLatitude !== null && trip.lastLongitude !== null
                  ? <>{trip.lastLatitude.toFixed(5)}, {trip.lastLongitude.toFixed(5)}
                      {trip.lastSpeedKmh !== null && <> · {trip.lastSpeedKmh} km/h</>}
                      {trip.lastPositionAt && <small> ({fmtDateTime(trip.lastPositionAt)})</small>}</>
                  : 'Sin posición reportada'}
              </Detail>
              <Detail label="Fase">{trip.phase ? statusMeta(trip.phase).label : '—'}</Detail>
              <Detail label="Estado del viaje">{TRIP_STATUS_LABEL[trip.tripStatus] ?? (trip.tripStatus || '—')}</Detail>
            </div>
            </>
          )}
        </div>
      )}
    </li>
  )
}

// ── Pantalla ───────────────────────────────────────────────────────────────────
export default function MonitoringContent() {
  const { token, user } = useAuth()
  const isAdmin = user?.role === 'admin'

  const [visibleCols, setVisibleCols] = useState<Set<ColKey>>(readSavedCols)
  const [trips,   setTrips]   = useState<Trip[] | null>(null)
  const [lastOk,     setLastOk]     = useState<number | null>(null)
  const [error,      setError]      = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [open,       setOpen]       = useState<Set<string>>(new Set())
  const [drawerId,   setDrawerId]   = useState<string | null>(null)

  const [fClient, setFClient] = useState('')
  const [fPlate,  setFPlate]  = useState('')
  const [fDriver, setFDriver] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fDate,   setFDate]   = useState('')
  const [fQuery,  setFQuery]  = useState('')

  const ctrlRef = useRef<AbortController | null>(null)

  // Viajes quitados manualmente del tablero
  const storageKey = dismissedKey(user?.username)
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed(storageKey))
  const dismissTrip = (id: string) => setDismissed(prev => {
    const next = new Set(prev); next.add(id); writeDismissed(storageKey, next); return next
  })
  // Limpia las marcas de viajes que el backend ya dejó de enviar
  useEffect(() => {
    if (!trips) return
    const ids = new Set(trips.map(t => t.id))
    setDismissed(prev => {
      const next = new Set([...prev].filter(id => ids.has(id)))
      if (next.size === prev.size) return prev
      writeDismissed(storageKey, next)
      return next
    })
  }, [trips, storageKey])

  const load = useCallback(async (isRefresh = false) => {
    // Cancelar petición anterior si todavía está en vuelo
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl

    if (isRefresh) setRefreshing(true)
    try {
      const res = await fetch(`${API}/monitoring`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal })
      if (res.status === 401) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.')
      if (!res.ok) throw new Error(`No se pudo actualizar (código ${res.status})`)
      const json = res.status === 204 ? null : await res.json().catch(() => null)
      const raw: Record<string, unknown>[] = Array.isArray(json?.data) ? json.data : []
      const list = raw.map(normalizeTrip)
      setTrips(list)
      setLastOk(Date.now())
      setError(null)
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'No se pudo actualizar')
    } finally {
      setRefreshing(false)
    }
  }, [token])

  // Carga inicial + refresco automático. Se pausa con la pestaña oculta.
  const [refreshKey, setRefreshKey] = useState(0)
  useEffect(() => {
    load()
    const tick = () => { if (!document.hidden) { load(); setRefreshKey(k => k + 1) } }
    const id = setInterval(tick, REFRESH_MS)
    document.addEventListener('visibilitychange', tick)
    return () => { ctrlRef.current?.abort(); clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [load])

  const handleManualRefresh = () => { setRefreshKey(k => k + 1); load(true) }

  // ── Iniciar viaje (antes en Asignación de Viajes) ─────────────────────────────
  const [startTrip,  setStartTrip]  = useState<Trip | null>(null)
  const [starting,   setStarting]   = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [toast,      setToast]      = useState<string | null>(null)

  const openStart  = (t: Trip) => { setStartTrip(t); setStartError(null) }
  const closeStart = () => { if (!starting) { setStartTrip(null); setStartError(null) } }

  const handleStartTrip = async () => {
    if (!startTrip) return
    setStarting(true); setStartError(null)
    try {
      const res = await fetch(`${API}/trip-assigment/${startTrip.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ trip_status: 'in_progress' }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { detail?: string } | null
        throw new Error(body?.detail ?? 'No se pudo iniciar el viaje')
      }
      setStartTrip(null)
      setToast('Viaje iniciado correctamente')
      setTimeout(() => setToast(null), 3000)
      load(true)
    } catch (e: unknown) {
      setStartError(e instanceof Error ? e.message : 'Error al iniciar el viaje')
    } finally { setStarting(false) }
  }

  // Opciones de los filtros, tomadas de los propios viajes
  const options = useMemo(() => {
    const list = trips ?? []
    const uniq = (pick: (t: Trip) => [string, string] | null) => {
      const m = new Map<string, string>()
      list.forEach(t => { const p = pick(t); if (p && p[0]) m.set(p[0], p[1]) })
      return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')).map(([value, label]) => ({ value, label }))
    }
    return {
      clients:  uniq(t => [t.clientId, t.clientName || t.clientId]),
      vehicles: uniq(t => [t.vehiclePlate, t.vehicleName && t.vehicleName !== t.vehiclePlate ? `${t.vehicleName} · ${t.vehiclePlate}` : t.vehiclePlate]),
      drivers:  uniq(t => [t.driverId, t.driverName]),
      statuses: uniq(t => [t.status, statusMeta(t.status).label]),
    }
  }, [trips])

  const visible = useMemo(() => {
    const q = fQuery.trim().toLowerCase()
    return (trips ?? []).filter(t =>
      !dismissed.has(t.id) &&
      (!fClient || t.clientId === fClient) &&
      (!fPlate  || t.vehiclePlate === fPlate) &&
      (!fDriver || t.driverId === fDriver) &&
      (!fStatus || t.status === fStatus) &&
      (!fDate   || (t.scheduledDeparture ?? '').slice(0, 10) === fDate) &&
      (!q || [t.folio, t.vehiclePlate, t.vehicleName, t.driverName, t.employeeNumber, t.routeName]
               .some(v => v.toLowerCase().includes(q)))
    )
  }, [trips, dismissed, fClient, fPlate, fDriver, fStatus, fDate, fQuery])

  const activeCount = (trips ?? []).filter(t => !dismissed.has(t.id)).length

  const statusTabs = useMemo(() => {
    const live = (trips ?? []).filter(t => !dismissed.has(t.id))
    const counts = new Map<string, number>()
    live.forEach(t => counts.set(t.status, (counts.get(t.status) ?? 0) + 1))
    const keys = [...new Set([...STATUS_ORDER.filter(k => counts.has(k) || k === 'at_risk'), ...counts.keys()])]
    if (fStatus && !keys.includes(fStatus)) keys.push(fStatus)
    return [
      { value: '', label: 'Todos', count: live.length },
      ...keys.map(k => ({ value: k, label: statusMeta(k).label, count: counts.get(k) ?? 0 })),
    ]
  }, [trips, dismissed, fStatus])

  const gridCols = ALL_COLS.filter(c => visibleCols.has(c.key)).map(c => COL_WIDTHS[c.key]).join(' ')
  const hasFilters = !!(fClient || fPlate || fDriver || fStatus || fDate || fQuery)
  const clearFilters = () => { setFClient(''); setFPlate(''); setFDriver(''); setFStatus(''); setFDate(''); setFQuery('') }
  const toggle = (id: string) => setOpen(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const failed = error !== null

  const drawerTrip = drawerId ? (trips ?? []).find(t => t.id === drawerId) ?? null : null
  const closeDrawer = useCallback(() => setDrawerId(null), [])
  const showOnMap = (t: Trip) => {
    setDrawerId(null)
    setOpen(prev => new Set(prev).add(t.id))
    setTimeout(() => document.getElementById(`trip-row-${t.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  return (
    <div className={s.page}>
      <header className={s.header}>
        <div>
          <h2 className={s.title}>Monitoreo en vivo</h2>
          <p className={s.subtitle} aria-live="polite">
            <span className={`${s.live} ${failed ? s.liveOff : ''}`} aria-hidden="true" />
            <span className={failed ? s.text_amber : s.liveText}>{failed ? 'Sin conexión' : 'En vivo'}</span>
            <span>· <Updated lastOk={lastOk} failed={failed} /> · Se actualiza solo cada 5 min</span>
            {refreshing && <span className={s.refreshing} aria-label="Actualizando…"> ↻</span>}
          </p>
        </div>

        <div className={s.headerRight}>
          <ColPicker visible={visibleCols} onChange={setVisibleCols} />
          <button
            type="button"
            className={s.refreshBtn}
            onClick={handleManualRefresh}
            disabled={refreshing}
            title="Actualizar ahora"
          >
            <svg className={refreshing ? s.spin : ''} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" />
            </svg>
            {refreshing ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      {error && <div className={s.alert} role="alert"><IconAlert />{error}</div>}

      <section className={s.board} style={{ ['--cols' as string]: gridCols }}>
        <div className={s.tabs} role="tablist" aria-label="Filtrar por estado">
          {statusTabs.map(t => {
            const on = fStatus === t.value
            return (
              <button
                key={t.value || 'all'}
                type="button"
                role="tab"
                aria-selected={on}
                className={`${s.tabBtn} ${on ? s.tabBtnOn : ''}`}
                onClick={() => setFStatus(t.value)}
              >
                {t.label}
                <span className={`${s.tabCount} ${t.value === 'at_risk' && t.count > 0 ? s.tabCountDanger : on ? s.tabCountOn : ''}`}>{t.count}</span>
              </button>
            )
          })}
        </div>

        <div className={s.toolbar}>
          <label className={s.search}>
            <span className={s.searchIcon}><IconSearch /></span>
            <input
              className={s.searchInput}
              type="search"
              placeholder="Buscar folio, placa, operador o ruta"
              aria-label="Buscar viaje"
              value={fQuery}
              onChange={e => setFQuery(e.target.value)}
            />
          </label>
          <FilterSelect label="Empresa" value={fClient} options={options.clients} onChange={setFClient} />
          <FilterSelect label="Vehículo" value={fPlate} options={options.vehicles} onChange={setFPlate} />
          <FilterSelect label="Operador" value={fDriver} options={options.drivers} onChange={setFDriver} />
          <FilterDate value={fDate} onChange={setFDate} />
          {hasFilters && <button type="button" className={s.clearAll} onClick={clearFilters}>Limpiar</button>}
        </div>

        <div className={s.colHead} aria-hidden="true">
          {visibleCols.has('viaje')     && <span>Viaje</span>}
          {visibleCols.has('operador')  && <span>Operador</span>}
          {visibleCols.has('estado')    && <span>Estado y avance</span>}
          {visibleCols.has('protocolo') && <span>Protocolo</span>}
          {visibleCols.has('horario')   && <span>Horario</span>}
          {visibleCols.has('acciones')  && <span className={s.colRight}>Acciones</span>}
        </div>

        {trips === null && !error && <p className={s.empty}>Cargando viajes…</p>}
        {trips !== null && activeCount === 0 && (
          <div className={s.empty}>
            <strong>No hay viajes activos</strong>
            <span>Cuando se asigne un viaje, aparecerá aquí.</span>
          </div>
        )}
        {trips !== null && activeCount > 0 && visible.length === 0 && (
          <div className={s.empty}>
            <strong>Ningún viaje coincide con los filtros</strong>
            {hasFilters && <button type="button" className={s.linkBtn} onClick={clearFilters}>Limpiar filtros</button>}
          </div>
        )}
        {visible.length > 0 && (
          <ul className={s.list}>
            {visible.map(t => <TripRow key={t.id} trip={t} open={open.has(t.id)} onToggle={() => toggle(t.id)} onSelect={() => setDrawerId(t.id)} selected={drawerId === t.id} token={token} refreshKey={refreshKey} canStart={isAdmin} onStart={openStart} onDismiss={dismissTrip} visibleCols={visibleCols} />)}
          </ul>
        )}
      </section>

      {/* ── Modal: Iniciar viaje ── */}
      {startTrip && isAdmin && (
        <div className={md.overlay} onMouseDown={e => { if (e.target === e.currentTarget) closeStart() }}>
          <div className={`${md.dialog} ${md.dialogSm}`} role="alertdialog" aria-modal="true" aria-labelledby="start-trip-title">
            <div className={md.header}>
              <div>
                <h2 id="start-trip-title" className={md.title}>Iniciar viaje</h2>
                <p className={md.subtitle}>El viaje pasará a estado "En curso" y no podrá revertirse.</p>
              </div>
              <button type="button" className={md.close} aria-label="Cerrar" onClick={closeStart} disabled={starting}><IconClose /></button>
            </div>
            <div className={md.body}>
              {startError && <p className={md.error} role="alert">{startError}</p>}
              <p className={md.message}>
                ¿Confirmas que deseas iniciar el viaje <strong>{startTrip.folio}</strong>
                {startTrip.routeName && <> — {startTrip.routeName}</>}
                {startTrip.driverName && <> con <strong>{startTrip.driverName}</strong></>}?
              </p>
            </div>
            <div className={md.footer}>
              <button type="button" className={`${md.btn} ${md.btnGhost}`} onClick={closeStart} disabled={starting}>Cancelar</button>
              <button
                type="button"
                className={`${md.btn} ${md.btnPrimary}`}
                style={{ background: '#16a34a', display: 'flex', alignItems: 'center', gap: 6, opacity: starting ? 0.7 : 1 }}
                onClick={handleStartTrip}
                disabled={starting}
              >
                {starting ? 'Iniciando…' : <><IconPlay /> Iniciar viaje</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {drawerTrip && (
        <TripDrawer
          trip={drawerTrip}
          token={token}
          statusLabel={statusMeta(drawerTrip.status).label}
          statusTone={statusMeta(drawerTrip.status).tone}
          riskTone={riskTone(drawerTrip.riskScore)}
          canStart={isAdmin}
          onStart={t => openStart(t)}
          onShowMap={showOnMap}
          onClose={closeDrawer}
        />
      )}

      {/* ── Toast ── */}
      <Toast message={toast} />
    </div>
  )
}