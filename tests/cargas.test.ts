// Pruebas de las reglas de las cargas: en la app (src/cargas.ts) y en la base local.
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  hoyEn,
  largos,
  motivoDeRechazo,
  motivoDeRechazoDeDuracion,
  motivoDeRechazoDeLargo,
  ritmo,
  ritmoPromedio,
} from '../src/cargas'
import { CUENTA_ANA, CUENTA_NICO, DELFINES, HOY, SOFIA, TOMAS, dia, entrar, filas, miFicha, moverFicha } from './ayuda'

const BUENOS_AIRES = 'America/Argentina/Buenos_Aires'
// Zona horaria más adelantada del mundo (UTC+14).
const KIRITIMATI = 'Pacific/Kiritimati'

describe('la app', () => {
  afterEach(() => vi.useRealTimers())

  test.each(['1', '1500', ' 1500 ', '50000'])('acepta "%s" metros', (metros) => {
    expect(motivoDeRechazo('2026-12-01', metros, '2026-12-01')).toBeNull()
  })

  test.each(['', '0', '-100', '50001', '1500.5', '1.500', '1,5', 'mil', '1e3'])(
    'rechaza "%s" metros e indica el motivo',
    (metros) => {
      expect(motivoDeRechazo('2026-12-01', metros, '2026-12-01')).toMatch(/entero entre 1 y 50\.000/)
    },
  )

  test('rechaza una fecha futura o vacía, y acepta hoy y una fecha pasada', () => {
    expect(motivoDeRechazo('2026-12-02', '1500', '2026-12-01')).toMatch(/futura/)
    expect(motivoDeRechazo('', '1500', '2026-12-01')).toMatch(/fecha/)
    expect(motivoDeRechazo('2026-12-01', '1500', '2026-12-01')).toBeNull()
    expect(motivoDeRechazo('2020-02-29', '1500', '2026-12-01')).toBeNull()
  })

  test('hoy depende de la zona horaria del club; sin club, vale la del dispositivo', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T01:00:00Z'))
    expect(hoyEn(BUENOS_AIRES)).toBe('2026-12-23')
    expect(hoyEn(KIRITIMATI)).toBe('2026-12-24')
    const dispositivo = Intl.DateTimeFormat().resolvedOptions().timeZone
    expect(hoyEn(null)).toBe(hoyEn(dispositivo))
    expect(hoyEn()).toBe(hoyEn(dispositivo))
  })

  test('acepta una duración entera de 1 a 1.440 minutos y rechaza las demás', () => {
    for (const minutos of ['1', '60', ' 90 ', '1440']) expect(motivoDeRechazoDeDuracion(minutos)).toBeNull()
    for (const minutos of ['', '0', '-60', '1441', '45.5', 'una hora'])
      expect(motivoDeRechazoDeDuracion(minutos)).toMatch(/entero de minutos entre 1 y 1\.440/)
  })

  test('acepta un largo de pileta entero de 10 a 100 metros y rechaza los demás', () => {
    for (const largo of ['10', '25', ' 50 ', '100']) expect(motivoDeRechazoDeLargo(largo)).toBeNull()
    for (const largo of ['', '0', '9', '101', '33.3', 'olímpica'])
      expect(motivoDeRechazoDeLargo(largo)).toMatch(/entero de metros entre 10 y 100/)
  })

  test('el ritmo de una carga son los minutos y segundos cada 100 metros', () => {
    expect(ritmo(2000, 50)).toBe('2:30')
    expect(ritmo(3000, 61)).toBe('2:02')
    expect(ritmo(1900, 45)).toBe('2:22') // 142,1 segundos
    expect(ritmo(100, 60)).toBe('60:00')
  })

  test('el ritmo promedio es el tiempo total dividido por los metros totales', () => {
    // 90 minutos en 3.000 metros. El promedio de los ritmos de cada carga (2:30 y 4:00) daría 3:15.
    expect(
      ritmoPromedio([
        { metros: 2000, minutos: 50 },
        { metros: 1000, minutos: 40 },
      ]),
    ).toBe('3:00')
  })

  test('las cargas sin duración no cuentan en el ritmo promedio', () => {
    expect(
      ritmoPromedio([
        { metros: 2000, minutos: 50 },
        { metros: 5000, minutos: null },
        { metros: 1000, minutos: 40 },
      ]),
    ).toBe('3:00')
    expect(ritmoPromedio([{ metros: 5000, minutos: null }])).toBeNull()
    expect(ritmoPromedio([])).toBeNull()
  })

  test('los largos son los metros divididos por el largo de la pileta', () => {
    expect(largos(2000, 25)).toBe('80 largos')
    expect(largos(2000, 50)).toBe('40 largos')
    expect(largos(25, 25)).toBe('1 largo')
    expect(largos(50000, 10)).toBe('5.000 largos')
  })

  test('una cantidad de largos no exacta se redondea y lleva "unos"', () => {
    expect(largos(1010, 25)).toBe('unos 40 largos') // 40,4
    expect(largos(2000, 33)).toBe('unos 61 largos') // 60,6
    expect(largos(10, 50)).toBe('unos 1 largo')
  })
})

