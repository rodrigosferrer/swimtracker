// Metros por semana de un club o de una ficha. Se calculan de filas de `totales_semanales`.
import { sumarDias } from './semana'

// Suma de metros de cada una de las `cantidad` semanas que terminan en la semana `ultima`.
// Van de la más antigua a la más reciente. Una semana sin filas da 0.
export function metrosPorSemana(totales: { semana: string; metros: number }[], ultima: string, cantidad: number) {
  return Array.from({ length: cantidad }, (_, i) => {
    const semana = sumarDias(ultima, (i - cantidad + 1) * 7)
    return totales.reduce((suma, total) => suma + (total.semana === semana ? total.metros : 0), 0)
  })
}
