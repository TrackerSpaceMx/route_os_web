import { useState } from 'react'
import type { ReactNode, SyntheticEvent } from 'react'
import styles from './Sidebar.module.css'

export type View =
  | 'home' | 'route-config' | 'my-routes' | 'trip-assignment' | 'live-tracking'
  | 'users' | 'drivers' | 'points' | 'protocols'

const BRAND_NAME = 'RouteOS'
const BRAND_TAGLINE = 'Control de rutas'

const Svg = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
       strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

export const icons = {
  brand: (
    <Svg>
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" />
    </Svg>
  ),
  routeConfig: <Svg><circle cx="12" cy="12" r="10" /><path d="M8 12h8M12 8v8" /></Svg>,
  myRoutes: (
    <Svg>
      <circle cx="6" cy="19" r="3" /><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
      <circle cx="18" cy="5" r="3" />
    </Svg>
  ),
  trips: (
    <Svg>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </Svg>
  ),
  live: <Svg><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" /></Svg>,
  users: (
    <Svg>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </Svg>
  ),
  drivers: (
    <Svg>
      <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="12" cy="10" r="3" />
      <path d="M7 21v-1a5 5 0 0 1 10 0v1" />
    </Svg>
  ),
  points: <Svg><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></Svg>,
  protocols: <Svg><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></Svg>,
  logout: <Svg><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></Svg>,
  collapse: <Svg><path d="m15 18-6-6 6-6" /></Svg>,
  expand: <Svg><path d="m9 18 6-6-6-6" /></Svg>,
  close: <Svg><path d="M18 6 6 18M6 6l12 12" /></Svg>,
}

interface NavEntry { view: View; label: string; icon: ReactNode; adminOnly?: boolean }
interface NavGroup { title: string; items: NavEntry[] }

const NAV: NavGroup[] = [
  {
    title: 'Operación',
    items: [
      { view: 'live-tracking',   label: 'Monitoreo en vivo',    icon: icons.live },
      { view: 'trip-assignment', label: 'Asignación de viajes', icon: icons.trips },
    ],
  },
  {
    title: 'Rutas',
    items: [
      { view: 'my-routes',    label: 'Mis rutas',         icon: icons.myRoutes },
      { view: 'route-config', label: 'Crear ruta',        icon: icons.routeConfig, adminOnly: true },
      { view: 'points',       label: 'Puntos de interés', icon: icons.points },
    ],
  },
  {
    title: 'Configuración',
    items: [
      { view: 'drivers',   label: 'Conductores', icon: icons.drivers },
      { view: 'protocols', label: 'Protocolos',  icon: icons.protocols },
      { view: 'users',     label: 'Usuarios',    icon: icons.users },
    ],
  },
]

export const VIEW_TITLES: Record<View, string> = {
  home: 'Inicio',
  'route-config': 'Crear ruta',
  'my-routes': 'Mis rutas',
  'trip-assignment': 'Asignación de viajes',
  'live-tracking': 'Monitoreo en vivo',
  users: 'Usuarios',
  drivers: 'Conductores',
  points: 'Puntos de interés',
  protocols: 'Protocolos',
}

export const VIEW_GROUPS: Record<View, string> = Object.fromEntries(
  NAV.flatMap(g => g.items.map(n => [n.view, g.title])),
) as Record<View, string>

interface Props {
  activeView: View
  isAdmin: boolean
  collapsed: boolean
  mobileOpen: boolean
  userName: string
  userRole: string
  onNavigate: (view: View) => void
  onLogout: () => void
  onToggleCollapse: () => void
  onCloseMobile: () => void
}

const ROLE_LABEL: Record<string, string> = { admin: 'Administrador', monitoring: 'Monitorista', operator: 'Operador' }

export default function Sidebar({
  activeView, isAdmin, collapsed, mobileOpen, userName, userRole,
  onNavigate, onLogout, onToggleCollapse, onCloseMobile,
}: Props) {
  const initials = userName.slice(0, 2).toUpperCase()
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null)
  const showTip = (text: string, always = false) => (e: SyntheticEvent<HTMLElement>) => {
    if (!collapsed && !always) return
    if (window.matchMedia('(max-width: 860px)').matches) return
    const r = e.currentTarget.getBoundingClientRect()
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 })
  }
  const hideTip = () => setTip(null)
  const tipProps = (text: string, always = false) => ({
    onMouseEnter: showTip(text, always),
    onMouseLeave: hideTip,
    onFocus: showTip(text, always),
    onBlur: hideTip,
  })
  const cls = [styles.sidebar, collapsed ? styles.collapsed : '', mobileOpen ? styles.mobileOpen : ''].join(' ')

  return (
    <>
      {mobileOpen && <div className={styles.overlay} onClick={onCloseMobile} />}
      <aside className={cls} aria-label="Menú principal">
        <button
          type="button"
          className={styles.edgeToggle}
          onClick={() => { hideTip(); onToggleCollapse() }}
          aria-label={collapsed ? 'Mostrar menú' : 'Ocultar menú'}
          aria-expanded={!collapsed}
          {...tipProps(collapsed ? 'Mostrar menú' : 'Ocultar menú', true)}
        >
          {collapsed ? icons.expand : icons.collapse}
        </button>

        <div className={styles.brandRow}>
          <button type="button" className={styles.brand} onClick={() => onNavigate('live-tracking')} aria-label={BRAND_NAME} {...tipProps(BRAND_NAME)}>
            <span className={styles.brandMark}>{icons.brand}</span>
            <span className={styles.brandText}>
              <b>{BRAND_NAME}</b>
              <small>{BRAND_TAGLINE}</small>
            </span>
          </button>
          <button type="button" className={styles.mobileClose} onClick={onCloseMobile} aria-label="Cerrar menú">
            {icons.close}
          </button>
        </div>

        <nav className={styles.nav}>
          {NAV.map(group => {
            const items = group.items.filter(n => !n.adminOnly || isAdmin)
            if (!items.length) return null
            return (
              <div key={group.title} className={styles.group}>
                <div className={styles.groupTitle}>{group.title}</div>
                {items.map(n => {
                  const active = activeView === n.view
                  return (
                    <button
                      key={n.view}
                      type="button"
                      className={`${styles.item} ${active ? styles.active : ''}`}
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? n.label : undefined}
                      {...tipProps(n.label)}
                      onClick={() => { hideTip(); onNavigate(n.view) }}
                    >
                      {n.icon}
                      <span className={styles.label}>{n.label}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </nav>

        <div className={styles.me}>
          <span className={styles.avatar}>{initials}</span>
          <div className={styles.meText}>
            <b>{userName}</b>
            <small>{ROLE_LABEL[userRole] ?? userRole}</small>
          </div>
          <button type="button" className={styles.logout} onClick={onLogout} aria-label="Cerrar sesión" {...tipProps('Cerrar sesión', true)}>
            {icons.logout}
          </button>
        </div>
      </aside>
      {tip && <div className={styles.tip} role="tooltip" style={{ top: tip.top, left: tip.left }}>{tip.text}</div>}
    </>
  )
}