describe('un nadador', () => {
  test('carga para hoy y para una fecha pasada, y las ve de la más reciente a la más antigua', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ficha_id: ficha.id, fecha: '2020-02-29', metros: 1200 },
          { ficha_id: ficha.id, fecha: HOY, metros: 1300 },
        ])
        .select(),
    )
    const lista = await filas(
      nico
        .from('cargas')
        .select()
        .eq('ficha_id', ficha.id)
        .order('fecha', { ascending: false })
        .order('created_at', { ascending: false }),
    )
    expect(lista[0]).toMatchObject({ fecha: HOY, metros: 1300 })
    expect(lista.at(-1)).toMatchObject({ fecha: '2020-02-29', metros: 1200 })
    const fechas = lista.map((carga) => carga.fecha)
    expect(fechas).toEqual([...fechas].sort().reverse())

    await nico.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  test('hace dos cargas en la misma fecha: se conservan las dos y el total es la suma', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const fecha = '2019-06-05' // semana sin otras cargas
    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ficha_id: ficha.id, fecha, metros: 1000 },
          { ficha_id: ficha.id, fecha, metros: 2500 },
        ])
        .select(),
    )
    expect(await filas(nico.from('cargas').select().eq('ficha_id', ficha.id).eq('fecha', fecha))).toHaveLength(2)
    const [total] = await filas(
      nico.from('totales_semanales').select().eq('ficha_id', ficha.id).eq('semana', '2019-06-03'),
    )
    expect(total.metros).toBe(3500)

    await nico.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  test('corrige y borra una carga que hizo su profesor', async () => {
    const ana = await entrar('ana')
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const [carga] = await filas(
      ana.from('cargas').insert({ ficha_id: ficha.id, fecha: '2026-11-02', metros: 900 }).select(),
    )
    // La carga dice quién la hizo.
    expect(carga.creado_por).toBe(CUENTA_ANA)

    const [corregida] = await filas(
      nico.from('cargas').update({ fecha: '2026-11-03', metros: 950 }).eq('id', carga.id).select(),
    )
    expect(corregida).toMatchObject({ fecha: '2026-11-03', metros: 950, creado_por: CUENTA_ANA })
    expect(await filas(nico.from('cargas').delete().eq('id', carga.id).select())).toHaveLength(1)
  })

  test('sin club, carga sus metros y no entran a ningún ranking, tampoco si después entra a un club', async () => {
    const lucia = await entrar('lucia')
    const ana = await entrar('ana')
    const ficha = await miFicha(lucia)
    const [carga] = await filas(
      lucia.from('cargas').insert({ ficha_id: ficha.id, fecha: '2026-11-02', metros: 700 }).select(),
    )
    expect(carga.club_id).toBeNull()
    expect(await filas(lucia.from('totales_semanales').select())).toEqual([])

    await moverFicha(ficha.id, DELFINES)
    try {
      for (const db of [lucia, ana]) {
        expect(await filas(db.from('totales_semanales').select().eq('ficha_id', ficha.id))).toEqual([])
      }
      expect((await filas(lucia.from('cargas').select().eq('id', carga.id)))[0].club_id).toBeNull()
    } finally {
      await moverFicha(ficha.id, null)
    }
    await lucia.from('cargas').delete().eq('id', carga.id)
  })
})

