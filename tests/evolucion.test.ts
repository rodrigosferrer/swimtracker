// Pruebas de Mi evolución: el cálculo de la serie diaria y los permisos sobre las cargas.
// Las pruebas de permisos usan la base local con los datos de supabase/seed.sql.
import { createClient } from '@supabase/supabase-js'
import { describe, expect, test } from 'vitest'
import { leerCargas, metrosPorSemana, serieDiaria } from '../src/evolucion'
import { sumarDias } from '../src/semana'
import { admin, filas } from './ayuda'

describe('serie diaria', () => {
  test('tres cargas de 3.000 metros en 7 días dan un promedio de 1.286 metros por día', () => {
    const cargas = [
      { fecha: '2026-03-02', metros: 3000 },
      { fecha: '2026-03-04', metros: 3000 },
      { fecha: '2026-03-06', metros: 3000 },
    ]
    const serie = serieDiaria(cargas, '2026-03-08', 7)
    expect(serie.map((dia) => dia.metros)).toEqual([3000, 0, 3000, 0, 3000, 0, 0])
    expect(serie.at(-1)).toEqual({ fecha: '2026-03-08', metros: 0, promedio: 1286 })
  })

  test('dos cargas en la misma fecha dan un solo día con la suma', () => {
    const cargas = [
      { fecha: '2026-03-08', metros: 1200 },
      { fecha: '2026-03-08', metros: 800 },
    ]
    expect(serieDiaria(cargas, '2026-03-08', 2)).toEqual([
      { fecha: '2026-03-07', metros: 0, promedio: 0 },
      { fecha: '2026-03-08', metros: 2000, promedio: 286 },
    ])
  })

  test('el promedio de los primeros días usa las cargas anteriores al inicio del período', () => {
    // El período empieza el 1 de marzo, que es de otro mes que la carga.
    const cargas = [{ fecha: '2026-02-26', metros: 7000 }]
    const serie = serieDiaria(cargas, '2026-03-05', 5)
    expect(serie.map((dia) => dia.fecha)).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
    ])
    expect(serie.every((dia) => dia.metros === 0)).toBe(true)
    // La carga del 26 de febrero sale de la ventana de 7 días el 5 de marzo.
    expect(serie.map((dia) => dia.promedio)).toEqual([1000, 1000, 1000, 1000, 0])
  })
})

describe('metros por semana', () => {
  // 2026-03-02 es lunes.
  const SEMANA = '2026-03-02'

  test('da 13 semanas con la semana en curso al final, y cero en las semanas sin cargas', () => {
    const cargas = [
      { fecha: '2026-03-04', metros: 1500 }, // miércoles de la semana en curso
      { fecha: '2026-03-01', metros: 2000 }, // domingo de la semana anterior
      { fecha: '2026-02-23', metros: 1000 }, // lunes de la semana anterior
      { fecha: '2025-12-08', metros: 4000 }, // lunes de 12 semanas atrás
    ]
    const { ultimas } = metrosPorSemana(cargas, SEMANA)
    expect(ultimas.map((semana) => semana.metros)).toEqual([4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3000, 1500])
    expect(ultimas[0].semana).toBe('2025-12-08')
    expect(ultimas[12].semana).toBe(SEMANA)
  })

  test('la mejor semana es la de más metros de todo el historial', () => {
    const cargas = [
      { fecha: SEMANA, metros: 3000 },
      // 14 semanas atrás: queda fuera de las 13 del gráfico.
      { fecha: sumarDias(SEMANA, -98), metros: 5000 },
      { fecha: sumarDias(SEMANA, -96), metros: 4000 },
    ]
    const { ultimas, mejor } = metrosPorSemana(cargas, SEMANA)
    expect(mejor).toEqual({ semana: sumarDias(SEMANA, -98), metros: 9000 })
    expect(ultimas.some((semana) => semana.semana === mejor!.semana)).toBe(false)
  })

  test('la semana en curso puede ser la mejor', () => {
    const cargas = [
      { fecha: sumarDias(SEMANA, -7), metros: 6000 },
      { fecha: SEMANA, metros: 4000 },
      { fecha: sumarDias(SEMANA, 2), metros: 2001 },
    ]
    expect(metrosPorSemana(cargas, SEMANA).mejor).toEqual({ semana: SEMANA, metros: 6001 })
  })

  test('si dos semanas empatan, la mejor es la más antigua', () => {
    const cargas = [
      { fecha: SEMANA, metros: 5000 },
      { fecha: sumarDias(SEMANA, -21), metros: 5000 },
    ]
    expect(metrosPorSemana(cargas, SEMANA).mejor!.semana).toBe(sumarDias(SEMANA, -21))
  })

  test('sin cargas, las 13 semanas valen cero y no hay mejor semana', () => {
    const { ultimas, mejor } = metrosPorSemana([], SEMANA)
    expect(ultimas.map((semana) => semana.metros)).toEqual(Array(13).fill(0))
    expect(mejor).toBeUndefined()
  })

  test('el total y la mejor semana de una ficha con más de 1.000 cargas usan todas sus cargas', async () => {
    const [ficha] = await filas(admin.from('fichas').insert({ nombre: 'Prueba de 1.100 cargas' }).select())
    try {
      // 1.000 cargas de 100 m, dos por semana. Después, 100 cargas de 200 m en una misma semana anterior.
      const mejorSemana = sumarDias(SEMANA, -7 * 600)
      const cargas = Array.from({ length: 1100 }, (_, i) => ({
        ficha_id: ficha.id,
        fecha: i < 1000 ? sumarDias(SEMANA, -7 * Math.floor(i / 2)) : mejorSemana,
        metros: i < 1000 ? 100 : 200,
      }))
      await filas(admin.from('cargas').insert(cargas).select('id'))

      const todas = await leerCargas(admin, ficha.id)
      expect(todas).toHaveLength(1100)
      expect(todas.reduce((total, carga) => total + carga.metros, 0)).toBe(120_000)
      expect(metrosPorSemana(todas, SEMANA).mejor).toEqual({ semana: mejorSemana, metros: 20_000 })
    } finally {
      await admin.from('fichas').delete().eq('id', ficha.id)
    }
  }, 30_000)
})

