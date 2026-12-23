// Pruebas del club contra la base local: alta, links, roles y salida de miembros.
// Cada prueba crea sus propias cuentas y su propio club, y los borra al terminar.
import { createClient } from '@supabase/supabase-js'
import { afterEach, expect, test } from 'vitest'

const DELFINES = 'c0000000-0000-0000-0000-000000000001'
const TIBURONES = 'c0000000-0000-0000-0000-000000000002'
const CUENTA_LUCIA = 'a0000000-0000-0000-0000-000000000006'
const HOY = new Date().toISOString().slice(0, 10)

type Db = ReturnType<typeof cliente>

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

// Cliente sin restricciones, para borrar lo que crea cada prueba. Usa la clave service_role de
// Supabase local, que es la misma en toda instalación local: no es un secreto.
const servicio = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU',
  { auth: { persistSession: false } },
)

// Cuentas, clubes y fichas sin cuenta que creó la prueba en curso.
const creado = { cuentas: [] as string[], clubes: [] as string[], fichas: [] as string[] }

afterEach(async () => {
  await filas(servicio.from('fichas').delete().in('cuenta_id', creado.cuentas).select())
  await filas(servicio.from('fichas').delete().in('id', creado.fichas).select())
  await filas(servicio.from('clubes').delete().in('id', creado.clubes).select())
  for (const cuenta of creado.cuentas) {
    expect((await servicio.auth.admin.deleteUser(cuenta)).error).toBeNull()
  }
  creado.cuentas = []
  creado.clubes = []
  creado.fichas = []
})

// Cuenta nueva, con su ficha sin club.
async function nueva(nombre: string) {
  const db = cliente()
  const { data, error } = await db.auth.signUp({
    email: `${nombre.toLowerCase()}-${Date.now()}-${creado.cuentas.length}@ejemplo.test`,
    password: 'swimtracker',
    options: { data: { full_name: nombre } },
  })
  if (error) throw error
  creado.cuentas.push(data.user!.id)
  return db
}

// Filas que devuelve una consulta. Falla si la consulta da error.
async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: unknown }>) {
  const { data, error } = await consulta
  expect(error).toBeNull()
  return data!
}

async function cuentaDe(db: Db) {
  return (await db.auth.getUser()).data.user!.id
}

async function miFicha(db: Db) {
  const [ficha] = await filas(db.from('fichas').select().eq('cuenta_id', await cuentaDe(db)))
  return ficha
}

// Club nuevo con su administrador.
async function crearClub() {
  const admin = await nueva('Admin')
  const [club] = await filas(
    admin.from('clubes').insert({ nombre: 'Club de prueba', zona_horaria: 'America/Montevideo' }).select(),
  )
  creado.clubes.push(club.id)
  return { admin, club: club.id as string }
}

async function crearLink(db: Db, club_id: string, ficha_id?: string) {
  const [link] = await filas(
    db.from('links').insert({ tipo: ficha_id ? 'vinculacion' : 'invitacion', club_id, ficha_id }).select(),
  )
  return link.token as string
}

async function abrir(db: Db, funcion: 'unirse_al_club' | 'vincular_ficha', link: string) {
  const { data, error } = await db.rpc(funcion, { link })
  expect(error).toBeNull()
  return data
}

// Cuenta nueva que entra al club con el link de invitación.
async function miembro(nombre: string, invitacion: string) {
  const db = await nueva(nombre)
  expect(await abrir(db, 'unirse_al_club', invitacion)).toBe('ok')
  return db
}

async function esProfesor(db: Db, club: string) {
  return (await db.rpc('es_profesor', { club })).data
}

test('una persona sin club crea un club y queda como administrador y profesor', async () => {
  const { admin, club } = await crearClub()
  expect(await miFicha(admin)).toMatchObject({ club_id: club })
  const [fila] = await filas(admin.from('clubes').select().eq('id', club))
  expect(fila).toMatchObject({ admin_id: await cuentaDe(admin), zona_horaria: 'America/Montevideo' })
  expect(await esProfesor(admin, club)).toBe(true)
})

