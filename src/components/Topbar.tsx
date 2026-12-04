import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import styles from './Topbar.module.css'
import { API } from '../config'

interface Alert {
  id: string
  folio: string
  plate: string
  driver: string
  reason: string
  level: 'danger' | 'warn'
}

interface Props {
  title: string
  group: string
  onOpenMenu: () => void
  onGoMonitoring: () => void
}

const POLL_MS = 60000

const IconMenu = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
)
const IconBell = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
)
const IconExpand = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
)
const IconShrink = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" /></svg>
)

function buildAlerts(rows: Record<string, unknown>[]): Alert[] {
  const out: Alert[] = []
  for (const r of rows) {
    const status = String(r.display_status ?? '')
    if (status === 'completed' || status === 'cancelled') continue
    const base = {
      id: String(r.id ?? ''),
      folio: String(r.folio ?? '—'),
      plate: String(r.vehicle_plate ?? ''),
      driver: String(r.driver_name ?? ''),
    }
    const risk = Number(r.risk_score ?? 0)
    const events = Number(r.open_events ?? 0)
    const delayed = Number(r.delay_stops ?? r.delayed_stops ?? 0)
    if (status === 'at_risk' || risk >= 50) {
      out.push({ ...base, reason: `Riesgo ${risk}%${events ? ` · ${events} evento(s) abierto(s)` : ''}`, level: 'danger' })
    } else if (events > 0) {
      out.push({ ...base, reason: `${events} evento(s) de protocolo abierto(s)`, level: 'warn' })
    } else if (delayed > 0) {
      out.push({ ...base, reason: `${delayed} parada(s) con retraso`, level: 'warn' })
    }
  }
  return out
}

export default function Topbar({ title, group, onOpenMenu, onGoMonitoring }: Props) {
  const { token } = useAuth()
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [open, setOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const popRef = useRef<HTMLDivElement>(null)

  const loadAlerts = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetch(`${API}/monitoring`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.status === 204) { setAlerts([]); return }
      if (!res.ok) return
      const json = await res.json()
      setAlerts(buildAlerts(Array.isArray(json.data) ? json.data : []))
    } catch {
      return
    }
  }, [token])

  useEffect(() => {
    loadAlerts()
    const t = setInterval(loadAlerts, POLL_MS)
    return () => clearInterval(t)
  }, [loadAlerts])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
    else document.documentElement.requestFullscreen().catch(() => undefined)
  }

  const danger = alerts.filter(a => a.level === 'danger').length

  return (
    <header className={styles.top}>
      <button type="button" className={`${styles.iconBtn} ${styles.menuBtn}`} onClick={onOpenMenu} aria-label="Abrir menú">
        <IconMenu />
      </button>

      <nav className={styles.crumbs} aria-label="Ubicación">
        {group && <><span className={styles.crumbGroup}>{group}</span><span className={styles.crumbSep}>/</span></>}
        <span className={styles.crumbCurrent}>{title}</span>
      </nav>

      <div className={styles.right}>
        <div className={styles.bellWrap} ref={popRef}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => { setOpen(o => !o); if (!open) loadAlerts() }}
            aria-label="Alertas de viajes"
          >
            <IconBell />
            {alerts.length > 0 && (
              <span className={`${styles.badge} ${danger ? styles.badgeDanger : styles.badgeWarn}`}>{alerts.length}</span>
            )}
          </button>
          {open && (
            <div className={styles.pop}>
              <div className={styles.popHead}>
                <b>Alertas de viajes</b>
                <span>{alerts.length ? `${alerts.length} activa(s)` : 'Sin alertas'}</span>
              </div>
              <div className={styles.popBody}>
                {alerts.length === 0 && <div className={styles.empty}>Todos los viajes en curso van sin incidencias.</div>}
                {alerts.map(a => (
                  <button
                    type="button"
                    key={a.id + a.reason}
                    className={styles.alert}
                    onClick={() => { setOpen(false); onGoMonitoring() }}
                  >
                    <span className={`${styles.alertDot} ${a.level === 'danger' ? styles.dotDanger : styles.dotWarn}`} />
                    <span className={styles.alertText}>
                      <b>{a.folio}{a.plate ? ` · ${a.plate}` : ''}</b>
                      <small>{a.reason}{a.driver ? ` · ${a.driver}` : ''}</small>
                    </span>
                  </button>
                ))}
              </div>
              <button type="button" className={styles.popFoot} onClick={() => { setOpen(false); onGoMonitoring() }}>
                Ir a monitoreo en vivo
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className={`${styles.iconBtn} ${styles.fsBtn}`}
          onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          title={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
        >
          {fullscreen ? <IconShrink /> : <IconExpand />}
        </button>
      </div>
    </header>
  )
}
