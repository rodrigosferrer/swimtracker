// Cálculo de Mi evolución. Las fechas son textos 'AAAA-MM-DD'.

import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from './leerTodo'
import { lunesDe, sumarDias } from './semana'

export type Dia = { fecha: string; metros: number; promedio: number }

// Devuelve un elemento por día para los `dias` que terminan en `hasta`.
// Suma las cargas de una misma fecha. Un día sin cargas vale cero.
// El promedio de un día suma ese día y los 6 anteriores y divide por 7.
// Los días anteriores cuentan aunque queden antes del inicio del período.
export function serieDiaria(
  cargas: { fecha: string; metros: number }[],
  hasta: string,
  dias: number,
): Dia[] {
  const porFecha = new Map<string, number>()
  for (const carga of cargas) {
    porFecha.set(carga.fecha, (porFecha.get(carga.fecha) ?? 0) + carga.metros)
  }
  const metrosDe = (fecha: string) => porFecha.get(fecha) ?? 0

  return Array.from({ length: dias }, (_, i) => {
    const fecha = sumarDias(hasta, i - dias + 1)
    let suma = 0
    for (let j = 0; j < 7; j++) suma += metrosDe(sumarDias(fecha, -j))
    return { fecha, metros: metrosDe(fecha), promedio: Math.round(suma / 7) }
  })
}

export type CargaConRitmo = {
  fecha: string
  metros: number
  // Null en las cargas anteriores a la duración y el lugar.
  minutos: number | null
  lugar: 'pileta' | 'aguas_abiertas' | null
  largo_pileta: number | null
}

// Lee todas las cargas de una ficha, aunque pasen de 1.000.
export function leerCargas(db: SupabaseClient, fichaId: string) {
  return leerTodo<CargaConRitmo>((desde, hasta) =>
    db
      .from('cargas')
      .select('fecha, metros, minutos, lugar, largo_pileta')
      .eq('ficha_id', fichaId)
      .order('id')
      .range(desde, hasta),
  )
}

export type Semana = { semana: string; metros: number }

// `ultimas`: metros de las últimas 13 semanas. La última es la semana en curso. Una semana sin cargas vale cero.
// `mejor`: la semana con más metros de todo el historial, con la semana en curso incluida.
// Si dos semanas empatan, es la más antigua. Sin cargas, `mejor` es undefined.
export function metrosPorSemana(cargas: { fecha: string; metros: number }[], semanaActual: string) {
  const porSemana = new Map<string, number>()
  for (const carga of cargas) {
    const semana = lunesDe(carga.fecha)
    porSemana.set(semana, (porSemana.get(semana) ?? 0) + carga.metros)
  }
  let mejor: Semana | undefined
  for (const [semana, metros] of porSemana) {
    if (!mejor || metros > mejor.metros || (metros === mejor.metros && semana < mejor.semana)) {
      mejor = { semana, metros }
    }
  }
  const ultimas: Semana[] = Array.from({ length: 13 }, (_, i) => {
    const semana = sumarDias(semanaActual, (i - 12) * 7)
    return { semana, metros: porSemana.get(semana) ?? 0 }
  })
  return { ultimas, mejor }
}