test('quien crea un club elige el largo de la pileta, y todos los integrantes lo leen', async () => {
  const admin = await nueva('Admin')
  const [club] = await filas(
    admin.from('clubes').insert({ nombre: 'Club de 50', zona_horaria: 'UTC', largo_pileta: 50 }).select(),
  )
  creado.clubes.push(club.id)
  const nadador = await miembro('Nadador', await crearLink(admin, club.id))
  for (const db of [admin, nadador]) {
    expect(await filas(db.from('clubes').select('largo_pileta').eq('id', club.id))).toEqual([{ largo_pileta: 50 }])
  }
  // Un nadador no cambia el largo de la pileta.
  expect(await filas(nadador.from('clubes').update({ largo_pileta: 25 }).eq('id', club.id).select())).toEqual([])
})

test('una persona con club no crea otro club', async () => {
  const { admin, club } = await crearClub()
  const nico = await entrar('nico')
  for (const db of [admin, nico]) {
    const alta = await db.from('clubes').insert({ nombre: 'Otro', zona_horaria: 'UTC' })
    expect(alta.error).not.toBeNull()
  }
  expect(await miFicha(admin)).toMatchObject({ club_id: club })
  expect(await miFicha(nico)).toMatchObject({ club_id: DELFINES })
})

test('quien abre el link de invitación queda en el club como nadador', async () => {
  const { admin, club } = await crearClub()
  const nadador = await miembro('Nadador', await crearLink(admin, club))

  expect(await miFicha(nadador)).toMatchObject({ club_id: club })
  expect(await esProfesor(nadador, club)).toBe(false)
  expect(await filas(admin.from('profesores').select().eq('club_id', club))).toEqual([])
  // Un nadador no lee ni crea links.
  expect(await filas(nadador.from('links').select())).toEqual([])
  const alta = await nadador.from('links').insert({ tipo: 'invitacion', club_id: club })
  expect(alta.error).not.toBeNull()
})

test('un profesor genera un link nuevo y el anterior deja de funcionar', async () => {
  const { admin, club } = await crearClub()
  const anterior = await crearLink(admin, club)
  const profesor = await miembro('Profesor', anterior)
  await filas(admin.from('profesores').insert({ club_id: club, cuenta_id: await cuentaDe(profesor) }).select())

  // Hay un solo link de invitación por club.
  const segundo = await profesor.from('links').insert({ tipo: 'invitacion', club_id: club })
  expect(segundo.error).not.toBeNull()
  expect(await filas(profesor.from('links').delete().eq('token', anterior).select())).toHaveLength(1)
  const nuevo = await crearLink(profesor, club)

  const persona = await nueva('Persona')
  expect(await abrir(persona, 'unirse_al_club', anterior)).toBe('anulado')
  expect(await abrir(persona, 'unirse_al_club', 'no-es-un-link')).toBe('anulado')
  expect(await miFicha(persona)).toMatchObject({ club_id: null })
  expect(await abrir(persona, 'unirse_al_club', nuevo)).toBe('ok')
  expect(await miFicha(persona)).toMatchObject({ club_id: club })
})

test('quien pertenece a otro club no entra con un link de invitación', async () => {
  const { admin, club } = await crearClub()
  const carla = await entrar('carla')
  expect(await abrir(carla, 'unirse_al_club', await crearLink(admin, club))).toBe('otro_club')
  expect(await miFicha(carla)).toMatchObject({ club_id: TIBURONES })
})

