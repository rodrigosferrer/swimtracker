// Pruebas de permisos contra la base local con los datos de supabase/seed.sql.
// Cada cliente consulta la base directamente, como lo haría alguien fuera de la app.
import { createClient } from '@supabase/supabase-js'
import { describe, expect, test } from 'vitest'

const DELFINES = 'c0000000-0000-0000-0000-000000000001'
const TIBURONES = 'c0000000-0000-0000-0000-000000000002'
const SOFIA = 'f0000000-0000-0000-0000-000000000001' // ficha sin cuenta de Delfines
const DIEGO = 'f0000000-0000-0000-0000-000000000003' // ficha sin cuenta de Tiburones
const CUENTA_NICO = 'a0000000-0000-0000-0000-000000000003'
const HOY = new Date().toISOString().slice(0, 10)

function cliente() {
  return createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  })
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

// Filas que devuelve una consulta. Falla si la consulta da error.
async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: unknown }>) {
  const { data, error } = await consulta
  expect(error).toBeNull()
  return data!
}

async function miFicha(db: ReturnType<typeof cliente>) {
  const { data } = await db.auth.getUser()
  const [ficha] = await filas(db.from('fichas').select().eq('cuenta_id', data.user!.id))
  return ficha
}

describe.each(['ana', 'pablo'])('%s, profesor de Delfines, frente a Tiburones', (persona) => {
  test('lee las cargas de su club y ninguna del otro', async () => {
    const db = await entrar(persona)
    expect((await filas(db.from('cargas').select().eq('ficha_id', SOFIA))).length).toBeGreaterThan(0)
    expect(await filas(db.from('cargas').select().eq('club_id', TIBURONES))).toEqual([])
    expect(await filas(db.from('cargas').select().eq('ficha_id', DIEGO))).toEqual([])
    expect(await filas(db.from('totales_semanales').select().eq('club_id', TIBURONES))).toEqual([])
    expect(await filas(db.from('fichas').select().eq('club_id', TIBURONES))).toEqual([])
  })

  test('no crea, modifica ni borra cargas del otro club', async () => {
    const db = await entrar(persona)
    const bruno = await entrar('bruno')
    const antes = await filas(bruno.from('cargas').select().eq('ficha_id', DIEGO).order('id'))
    expect(antes.length).toBeGreaterThan(0)

    const alta = await db.from('cargas').insert({ ficha_id: DIEGO, fecha: HOY, metros: 100 })
    expect(alta.error).not.toBeNull()
    expect(await filas(db.from('cargas').update({ metros: 1 }).eq('ficha_id', DIEGO).select())).toEqual([])
    expect(await filas(db.from('cargas').delete().eq('ficha_id', DIEGO).select())).toEqual([])

    expect(await filas(bruno.from('cargas').select().eq('ficha_id', DIEGO).order('id'))).toEqual(antes)
  })
})

describe('un nadador', () => {
  test('no crea, modifica ni borra cargas de otra ficha', async () => {
    const nico = await entrar('nico')
    const ana = await entrar('ana')
    const antes = await filas(ana.from('cargas').select().eq('ficha_id', SOFIA).order('id'))

    for (const ficha_id of [SOFIA, DIEGO]) {
      const alta = await nico.from('cargas').insert({ ficha_id, fecha: HOY, metros: 100 })
      expect(alta.error).not.toBeNull()
    }
    expect(await filas(nico.from('cargas').update({ metros: 1 }).eq('ficha_id', SOFIA).select())).toEqual([])
    expect(await filas(nico.from('cargas').delete().eq('ficha_id', SOFIA).select())).toEqual([])

    expect(await filas(ana.from('cargas').select().eq('ficha_id', SOFIA).order('id'))).toEqual(antes)
  })

  test('no lee el detalle diario de otra ficha, pero sí los totales semanales de su club', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    expect(await filas(nico.from('cargas').select().neq('ficha_id', ficha.id))).toEqual([])

    const totales = await filas(nico.from('totales_semanales').select())
    expect(totales.some((total) => total.ficha_id === SOFIA)).toBe(true)
    expect(totales.every((total) => total.club_id === DELFINES)).toBe(true)
  })

  test('crea, modifica y borra sus propias cargas, que quedan en su club', async () => {
    const nico = await entrar('nico')
    const ficha = await miFicha(nico)
    const [carga] = await filas(
      nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros: 100 }).select(),
    )
    expect(carga).toMatchObject({ club_id: DELFINES, creado_por: CUENTA_NICO })
    expect(await filas(nico.from('cargas').update({ metros: 200 }).eq('id', carga.id).select())).toHaveLength(1)
    expect(await filas(nico.from('cargas').delete().eq('id', carga.id).select())).toHaveLength(1)
  })

  test('sin club, sus cargas son personales', async () => {
    const lucia = await entrar('lucia')
    const cargas = await filas(lucia.from('cargas').select())
    expect(cargas.length).toBeGreaterThan(0)
    expect(cargas.every((carga) => carga.club_id === null)).toBe(true)
  })
})

