import styles from './Toast.module.css'

interface Props {
  message: string | null
  level?: 'ok' | 'info' | 'warn' | 'danger'
  title?: string
}

const TITLES = { ok: 'Listo', info: 'Aviso', warn: 'Atención', danger: 'Error' }

export default function Toast({ message, level = 'ok', title }: Props) {
  if (!message) return null
  const time = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
  return (
    <div className={`${styles.toast} ${styles[level]}`} role="status" aria-live="polite">
      <div className={styles.head}>
        <span className={styles.dot} />
        <b>{title ?? TITLES[level]}</b>
        <span>· {time}</span>
      </div>
      <div className={styles.text}>{message}</div>
      <div className={styles.bar} />
    </div>
  )
}
