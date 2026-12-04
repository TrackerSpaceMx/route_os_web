import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import EmailIcon from './EmailIcon'
import LockIcon from './LockIcon'
import EyeIcon from './EyeIcon'
import FieldError from './FieldError'
import { collect, focusFirstError, invalid, rules, withoutError } from '../utils/validation'
import type { FieldErrors } from '../utils/validation'
import styles from './LoginForm.module.css'
import { API } from '../config'

export default function LoginForm() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})

  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const found = collect({
      username: [rules.required(username, 'El usuario')],
      password: [rules.required(password, 'La contraseña')],
    })
    setErrors(found)
    if (Object.keys(found).length) {
      focusFirstError(found)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API}/auth/user`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })
      if (!res.ok) {
        setError(res.status >= 500 ? 'El servidor tuvo un problema. Intenta de nuevo.' : 'Usuario o contraseña incorrectos.')
        return
      }
      const data = await res.json()
      const payload = JSON.parse(atob(data.token.split('.')[1]))
      login(data.token, { username: payload.sub, role: payload.role })
      navigate('/index')
    } catch {
      setError('No se pudo conectar al servidor. Revisa que la API esté encendida.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form className={styles.fields} onSubmit={handleSubmit} noValidate>
      <div data-field="username">
        <label className={styles.label} htmlFor="login-user">Usuario</label>
        <div className={`${styles.inputGroup} ${invalid(errors, 'username')}`}>
          <span className={styles.inputIcon}><EmailIcon /></span>
          <input
            id="login-user"
            className={styles.inputField}
            type="text"
            placeholder="Tu usuario"
            value={username}
            onChange={e => { setUsername(e.target.value); setErrors(x => withoutError(x, 'username')); setError(null) }}
            autoComplete="username"
            autoFocus
          />
        </div>
        <FieldError message={errors.username} />
      </div>

      <div data-field="password">
        <label className={styles.label} htmlFor="login-pass">Contraseña</label>
        <div className={`${styles.inputGroup} ${invalid(errors, 'password')}`}>
          <span className={styles.inputIcon}><LockIcon /></span>
          <input
            id="login-pass"
            className={styles.inputField}
            type={showPassword ? 'text' : 'password'}
            placeholder="Tu contraseña"
            value={password}
            onChange={e => { setPassword(e.target.value); setErrors(x => withoutError(x, 'password')); setError(null) }}
            autoComplete="current-password"
          />
          <button
            className={styles.eyeBtn}
            onClick={() => setShowPassword(v => !v)}
            type="button"
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          >
            <EyeIcon visible={showPassword} />
          </button>
        </div>
        <FieldError message={errors.password} />
      </div>

      <div className={styles.formRow}>
        <Link to="/forgot-password" className={styles.forgotLink}>¿Olvidaste tu contraseña?</Link>
      </div>

      {error && <p className={styles.errorMsg} role="alert">{error}</p>}

      <button className={styles.submitBtn} type="submit" disabled={loading}>
        {loading ? 'Ingresando…' : 'Ingresar'}
      </button>
    </form>
  )
}
