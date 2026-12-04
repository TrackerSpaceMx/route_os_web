import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Trip } from './MonitoringContent'
import { API } from '../config'
import { fmtDate, fmtDateTime, daysUntil } from '../utils/tripFormat'
import { ACTION_LABELS, RULE_GROUP_TITLES, RULE_INFO, SEVERITY_LABELS, thresholdText } from '../utils/protocolCatalog'
import type { RuleInfo } from '../utils/protocolCatalog'
import ms from './MonitoringContent.module.css'
import d from './TripDrawer.module.css'

type TabKey = 'summary' | 'driver' | 'stops' | 'protocol'

interface DriverInfo {
  id: string
  name: string
  employee_number: string
  phone: string
  phone_secondary: string
  photo_url: string | null
  license_number: string
  license_expiry: string | null
  notes: string | null
  available: boolean
}

interface TripDetail {
  protocol_profile_id: string
  driver_phone: string | null
  driver_phone_secondary: string | null
  stops: { sequence_order: number; dwell_time: number | null; label: string }[]
}

interface ProtocolAction { action_type: string; delay_minutes: number; escalate: boolean }
interface ProtocolRule {
  rule_type: string
  is_enabled: boolean
  is_locked: boolean
  severity: string
  risk_impact: number
  threshold_value: number | null
  threshold_unit: string | null
  actions: ProtocolAction[]
}
interface ProtocolDetail { name: string; description: string | null; is_default: boolean; rules: ProtocolRule[] }

interface StopRow { order: number; name: string; scheduled: string | null; status: string | null; dwellMin: number | null }

interface Props {
  trip: Trip
  token: string | null
  statusLabel: string
  statusTone: string
  riskTone: string
  canStart: boolean
  onStart: (t: Trip) => void
  onShowMap: (t: Trip) => void
  onClose: () => void
}

const P = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const IconClose = () => <svg {...P} width={18} height={18}><path d="M18 6 6 18M6 6l12 12" /></svg>
const IconPlay = () => <svg {...P} width={13} height={13} fill="currentColor"><polygon points="6 4 19 12 6 20 6 4" /></svg>
const IconMap = () => <svg {...P} width={15} height={15}><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" /><path d="M9 3v15M15 6v15" /></svg>
const IconPhone = () => <svg {...P} width={15} height={15}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
const IconShield = () => <svg {...P} width={15} height={15}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
const IconAlert = () => <svg {...P} width={14} height={14}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
const IconCheck = () => <svg {...P} width={12} height={12} strokeWidth={3}><path d="M20 6 9 17l-5-5" /></svg>
const IconLink = () => <svg {...P} width={12} height={12}><path d="M7 17 17 7M8 7h9v9" /></svg>

const STOP_STATUS: Record<string, { label: string; cls: string }> = {
  pending:   { label: 'Pendiente',     cls: d.stopPending },
  on_time:   { label: 'A tiempo',      cls: d.stopOk },
  early:     { label: 'Anticipada',    cls: d.stopOk },
  done:      { label: 'Visitada',      cls: d.stopOk },
  completed: { label: 'Visitada',      cls: d.stopOk },
  delayed:   { label: 'Con retraso',   cls: d.stopLate },
  skipped:   { label: 'Omitida',       cls: d.stopSkip },
}

const json = async (res: Response) => (res.status === 204 ? null : res.ok ? res.json() : Promise.reject(res.status))

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`${d.field} ${wide ? d.fieldWide : ''}`}>
      <span className={d.fieldLabel}>{label}</span>
      <span className={d.fieldValue}>{children}</span>
    </div>
  )
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={d.section}>
      <header className={d.sectionHead}><h3>{title}</h3>{aside}</header>
      {children}
    </section>
  )
}

function Initials({ name, size }: { name: string; size: 'lg' | 'sm' }) {
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'
  return <span className={`${d.initials} ${size === 'lg' ? d.initialsLg : ''}`} aria-hidden="true">{text}</span>
}

function Photo({ url, name }: { url: string | null; name: string }) {
  const [broken, setBroken] = useState(false)
  if (url && /^https?:\/\//i.test(url) && !broken) {
    return <img className={d.photo} src={url} alt={`Foto de ${name}`} onError={() => setBroken(true)} />
  }
  return <Initials name={name} size="lg" />
}

