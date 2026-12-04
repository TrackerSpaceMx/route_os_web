import { Fragment, useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Circle, Polyline, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { useAuth } from '../context/AuthContext'
import { API } from '../config'
import FieldError from './FieldError'
import { apiMessage, collect, focusFirstError, invalid, rules, withoutError } from '../utils/validation'
import type { FieldErrors } from '../utils/validation'
import m from './UsersModal.module.css'
import s from './RouteEditModal.module.css'

interface CatalogPoint { point_id: string; point_name: string; category: string; coordinates: [number, number]; radius: number | null }
interface ClientOption { id: string | number; name: string }
interface RouteDetail {
  route_id: string
  route_name: string
  client_id: number
  client_name: string
  starting_location: string
  active_trips: number
  total_trips: number
  points: { point_id: string; point_name: string; category: string; coordinates: [number, number]; radius: number | null }[]
}

interface Props {
  routeId: string
  otherNames: string[]
  onClose: () => void
  onSaved: (name: string) => void
}

const IconClose = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
)
const IconUp = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6" /></svg>
)
const IconDown = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
)
const IconRemove = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
)
const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
)
const IconSave = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
)

function FitTo({ coords }: { coords: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (coords.length === 0) return
    if (coords.length === 1) map.setView(coords[0], 14)
    else map.fitBounds(coords, { padding: [36, 36] })
  }, [coords, map])
  return null
}

const toNum = (v: unknown) => Number(v)
const validCoords = (c: [number, number]) => Number.isFinite(toNum(c[0])) && Number.isFinite(toNum(c[1]))

