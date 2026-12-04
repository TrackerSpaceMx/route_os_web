import styles from './LeftPanel.module.css'

const features = [
  { title: 'Monitoreo en tiempo real', text: 'Posición, avance y llegadas a cada punto de visita.' },
  { title: 'Protocolos automáticos', text: 'Reglas por viaje para desvíos, paradas, pánico y más.' },
  { title: 'Rutas y geocercas', text: 'Puntos de visita reutilizables con tiempos de espera por parada.' },
]

const Check = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
)

export default function LeftPanel() {
  return (
    <div className={styles.panel}>
      <div className={styles.grid} aria-hidden="true" />

      <div className={styles.logo}>
        <span className={styles.mark}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
            <path d="M15 18H9" />
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
            <circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" />
          </svg>
        </span>
        <span>RouteOS</span>
      </div>

      <div className={styles.hero}>
        <h1>Cada ruta,<br />bajo control.</h1>
        <p>Planea, asigna y monitorea los viajes de tu flota desde un solo lugar.</p>
        <ul className={styles.features}>
          {features.map(f => (
            <li key={f.title}>
              <span className={styles.check}><Check /></span>
              <span><b>{f.title}</b><small>{f.text}</small></span>
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.foot}>Integrado con la plataforma de rastreo Fulltrack</p>
    </div>
  )
}
