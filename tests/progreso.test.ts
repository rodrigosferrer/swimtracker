// Pruebas de la racha y los logros. La última usa la base local.
import { describe, expect, test } from 'vitest'
import { leerTodo } from '../src/leerTodo'
import {
  fechasDeLogros,
  logros,
  mejorPuesto,
  proximoLogro,
  rachas,
  semanasGanadas,
  type Carga,
} from '../src/progreso'
import { sumarDias } from '../src/semana'
import { admin, filas } from './ayuda'

// 2026-03-02 es lunes.
const SEMANA = '2026-03-02'
// Una carga en cada una de las semanas indicadas. 0 es la semana en curso, 1 la anterior.
const unaPorSemana = (semanasAtras: number[], metros = 1000): Carga[] =>
  semanasAtras.map((atras) => ({ fecha: sumarDias(SEMANA, -7 * atras), metros }))

describe('racha', () => {
  test('semanas seguidas con cargas suman una por semana', () => {
    expect(rachas(unaPorSemana([0, 1, 2]), SEMANA)).toEqual({ actual: 3, mejor: 3 })
  })

  test('una semana vacía en el medio corta la racha', () => {
    expect(rachas(unaPorSemana([0, 1, 3, 4, 5]), SEMANA)).toEqual({ actual: 2, mejor: 3 })
  })

  test('la semana en curso sin cargas no corta la racha', () => {
    expect(rachas(unaPorSemana([1, 2, 3]), SEMANA).actual).toBe(3)
  })

  test('una persona sin cargas tiene racha cero', () => {
    expect(rachas([], SEMANA)).toEqual({ actual: 0, mejor: 0 })
  })

  test('varias cargas en una semana cuentan una sola semana', () => {
    const cargas = [
      { fecha: SEMANA, metros: 500 },
      { fecha: sumarDias(SEMANA, 6), metros: 500 },
    ]
    expect(rachas(cargas, SEMANA).actual).toBe(1)
  })
})

describe('logros', () => {
  const alcanzado = (cargas: Carga[], id: string, ganadas = 0) =>
    logros(cargas, SEMANA, ganadas).find((logro) => logro.id === id)!.alcanzado

  test('10 km en una semana', () => {
    const lunes = { fecha: SEMANA, metros: 5000 }
    expect(alcanzado([lunes, { fecha: sumarDias(SEMANA, 6), metros: 4999 }], 'semana10')).toBe(false)
    expect(alcanzado([lunes, { fecha: sumarDias(SEMANA, 6), metros: 5000 }], 'semana10')).toBe(true)
    // El lunes siguiente es otra semana.
    expect(alcanzado([lunes, { fecha: sumarDias(SEMANA, 7), metros: 5000 }], 'semana10')).toBe(false)
  })

  test('100 km en total', () => {
    expect(alcanzado([...unaPorSemana([2], 50_000), { fecha: SEMANA, metros: 49_999 }], 'total100')).toBe(false)
    expect(alcanzado(unaPorSemana([0, 2], 50_000), 'total100')).toBe(true)
  })

  test('250 km en total', () => {
    const cargas = unaPorSemana([0, 2, 4, 6, 8], 50_000)
    expect(alcanzado([...cargas.slice(1), { fecha: SEMANA, metros: 49_999 }], 'total250')).toBe(false)
    expect(alcanzado(cargas, 'total250')).toBe(true)
  })

  test('racha de 10 semanas', () => {
    const nueve = [0, 1, 2, 3, 4, 5, 6, 7, 8]
    expect(alcanzado(unaPorSemana(nueve), 'racha10')).toBe(false)
    expect(alcanzado(unaPorSemana([...nueve, 9]), 'racha10')).toBe(true)
    // Una racha de 10 semanas ya cortada conserva el logro.
    expect(alcanzado(unaPorSemana([...nueve, 9].map((atras) => atras + 5)), 'racha10')).toBe(true)
  })

  test('ganar una semana', () => {
    const cerrada = sumarDias(SEMANA, -7)
    const sofia = { ficha_id: 'sofia', semana: cerrada, metros: 5000 }
    const ganadas = (metros: number, semana = cerrada) =>
      semanasGanadas([sofia, { ficha_id: 'yo', semana, metros }], 'yo', SEMANA)
    expect(ganadas(4999)).toBe(0)
    // Un empate en el primer puesto también gana.
    expect(ganadas(5000)).toBe(1)
    // La semana en curso no cuenta hasta que cierra.
    expect(ganadas(9000, SEMANA)).toBe(0)
    expect(alcanzado([], 'ganar', 0)).toBe(false)
    expect(alcanzado([], 'ganar', 1)).toBe(true)
  })

  test('una corrección que baja los metros quita el logro', () => {
    expect(alcanzado([{ fecha: SEMANA, metros: 10_000 }], 'semana10')).toBe(true)
    expect(alcanzado([{ fecha: SEMANA, metros: 9000 }], 'semana10')).toBe(false)
  })
})