test('una persona sin sesión no lee fichas, clubes ni cargas', async () => {
  const anonimo = cliente()
  for (const tabla of ['fichas', 'clubes', 'cargas', 'profesores', 'links', 'totales_semanales']) {
    const { data } = await anonimo.from(tabla).select()
    expect(data ?? []).toEqual([])
  }
})

describe('roles de un club existente', () => {
  test.each(['nico', 'pablo', 'bruno', 'lucia'])('%s no se nombra profesor ni administrador', async (persona) => {
    const db = await entrar(persona)
    const ana = await entrar('ana')
    const { data } = await db.auth.getUser()
    const cuenta_id = data.user!.id
    const profesoresAntes = await filas(ana.from('profesores').select())

    const comoProfesor = await db.from('profesores').insert({ club_id: DELFINES, cuenta_id })
    expect(comoProfesor.error).not.toBeNull()
    const comoAdmin = await db.from('clubes').update({ admin_id: cuenta_id }).eq('id', DELFINES)
    expect(comoAdmin.error).not.toBeNull()
    // Tampoco puede crear un club nuevo usando el id de uno existente.
    const pisar = await db.from('clubes').upsert({ id: DELFINES, nombre: 'X', zona_horaria: 'UTC' })
    expect(pisar.error).not.toBeNull()

    expect(await filas(ana.from('profesores').select())).toEqual(profesoresAntes)
    const [club] = await filas(ana.from('clubes').select().eq('id', DELFINES))
    expect(club.admin_id).toBe('a0000000-0000-0000-0000-000000000001')
  })

  test('el administrador nombra y quita profesores', async () => {
    const ana = await entrar('ana')
    const profesor = { club_id: DELFINES, cuenta_id: CUENTA_NICO }
    expect(await filas(ana.from('profesores').insert(profesor).select())).toHaveLength(1)
    expect(await filas(ana.from('profesores').delete().match(profesor).select())).toHaveLength(1)
  })
})

test('la base rechaza cargas con metros iguales o menores que cero', async () => {
  const nico = await entrar('nico')
  const ficha = await miFicha(nico)
  for (const metros of [0, -100]) {
    const { error } = await nico.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros })
    expect(error?.code).toBe('23514') // check_violation
  }
})

test('el primer inicio de sesión crea una ficha con el nombre y los siguientes la conservan', async () => {
  // La cuenta de prueba queda en la base local hasta el próximo `npm run db:reset`.
  const email = `nueva-${Date.now()}@ejemplo.test`
  const primera = cliente()
  const { error } = await primera.auth.signUp({
    email,
    password: 'swimtracker',
    options: { data: { full_name: 'Persona Nueva' } },
  })
  expect(error).toBeNull()
  const ficha = await miFicha(primera)
  expect(ficha).toMatchObject({ nombre: 'Persona Nueva', club_id: null })

  const segunda = cliente()
  await segunda.auth.signInWithPassword({ email, password: 'swimtracker' })
  expect((await miFicha(segunda)).id).toBe(ficha.id)
  expect(await filas(segunda.from('fichas').select().eq('cuenta_id', ficha.cuenta_id))).toHaveLength(1)
})