const telHref = (v: string) => `tel:${v.replace(/[^\d+]/g, '')}`

export default function TripDrawer({ trip, token, statusLabel, statusTone, riskTone, canStart, onStart, onShowMap, onClose }: Props) {
  const [tab, setTab] = useState<TabKey>('summary')
  const [detail, setDetail] = useState<TripDetail | null>(null)
  const [driver, setDriver] = useState<DriverInfo | null>(null)
  const [driverState, setDriverState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [protocol, setProtocol] = useState<ProtocolDetail | null>(null)
  const [protocolState, setProtocolState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [stops, setStops] = useState<StopRow[] | null>(null)

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let off = false
    setDetail(null); setProtocol(null); setProtocolState('loading')
    fetch(`${API}/trip-assigment/${trip.id}`, { headers })
      .then(json)
      .then(j => {
        if (off) return
        const t = j?.data as TripDetail | undefined
        setDetail(t ?? null)
        if (!t?.protocol_profile_id) { setProtocolState('error'); return }
        return fetch(`${API}/protocol-profile/${t.protocol_profile_id}`, { headers })
          .then(json)
          .then(p => { if (!off) { setProtocol(p?.data ?? null); setProtocolState(p?.data ? 'ok' : 'error') } })
      })
      .catch(() => { if (!off) setProtocolState('error') })
    return () => { off = true }
  }, [trip.id, headers])

  useEffect(() => {
    let off = false
    setDriverState('loading')
    fetch(`${API}/drivers`, { headers })
      .then(json)
      .then(j => {
        if (off) return
        const list: Record<string, unknown>[] = Array.isArray(j?.data) ? j.data : []
        const r = list.find(x => String(x.id) === trip.driverId)
        if (!r) { setDriver(null); setDriverState('error'); return }
        setDriver({
          id: String(r.id),
          name: String(r.name ?? trip.driverName),
          employee_number: String(r.employee_number ?? ''),
          phone: String(r.phone ?? ''),
          phone_secondary: String(r.phone_secondary ?? ''),
          photo_url: r.photo_url ? String(r.photo_url) : null,
          license_number: String(r.license_number ?? ''),
          license_expiry: r.license_expiry ? String(r.license_expiry) : null,
          notes: r.notes ? String(r.notes) : null,
          available: Boolean(r.available),
        })
        setDriverState('ok')
      })
      .catch(() => { if (!off) setDriverState('error') })
    return () => { off = true }
  }, [trip.driverId, trip.driverName, headers])

  useEffect(() => {
    let off = false
    fetch(`${API}/monitoring/${trip.id}/stops`, { headers })
      .then(json)
      .then(j => {
        if (off) return
        const raw: Record<string, unknown>[] = Array.isArray(j?.data) ? j.data : []
        setStops(raw.map(r => ({
          order: Number(r.stop_sequence ?? r.stop_order ?? 0),
          name: String(r.name ?? ''),
          scheduled: r.scheduled_arrival ? String(r.scheduled_arrival) : null,
          status: r.status ? String(r.status) : null,
          dwellMin: null,
        })).sort((a, b) => a.order - b.order))
      })
      .catch(() => { if (!off) setStops(prev => prev ?? []) })
    return () => { off = true }
  }, [trip.id, trip.doneStops, trip.lastPositionAt, headers])

  const stopRows = useMemo(() => (stops ?? []).map(st => {
    const det = detail?.stops.find(x => x.sequence_order === st.order)
    return { ...st, dwellMin: det?.dwell_time ? Math.round(det.dwell_time / 60) : null, name: st.name || det?.label || `Parada ${st.order}` }
  }), [stops, detail])

  const progress = trip.totalStops > 0 ? Math.round((trip.doneStops / trip.totalStops) * 100) : 0
  const late = (trip.departureDelayMin ?? 0) > 0
  const phone = detail?.driver_phone || driver?.phone || ''
  const expiryDays = daysUntil(driver?.license_expiry)
  const hasPosition = trip.lastLatitude !== null && trip.lastLongitude !== null

  const enabledRules = (protocol?.rules ?? []).filter(r => r.is_enabled)
  const disabledRules = (protocol?.rules ?? []).filter(r => !r.is_enabled)
  const groups = (['security', 'route', 'operations'] as RuleInfo['group'][])
    .map(g => ({ id: g, title: RULE_GROUP_TITLES[g], rules: enabledRules.filter(r => (RULE_INFO[r.rule_type]?.group ?? 'operations') === g) }))
    .filter(g => g.rules.length)

  const TABS: { key: TabKey; label: string; count?: number }[] = [
    { key: 'summary', label: 'Resumen' },
    { key: 'driver', label: 'Operador' },
    { key: 'stops', label: 'Paradas', count: trip.totalStops || stopRows.length },
    { key: 'protocol', label: 'Protocolo', count: enabledRules.length || undefined },
  ]

  return (
    <div className={d.overlay} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <aside className={d.drawer} role="dialog" aria-modal="true" aria-labelledby="trip-drawer-title">
        <header className={d.head}>
          <div className={d.headTop}>
            <span className={d.kicker}>Viaje #{String(trip.displayId).padStart(3, '0')}{trip.routeName ? ` · ${trip.routeName}` : ''}</span>
            <button type="button" className={d.close} onClick={onClose} aria-label="Cerrar panel"><IconClose /></button>
          </div>
          <h2 id="trip-drawer-title" className={d.title}>{trip.folio}</h2>
          <p className={d.sub}>{[trip.clientName, trip.vehicleName, trip.vehiclePlate].filter(Boolean).join(' · ') || '—'}</p>
          <div className={d.badges}>
            <span className={`${ms.pill} ${ms[`tone_${statusTone}`]}`}><i className={ms.dot} />{statusLabel}</span>
            <span className={`${ms.riskChip} ${ms[`text_${riskTone}`]}`}>Riesgo {trip.riskScore}%</span>
            {trip.openEvents > 0 && <span className={d.flagRed}><IconAlert />{trip.openEvents} {trip.openEvents === 1 ? 'evento abierto' : 'eventos abiertos'}</span>}
            {!trip.onSchedule && <span className={d.flagRed}>Fuera de horario</span>}
          </div>
          <div className={d.actions}>
            {canStart && trip.tripStatus === 'scheduled' && (
              <button type="button" className={d.btnPrimary} onClick={() => onStart(trip)}><IconPlay />Iniciar viaje</button>
            )}
            <button type="button" className={d.btn} onClick={() => onShowMap(trip)}><IconMap />Ver en mapa</button>
            {phone && <a className={d.btn} href={telHref(phone)}><IconPhone />Llamar</a>}
          </div>
        </header>

        <nav className={d.tabs} role="tablist" aria-label="Información del viaje">
          {TABS.map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`${d.tab} ${tab === t.key ? d.tabOn : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
              {t.count !== undefined && <span className={d.tabCount}>{t.count}</span>}
            </button>
          ))}
        </nav>

        <div className={d.body}>
          {tab === 'summary' && (
            <>
              <Section title="Avance">
                <div className={d.progressTop}>
                  <span className={d.big}>{trip.doneStops} <small>de {trip.totalStops} paradas</small></span>
                  <span className={d.pct}>{progress}%</span>
                </div>
                <div className={ms.bar}><div className={`${ms.barFill} ${progress >= 100 ? ms.fill_green : ms.fill_dark}`} style={{ width: `${progress}%` }} /></div>
                {trip.delayedStops > 0 && <p className={d.noteRed}><IconAlert />{trip.delayedStops} {trip.delayedStops === 1 ? 'parada con retraso' : 'paradas con retraso'}</p>}
              </Section>

              <Section title="Horario">
                <div className={d.grid}>
                  <Field label="Salida programada">{fmtDateTime(trip.scheduledDeparture)}</Field>
                  <Field label="Salida real">
                    <span className={late ? ms.text_amber : undefined}>{fmtDateTime(trip.realDeparture)}{late && trip.realDeparture && ` (+${trip.departureDelayMin} min)`}</span>
                  </Field>
                  <Field label="ETA">{fmtDateTime(trip.eta)}</Field>
                  <Field label="ETA planeada">{fmtDateTime(trip.etaPlanned)}</Field>
                </div>
              </Section>

              <Section title="Unidad">
                <div className={d.grid}>
                  <Field label="Vehículo">{trip.vehicleName || '—'}</Field>
                  <Field label="Placa"><span className={d.mono}>{trip.vehiclePlate || '—'}</span></Field>
                  <Field label="Última posición">
                    {hasPosition
                      ? <a className={d.link} href={`https://www.google.com/maps?q=${trip.lastLatitude},${trip.lastLongitude}`} target="_blank" rel="noreferrer">{trip.lastLatitude!.toFixed(5)}, {trip.lastLongitude!.toFixed(5)} <IconLink /></a>
                      : 'Sin posición reportada'}
                  </Field>
                  <Field label="Velocidad">{trip.lastSpeedKmh !== null ? `${trip.lastSpeedKmh} km/h` : '—'}</Field>
                  <Field label="Último reporte">{fmtDateTime(trip.lastPositionAt)}</Field>
                </div>
              </Section>

              <Section title="Asignación">
                <div className={d.grid}>
                  <Field label="Empresa">{trip.clientName || '—'}</Field>
                  <Field label="Ruta">{trip.routeName || '—'}</Field>
                  <Field label="Operador">
                    <button type="button" className={d.linkBtn} onClick={() => setTab('driver')}>{trip.driverName}</button>
                  </Field>
                  <Field label="Protocolo">
                    <button type="button" className={d.linkBtn} onClick={() => setTab('protocol')}>{trip.protocolName || 'Sin protocolo'}</button>
                  </Field>
                </div>
              </Section>
            </>
          )}

          {tab === 'driver' && (
            <>
              <div className={d.person}>
                <Photo url={driver?.photo_url ?? trip.photoUrl} name={trip.driverName} />
                <div className={d.personText}>
                  <b>{driver?.name ?? trip.driverName}</b>
                  <span>No. de empleado <span className={d.mono}>{driver?.employee_number || trip.employeeNumber || '—'}</span></span>
                </div>
              </div>
              {driverState === 'loading' && <p className={d.muted}>Cargando datos del operador…</p>}
              {driverState === 'error' && <p className={d.muted}>No se encontraron los datos completos del operador.</p>}
              {driver && (
                <>
                  <Section title="Contacto">
                    <div className={d.contacts}>
                      {[{ label: 'Principal', v: driver.phone, used: detail?.driver_phone }, { label: 'Secundario', v: driver.phone_secondary, used: detail?.driver_phone_secondary }].map(c => (
                        <div key={c.label} className={d.contact}>
                          <div className={d.contactText}>
                            <span className={d.fieldLabel}>Teléfono {c.label.toLowerCase()}</span>
                            <span className={d.fieldValue}>{c.v || 'No registrado'}</span>
                            {c.v && c.used && <span className={d.tagSoft}>Asignado a este viaje</span>}
                          </div>
                          {c.v && <a className={d.iconBtn} href={telHref(c.v)} aria-label={`Llamar al teléfono ${c.label.toLowerCase()}`}><IconPhone /></a>}
                        </div>
                      ))}
                    </div>
                  </Section>
                  <Section title="Licencia">
                    <div className={d.grid}>
                      <Field label="Número"><span className={d.mono}>{driver.license_number || '—'}</span></Field>
                      <Field label="Vencimiento">
                        {fmtDate(driver.license_expiry)}
                        {expiryDays !== null && expiryDays < 0 && <span className={d.flagRed}>Vencida</span>}
                        {expiryDays !== null && expiryDays >= 0 && expiryDays <= 30 && <span className={d.flagAmber}>Vence en {expiryDays} {expiryDays === 1 ? 'día' : 'días'}</span>}
                      </Field>
                    </div>
                  </Section>
                  {driver.notes && (
                    <Section title="Notas">
                      <p className={d.notes}>{driver.notes}</p>
                    </Section>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'stops' && (
            <Section title="Recorrido" aside={<span className={d.muted}>{trip.doneStops} de {trip.totalStops} visitadas</span>}>
              {stops === null && <p className={d.muted}>Cargando paradas…</p>}
              {stops !== null && stopRows.length === 0 && <p className={d.muted}>Este viaje no tiene paradas registradas.</p>}
              {stopRows.length > 0 && (
                <ol className={d.timeline}>
                  {stopRows.map((st, i) => {
                    const done = i < trip.doneStops || ['done', 'completed', 'on_time', 'early'].includes(st.status ?? '')
                    const next = !done && i === trip.doneStops
                    const meta = STOP_STATUS[st.status ?? ''] ?? null
                    return (
                      <li key={`${st.order}-${i}`} className={`${d.step} ${done ? d.stepDone : next ? d.stepNext : ''}`}>
                        <span className={d.stepDot}>{done ? <IconCheck /> : st.order || i + 1}</span>
                        <div className={d.stepBody}>
                          <div className={d.stepTop}>
                            <b>{st.name}</b>
                            {next && <span className={d.tagNext}>Siguiente</span>}
                            {meta && !next && <span className={`${d.stopTag} ${meta.cls}`}>{meta.label}</span>}
                          </div>
                          <span className={d.stepMeta}>
                            {i === 0 ? 'Inicio' : i === stopRows.length - 1 ? 'Destino final' : `Parada ${i}`}
                            {' · '}Llegada {fmtDateTime(st.scheduled)}
                            {st.dwellMin !== null && ` · espera ${st.dwellMin} min`}
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </Section>
          )}

          {tab === 'protocol' && (
            <>
              <div className={d.protoHead}>
                <span className={d.protoIcon}><IconShield /></span>
                <div>
                  <b>{protocol?.name ?? trip.protocolName ?? 'Sin protocolo'}</b>
                  {protocol?.is_default && <span className={d.tagSoft}>Predeterminado</span>}
                  {protocol?.description && <p className={d.muted}>{protocol.description}</p>}
                </div>
              </div>
              {protocolState === 'loading' && <p className={d.muted}>Cargando reglas…</p>}
              {protocolState === 'error' && <p className={d.muted}>No se pudo cargar el detalle del protocolo.</p>}
              {protocolState === 'ok' && enabledRules.length === 0 && <p className={d.muted}>Este protocolo no tiene reglas activas.</p>}
              {groups.map(g => (
                <Section key={g.id} title={g.title} aside={<span className={d.muted}>{g.rules.length} {g.rules.length === 1 ? 'regla' : 'reglas'}</span>}>
                  <div className={d.rules}>
                    {g.rules.map(r => {
                      const info = RULE_INFO[r.rule_type]
                      return (
                        <div key={r.rule_type} className={d.rule}>
                          <div className={d.ruleTop}>
                            <b>{info?.label ?? r.rule_type}</b>
                            <span className={`${d.sev} ${d[`sev_${r.severity}`] ?? ''}`}>{SEVERITY_LABELS[r.severity] ?? r.severity}</span>
                          </div>
                          <p className={d.ruleLine}>
                            {info?.thresholdLabel ?? 'Umbral'}: <b>{thresholdText(r.threshold_value, r.threshold_unit)}</b> · suma <b>{r.risk_impact}%</b> al riesgo
                          </p>
                          {r.actions.length > 0 ? (
                            <ul className={d.ruleActions}>
                              {r.actions.map((a, i) => (
                                <li key={i}>
                                  {ACTION_LABELS[a.action_type] ?? a.action_type}
                                  <span>{a.delay_minutes > 0 ? ` · a los ${a.delay_minutes} min` : ' · inmediato'}{a.escalate ? ' · escala' : ''}</span>
                                </li>
                              ))}
                            </ul>
                          ) : <p className={d.ruleNone}>Solo suma al riesgo, sin acciones automáticas.</p>}
                        </div>
                      )
                    })}
                  </div>
                </Section>
              ))}
              {disabledRules.length > 0 && (
                <p className={d.disabled}>
                  Inactivas: {disabledRules.map(r => RULE_INFO[r.rule_type]?.label ?? r.rule_type).join(', ')}
                </p>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
