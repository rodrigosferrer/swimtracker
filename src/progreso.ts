// Racha y logros de una ficha. Se calculan de sus cargas: una corrección puede quitar un logro.
import { lunesDe, sumarDias } from './semana'

export type Carga = { fecha: string; metros: number }

// Racha: semanas seguidas con al menos una carga.
// `actual` termina en la semana en curso. Si esa semana no tiene cargas, termina en la anterior.
// `mejor` es la racha más larga de todas.
export function rachas(cargas: Carga[], semanaActual: string) {
  const semanas = new Set(cargas.map((carga) => lunesDe(carga.fecha)))
  const seguidasHasta = (semana: string) => {
    let cantidad = 0
    for (; semanas.has(semana); semana = sumarDias(semana, -7)) cantidad++
    return cantidad
  }
  let mejor = 0
  for (const semana of semanas) {
    if (!semanas.has(sumarDias(semana, 7))) mejor = Math.max(mejor, seguidasHasta(semana))
  }
  return {
    actual: seguidasHasta(semanas.has(semanaActual) ? semanaActual : sumarDias(semanaActual, -7)),
    mejor,
  }
}

// Semanas cerradas en las que la ficha quedó primera, sola o empatada.
// `totales` son las filas de `totales_semanales` de un club.
export function semanasGanadas(
  totales: { ficha_id: string; semana: string; metros: number }[],
  fichaId: string,
  semanaActual: string,
) {
  const cerradas = totales.filter((total) => total.semana < semanaActual)
  const maximos = new Map<string, number>()
  for (const total of cerradas) {
    maximos.set(total.semana, Math.max(maximos.get(total.semana) ?? 0, total.metros))
  }
  return cerradas.filter((total) => total.ficha_id === fichaId && total.metros === maximos.get(total.semana))
    .length
}

export type Logro = {
  id: 'semana10' | 'total100' | 'total250' | 'racha10' | 'ganar'
  titulo: string
  alcanzado: boolean
  // Avance hacia `meta`: metros, semanas seguidas o semanas ganadas.
  valor: number
  meta: number
}

// Los cinco logros. `ganadas` sale de `semanasGanadas` con los totales del club actual.
// Un logro pendiente de 10 km o de racha avanza con la semana y la racha en curso.
export function logros(cargas: Carga[], semanaActual: string, ganadas: number): Logro[] {
  const porSemana = new Map<string, number>()
  let total = 0
  for (const carga of cargas) {
    const semana = lunesDe(carga.fecha)
    porSemana.set(semana, (porSemana.get(semana) ?? 0) + carga.metros)
    total += carga.metros
  }
  const racha = rachas(cargas, semanaActual)
  return [
    {
      id: 'semana10',
      titulo: '10 km en una semana',
      alcanzado: Math.max(0, ...porSemana.values()) >= 10_000,
      valor: porSemana.get(semanaActual) ?? 0,
      meta: 10_000,
    },
    { id: 'total100', titulo: '100 km nadados', alcanzado: total >= 100_000, valor: total, meta: 100_000 },
    { id: 'total250', titulo: '250 km nadados', alcanzado: total >= 250_000, valor: total, meta: 250_000 },
    { id: 'racha10', titulo: 'Racha de 10 semanas', alcanzado: racha.mejor >= 10, valor: racha.actual, meta: 10 },
    { id: 'ganar', titulo: 'Ganar una semana', alcanzado: ganadas > 0, valor: ganadas, meta: 1 },
  ]
}

// El logro pendiente con mayor proporción cumplida.
// Ganar una semana solo es el próximo si es el único pendiente.
export function proximoLogro(todos: Logro[]) {
  const pendientes = todos.filter((logro) => !logro.alcanzado)
  const medibles = pendientes.filter((logro) => logro.id !== 'ganar')
  if (medibles.length === 0) return pendientes[0]
  return medibles.reduce((mejor, logro) =>
    logro.valor / logro.meta > mejor.valor / mejor.meta ? logro : mejor,
  )
}
