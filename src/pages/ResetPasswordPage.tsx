import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import LeftPanel from '../components/LeftPanel'
import LockIcon from '../components/LockIcon'
import EyeIcon from '../components/EyeIcon'
import FieldError from '../components/FieldError'
import { apiMessage, collect, focusFirstError, invalid, rules, withoutError } from '../utils/validation'
import type { FieldErrors } from '../utils/validation'
import f from '../components/LoginForm.module.css'
import styles from './AuthPage.module.css'
import { API } from '../config'

const IconKey = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" /></svg>
)
const IconCheck = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
)

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const [token] = useState(searchParams.get('token') ?? '')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(token ? null : 'El enlace no es válido. Solicita un nuevo correo de recuperación.')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [done, setDone] = useState(false)
  const navigate = useNavigate()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token) return
    const found = collect({
      new_password: [rules.required(newPassword, 'La nueva contraseña'), rules.password(newPassword)],
      confirm: [rules.required(confirmPassword, 'La confirmación'), confirmPassword && confirmPassword !== newPassword ? 'Las contraseñas no coinciden' : ''],
    })
    setErrors(found)
    if (Object.keys(found).length) {
      focusFirstError(found)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API}/auth/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, new_password: newPassword }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setError(res.status === 400 || res.status === 401 || res.status === 404
          ? 'El enlace expiró o ya se usó. Solicita uno nuevo.'
          : apiMessage(data, 'No se pudo restablecer la contraseña.'))
        return
      }
      setDone(true)
      setTimeout(() => navigate('/login'), 3000)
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
          {!done ? (
            <>
              <span className={styles.badge}><IconKey /></span>
              <h2 className={styles.title}>Nueva contraseña</h2>
              <p className={styles.subtitle}>Usa al menos 8 caracteres, combinando letras y números.</p>

              <form className={f.fields} onSubmit={handleSubmit} noValidate>
                <div data-field="new_password">
                  <label className={f.label} htmlFor="rp-new">Nueva contraseña</label>
                  <div className={`${f.inputGroup} ${invalid(errors, 'new_password')}`}>
                    <span className={f.inputIcon}><LockIcon /></span>
                    <input
                      id="rp-new"
                      className={f.inputField}
                      type={showNew ? 'text' : 'password'}
                      placeholder="Nueva contraseña"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={e => { setNewPassword(e.target.value); setErrors(x => withoutError(x, 'new_password')) }}
                      disabled={!token}
                      autoFocus
                    />
                    <button className={f.eyeBtn} onClick={() => setShowNew(v => !v)} type="button" aria-label={showNew ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                      <EyeIcon visible={showNew} />
                    </button>
                  </div>
                  <FieldError message={errors.new_password} />
                </div>

                <div data-field="confirm">
                  <label className={f.label} htmlFor="rp-confirm">Confirmar contraseña</label>
                  <div className={`${f.inputGroup} ${invalid(errors, 'confirm')}`}>
                    <span className={f.inputIcon}><LockIcon /></span>
                    <input
                      id="rp-confirm"
                      className={f.inputField}
                      type={showConfirm ? 'text' : 'password'}
                      placeholder="Repite la contraseña"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={e => { setConfirmPassword(e.target.value); setErrors(x => withoutError(x, 'confirm')) }}
                      disabled={!token}
                    />
                    <button className={f.eyeBtn} onClick={() => setShowConfirm(v => !v)} type="button" aria-label={showConfirm ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                      <EyeIcon visible={showConfirm} />
                    </button>
                  </div>
                  <FieldError message={errors.confirm} />
                </div>

                {error && <p className={f.errorMsg} role="alert">{error}</p>}

                <button className={f.submitBtn} type="submit" disabled={loading || !token}>
                  {loading ? 'Guardando…' : 'Restablecer contraseña'}
                </button>
              </form>

              <Link to={token ? '/login' : '/forgot-password'} className={styles.back}>
                {token ? '← Volver al inicio de sesión' : '← Solicitar un nuevo enlace'}
              </Link>
            </>
          ) : (
            <>
              <span className={`${styles.badge} ${styles.badgeOk}`}><IconCheck /></span>
              <h2 className={styles.title}>Contraseña actualizada</h2>
              <p className={styles.subtitle}>Ya puedes entrar con tu nueva contraseña. Te llevamos al inicio de sesión en unos segundos.</p>
              <Link to="/login" className={`${f.submitBtn} ${styles.linkBtn}`}>Ir al inicio de sesión</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
