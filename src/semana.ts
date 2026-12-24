// Semanas de lunes a domingo. Una semana se identifica por la fecha de su lunes (AAAA-MM-DD).

export function sumarDias(fecha: string, dias: number) {
  const d = new Date(fecha + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

// Semana en curso en la zona horaria del club. Cambia el lunes a las 00:00 de esa zona.
export function semanaEnCurso(zonaHoraria: string, ahora = new Date()) {
  // El formato 'en-CA' da AAAA-MM-DD.
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: zonaHoraria }).format(ahora)
  return lunesDe(hoy)
}

// Semana a la que pertenece una fecha.
export function lunesDe(fecha: string) {
  const diasDesdeLunes = (new Date(fecha + 'T00:00:00Z').getUTCDay() + 6) % 7
  return sumarDias(fecha, -diasDesdeLunes)
}

// Posición de cada fila de un ranking ordenado de mayor a menor. Los empates comparten posición: 1, 1, 3.
export function conPosiciones<T extends { metros: number }>(filas: T[]) {
  return filas.map((fila, i) => ({
    ...fila,
    posicion: filas.findIndex((otra) => otra.metros === fila.metros) + 1,
  }))
}

// Ranking de una semana, de mayor a menor. `totales` son las filas de `totales_semanales` de un club.
export function rankingDe<T extends { semana: string; nombre: string; metros: number }>(
  totales: T[],
  semana: string,
) {
  return conPosiciones(
    totales
      .filter((total) => total.semana === semana)
      .sort((a, b) => b.metros - a.metros || a.nombre.localeCompare(b.nombre, 'es')),
  )
}

// Cambio de puesto de cada fila respecto del ranking de la semana anterior.
// Positivo: subió esa cantidad de puestos. Negativo: bajó. Null: no tuvo cargas la semana anterior.
export function conCambios<T extends { ficha_id: string; posicion: number }>(
  filas: T[],
  anteriores: { ficha_id: string; posicion: number }[],
) {
  return filas.map((fila) => {
    const anterior = anteriores.find((otra) => otra.ficha_id === fila.ficha_id)
    return { ...fila, cambio: anterior ? anterior.posicion - fila.posicion : null }
  })
}

// Metros por semana de las 8 semanas cerradas anteriores a `semanaActual`, de la más antigua a la más reciente.
// Una semana sin cargas vale cero.
export function ochoSemanasCerradas(totales: { semana: string; metros: number }[], semanaActual: string) {
  return Array.from({ length: 8 }, (_, i) => {
    const semana = sumarDias(semanaActual, (i - 8) * 7)
    return totales.find((total) => total.semana === semana)?.metros ?? 0
  })
}

// Un nadador viene bajando si los metros de sus últimas 4 semanas cerradas son
// al menos 25% menores que los de las 4 anteriores. Sin metros en las 4 anteriores, no.
export function vieneBajando(ochoSemanas: number[]) {
  const sumar = (semanas: number[]) => semanas.reduce((total, metros) => total + metros, 0)
  const anteriores = sumar(ochoSemanas.slice(0, 4))
  return anteriores > 0 && sumar(ochoSemanas.slice(4)) <= anteriores * 0.75
}
