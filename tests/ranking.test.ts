// Pruebas del ranking semanal contra la base local con los datos de supabase/seed.sql.
import { describe, expect, test } from 'vitest'
import { conCambios, conPosiciones, ochoSemanasCerradas, rankingDe, semanaEnCurso, vieneBajando } from '../src/semana'
import { DELFINES, SOFIA, TIBURONES, TOMAS, cliente, entrar, filas } from './ayuda'

const CUENTA_PABLO = 'a0000000-0000-0000-0000-000000000002'
// Semanas anteriores a los datos de ejemplo. 2024-01-01 y 2024-01-08 son lunes.
const SEMANA = '2024-01-01'
const DOMINGO = '2024-01-07'
const SEMANA_SIGUIENTE = '2024-01-08'

type Db = ReturnType<typeof cliente>

// Ranking de Delfines en una semana, como lo pide la app: [ficha, posición, metros].
async function ranking(db: Db, semana: string) {
  const datos = await filas(
    db
      .from('totales_semanales')
      .select('ficha_id, nombre, metros')
      .eq('club_id', DELFINES)
      .eq('semana', semana)
      .order('metros', { ascending: false })
      .order('nombre'),
  )
  return conPosiciones(datos).map((fila) => [fila.ficha_id, fila.posicion, fila.metros])
}

// Ana, profesora de Delfines, crea cargas en semanas sin datos de ejemplo y las borra al terminar.
async function conCargas(
  cargas: { ficha_id: string; fecha: string; metros: number; lugar?: string }[],
  prueba: (ana: Db, ids: string[]) => Promise<void>,
) {
  const ana = await entrar('ana')
  const creadas = await filas(ana.from('cargas').insert(cargas).select())
  const ids = creadas.map((carga) => carga.id)
  try {
    await prueba(ana, ids)
  } finally {
    await ana.from('cargas').delete().in('id', ids)
  }
}

describe('semana en curso', () => {
  const zona = 'America/Argentina/Buenos_Aires' // UTC-3

  test('el domingo a las 23:59 del club sigue la semana que termina ese día', () => {
    expect(semanaEnCurso(zona, new Date('2026-12-21T02:59:00Z'))).toBe('2026-12-14')
  })

  test('el lunes a las 00:00 del club empieza la semana siguiente', () => {
    expect(semanaEnCurso(zona, new Date('2026-12-21T03:00:00Z'))).toBe('2026-12-21')
  })

  test('el corte depende de la zona horaria del club', () => {
    const ahora = new Date('2026-12-20T22:00:00Z') // domingo en Buenos Aires, lunes en Tokio
    expect(semanaEnCurso(zona, ahora)).toBe('2026-12-14')
    expect(semanaEnCurso('Asia/Tokyo', ahora)).toBe('2026-12-21')
  })
})

test('los empates comparten posición y el siguiente ocupa la que le corresponde por cantidad', () => {
  const filasOrdenadas = [{ metros: 900 }, { metros: 900 }, { metros: 500 }, { metros: 500 }, { metros: 100 }]
  expect(conPosiciones(filasOrdenadas).map((fila) => fila.posicion)).toEqual([1, 1, 3, 3, 5])
})

