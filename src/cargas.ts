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

function esEnteroEntre(texto: string, minimo: number, maximo: number) {
  return /^\d+$/.test(texto.trim()) && Number(texto) >= minimo && Number(texto) <= maximo
}

// Motivo por el que una duración no es válida. Null si es válida.
export function motivoDeRechazoDeDuracion(minutos: string) {
  return esEnteroEntre(minutos, 1, 1440)
    ? null
    : 'La duración tiene que ser un número entero de minutos entre 1 y 1.440.'
}

// Motivo por el que el largo de una pileta no es válido. Null si es válido.
export function motivoDeRechazoDeLargo(largoPileta: string) {
  return esEnteroEntre(largoPileta, 10, 100)
    ? null
    : 'El largo de la pileta tiene que ser un número entero de metros entre 10 y 100.'
}

// Ritmo de una carga: minutos y segundos cada 100 metros. Por ejemplo, '2:30'.
export function ritmo(metros: number, minutos: number) {
  const segundos = Math.round((minutos * 60 * 100) / metros)
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
}

// Ritmo promedio de varias cargas: el tiempo total dividido por los metros totales.
// Las cargas sin duración no cuentan. Null si ninguna carga tiene duración.
export function ritmoPromedio(cargas: { metros: number; minutos: number | null }[]) {
  const conDuracion = cargas.filter((carga) => carga.minutos !== null)
  if (conDuracion.length === 0) return null
  return ritmo(
    conDuracion.reduce((suma, carga) => suma + carga.metros, 0),
    conDuracion.reduce((suma, carga) => suma + carga.minutos!, 0),
  )
}

// Largos de pileta que suman los metros. Por ejemplo, '80 largos'.
// Si la cantidad no es exacta, la redondea y antepone 'unos'. Nunca da menos de 1 largo.
export function largos(metros: number, largoPileta: number) {
  const cantidad = Math.max(1, Math.round(metros / largoPileta))
  return `${metros % largoPileta ? 'unos ' : ''}${cantidad.toLocaleString('es-AR')} ${cantidad === 1 ? 'largo' : 'largos'}`
}
