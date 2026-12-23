import { expect, test } from 'vitest'
import { leerNombres } from '../src/secciones/nombres'

test('lee un nombre por línea e ignora las líneas vacías', () => {
  expect(leerNombres('Ana\n\n  Beto  \n   \nCeci\n', [])).toEqual([
    { nombre: 'Ana', repetido: false },
    { nombre: 'Beto', repetido: false },
    { nombre: 'Ceci', repetido: false },
  ])
})

test('marca los nombres que ya existen en el club o en una línea anterior', () => {
  expect(leerNombres('sofía pérez\nBeto\nBETO', ['Sofía Pérez '])).toEqual([
    { nombre: 'sofía pérez', repetido: true },
    { nombre: 'Beto', repetido: false },
    { nombre: 'BETO', repetido: true },
  ])
})