export default function RouteEditModal({ routeId, otherNames, onClose, onSaved }: Props) {
  const { token } = useAuth()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [detail, setDetail] = useState<RouteDetail | null>(null)
  const [catalog, setCatalog] = useState<CatalogPoint[]>([])
  const [clients, setClients] = useState<ClientOption[]>([])
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [toAdd, setToAdd] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    const headers = { Authorization: `Bearer ${token}` }
    const json = (r: Response) => r.status === 204 ? { data: [] } : r.ok ? r.json() : Promise.reject(r.status)
    Promise.all([
      fetch(`${API}/routes/${routeId}`, { headers }).then(json),
      fetch(`${API}/points`, { headers }).then(json),
      fetch(`${API}/clients-assinged`, { headers }).then(json).catch(() => ({ data: [] })),
    ])
      .then(([r, p, c]) => {
        const d = r.data as RouteDetail
        setDetail(d)
        setName(d.route_name)
        setClientId(String(d.client_id))
        setSelected(d.points.map(x => x.point_id))
        setCatalog(Array.isArray(p.data) ? p.data : [])
        const list: ClientOption[] = Array.isArray(c.data) ? c.data : []
        if (!list.some(x => String(x.id) === String(d.client_id))) list.unshift({ id: d.client_id, name: d.client_name })
        setClients(list)
      })
      .catch(() => setLoadError('No se pudo cargar la ruta. Intenta de nuevo.'))
      .finally(() => setLoading(false))
  }, [routeId, token])

  const byId = useMemo(() => {
    const map = new Map<string, CatalogPoint>()
    catalog.forEach(p => map.set(p.point_id, p))
    detail?.points.forEach(p => { if (!map.has(p.point_id)) map.set(p.point_id, p) })
    return map
  }, [catalog, detail])

  const originalOrder = detail?.points.map(p => p.point_id).join('|') ?? ''
  const pointsChanged = selected.join('|') !== originalOrder
  const locked = (detail?.active_trips ?? 0) > 0
  const removedWithHistory = detail && detail.total_trips > 0
    ? detail.points.filter(p => !selected.includes(p.point_id)).length
    : 0

  const available = catalog
    .filter(p => !selected.includes(p.point_id))
    .sort((a, b) => a.point_name.localeCompare(b.point_name, 'es'))

  const clearPointsError = () => setErrors(x => withoutError(x, 'route_points'))

  const move = (i: number, dir: -1 | 1) => {
    setSelected(list => {
      const j = i + dir
      if (j < 0 || j >= list.length) return list
      const next = [...list]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }
  const remove = (id: string) => { setSelected(list => list.filter(x => x !== id)); clearPointsError() }
  const add = (id: string) => {
    if (!id || selected.includes(id)) return
    setSelected(list => [...list, id])
    setToAdd('')
    clearPointsError()
  }

  const save = async () => {
    const trimmed = name.trim()
    const found = collect({
      route_name: [
        rules.required(trimmed, 'El nombre de la ruta'),
        rules.maxLen(trimmed, 255, 'El nombre'),
        otherNames.includes(trimmed.toLowerCase()) ? 'Ya existe una ruta con ese nombre' : '',
      ],
      route_client: [clientId ? '' : 'Selecciona la empresa'],
      route_points: [
        selected.length < 2 ? 'La ruta debe tener al menos 2 puntos' : '',
        locked && pointsChanged ? 'No puedes cambiar los puntos mientras la ruta tenga viajes programados o en curso' : '',
      ],
    })
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length) { focusFirstError(found); return }

    const client = clients.find(c => String(c.id) === clientId)
    setSaving(true)
    try {
      const res = await fetch(`${API}/routes/${routeId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          route_name: trimmed,
          client_id: Number(client?.id),
          client_name: client?.name ?? '',
          starting_location: selected[0],
          points: selected,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        if (res.status === 409 && /trips/i.test(JSON.stringify(data))) {
          setErrors({ route_points: 'La ruta tiene viajes programados o en curso; no se pueden cambiar sus puntos' })
          return
        }
        if (res.status === 409) {
          setErrors({ route_name: 'Ya existe una ruta con ese nombre' })
          focusFirstError({ route_name: 'x' })
          return
        }
        setSaveError(apiMessage(data, 'No se pudo guardar la ruta'))
        return
      }
      onSaved(trimmed)
    } catch {
      setSaveError('No se pudo conectar al servidor. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const routeCoords = useMemo(() => selected
    .map(id => byId.get(id))
    .filter((p): p is CatalogPoint => Boolean(p) && validCoords(p!.coordinates))
    .map(p => [toNum(p.coordinates[0]), toNum(p.coordinates[1])] as [number, number]), [selected, byId])

  const fitCoords = useMemo(() => routeCoords.length ? routeCoords
    : catalog.filter(p => validCoords(p.coordinates)).map(p => [toNum(p.coordinates[0]), toNum(p.coordinates[1])] as [number, number]), [routeCoords, catalog])

  return (
    <div className={m.overlay} onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose() }}>
      <div className={`${m.dialog} ${s.dialog}`} role="dialog" aria-modal="true" aria-labelledby="route-edit-title">
        <div className={m.header}>
          <div>
            <h2 id="route-edit-title" className={m.title}>Editar ruta</h2>
            <p className={m.subtitle}>Cambia el nombre, la empresa y los puntos de visita. El orden de la lista es el orden del recorrido.</p>
          </div>
          <button type="button" className={m.close} aria-label="Cerrar" onClick={onClose} disabled={saving}><IconClose /></button>
        </div>

        {loading ? (
          <div className={s.state}>Cargando ruta…</div>
        ) : loadError || !detail ? (
          <div className={s.state}><p className={m.error} role="alert">{loadError ?? 'No se encontró la ruta'}</p></div>
        ) : (
          <div className={s.layout}>
            <div className={s.formCol}>
              <div className={m.field} data-field="route_name">
                <label className={m.label} htmlFor="re-name">Nombre de la ruta <span className={s.req}>*</span></label>
                <input
                  id="re-name"
                  className={`${m.input} ${invalid(errors, 'route_name')}`}
                  value={name}
                  maxLength={255}
                  onChange={e => { setName(e.target.value); setErrors(x => withoutError(x, 'route_name')) }}
                />
                <FieldError message={errors.route_name} />
              </div>

              <div className={m.field} data-field="route_client">
                <label className={m.label} htmlFor="re-client">Empresa <span className={s.req}>*</span></label>
                <select
                  id="re-client"
                  className={`${m.select} ${invalid(errors, 'route_client')}`}
                  value={clientId}
                  onChange={e => { setClientId(e.target.value); setErrors(x => withoutError(x, 'route_client')) }}
                >
                  <option value="">Selecciona una empresa</option>
                  {clients.map(c => <option key={String(c.id)} value={String(c.id)}>{c.name}</option>)}
                </select>
                <FieldError message={errors.route_client} />
              </div>

              {locked && (
                <p className={m.warnNote}>
                  Esta ruta tiene {detail.active_trips} {detail.active_trips === 1 ? 'viaje programado o en curso' : 'viajes programados o en curso'}. Puedes cambiar el nombre y la empresa, pero los puntos se bloquean hasta que terminen.
                </p>
              )}

              <div className={s.pointsHead} data-field="route_points" tabIndex={-1}>
                <span className={m.label}>Puntos de la ruta <span className={s.req}>*</span></span>
                <span className={s.count}>{selected.length}</span>
              </div>

              <ol className={`${s.list} ${errors.route_points ? s.listInvalid : ''}`}>
                {selected.map((id, i) => {
                  const p = byId.get(id)
                  const isNew = !detail.points.some(x => x.point_id === id)
                  return (
                    <li key={id} className={s.item}>
                      <span className={`${s.num} ${i === 0 ? s.numStart : i === selected.length - 1 ? s.numEnd : ''}`}>{i + 1}</span>
                      <div className={s.itemText}>
                        <span className={s.itemName}>
                          {p?.point_name ?? 'Punto eliminado'}
                          {isNew && <span className={s.newTag}>Nuevo</span>}
                        </span>
                        <span className={s.itemMeta}>
                          {i === 0 ? 'Inicio' : i === selected.length - 1 ? 'Destino final' : `Parada ${i}`}
                          {p?.category ? ` · ${p.category}` : ''}
                          {p?.radius ? ` · radio ${p.radius} m` : ''}
                        </span>
                      </div>
                      <div className={s.itemActions}>
                        <button type="button" className={s.iconBtn} onClick={() => move(i, -1)} disabled={i === 0 || locked} aria-label="Subir" title="Subir"><IconUp /></button>
                        <button type="button" className={s.iconBtn} onClick={() => move(i, 1)} disabled={i === selected.length - 1 || locked} aria-label="Bajar" title="Bajar"><IconDown /></button>
                        <button type="button" className={`${s.iconBtn} ${s.iconDanger}`} onClick={() => remove(id)} disabled={locked} aria-label="Quitar punto" title="Quitar punto"><IconRemove /></button>
                      </div>
                    </li>
                  )
                })}
                {selected.length === 0 && <li className={s.empty}>Agrega puntos desde la lista o haz clic en el mapa.</li>}
              </ol>
              <FieldError message={errors.route_points} />

              <div className={s.addRow}>
                <select
                  className={m.select}
                  value={toAdd}
                  onChange={e => setToAdd(e.target.value)}
                  disabled={locked || available.length === 0}
                  aria-label="Punto para agregar"
                >
                  <option value="">{available.length === 0 ? 'No hay más puntos de interés' : 'Selecciona un punto para agregar'}</option>
                  {available.map(p => <option key={p.point_id} value={p.point_id}>{p.point_name}{p.category ? ` · ${p.category}` : ''}</option>)}
                </select>
                <button type="button" className={`${m.btn} ${m.btnGhost}`} onClick={() => add(toAdd)} disabled={!toAdd || locked}>
                  <IconPlus /> Agregar
                </button>
              </div>

              {removedWithHistory > 0 && !locked && (
                <p className={m.warnNote}>
                  Vas a quitar {removedWithHistory === 1 ? '1 punto' : `${removedWithHistory} puntos`}. Los viajes terminados de esta ruta dejarán de mostrar esa parada en su historial.
                </p>
              )}
            </div>

            <div className={s.mapCol}>
              <MapContainer center={[19.4326, -99.1332]} zoom={11} className={s.map} scrollWheelZoom>
                <TileLayer url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" attribution="&copy; OpenStreetMap &copy; CARTO" />
                <FitTo coords={fitCoords} />
                {available.filter(p => validCoords(p.coordinates)).map(p => (
                  <CircleMarker
                    key={p.point_id}
                    center={[toNum(p.coordinates[0]), toNum(p.coordinates[1])]}
                    radius={6}
                    pathOptions={{ color: '#9ca3af', fillColor: '#fff', fillOpacity: 1, weight: 2 }}
                    eventHandlers={{ click: () => { if (!locked) add(p.point_id) } }}
                  >
                    <Tooltip direction="top" offset={[0, -6]}>{p.point_name}{locked ? '' : ' · clic para agregar'}</Tooltip>
                  </CircleMarker>
                ))}
                {routeCoords.length > 1 && <Polyline positions={routeCoords} pathOptions={{ color: '#111827', weight: 3, opacity: 0.75, dashArray: '6 6' }} />}
                {selected.map((id, i) => {
                  const p = byId.get(id)
                  if (!p || !validCoords(p.coordinates)) return null
                  const c: [number, number] = [toNum(p.coordinates[0]), toNum(p.coordinates[1])]
                  return (
                    <Fragment key={id}>
                      {p.radius ? <Circle center={c} radius={p.radius} pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.08 }} /> : null}
                      <CircleMarker center={c} radius={11} pathOptions={{ color: '#fff', weight: 2, fillColor: i === 0 ? '#16a34a' : '#111827', fillOpacity: 1 }}>
                        <Tooltip permanent direction="center" className={s.pinLabel}>{i + 1}</Tooltip>
                      </CircleMarker>
                    </Fragment>
                  )
                })}
              </MapContainer>
              <p className={s.mapHint}>Los puntos grises son puntos de interés que aún no están en la ruta. Haz clic en uno para agregarlo.</p>
            </div>
          </div>
        )}

        <div className={m.footer}>
          {Object.keys(errors).length > 1 && <span className={s.footError}>Revisa los {Object.keys(errors).length} campos marcados en rojo</span>}
          {saveError && <p className={m.error} role="alert">{saveError}</p>}
          <button type="button" className={`${m.btn} ${m.btnGhost}`} onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className={`${m.btn} ${m.btnPrimary}`} onClick={save} disabled={saving || loading || !detail}>
            <IconSave /> {saving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </div>
  )
}

