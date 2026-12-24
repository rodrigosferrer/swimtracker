// Pruebas de los metros por semana del gráfico del equipo y de la minilínea de cada integrante.
import { expect, test } from 'vitest'
import { metrosPorSemana } from '../src/equipo'

const ACTUAL = '2026-12-21' // lunes

test('el gráfico del equipo suma por semana a todas las fichas, también a las que salieron del club', () => {
  const totales = [
    { ficha_id: 'en-el-club', semana: '2026-12-14', metros: 3000 },
    { ficha_id: 'salio', semana: '2026-12-14', metros: 2000 },
    { ficha_id: 'en-el-club', semana: ACTUAL, metros: 500 },
  ]
  expect(metrosPorSemana(totales, ACTUAL, 9)).toEqual([0, 0, 0, 0, 0, 0, 0, 5000, 500])
})

test('abarca 9 semanas, con la semana en curso al final, y deja afuera las anteriores', () => {
  const totales = [
    { semana: '2026-10-19', metros: 900 }, // una semana antes de la primera
    { semana: '2026-10-26', metros: 100 },
    { semana: ACTUAL, metros: 200 },
  ]
  expect(metrosPorSemana(totales, ACTUAL, 9)).toEqual([100, 0, 0, 0, 0, 0, 0, 0, 200])
})

test('la minilínea de un integrante abarca 8 semanas cerradas y una semana sin cargas da 0', () => {
  const totales = [
    { semana: '2026-10-26', metros: 100 },
    { semana: '2026-12-07', metros: 700 },
    { semana: '2026-12-14', metros: 800 },
    { semana: ACTUAL, metros: 999 },
  ]
  expect(metrosPorSemana(totales, '2026-12-14', 8)).toEqual([100, 0, 0, 0, 0, 0, 700, 800])
})

test('un club sin cargas da todas las semanas en 0', () => {
  expect(metrosPorSemana([], ACTUAL, 9)).toEqual(Array(9).fill(0))
})
