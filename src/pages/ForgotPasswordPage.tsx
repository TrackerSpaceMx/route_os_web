import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import LeftPanel from '../components/LeftPanel'
import FieldError from '../components/FieldError'
import { collect, focusFirstError, invalid, rules } from '../utils/validation'
import type { FieldErrors } from '../utils/validation'
import f from '../components/LoginForm.module.css'
import styles from './AuthPage.module.css'
import { API } from '../config'

const IconMail = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 5L2 7" /></svg>
)
const IconMailSm = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 5L2 7" /></svg>
)
const IconCheck = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
)

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const found = collect({ email: [rules.required(email, 'El correo'), rules.email(email)] })
    setErrors(found)
    if (Object.keys(found).length) {
      focusFirstError(found)
      return
    }
    setLoading(true)
    setError(null)
    try {
      await fetch(`${API}/auth/recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      setSent(true)
    } catch {
      setError('No se pudo conectar al servidor. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.root}>
      <LeftPanel />
      <div className={styles.right}>
        <div className={styles.container}>
          {!sent ? (
            <>
              <span className={styles.badge}><IconMail /></span>
              <h2 className={styles.title}>¿Olvidaste tu contraseña?</h2>
              <p className={styles.subtitle}>Escribe tu correo y te enviaremos un enlace para crear una nueva.</p>

              <form className={f.fields} onSubmit={handleSubmit} noValidate>
                <div data-field="email">
                  <label className={f.label} htmlFor="fp-email">Correo electrónico</label>
                  <div className={`${f.inputGroup} ${invalid(errors, 'email')}`}>
                    <span className={f.inputIcon}><IconMailSm /></span>
                    <input
                      id="fp-email"
                      className={f.inputField}
                      type="email"
                      placeholder="nombre@empresa.mx"
                      value={email}
                      onChange={e => { setEmail(e.target.value); setErrors({}); setError(null) }}
                      autoComplete="email"
                      autoFocus
                    />
                  </div>
                  <FieldError message={errors.email} />
                </div>

                {error && <p className={f.errorMsg} role="alert">{error}</p>}

                <button className={f.submitBtn} type="submit" disabled={loading}>
                  {loading ? 'Enviando…' : 'Enviar enlace de recuperación'}
                </button>
              </form>

              <Link to="/login" className={styles.back}>← Volver al inicio de sesión</Link>
            </>
          ) : (
            <>
              <span className={`${styles.badge} ${styles.badgeOk}`}><IconCheck /></span>
              <h2 className={styles.title}>Revisa tu correo</h2>
              <p className={styles.subtitle}>
                Si <strong>{email.trim()}</strong> está registrado, recibirás un enlace para restablecer tu contraseña en los próximos minutos.
              </p>
              <p className={styles.hint}>¿No lo ves? Revisa tu carpeta de spam.</p>
              <Link to="/login" className={`${f.submitBtn} ${styles.linkBtn}`}>Volver al inicio de sesión</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