describe('cambio de puesto respecto de la semana anterior', () => {
  const total = (ficha_id: string, semana: string, metros: number) => ({ ficha_id, nombre: ficha_id, semana, metros })
  const totales = [
    // Semana anterior: a 1.º, b 2.º, c 3.º, d y e empatan el 4.º.
    total('a', '2024-01-01', 900),
    total('b', '2024-01-01', 800),
    total('c', '2024-01-01', 700),
    total('d', '2024-01-01', 600),
    total('e', '2024-01-01', 600),
    // Semana: c 1.º, a y d empatan el 2.º, e 4.º, f 5.º, b sin cargas.
    total('c', '2024-01-08', 950),
    total('a', '2024-01-08', 500),
    total('d', '2024-01-08', 500),
    total('e', '2024-01-08', 300),
    total('f', '2024-01-08', 100),
  ]
  const cambios = (semana: string, anterior: string) =>
    Object.fromEntries(
      conCambios(rankingDe(totales, semana), rankingDe(totales, anterior)).map((fila) => [
        fila.ficha_id,
        [fila.posicion, fila.cambio],
      ]),
    )

  test('subida, bajada, igual, empate y nadador nuevo', () => {
    expect(cambios('2024-01-08', '2024-01-01')).toEqual({
      c: [1, 2], // subió del 3.º al 1.º
      a: [2, -1], // bajó del 1.º al 2.º
      d: [2, 2], // empata el 2.º: subió desde el 4.º compartido
      e: [4, 0], // quedó igual
      f: [5, null], // sin cargas la semana anterior: nuevo
    })
  })

  test('en la primera semana del club todos son nuevos', () => {
    expect(Object.values(cambios('2024-01-01', '2023-12-25')).map(([, cambio]) => cambio)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ])
  })
})

describe('ranking semanal', () => {
  test('la carga del domingo cuenta en esa semana y la del lunes en la siguiente', async () => {
    await conCargas(
      [
        { ficha_id: SOFIA, fecha: DOMINGO, metros: 1000 },
        { ficha_id: SOFIA, fecha: SEMANA_SIGUIENTE, metros: 700 },
      ],
      async () => {
        const nico = await entrar('nico')
        expect(await ranking(nico, SEMANA)).toEqual([[SOFIA, 1, 1000]])
        expect(await ranking(nico, SEMANA_SIGUIENTE)).toEqual([[SOFIA, 1, 700]])
      },
    )
  })

  test('los metros en aguas abiertas suman en los totales semanales como los de pileta', async () => {
    await conCargas(
      [
        { ficha_id: SOFIA, fecha: SEMANA, metros: 1500, lugar: 'aguas_abiertas' },
        { ficha_id: SOFIA, fecha: DOMINGO, metros: 400, lugar: 'pileta' },
        { ficha_id: TOMAS, fecha: SEMANA, metros: 1000, lugar: 'aguas_abiertas' },
      ],
      async () => {
        const nico = await entrar('nico')
        expect(await ranking(nico, SEMANA)).toEqual([
          [SOFIA, 1, 1900],
          [TOMAS, 2, 1000],
        ])
      },
    )
  })

  test('los empates comparten posición y el ranking cambia al corregir o borrar una carga', async () => {
    const pablo = await entrar('pablo')
    const [fichaPablo] = await filas(pablo.from('fichas').select().eq('cuenta_id', CUENTA_PABLO))
    await conCargas(
      [
        { ficha_id: SOFIA, fecha: SEMANA, metros: 600 },
        { ficha_id: SOFIA, fecha: DOMINGO, metros: 400 },
        { ficha_id: TOMAS, fecha: SEMANA, metros: 1000 },
        { ficha_id: fichaPablo.id, fecha: SEMANA, metros: 300 },
      ],
      async (ana, ids) => {
        const nico = await entrar('nico')
        // Sofía (ficha sin cuenta) y Tomás empatan. Pablo, profesor, figura como cualquier nadador.
        const inicial = await ranking(nico, SEMANA)
        expect(inicial.map(([, posicion, metros]) => [posicion, metros])).toEqual([
          [1, 1000],
          [1, 1000],
          [3, 300],
        ])
        expect(inicial[2][0]).toBe(fichaPablo.id)

        // Corregir una carga de una semana cerrada.
        await filas(ana.from('cargas').update({ metros: 2000 }).eq('id', ids[3]).select())
        expect((await ranking(nico, SEMANA))[0]).toEqual([fichaPablo.id, 1, 2000])

        // Borrar una carga de una semana cerrada.
        await filas(ana.from('cargas').delete().eq('id', ids[2]).select())
        expect(await ranking(nico, SEMANA)).toEqual([
          [fichaPablo.id, 1, 2000],
          [SOFIA, 2, 1000],
        ])
      },
    )
  })

  test('un nadador obtiene los totales semanales de su club, pero no el detalle diario de sus compañeros', async () => {
    const nico = await entrar('nico')
    const total = await filas(nico.from('totales_semanales').select().eq('ficha_id', SOFIA))
    expect(total.length).toBeGreaterThan(0)
    expect(total.every((fila) => fila.club_id === DELFINES && fila.nombre === 'Sofía Sin Cuenta')).toBe(true)
    // Los totales no tienen fechas de carga, y las cargas de Sofía no se pueden leer.
    expect(Object.keys(total[0]).sort()).toEqual(['club_id', 'ficha_id', 'metros', 'nombre', 'semana'])
    expect(await filas(nico.from('cargas').select().eq('ficha_id', SOFIA))).toEqual([])
  })

  test.each(['nico', 'ana', 'lucia', 'sin-sesion'])(
    '%s no obtiene el ranking de un club al que no pertenece',
    async (persona) => {
      const db = persona === 'sin-sesion' ? cliente() : await entrar(persona)
      const { data } = await db.from('totales_semanales').select().eq('club_id', TIBURONES)
      expect(data ?? []).toEqual([])
      // Y lo que sí obtiene es solo de su club.
      const todo = (await db.from('totales_semanales').select()).data ?? []
      expect(todo.every((fila) => fila.club_id === DELFINES)).toBe(true)
      // El ranking de Tiburones existe: Bruno, su administrador, lo obtiene.
      const bruno = await entrar('bruno')
      expect((await filas(bruno.from('totales_semanales').select().eq('club_id', TIBURONES))).length).toBeGreaterThan(0)
    },
  )
})

