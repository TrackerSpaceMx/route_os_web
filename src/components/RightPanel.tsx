import LoginForm from './LoginForm'
import styles from './RightPanel.module.css'

export default function RightPanel() {
  return (
    <div className={styles.panel}>
      <div className={styles.container}>
        <h2 className={styles.title}>Bienvenido</h2>
        <p className={styles.subtitle}>Ingresa con tu usuario para continuar</p>

        <LoginForm />

        <p className={styles.by}>Por PSLOG</p>
      </div>
    </div>
  )
}