test('quien abre un link de vinculación queda con la ficha y con las cargas de ambas fichas', async () => {
  const { admin, club } = await crearClub()
  // El profesor crea varias fichas sin cuenta de una vez y le carga metros a una.
  const [ficha, otraFicha] = await filas(
    admin.from('fichas').insert([{ nombre: 'Uno', club_id: club }, { nombre: 'Dos', club_id: club }]).select(),
  )
  creado.fichas.push(ficha.id, otraFicha.id)
  expect(ficha).toMatchObject({ nombre: 'Uno', cuenta_id: null, club_id: club })
  await filas(admin.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros: 300 }).select())
  const link = await crearLink(admin, club, ficha.id)

  // Quien vincula ya tiene una ficha con una carga personal.
  const persona = await nueva('Persona')
  const propia = await miFicha(persona)
  await filas(persona.from('cargas').insert({ ficha_id: propia.id, fecha: HOY, metros: 200 }).select())

  expect(await abrir(persona, 'vincular_ficha', link)).toBe('ok')
  expect(await filas(persona.from('fichas').select().eq('cuenta_id', propia.cuenta_id))).toEqual([
    expect.objectContaining({ id: ficha.id, club_id: club }),
  ])
  const cargas = await filas(persona.from('cargas').select('ficha_id, metros, club_id').order('metros'))
  expect(cargas).toEqual([
    { ficha_id: ficha.id, metros: 200, club_id: null },
    { ficha_id: ficha.id, metros: 300, club_id: club },
  ])

  // El link ya usado no sirve para otra cuenta ni permite generar otro para la misma ficha.
  const otra = await nueva('Otra')
  const fichaDeOtra = await miFicha(otra)
  expect(await abrir(otra, 'vincular_ficha', link)).toBe('usado')
  expect(await miFicha(otra)).toEqual(fichaDeOtra)
  expect((await miFicha(persona)).id).toBe(ficha.id)
  const repetido = await admin.from('links').insert({ tipo: 'vinculacion', club_id: club, ficha_id: ficha.id })
  expect(repetido.error).not.toBeNull()

  // Quien pertenece a otro club no vincula.
  const otroLink = await crearLink(admin, club, otraFicha.id)
  const carla = await entrar('carla')
  expect(await abrir(carla, 'vincular_ficha', otroLink)).toBe('otro_club')
  expect(await miFicha(carla)).toMatchObject({ club_id: TIBURONES })
  expect(await filas(admin.from('fichas').select().eq('id', otraFicha.id))).toEqual([otraFicha])

  // Un link anulado no vincula.
  await filas(admin.from('links').delete().eq('token', otroLink).select())
  expect(await abrir(otra, 'vincular_ficha', otroLink)).toBe('anulado')
  expect(await miFicha(otra)).toEqual(fichaDeOtra)
})

test('solo el administrador da y quita el rol de profesor, y solo a miembros con cuenta', async () => {
  const { admin, club } = await crearClub()
  const invitacion = await crearLink(admin, club)
  const profesor = await miembro('Profesor', invitacion)
  const nadador = await miembro('Nadador', invitacion)
  const rolDeProfesor = { club_id: club, cuenta_id: await cuentaDe(profesor) }
  const rolDeNadador = { club_id: club, cuenta_id: await cuentaDe(nadador) }

  expect(await filas(admin.from('profesores').insert(rolDeProfesor).select())).toHaveLength(1)
  expect(await esProfesor(profesor, club)).toBe(true)

  // Un profesor que no es administrador no da ni quita el rol.
  const alta = await profesor.from('profesores').insert(rolDeNadador)
  expect(alta.error).not.toBeNull()
  expect(await filas(profesor.from('profesores').delete().match(rolDeProfesor).select())).toEqual([])
  expect(await filas(admin.from('profesores').select().eq('club_id', club))).toEqual([rolDeProfesor])

  // Una persona que no es miembro del club no recibe el rol.
  const ajena = await admin.from('profesores').insert({ club_id: club, cuenta_id: CUENTA_LUCIA })
  expect(ajena.error).not.toBeNull()

  expect(await filas(admin.from('profesores').delete().match(rolDeProfesor).select())).toHaveLength(1)
  expect(await esProfesor(profesor, club)).toBe(false)
})

