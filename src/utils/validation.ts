export type FieldErrors = Record<string, string>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PLAIN_RE = /^[A-Za-z0-9._-]+$/

export const digits = (v: string) => (v ?? '').replace(/\D/g, '')

export const rules = {
  required: (v: unknown, label: string) => {
    if (v === null || v === undefined) return `${label} es obligatorio`
    if (typeof v === 'string' && !v.trim()) return `${label} es obligatorio`
    if (Array.isArray(v) && v.length === 0) return `${label} es obligatorio`
    return ''
  },
  maxLen: (v: string, max: number, label: string) =>
    (v ?? '').trim().length > max ? `${label} admite máximo ${max} caracteres` : '',
  minLen: (v: string, min: number, label: string) =>
    (v ?? '').trim().length > 0 && (v ?? '').trim().length < min ? `${label} debe tener al menos ${min} caracteres` : '',
  email: (v: string, label = 'El correo') =>
    (v ?? '').trim() && !EMAIL_RE.test(v.trim()) ? `${label} no tiene un formato válido` : '',
  phone: (v: string, label = 'El teléfono') => {
    const d = digits(v)
    if (!(v ?? '').trim()) return ''
    if (d.length < 10) return `${label} debe tener 10 dígitos`
    if (d.length > 13) return `${label} tiene demasiados dígitos`
    return ''
  },
  username: (v: string) =>
    (v ?? '').trim() && !PLAIN_RE.test(v.trim()) ? 'El usuario solo admite letras, números, punto, guion y guion bajo' : '',
  password: (v: string) => {
    if (!v) return ''
    if (v.length < 8) return 'La contraseña debe tener al menos 8 caracteres'
    if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return 'La contraseña debe combinar letras y números'
    return ''
  },
  number: (v: string | number, label: string, min?: number, max?: number) => {
    if (v === '' || v === null || v === undefined) return ''
    const n = Number(v)
    if (!Number.isFinite(n)) return `${label} debe ser un número`
    if (min !== undefined && n < min) return `${label} debe ser mayor o igual a ${min}`
    if (max !== undefined && n > max) return `${label} debe ser menor o igual a ${max}`
    return ''
  },
  integer: (v: string | number, label: string) =>
    v !== '' && v !== null && v !== undefined && !Number.isInteger(Number(v)) ? `${label} debe ser un número entero` : '',
  latitude: (v: string | number) => rules.number(v, 'La latitud', -90, 90),
  longitude: (v: string | number) => rules.number(v, 'La longitud', -180, 180),
  futureDate: (v: string, label: string) => {
    if (!v) return ''
    const t = new Date(v).getTime()
    if (Number.isNaN(t)) return `${label} no es una fecha válida`
    return t < Date.now() - 60000 ? `${label} debe ser posterior a la fecha y hora actual` : ''
  },
  date: (v: string, label: string) => {
    if (!v) return ''
    return Number.isNaN(new Date(v).getTime()) ? `${label} no es una fecha válida` : ''
  },
}

export function collect(checks: Record<string, Array<string | false | null | undefined>>): FieldErrors {
  const out: FieldErrors = {}
  for (const [field, list] of Object.entries(checks)) {
    const first = list.find(Boolean)
    if (first) out[field] = first
  }
  return out
}

export function focusFirstError(errors: FieldErrors, root?: ParentNode | null) {
  const keys = Object.keys(errors)
  if (!keys.length) return
  requestAnimationFrame(() => {
    const scope: ParentNode = root ?? document
    for (const key of keys) {
      const el = scope.querySelector<HTMLElement>(`[data-field="${key}"]`)
      if (!el) continue
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const focusable = el.matches('input, select, textarea, button')
        ? el
        : el.querySelector<HTMLElement>('input, select, textarea, button')
      focusable?.focus({ preventScroll: true })
      return
    }
  })
}

export const invalid = (errors: FieldErrors, field: string) => (errors[field] ? 'field-invalid' : '')

export function withoutError(errors: FieldErrors, field: string): FieldErrors {
  if (!errors[field]) return errors
  const next = { ...errors }
  delete next[field]
  return next
}

export function apiMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback
  const b = body as { message?: unknown; detail?: unknown }
  if (typeof b.message === 'string' && b.message) return translate(b.message)
  if (typeof b.detail === 'string' && b.detail) return translate(b.detail)
  if (b.detail && typeof b.detail === 'object' && !Array.isArray(b.detail)) {
    const m = (b.detail as { message?: unknown }).message
    if (typeof m === 'string' && m) return translate(m)
  }
  if (Array.isArray(b.detail) && b.detail.length) {
    const first = b.detail[0] as { loc?: unknown[]; msg?: string }
    const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : ''
    return field ? `Revisa el campo "${field}": ${first.msg ?? 'valor no válido'}` : fallback
  }
  return fallback
}

const MESSAGES: Array<[RegExp, string]> = [
  [/already created|already exists|duplicate/i, 'Ya existe un registro con esos datos (nombre, número o licencia repetidos)'],
  [/not enough permissions/i, 'Tu usuario no tiene permisos para esta acción'],
  [/not found/i, 'No se encontró el registro'],
  [/in used|in use/i, 'No se puede eliminar porque está en uso'],
  [/invalid credentials|unauthorized|incorrect/i, 'Usuario o contraseña incorrectos'],
  [/exceeds 5 ?mb/i, 'La imagen pesa más de 5 MB'],
  [/image not found or expired/i, 'La imagen expiró, vuelve a subirla'],
  [/invalid image/i, 'El archivo no es una imagen válida'],
]

function translate(msg: string): string {
  for (const [re, es] of MESSAGES) {
    if (re.test(msg)) {
      if (/in used|in use/i.test(msg)) {
        const by = msg.split(':')[1]?.trim()
        return by ? `${es}: ${by}` : es
      }
      return es
    }
  }
  return msg
}
