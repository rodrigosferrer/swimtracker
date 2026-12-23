// Pruebas de permisos contra la base local con los datos de supabase/seed.sql.
// Cada cliente consulta la base directamente, como lo haría alguien fuera de la app.
import { describe, expect, test } from 'vitest'
import {
  CUENTA_NICO,
  DELFINES,
  DIEGO,
  HOY,
  SOFIA,
  TIBURONES,
  admin,
  cliente,
  entrar,
  filas,
  miFicha,
  moverFicha,
} from './ayuda'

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

  test('no lee la duración ni el lugar de las cargas de un compañero de club', async () => {
    const nico = await entrar('nico')
    const ana = await entrar('ana')
    // Sofía, compañera de Nico en Delfines, tiene cargas con duración y lugar.
    const deSofia = await filas(ana.from('cargas').select().eq('ficha_id', SOFIA).not('minutos', 'is', null))
    expect(deSofia.length).toBeGreaterThan(0)

    expect(await filas(nico.from('cargas').select('minutos, lugar, largo_pileta').eq('ficha_id', SOFIA))).toEqual([])
    // Los totales semanales del club solo dan metros.
    const totales = await filas(nico.from('totales_semanales').select().eq('ficha_id', SOFIA))
    expect(totales.length).toBeGreaterThan(0)
    for (const total of totales)
      expect(Object.keys(total).sort()).toEqual(['club_id', 'ficha_id', 'metros', 'nombre', 'semana'])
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

describe('una ficha con cargas cambia de club', () => {
  test('el profesor anterior pierde el acceso a sus cargas y el del club nuevo lo gana', async () => {
    const [ana, pablo, bruno] = await Promise.all(['ana', 'pablo', 'bruno'].map(entrar))
    const antes = await filas(admin.from('cargas').select().eq('ficha_id', SOFIA).order('id'))
    expect(await filas(bruno.from('cargas').select().eq('ficha_id', SOFIA))).toEqual([])

    await moverFicha(SOFIA, TIBURONES)
    try {
      for (const anterior of [ana, pablo]) {
        expect(await filas(anterior.from('cargas').select().eq('ficha_id', SOFIA))).toEqual([])
        expect(await filas(anterior.from('cargas').update({ metros: 1 }).eq('ficha_id', SOFIA).select())).toEqual([])
        expect(await filas(anterior.from('cargas').delete().eq('ficha_id', SOFIA).select())).toEqual([])
        const alta = await anterior.from('cargas').insert({ ficha_id: SOFIA, fecha: HOY, metros: 100 })
        expect(alta.error).not.toBeNull()
      }

      // El profesor del club nuevo lee todas, incluidas las del club anterior, que conservan su club.
      expect(await filas(bruno.from('cargas').select().eq('ficha_id', SOFIA).order('id'))).toEqual(antes)
      const { id, metros } = antes[0]
      expect(await filas(bruno.from('cargas').update({ metros: metros + 1 }).eq('id', id).select())).toMatchObject([
        { club_id: DELFINES, metros: metros + 1 },
      ])
      expect(await filas(bruno.from('cargas').update({ metros }).eq('id', id).select())).toHaveLength(1)
      const [nueva] = await filas(
        bruno.from('cargas').insert({ ficha_id: SOFIA, fecha: HOY, metros: 100 }).select(),
      )
      expect(nueva.club_id).toBe(TIBURONES)
      expect(await filas(bruno.from('cargas').delete().eq('id', nueva.id).select())).toHaveLength(1)
    } finally {
      await moverFicha(SOFIA, DELFINES)
    }
    expect(await filas(admin.from('cargas').select().eq('ficha_id', SOFIA).order('id'))).toEqual(antes)
  })

  test('un nadador del club anterior ve sus totales pasados, con su nombre', async () => {
    const nico = await entrar('nico')
    const deSofia = () => nico.from('totales_semanales').select().eq('ficha_id', SOFIA).order('semana')
    const antes = await filas(deSofia())
    expect(antes.length).toBeGreaterThan(0)

    await moverFicha(SOFIA, TIBURONES)
    try {
      expect(await filas(nico.from('fichas').select().eq('id', SOFIA))).toEqual([])
      const despues = await filas(deSofia())
      expect(despues).toEqual(antes)
      expect(despues.every((total) => total.nombre === 'Sofía Sin Cuenta' && total.club_id === DELFINES)).toBe(true)
      expect(Object.keys(despues[0]).sort()).toEqual(['club_id', 'ficha_id', 'metros', 'nombre', 'semana'])
    } finally {
      await moverFicha(SOFIA, DELFINES)
    }
  })

  test('la persona dueña de la ficha conserva todas sus cargas', async () => {
    const [nico, pablo, bruno] = await Promise.all(['nico', 'pablo', 'bruno'].map(entrar))
    const ficha = await miFicha(nico)
    const antes = await filas(nico.from('cargas').select().order('id'))
    expect(antes.length).toBeGreaterThan(0)

    await moverFicha(ficha.id, TIBURONES)
    try {
      expect(await filas(nico.from('cargas').select().order('id'))).toEqual(antes)
      expect(await filas(pablo.from('cargas').select().eq('ficha_id', ficha.id))).toEqual([])
      expect(await filas(bruno.from('cargas').select().eq('ficha_id', ficha.id).order('id'))).toEqual(antes)
    } finally {
      await moverFicha(ficha.id, DELFINES)
    }
  })

  test('un profesor lee las cargas personales de una ficha que entra a su club', async () => {
    const [lucia, bruno] = await Promise.all(['lucia', 'bruno'].map(entrar))
    const ficha = await miFicha(lucia)
    expect(await filas(bruno.from('cargas').select().eq('ficha_id', ficha.id))).toEqual([])

    await moverFicha(ficha.id, TIBURONES)
    try {
      const cargas = await filas(bruno.from('cargas').select().eq('ficha_id', ficha.id))
      expect(cargas.length).toBeGreaterThan(0)
      expect(cargas.every((carga) => carga.club_id === null)).toBe(true)
    } finally {
      await moverFicha(ficha.id, null)
    }
  })
})

describe('crear un club', () => {
  const club = { nombre: 'Club de prueba', zona_horaria: 'America/Montevideo' }

  test('una persona con club no puede crear otro', async () => {
    for (const persona of ['ana', 'nico']) {
      const db = await entrar(persona)
      const { error } = await db.from('clubes').insert(club)
      expect(error).not.toBeNull()
      expect((await miFicha(db)).club_id).toBe(DELFINES)
    }
    expect(await filas(admin.from('clubes').select())).toHaveLength(2)
  })

  test('una persona sin club crea un club y su ficha queda en él', async () => {
    const lucia = await entrar('lucia')
    const ficha = await miFicha(lucia)
    const [creado] = await filas(lucia.from('clubes').insert(club).select())
    try {
      expect(creado.admin_id).toBe(ficha.cuenta_id)
      // La pileta de un club empieza en 25 metros.
      expect(creado.largo_pileta).toBe(25)
      expect((await miFicha(lucia)).club_id).toBe(creado.id)
    } finally {
      await moverFicha(ficha.id, null)
      expect(await filas(admin.from('clubes').delete().eq('id', creado.id).select())).toHaveLength(1)
    }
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

  test('solo el administrador guarda el largo de la pileta del club', async () => {
    const ana = await entrar('ana')
    for (const persona of ['pablo', 'nico', 'bruno', 'lucia']) {
      const db = await entrar(persona)
      expect(await filas(db.from('clubes').update({ largo_pileta: 50 }).eq('id', DELFINES).select())).toEqual([])
    }
    expect((await filas(ana.from('clubes').select().eq('id', DELFINES)))[0].largo_pileta).toBe(25)

    const fueraDeLimites = await ana.from('clubes').update({ largo_pileta: 101 }).eq('id', DELFINES)
    expect(fueraDeLimites.error?.code).toBe('23514') // check_violation
    expect(await filas(ana.from('clubes').update({ largo_pileta: 50 }).eq('id', DELFINES).select())).toMatchObject([
      { largo_pileta: 50 },
    ])
    expect(await filas(ana.from('clubes').update({ largo_pileta: 25 }).eq('id', DELFINES).select())).toHaveLength(1)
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

  // Borra la cuenta de prueba y su ficha.
  expect((await admin.auth.admin.deleteUser(ficha.cuenta_id)).error).toBeNull()
  expect(await filas(admin.from('fichas').delete().eq('id', ficha.id).select())).toHaveLength(1)
})