test('un miembro sale o un profesor lo saca, y sus cargas siguen en el club', async () => {
  const { admin, club } = await crearClub()
  const invitacion = await crearLink(admin, club)
  const profesor = await miembro('Profesor', invitacion)
  const otroProfesor = await miembro('OtroProfesor', invitacion)
  const sale = await miembro('Sale', invitacion)
  const sacado = await miembro('Sacado', invitacion)
  for (const db of [profesor, otroProfesor]) {
    await filas(admin.from('profesores').insert({ club_id: club, cuenta_id: await cuentaDe(db) }).select())
  }
  const ficha = async (db: Db) => (await miFicha(db)).id as string
  const sacar = async (db: Db, fichaId: string) => (await db.rpc('sacar_del_club', { ficha: fichaId })).error
  for (const db of [sale, sacado]) {
    await filas(db.from('cargas').insert({ ficha_id: await ficha(db), fecha: HOY, metros: 400 }).select())
  }
  const [sinCuenta] = await filas(admin.from('fichas').insert({ nombre: 'Sin cuenta', club_id: club }).select())
  creado.fichas.push(sinCuenta.id)
  await crearLink(admin, club, sinCuenta.id)

  // Un nadador no saca a otro. Un profesor no saca a otro profesor ni al administrador.
  expect(await sacar(sale, await ficha(sacado))).not.toBeNull()
  expect(await sacar(profesor, await ficha(otroProfesor))).not.toBeNull()
  expect(await sacar(profesor, await ficha(admin))).not.toBeNull()
  // El administrador no sale.
  expect((await sacar(admin, await ficha(admin)))?.message).toContain('administrador')
  expect(await filas(admin.from('fichas').select().eq('club_id', club))).toHaveLength(6)

  expect(await sacar(sale, await ficha(sale))).toBeNull()
  expect(await sacar(profesor, await ficha(sacado))).toBeNull()
  expect(await sacar(profesor, sinCuenta.id)).toBeNull()
  for (const db of [sale, sacado]) {
    expect(await miFicha(db)).toMatchObject({ club_id: null })
    const fichaId = await ficha(db)
    // La carga anterior conserva el club y cuenta en los totales del club.
    expect(await filas(db.from('cargas').select('metros, club_id'))).toEqual([{ metros: 400, club_id: club }])
    expect(
      await filas(
        admin.from('totales_semanales').select('nombre, metros').match({ club_id: club, ficha_id: fichaId }),
      ),
    ).toEqual([{ nombre: (await miFicha(db)).nombre, metros: 400 }])
    // Los profesores del club ya no leen el detalle de las cargas de esa ficha.
    expect(await filas(admin.from('cargas').select().eq('ficha_id', fichaId))).toEqual([])
  }
  // Sacar una ficha sin cuenta anula su link de vinculación.
  expect(await filas(admin.from('links').select().eq('ficha_id', sinCuenta.id))).toEqual([])

  // Al salir o ser sacado, un profesor pierde el rol y el acceso a las cargas del club.
  const cargaDelAdmin = { ficha_id: await ficha(admin), fecha: HOY, metros: 100 }
  await filas(admin.from('cargas').insert(cargaDelAdmin).select())
  expect(await filas(profesor.from('cargas').select().match(cargaDelAdmin))).toHaveLength(1)
  expect(await sacar(profesor, await ficha(profesor))).toBeNull()
  expect(await sacar(admin, await ficha(otroProfesor))).toBeNull()
  expect(await filas(admin.from('profesores').select().eq('club_id', club))).toEqual([])
  for (const db of [profesor, otroProfesor]) {
    expect(await esProfesor(db, club)).toBe(false)
    expect(await filas(db.from('cargas').select().match(cargaDelAdmin))).toEqual([])
  }
  expect(await filas(admin.from('fichas').select('cuenta_id').eq('club_id', club))).toEqual([
    { cuenta_id: await cuentaDe(admin) },
  ])
})