describe('aviso de quien viene bajando', () => {
  // Las 4 semanas anteriores suman 8.000 metros.
  const ANTERIORES = [2000, 2000, 2000, 2000]

  test('aparece con una baja de 25%', () => {
    expect(vieneBajando([...ANTERIORES, 1500, 1500, 1500, 1500])).toBe(true)
    expect(vieneBajando([...ANTERIORES, 6000, 0, 0, 0])).toBe(true)
  })

  test('aparece con una baja mayor, también sin cargas en las últimas 4 semanas', () => {
    expect(vieneBajando([...ANTERIORES, 1000, 0, 1000, 0])).toBe(true)
    expect(vieneBajando([...ANTERIORES, 0, 0, 0, 0])).toBe(true)
  })

  test('no aparece con una baja menor que 25%, sin cambio ni con una suba', () => {
    expect(vieneBajando([...ANTERIORES, 1500, 1500, 1500, 1501])).toBe(false)
    expect(vieneBajando([...ANTERIORES, ...ANTERIORES])).toBe(false)
    expect(vieneBajando([...ANTERIORES, 3000, 3000, 3000, 3000])).toBe(false)
  })

  test('no aparece sin metros en las 4 semanas anteriores', () => {
    expect(vieneBajando([0, 0, 0, 0, 0, 0, 0, 0])).toBe(false)
    expect(vieneBajando([0, 0, 0, 0, 2000, 0, 0, 0])).toBe(false)
  })

  test('las 8 semanas son las cerradas: la semana en curso no cuenta y una semana sin cargas vale cero', () => {
    const totales = [
      { semana: '2026-10-19', metros: 900 }, // 9 semanas antes: queda afuera
      { semana: '2026-10-26', metros: 4000 },
      { semana: '2026-11-16', metros: 4000 },
      { semana: '2026-12-14', metros: 6000 },
      { semana: '2026-12-21', metros: 700 }, // semana en curso: queda afuera
    ]
    const ocho = ochoSemanasCerradas(totales, '2026-12-21')
    expect(ocho).toEqual([4000, 0, 0, 4000, 0, 0, 0, 6000])
    expect(vieneBajando(ocho)).toBe(true)
  })
})
