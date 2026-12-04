export interface RuleInfo { label: string; thresholdLabel: string; group: 'security' | 'route' | 'operations' }

export const RULE_INFO: Record<string, RuleInfo> = {
  panic:                  { label: 'Pánico',                          thresholdLabel: 'Tiempo de confirmación',     group: 'security' },
  battery_disconnected:   { label: 'Batería desconectada',            thresholdLabel: 'Tiempo sin energía',         group: 'security' },
  jammer_detected:        { label: 'Jammer detectado',                thresholdLabel: 'Duración de interferencia',  group: 'security' },
  risk_zone:              { label: 'Zonas de riesgo',                 thresholdLabel: 'Permanencia máxima',         group: 'route' },
  signal_loss:            { label: 'Pérdida de señal',                thresholdLabel: 'Tiempo sin reporte GPS',     group: 'route' },
  route_deviation:        { label: 'Desvío de ruta',                  thresholdLabel: 'Distancia fuera de ruta',    group: 'route' },
  restricted_stop:        { label: 'Paradas restringidas',            thresholdLabel: 'Duración de la parada',      group: 'route' },
  authorized_stop:        { label: 'Paradas autorizadas',             thresholdLabel: 'Duración máxima permitida',  group: 'route' },
  restricted_hours:       { label: 'Horarios restringidos',           thresholdLabel: 'Inicio de restricción',      group: 'route' },
  unload_dwell:           { label: 'Estadía en descarga',             thresholdLabel: 'Tiempo máximo en descarga',  group: 'operations' },
  rest_dwell:             { label: 'Estadía de descanso',             thresholdLabel: 'Descanso máximo',            group: 'operations' },
  suspicious_call:        { label: 'Llamada sospechosa',              thresholdLabel: 'Llamadas no autorizadas',    group: 'operations' },
  route_start_validation: { label: 'Validación de inicio de ruta',    thresholdLabel: 'Tolerancia de salida',       group: 'operations' },
  return_time_validation: { label: 'Validación de tiempo de regreso', thresholdLabel: 'Tolerancia de regreso',      group: 'operations' },
}

export const RULE_GROUP_TITLES: Record<RuleInfo['group'], string> = {
  security: 'Alertas de seguridad',
  route: 'Ruta y zonas',
  operations: 'Controles operativos',
}

export const ACTION_LABELS: Record<string, string> = {
  call_operator: 'Llamar al operador',
  send_email: 'Enviar correo',
  engine_stop: 'Paro de motor',
}

export const SEVERITY_LABELS: Record<string, string> = {
  critical: 'Crítica',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja',
}

const UNIT_SHORT: Record<string, string> = { seconds: 'seg', minutes: 'min', hour: 'h', km: 'km', count: 'llamadas' }

export function thresholdText(value: number | null | undefined, unit: string | null | undefined) {
  if (value === null || value === undefined) return '—'
  if (unit === 'hour') return `${String(value).padStart(2, '0')}:00 h`
  if (unit === 'count') return `${value} ${value === 1 ? 'llamada' : 'llamadas'}`
  return `${value} ${UNIT_SHORT[unit ?? ''] ?? ''}`.trim()
}