describe.each(['ana', 'pablo'])('%s, profesor de Delfines', (persona) => {
  test('carga, corrige y borra metros de fichas de su club, con y sin cuenta', async () => {
    const db = await entrar(persona)
    const nico = await miFicha(await entrar('nico'))
    for (const ficha_id of [SOFIA, nico.id]) {
      const [carga] = await filas(db.from('cargas').insert({ ficha_id, fecha: HOY, metros: 800 }).select())
      expect(carga.club_id).toBe(DELFINES)
      const [corregida] = await filas(
        db.from('cargas').update({ fecha: '2026-11-03', metros: 850 }).eq('id', carga.id).select(),
      )
      expect(corregida).toMatchObject({ fecha: '2026-11-03', metros: 850 })
      expect(await filas(db.from('cargas').delete().eq('id', carga.id).select())).toHaveLength(1)
    }
  })

  test('guarda juntas las cargas de varios nadadores para una fecha', async () => {
    const db = await entrar(persona)
    const fecha = '2018-03-07'
    const nuevas = await filas(
      db
        .from('cargas')
        .insert([
          { ficha_id: SOFIA, fecha, metros: 1000 },
          { ficha_id: TOMAS, fecha, metros: 2000 },
        ])
        .select(),
    )
    expect(nuevas).toHaveLength(2)
    await db.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  test('si una fila de la carga de varios nadadores no es válida, la base no guarda ninguna', async () => {
    const db = await entrar(persona)
    const fecha = '2018-03-08'
    const { error } = await db.from('cargas').insert([
      { ficha_id: SOFIA, fecha, metros: 1000 },
      { ficha_id: TOMAS, fecha, metros: 50001 },
    ])
    expect(error?.code).toBe('23514')
    expect(await filas(db.from('cargas').select().eq('fecha', fecha))).toEqual([])
  })

  test('deja de ver y de modificar las cargas de un nadador que salió de su club', async () => {
    const db = await entrar(persona)
    const antes = await filas(db.from('cargas').select().eq('ficha_id', TOMAS).order('id'))
    expect(antes.length).toBeGreaterThan(0)

    await moverFicha(TOMAS, null)
    try {
      expect(await filas(db.from('cargas').select().eq('ficha_id', TOMAS))).toEqual([])
      expect(await filas(db.from('cargas').update({ metros: 1 }).eq('ficha_id', TOMAS).select())).toEqual([])
      expect(await filas(db.from('cargas').delete().eq('ficha_id', TOMAS).select())).toEqual([])
      const alta = await db.from('cargas').insert({ ficha_id: TOMAS, fecha: HOY, metros: 100 })
      expect(alta.error).not.toBeNull()
    } finally {
      await moverFicha(TOMAS, DELFINES)
    }
    expect(await filas(db.from('cargas').select().eq('ficha_id', TOMAS).order('id'))).toEqual(antes)
  })
})

describe('la base', () => {
  test('rechaza metros que no sean un entero entre 1 y 50.000, al crear y al corregir', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    for (const metros of [0, -100, 50001]) {
      const { error } = await nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros })
      expect(error?.code).toBe('23514') // check_violation
    }
    for (const metros of [1500.5, 'mil']) {
      const { error } = await nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros })
      expect(error?.code).toBe('22P02') // invalid_text_representation
    }

    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ficha_id: ficha.id, fecha: HOY, metros: 1 },
          { ficha_id: ficha.id, fecha: HOY, metros: 50000 },
        ])
        .select(),
    )
    const ids = nuevas.map((carga) => carga.id)
    const correccion = await nico.from('cargas').update({ metros: 50001 }).in('id', ids)
    expect(correccion.error?.code).toBe('23514')
    expect(await filas(nico.from('cargas').delete().in('id', ids).select())).toEqual(nuevas)
  })

  test('rechaza una fecha futura según la zona horaria del club, al crear y al corregir', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const manana = dia(BUENOS_AIRES, 1)
    const alta = await nico.from('cargas').insert({ ficha_id: ficha.id, fecha: manana, metros: 100 })
    expect(alta.error?.code).toBe('23514')

    const [carga] = await filas(
      nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros: 100 }).select(),
    )
    const correccion = await nico.from('cargas').update({ fecha: manana }).eq('id', carga.id)
    expect(correccion.error?.code).toBe('23514')
    expect(await filas(nico.from('cargas').delete().eq('id', carga.id).select())).toEqual([carga])
  })

  test('sin club, rechaza una fecha que es futura en cualquier zona horaria', async () => {
    const lucia = await entrar('lucia')
    const ficha = await miFicha(lucia)
    const futura = await lucia
      .from('cargas')
      .insert({ ficha_id: ficha.id, fecha: dia(KIRITIMATI, 1), metros: 100 })
    expect(futura.error?.code).toBe('23514')

    const [carga] = await filas(
      lucia.from('cargas').insert({ ficha_id: ficha.id, fecha: dia(KIRITIMATI), metros: 100 }).select(),
    )
    await lucia.from('cargas').delete().eq('id', carga.id)
  })

  test('guarda la duración y el lugar: pileta con su largo, o aguas abiertas sin largo', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ficha_id: ficha.id, fecha: HOY, metros: 2000, minutos: 50, lugar: 'pileta', largo_pileta: 50 },
          { ficha_id: ficha.id, fecha: HOY, metros: 3000, minutos: 75, lugar: 'aguas_abiertas' },
        ])
        .select(),
    )
    expect(nuevas[0]).toMatchObject({ minutos: 50, lugar: 'pileta', largo_pileta: 50 })
    expect(nuevas[1]).toMatchObject({ minutos: 75, lugar: 'aguas_abiertas', largo_pileta: null })

    // Al corregir una carga de pileta a aguas abiertas, el largo se quita.
    const { id } = nuevas[0]
    const conLargo = await nico.from('cargas').update({ lugar: 'aguas_abiertas' }).eq('id', id)
    expect(conLargo.error?.code).toBe('23514')
    const [corregida] = await filas(
      nico.from('cargas').update({ minutos: 55, lugar: 'aguas_abiertas', largo_pileta: null }).eq('id', id).select(),
    )
    expect(corregida).toMatchObject({ metros: 2000, minutos: 55, lugar: 'aguas_abiertas', largo_pileta: null })

    await nico.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  // Delfines tiene pileta de 25 metros, Tiburones de 50 y Lucía no tiene club.
  test.each([
    ['nico', 25],
    ['carla', 50],
    ['lucia', 25],
  ])(
    'una carga de %s sin duración ni lugar queda con 60 minutos, en pileta de %i metros',
    async (persona, largo_pileta) => {
      const db = await entrar(persona)
      const ficha = await miFicha(db)
      const [carga] = await filas(db.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros: 100 }).select())
      expect(carga).toMatchObject({ minutos: 60, lugar: 'pileta', largo_pileta })
      await db.from('cargas').delete().eq('id', carga.id)
    },
  )

  test('al guardar varias cargas juntas, cada una completa solo lo que no indica', async () => {
    const ana = await entrar('ana')
    const fecha = '2018-03-09'
    const nuevas = await filas(
      ana
        .from('cargas')
        .insert([
          { ficha_id: SOFIA, fecha, metros: 1000, minutos: 45 },
          { ficha_id: TOMAS, fecha, metros: 2000, lugar: 'aguas_abiertas' },
        ])
        .select(),
    )
    expect(nuevas[0]).toMatchObject({ minutos: 45, lugar: 'pileta', largo_pileta: 25 })
    expect(nuevas[1]).toMatchObject({ minutos: 60, lugar: 'aguas_abiertas', largo_pileta: null })
    await ana.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  test('rechaza una duración o un largo fuera de los límites, y un largo en aguas abiertas', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const carga = { ficha_id: ficha.id, fecha: HOY, metros: 1000 }
    const invalidas = [
      { minutos: 0 },
      { minutos: 1441 },
      { largo_pileta: 9 },
      { largo_pileta: 101 },
      { lugar: 'aguas_abiertas', largo_pileta: 25 },
      { lugar: 'río' },
    ]
    for (const invalida of invalidas) {
      const { error } = await nico.from('cargas').insert({ ...carga, ...invalida })
      expect(error?.code).toBe('23514') // check_violation
    }

    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ...carga, minutos: 1, largo_pileta: 10 },
          { ...carga, minutos: 1440, largo_pileta: 100 },
        ])
        .select(),
    )
    const ids = nuevas.map((nueva) => nueva.id)
    for (const invalida of invalidas) {
      const correccion = await nico.from('cargas').update(invalida).in('id', ids)
      expect(correccion.error?.code).toBe('23514')
    }
    expect(await filas(nico.from('cargas').delete().in('id', ids).select())).toEqual(nuevas)
  })

  test('dos cargas del mismo día conservan cada una su duración y su ritmo', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const fecha = '2019-06-06'
    const nuevas = await filas(
      nico
        .from('cargas')
        .insert([
          { ficha_id: ficha.id, fecha, metros: 2000, minutos: 50 },
          { ficha_id: ficha.id, fecha, metros: 1000, minutos: 40 },
        ])
        .select(),
    )
    const delDia = await filas(
      nico.from('cargas').select().eq('ficha_id', ficha.id).eq('fecha', fecha).order('metros', { ascending: false }),
    )
    expect(delDia.map((carga) => [carga.metros, carga.minutos, ritmo(carga.metros, carga.minutos)])).toEqual([
      [2000, 50, '2:30'],
      [1000, 40, '4:00'],
    ])
    await nico.from('cargas').delete().in('id', nuevas.map((carga) => carga.id))
  })

  test('cambiar la pileta del club no cambia el largo de las cargas ya guardadas', async () => {
    const ana = await entrar('ana')
    const carga = { ficha_id: SOFIA, fecha: HOY, metros: 1000 }
    const [anterior] = await filas(ana.from('cargas').insert(carga).select())
    expect(anterior.largo_pileta).toBe(25)

    expect(await filas(ana.from('clubes').update({ largo_pileta: 50 }).eq('id', DELFINES).select())).toHaveLength(1)
    try {
      expect(await filas(ana.from('cargas').select().eq('id', anterior.id))).toEqual([anterior])
      // Una carga nueva toma el largo nuevo.
      const [nueva] = await filas(ana.from('cargas').insert(carga).select())
      expect(nueva.largo_pileta).toBe(50)
      await ana.from('cargas').delete().eq('id', nueva.id)
    } finally {
      await filas(ana.from('clubes').update({ largo_pileta: 25 }).eq('id', DELFINES).select())
    }
    await ana.from('cargas').delete().eq('id', anterior.id)
  })

  test('guarda quién hizo cada carga', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const [carga] = await filas(
      nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros: 100 }).select(),
    )
    expect(carga.creado_por).toBe(CUENTA_NICO)
    await nico.from('cargas').delete().eq('id', carga.id)
  })
})