describe('permisos sobre las cargas de una ficha', () => {
  const DELFINES = 'c0000000-0000-0000-0000-000000000001'
  const TIBURONES = 'c0000000-0000-0000-0000-000000000002'
  const SOFIA = 'f0000000-0000-0000-0000-000000000001' // ficha sin cuenta de Delfines
  // Clave de servicio de Supabase local. Es la misma en toda instalación local: no es un secreto.
  const CLAVE_DE_SERVICIO =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'

  function cliente(clave = import.meta.env.VITE_SUPABASE_ANON_KEY) {
    return createClient(import.meta.env.VITE_SUPABASE_URL, clave, { auth: { persistSession: false } })
  }

  async function entrar(persona: string) {
    const db = cliente()
    const { error } = await db.auth.signInWithPassword({
      email: `${persona}@ejemplo.test`,
      password: 'swimtracker',
    })
    if (error) throw error
    return db
  }

  async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: unknown }>) {
    const { data, error } = await consulta
    expect(error).toBeNull()
    return data!
  }

  test('un nadador y su profesor leen sus cargas personales, las de su club y las de un club anterior', async () => {
    const nico = await entrar('nico')
    const [{ id: ficha_id }] = await filas(nico.from('fichas').select('id').eq('nombre', 'Nico Nadador'))
    // Solo la clave de servicio cambia el club de una carga: simula cargas hechas antes de entrar a Delfines.
    const servicio = cliente(CLAVE_DE_SERVICIO)
    const nuevas = await filas(
      servicio
        .from('cargas')
        .insert([1, 2, 3].map((metros) => ({ ficha_id, fecha: '2020-01-01', metros })))
        .select('id'),
    )
    const ids = nuevas.map((carga) => carga.id)
    try {
      await filas(servicio.from('cargas').update({ club_id: null }).eq('id', ids[0]).select())
      await filas(servicio.from('cargas').update({ club_id: TIBURONES }).eq('id', ids[1]).select())

      // Las lee el nadador y también Pablo, profesor del club al que hoy pertenece la ficha.
      for (const db of [nico, await entrar('pablo')]) {
        const cargas = await filas(db.from('cargas').select('club_id').in('id', ids).order('metros'))
        expect(cargas.map((carga) => carga.club_id)).toEqual([null, TIBURONES, DELFINES])
      }
    } finally {
      await servicio.from('cargas').delete().in('id', ids)
    }
  })

  test.each(['ana', 'pablo'])('%s, profesor, lee las cargas de un nadador sin cuenta de su club', async (persona) => {
    const db = await entrar(persona)
    expect((await db.rpc('es_profesor', { club: DELFINES })).data).toBe(true)
    expect((await filas(db.from('cargas').select('fecha, metros').eq('ficha_id', SOFIA))).length).toBeGreaterThan(0)
  })

  test('un nadador no es profesor y la base no le devuelve cargas de un compañero', async () => {
    const nico = await entrar('nico')
    expect((await nico.rpc('es_profesor', { club: DELFINES })).data).toBe(false)
    expect(await filas(nico.from('cargas').select('fecha, metros').eq('ficha_id', SOFIA))).toEqual([])
  })
})
