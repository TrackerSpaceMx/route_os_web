const DT = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/

export function todayLocal(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function fmtDateTime(v: string | null | undefined): string {
  if (!v) return '—'
  const m = DT.exec(v)
  if (!m) return '—'
  const [, date, time] = m
  if (date === todayLocal()) return time
  const [, mm, dd] = date.split('-')
  return `${dd}/${mm} ${time}`
}

export function fmtDate(v: string | null | undefined): string {
  if (!v) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)
  if (!m) return '—'
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${m[3]} ${months[Number(m[2]) - 1]} ${m[1]}`
}

export function daysUntil(v: string | null | undefined): number | null {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)
  if (!m) return null
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
  const t = new Date()
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  return Math.round((target - today) / 86400000)
}
