// La base devuelve hasta 1.000 filas por consulta. `leerTodo` pide páginas hasta leer todas.
// `pagina` recibe la primera y la última fila a pedir. Su consulta necesita un orden que no cambie.
const PAGINA = 1000

export async function leerTodo<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const filas: T[] = []
  for (;;) {
    const { data, error } = await pagina(filas.length, filas.length + PAGINA - 1)
    if (error || !data) throw error
    filas.push(...data)
    if (data.length < PAGINA) return filas
  }
}
