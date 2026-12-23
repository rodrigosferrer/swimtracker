// Cálculo de Mi evolución. Las fechas son textos 'AAAA-MM-DD'.

export type Dia = { fecha: string; metros: number; promedio: number }

function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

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
