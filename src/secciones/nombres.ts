const normalizar = (nombre: string) => nombre.trim().toLowerCase()

// Lee una lista de nombres, uno por línea, e ignora las líneas vacías.
// `repetido` marca los nombres que ya existen en el club o en una línea anterior.
export function leerNombres(texto: string, existentes: string[]) {
  const vistos = new Set(existentes.map(normalizar))
  return texto
    .split('\n')
    .map((linea) => linea.trim())
    .filter(Boolean)
    .map((nombre) => {
      const repetido = vistos.has(normalizar(nombre))
      vistos.add(normalizar(nombre))
      return { nombre, repetido }
    })
}