describe('fecha de un logro', () => {
  test('es el día en que las cargas alcanzan la condición, aunque lleguen desordenadas', () => {
    const cargas = [
      { fecha: sumarDias(SEMANA, 4), metros: 3000 },
      { fecha: SEMANA, metros: 4000 },
      { fecha: sumarDias(SEMANA, 2), metros: 3000 },
      { fecha: sumarDias(SEMANA, 3), metros: 3000 },
    ]
    // El miércoles suma 7.000 y el jueves 10.000.
    expect(fechasDeLogros(cargas)).toEqual({ semana10: sumarDias(SEMANA, 3) })
  })

  test('los metros de una semana no pasan a la siguiente', () => {
    const cargas = [
      { fecha: sumarDias(SEMANA, 6), metros: 9000 },
      { fecha: sumarDias(SEMANA, 7), metros: 9000 },
    ]
    expect(fechasDeLogros(cargas).semana10).toBeUndefined()
  })

  test('100 km y 250 km en total', () => {
    const cargas = [0, 1, 2, 3, 4].map((i) => ({ fecha: sumarDias(SEMANA, i * 14), metros: 50_000 }))
    const fechas = fechasDeLogros(cargas)
    expect(fechas.total100).toBe(sumarDias(SEMANA, 14))
    expect(fechas.total250).toBe(sumarDias(SEMANA, 56))
  })

  test('racha de 10 semanas: la primera carga de la décima semana seguida', () => {
    // Una semana suelta, una semana vacía y después diez semanas seguidas, con dos cargas cada una.
    const cargas = [{ fecha: sumarDias(SEMANA, -14), metros: 500 }]
    for (let i = 0; i < 10; i++) {
      cargas.push({ fecha: sumarDias(SEMANA, i * 7 + 4), metros: 500 })
      cargas.push({ fecha: sumarDias(SEMANA, i * 7 + 2), metros: 500 })
    }
    expect(fechasDeLogros(cargas.slice(0, -2)).racha10).toBeUndefined()
    expect(fechasDeLogros(cargas).racha10).toBe(sumarDias(SEMANA, 9 * 7 + 2))
  })

  test('mejor puesto: el más alto en una semana cerrada y la primera semana en que lo tuvo', () => {
    const semana = (atras: number) => sumarDias(SEMANA, -7 * atras)
    const totales = [
      { ficha_id: 'sofia', semana: semana(3), metros: 5000 },
      { ficha_id: 'tomas', semana: semana(3), metros: 4000 },
      { ficha_id: 'yo', semana: semana(3), metros: 3000 },
      { ficha_id: 'sofia', semana: semana(2), metros: 5000 },
      { ficha_id: 'yo', semana: semana(2), metros: 4000 },
      { ficha_id: 'sofia', semana: semana(1), metros: 5000 },
      { ficha_id: 'yo', semana: semana(1), metros: 4500 },
      // La semana en curso no cuenta hasta que cierra.
      { ficha_id: 'yo', semana: SEMANA, metros: 9000 },
    ]
    expect(mejorPuesto(totales, 'yo', SEMANA)).toEqual({ posicion: 2, semana: semana(2) })
    // Sofía ganó tres semanas: vale la primera.
    expect(mejorPuesto(totales, 'sofia', SEMANA)).toEqual({ posicion: 1, semana: semana(3) })
    // Un empate en el primer puesto comparte el puesto 1.
    const empate = [
      ...totales,
      { ficha_id: 'yo', semana: semana(4), metros: 100 },
      { ficha_id: 'tomas', semana: semana(4), metros: 100 },
    ]
    expect(mejorPuesto(empate, 'yo', SEMANA)).toEqual({ posicion: 1, semana: semana(4) })
    expect(mejorPuesto(totales, 'otra', SEMANA)).toBeUndefined()
  })
})

describe('próximo logro', () => {
  test('es el pendiente con mayor proporción cumplida', () => {
    // 6 km esta semana: 60 % de los 10 km, 6 % de los 100 km y 10 % de la racha.
    expect(proximoLogro(logros([{ fecha: SEMANA, metros: 6000 }], SEMANA, 0)).id).toBe('semana10')
  })

  test('ganar una semana no es el próximo mientras haya otro pendiente', () => {
    expect(proximoLogro(logros([], SEMANA, 0)).id).not.toBe('ganar')
  })

  test('ganar una semana es el próximo si es el único pendiente', () => {
    const cargas = unaPorSemana([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 25_000)
    expect(proximoLogro(logros(cargas, SEMANA, 0)).id).toBe('ganar')
    expect(proximoLogro(logros(cargas, SEMANA, 1))).toBeUndefined()
  })
})

test('la racha y los totales de una ficha con más de 1.000 cargas usan todas sus cargas', async () => {
  const [ficha] = await filas(admin.from('fichas').insert({ nombre: 'Prueba de 1.000 cargas' }).select())
  try {
    // 1.204 cargas de 250 m: dos por semana en 602 semanas seguidas, hasta la semana en curso.
    const cargas = Array.from({ length: 1204 }, (_, i) => ({
      ficha_id: ficha.id,
      fecha: sumarDias(SEMANA, -7 * Math.floor(i / 2)),
      metros: 250,
    }))
    await filas(admin.from('cargas').insert(cargas).select('id'))

    // Una consulta sola devuelve 1.000 filas.
    const consulta = () => admin.from('cargas').select('fecha, metros').eq('ficha_id', ficha.id).order('id')
    expect(await filas(consulta())).toHaveLength(1000)

    const todas = await leerTodo<Carga>((desde, hasta) => consulta().range(desde, hasta))
    expect(todas).toHaveLength(1204)
    expect(rachas(todas, SEMANA)).toEqual({ actual: 602, mejor: 602 })
    const total = logros(todas, SEMANA, 0).find((logro) => logro.id === 'total250')!
    expect(total.valor).toBe(301_000)
    expect(total.alcanzado).toBe(true)
  } finally {
    await admin.from('fichas').delete().eq('id', ficha.id)
  }
}, 30_000)
