const Icon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
  </svg>
)

export default function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p className="field-error-text" role="alert">
      <Icon />
      {message}
    </p>
  )
}

export function ErrorSummary({ errors, labels, onJump }: {
  errors: Record<string, string>
  labels?: Record<string, string>
  onJump?: (field: string) => void
}) {
  const keys = Object.keys(errors)
  if (keys.length < 2) return null
  return (
    <div className="form-error-summary" role="alert">
      <Icon />
      <div>
        <b>Faltan {keys.length} campos por corregir</b>
        <ul>
          {keys.map(k => (
            <li key={k}>
              {onJump ? <button type="button" onClick={() => onJump(k)}>{labels?.[k] ?? k}</button> : (labels?.[k] ?? k)}
              {': '}{errors[k]}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
