// Reglas de una carga. La base de datos aplica las mismas.

// Fecha de hoy (AAAA-MM-DD) en una zona horaria IANA. Sin zona, vale la del dispositivo.
export function hoyEn(zona?: string | null) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona ?? undefined }).format(new Date())
}

// Motivo por el que una carga no es válida. Null si es válida.
export function motivoDeRechazo(fecha: string, metros: string, hoy: string) {
  if (!/^\d+$/.test(metros.trim()) || Number(metros) < 1 || Number(metros) > 50000)
    return 'Los metros tienen que ser un número entero entre 1 y 50.000.'
  if (!fecha) return 'Elegí una fecha.'
  if (fecha > hoy) return 'La fecha no puede ser futura.'
  return null
}
