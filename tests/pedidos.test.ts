// Pruebas del primer ingreso contra la base local: directorio, pedidos de entrada y profesor elegido.
// Cada prueba crea sus propias cuentas y su propio club, y los borra al terminar.
import { afterEach, expect, test } from 'vitest'
import { DELFINES, HOY, TIBURONES, admin as servicio, cliente, entrar, filas, miFicha } from './ayuda'

type Db = ReturnType<typeof cliente>

// Cuentas y clubes que creó la prueba en curso.
const creado = { cuentas: [] as string[], clubes: [] as string[] }

afterEach(async () => {
  await filas(servicio.from('fichas').delete().in('cuenta_id', creado.cuentas).select())
  await filas(servicio.from('fichas').delete().in('club_id', creado.clubes).select())
  await filas(servicio.from('clubes').delete().in('id', creado.clubes).select())
  for (const cuenta of creado.cuentas) {
    expect((await servicio.auth.admin.deleteUser(cuenta)).error).toBeNull()
  }
  creado.cuentas = []
  creado.clubes = []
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

async function cuentaDe(db: Db) {
  return (await db.auth.getUser()).data.user!.id
}

// Club nuevo con su administrador y su link de invitación.
async function crearClub(nombre = 'Club de prueba') {
  const admin = await nueva('Admin')
  const [club] = await filas(admin.from('clubes').insert({ nombre, zona_horaria: 'America/Montevideo' }).select())
  creado.clubes.push(club.id)
  const [link] = await filas(admin.from('links').insert({ tipo: 'invitacion', club_id: club.id }).select())
  return { admin, club: club.id as string, invitacion: link.token as string }
}

// Cuenta nueva que entra al club con el link de invitación.
async function miembro(nombre: string, invitacion: string) {
  const db = await nueva(nombre)
  expect((await db.rpc('unirse_al_club', { link: invitacion })).data).toBe('ok')
  return db
}

async function pedir(db: Db, club: string, profesor: string) {
  expect((await db.rpc('pedir_entrada', { club, profesor })).error).toBeNull()
}

async function cargar(db: Db, metros: number) {
  const ficha = await miFicha(db)
  const [carga] = await filas(db.from('cargas').insert({ ficha_id: ficha.id, fecha: HOY, metros }).select())
  return carga
}

test('una persona ajena al club lee solo el nombre del club y los de sus profesores', async () => {
  const { admin, club, invitacion } = await crearClub()
  const profesor = await miembro('Profesor', invitacion)
  const nadador = await miembro('Nadador', invitacion)
  await filas(admin.from('profesores').insert({ club_id: club, cuenta_id: await cuentaDe(profesor) }).select())
  await cargar(nadador, 900)

  const ajena = await nueva('Ajena')
  const directorio = await filas(ajena.from('directorio').select().eq('club_id', club).order('profesor'))
  expect(directorio).toEqual([
    { club_id: club, club: 'Club de prueba', profesor_id: await cuentaDe(admin), profesor: 'Admin' },
    { club_id: club, club: 'Club de prueba', profesor_id: await cuentaDe(profesor), profesor: 'Profesor' },
  ])
  // El directorio incluye a todos los clubes.
  const clubes = (await filas(ajena.from('directorio').select('club_id'))).map((fila) => fila.club_id)
  expect(clubes).toEqual(expect.arrayContaining([DELFINES, TIBURONES]))

  // No lee integrantes, totales, cargas ni los demás datos del club. Tampoco con un pedido pendiente.
  const propia = await miFicha(ajena)
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    expect(await filas(ajena.from('fichas').select())).toEqual([propia])
    for (const tabla of ['clubes', 'profesores', 'links', 'totales_semanales', 'cargas', 'pedidos']) {
      expect((await ajena.from(tabla).select()).data ?? []).toEqual([])
    }
    await pedir(ajena, club, await cuentaDe(admin))
    propia.bienvenida_cerrada = true
  }
})

test('sin sesión nadie lee el directorio ni los pedidos', async () => {
  for (const vista of ['directorio', 'pedidos_con_nombres', 'pedidos']) {
    expect((await cliente().from(vista).select()).data ?? []).toEqual([])
  }
})

test('un pedido queda pendiente, lo ven los profesores del club y la persona lo cancela', async () => {
  const { admin, club, invitacion } = await crearClub()
  const profesor = await miembro('Profesor', invitacion)
  const nadador = await miembro('Nadador', invitacion)
  await filas(admin.from('profesores').insert({ club_id: club, cuenta_id: await cuentaDe(profesor) }).select())
  const otro = await crearClub('Otro club')

  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  // Solo se elige a un profesor del club.
  expect((await persona.rpc('pedir_entrada', { club, profesor: await cuentaDe(nadador) })).error).not.toBeNull()
  await pedir(persona, club, await cuentaDe(profesor))

  const pedido = {
    ficha_id: ficha.id,
    club_id: club,
    estado: 'pendiente',
    nombre: 'Persona',
    club: 'Club de prueba',
    profesor: 'Profesor',
  }
  // Lo ven la persona y todos los profesores del club. No lo ven un nadador ni un profesor de otro club.
  for (const db of [persona, admin, profesor]) {
    expect(await filas(db.from('pedidos_con_nombres').select())).toMatchObject([pedido])
  }
  for (const db of [nadador, otro.admin]) {
    expect(await filas(db.from('pedidos_con_nombres').select())).toEqual([])
  }
  // Quien envía un pedido ya no ve la bienvenida, y sigue sin club.
  expect(await miFicha(persona)).toMatchObject({ club_id: null, bienvenida_cerrada: true })

  // Un pedido nuevo reemplaza al anterior: hay uno solo por persona.
  await pedir(persona, otro.club, await cuentaDe(otro.admin))
  expect(await filas(admin.from('pedidos_con_nombres').select())).toEqual([])
  expect(await filas(otro.admin.from('pedidos_con_nombres').select())).toHaveLength(1)

  expect((await persona.rpc('cancelar_pedido')).error).toBeNull()
  for (const db of [persona, otro.admin]) {
    expect(await filas(db.from('pedidos_con_nombres').select())).toEqual([])
  }
})

test('nadie acepta su propio pedido, y solo responden los profesores de ese club', async () => {
  const { admin, club, invitacion } = await crearClub()
  const nadador = await miembro('Nadador', invitacion)
  const otro = await crearClub('Otro club')
  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  await pedir(persona, club, await cuentaDe(admin))

  for (const db of [persona, nadador, otro.admin]) {
    for (const aceptar of [true, false]) {
      expect((await db.rpc('responder_pedido', { ficha: ficha.id, aceptar })).error).not.toBeNull()
    }
  }
  // La persona tampoco entra escribiendo su ficha.
  expect((await persona.from('fichas').update({ club_id: club }).eq('id', ficha.id)).error).not.toBeNull()
  expect(await miFicha(persona)).toMatchObject({ club_id: null })
  expect(await filas(persona.from('pedidos_con_nombres').select())).toMatchObject([{ estado: 'pendiente' }])
})

test('al aceptar, la persona entra como nadador con su profesor y suman las cargas hechas desde el pedido', async () => {
  const { admin, club, invitacion } = await crearClub()
  const profesor = await miembro('Profesor', invitacion)
  await filas(admin.from('profesores').insert({ club_id: club, cuenta_id: await cuentaDe(profesor) }).select())

  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  const anterior = await cargar(persona, 300)
  await pedir(persona, club, await cuentaDe(profesor))
  const posterior = await cargar(persona, 500)
  // Con el pedido pendiente, la carga es personal y el club no la ve.
  expect(posterior.club_id).toBeNull()
  expect(await filas(admin.from('cargas').select().eq('ficha_id', ficha.id))).toEqual([])

  // Acepta otro profesor del club, no el elegido.
  expect((await admin.rpc('responder_pedido', { ficha: ficha.id, aceptar: true })).error).toBeNull()
  expect(await miFicha(persona)).toMatchObject({ club_id: club, profesor_id: await cuentaDe(profesor) })
  expect((await persona.rpc('es_profesor', { club })).data).toBe(false)
  expect(await filas(admin.from('pedidos_con_nombres').select())).toEqual([])

  const cargas = await filas(persona.from('cargas').select('id, club_id').eq('ficha_id', ficha.id))
  expect(cargas).toEqual(
    expect.arrayContaining([
      { id: anterior.id, club_id: null },
      { id: posterior.id, club_id: club },
    ]),
  )
  const totales = await filas(admin.from('totales_semanales').select('metros').eq('ficha_id', ficha.id))
  expect(totales).toEqual([{ metros: 500 }])
})

test('al aceptar con una ficha sin cuenta, la persona queda con esa ficha y las cargas de las dos', async () => {
  const { admin, club } = await crearClub()
  const [sinCuenta] = await filas(admin.from('fichas').insert({ nombre: 'Ficha del profe', club_id: club }).select())
  const [deOtroClub] = await filas(servicio.from('fichas').select().eq('club_id', TIBURONES).is('cuenta_id', null))
  const delProfe = await filas(
    admin.from('cargas').insert({ ficha_id: sinCuenta.id, fecha: HOY, metros: 1000 }).select(),
  )

  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  const anterior = await cargar(persona, 300)
  await pedir(persona, club, await cuentaDe(admin))
  const posterior = await cargar(persona, 500)

  // No se une con una ficha de otro club ni con una ficha con cuenta. El pedido sigue pendiente.
  for (const unir_con of [deOtroClub.id, (await miFicha(admin)).id]) {
    expect((await admin.rpc('responder_pedido', { ficha: ficha.id, aceptar: true, unir_con })).error).not.toBeNull()
  }
  expect(await miFicha(persona)).toMatchObject({ id: ficha.id, club_id: null })

  const respuesta = await admin.rpc('responder_pedido', { ficha: ficha.id, aceptar: true, unir_con: sinCuenta.id })
  expect(respuesta.error).toBeNull()
  expect(await miFicha(persona)).toMatchObject({
    id: sinCuenta.id,
    nombre: 'Ficha del profe',
    club_id: club,
    profesor_id: await cuentaDe(admin),
  })
  expect(await filas(servicio.from('fichas').select().eq('id', ficha.id))).toEqual([])
  const cargas = await filas(persona.from('cargas').select('id, club_id').eq('ficha_id', sinCuenta.id))
  expect(cargas).toHaveLength(3)
  expect(cargas).toEqual(
    expect.arrayContaining([
      { id: delProfe[0].id, club_id: club },
      { id: anterior.id, club_id: null },
      { id: posterior.id, club_id: club },
    ]),
  )
})

test('la persona rechazada ve el resultado y envía otro pedido', async () => {
  const { admin, club } = await crearClub()
  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  await pedir(persona, club, await cuentaDe(admin))

  expect((await admin.rpc('responder_pedido', { ficha: ficha.id, aceptar: false })).error).toBeNull()
  expect(await miFicha(persona)).toMatchObject({ club_id: null })
  expect(await filas(persona.from('pedidos_con_nombres').select())).toMatchObject([
    { estado: 'rechazado', club: 'Club de prueba' },
  ])
  // Los profesores ya no lo ven ni lo pueden aceptar.
  expect(await filas(admin.from('pedidos_con_nombres').select())).toEqual([])
  expect((await admin.rpc('responder_pedido', { ficha: ficha.id, aceptar: true })).error).not.toBeNull()

  await pedir(persona, club, await cuentaDe(admin))
  expect(await filas(admin.from('pedidos_con_nombres').select())).toMatchObject([{ estado: 'pendiente' }])
})

test('el pedido pendiente se cancela si la persona entra por un link o crea un club', async () => {
  const { admin, club } = await crearClub()
  const otro = await crearClub('Otro club')
  const [sinCuenta] = await filas(
    otro.admin.from('fichas').insert({ nombre: 'Sin cuenta', club_id: otro.club }).select(),
  )
  const [vinculacion] = await filas(
    otro.admin.from('links').insert({ tipo: 'vinculacion', club_id: otro.club, ficha_id: sinCuenta.id }).select(),
  )

  const porInvitacion = await nueva('Invitada')
  const porVinculacion = await nueva('Vinculada')
  const creadora = await nueva('Creadora')
  for (const db of [porInvitacion, porVinculacion, creadora]) await pedir(db, club, await cuentaDe(admin))
  expect(await filas(admin.from('pedidos_con_nombres').select())).toHaveLength(3)

  // El link da entrada directa, sin aprobación.
  expect((await porInvitacion.rpc('unirse_al_club', { link: otro.invitacion })).data).toBe('ok')
  expect((await porVinculacion.rpc('vincular_ficha', { link: vinculacion.token })).data).toBe('ok')
  const [propio] = await filas(creadora.from('clubes').insert({ nombre: 'Propio', zona_horaria: 'UTC' }).select())
  creado.clubes.push(propio.id)

  expect(await miFicha(porInvitacion)).toMatchObject({ club_id: otro.club })
  expect(await miFicha(porVinculacion)).toMatchObject({ id: sinCuenta.id, club_id: otro.club })
  expect(await filas(servicio.from('pedidos').select().eq('club_id', club))).toEqual([])
  // Con club, ya no se envía un pedido.
  expect((await porInvitacion.rpc('pedir_entrada', { club, profesor: await cuentaDe(admin) })).error).not.toBeNull()
})

test('un nadador elige y cambia de profesor, y queda sin profesor si este pierde el rol o sale', async () => {
  const { admin, club, invitacion } = await crearClub()
  const profesor = await miembro('Profesor', invitacion)
  const nadador = await miembro('Nadador', invitacion)
  const otroNadador = await miembro('OtroNadador', invitacion)
  const rol = { club_id: club, cuenta_id: await cuentaDe(profesor) }
  await filas(admin.from('profesores').insert(rol).select())
  const elegir = (db: Db, profesor: string) => db.rpc('elegir_profesor', { profesor })

  // Quien entra por un link no tiene profesor elegido hasta que lo elige.
  expect(await miFicha(nadador)).toMatchObject({ profesor_id: null })
  expect((await elegir(nadador, await cuentaDe(admin))).error).toBeNull()
  expect((await elegir(nadador, await cuentaDe(profesor))).error).toBeNull()
  expect((await elegir(otroNadador, await cuentaDe(profesor))).error).toBeNull()
  // El club ve el profesor de cada nadador.
  expect(await filas(otroNadador.from('fichas').select('profesor_id').eq('id', (await miFicha(nadador)).id))).toEqual([
    { profesor_id: await cuentaDe(profesor) },
  ])

  // No se elige a un nadador, a un profesor de otro club ni a uno mismo. Nadie escribe el dato directo.
  const [bruno] = await filas(servicio.from('directorio').select().eq('club_id', TIBURONES))
  for (const elegido of [await cuentaDe(otroNadador), bruno.profesor_id]) {
    expect((await elegir(nadador, elegido)).error).not.toBeNull()
  }
  expect((await elegir(profesor, await cuentaDe(profesor))).error).not.toBeNull()
  const directo = await nadador
    .from('fichas')
    .update({ profesor_id: bruno.profesor_id })
    .eq('id', (await miFicha(nadador)).id)
  expect(directo.error).not.toBeNull()
  expect(await miFicha(nadador)).toMatchObject({ profesor_id: await cuentaDe(profesor) })

  // El profesor pierde el rol: sus nadadores siguen en el club, sin profesor elegido.
  await filas(admin.from('profesores').delete().match(rol).select())
  for (const db of [nadador, otroNadador]) {
    expect(await miFicha(db)).toMatchObject({ club_id: club, profesor_id: null })
  }
  expect((await elegir(nadador, await cuentaDe(profesor))).error).not.toBeNull()

  // El profesor sale del club: mismo resultado. El nadador elige a otro.
  await filas(admin.from('profesores').insert(rol).select())
  expect((await elegir(nadador, await cuentaDe(profesor))).error).toBeNull()
  expect((await profesor.rpc('sacar_del_club', { ficha: (await miFicha(profesor)).id })).error).toBeNull()
  expect(await miFicha(nadador)).toMatchObject({ club_id: club, profesor_id: null })
  expect((await elegir(nadador, await cuentaDe(admin))).error).toBeNull()

  // Quien sale del club queda sin profesor elegido.
  expect((await nadador.rpc('sacar_del_club', { ficha: (await miFicha(nadador)).id })).error).toBeNull()
  expect(await miFicha(nadador)).toMatchObject({ club_id: null, profesor_id: null })
})

test('cada persona cierra su bienvenida y el cierre queda guardado en su ficha', async () => {
  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  expect(ficha.bienvenida_cerrada).toBe(false)
  await filas(persona.from('fichas').update({ bienvenida_cerrada: true }).eq('id', ficha.id).select())
  // Otra sesión de la misma cuenta, como en otro dispositivo, lee el cierre.
  expect(await filas(servicio.from('fichas').select('bienvenida_cerrada').eq('id', ficha.id))).toEqual([
    { bienvenida_cerrada: true },
  ])
})

test('los datos de ejemplo tienen un pedido pendiente, y nadadores con y sin profesor elegido', async () => {
  const pablo = await entrar('pablo')
  expect(await filas(pablo.from('pedidos_con_nombres').select('nombre, club, profesor, estado'))).toEqual([
    { nombre: 'Marcos Pendiente', club: 'Delfines', profesor: 'Pablo Profesor', estado: 'pendiente' },
  ])
  const elegidos = await filas(servicio.from('fichas').select('nombre, profesor_id').not('cuenta_id', 'is', null))
  expect(elegidos.filter((ficha) => ficha.profesor_id).map((ficha) => ficha.nombre)).toEqual(['Carla Nadadora'])
})

test('quien cerró la bienvenida no la vuelve a ver si un profesor une su ficha con una ficha sin cuenta', async () => {
  const { admin, club } = await crearClub()
  const [sinCuenta] = await filas(admin.from('fichas').insert({ nombre: 'Sin cuenta', club_id: club }).select())
  expect(sinCuenta.bienvenida_cerrada).toBe(false)
  const persona = await nueva('Persona')
  const ficha = await miFicha(persona)
  // Enviar el pedido cierra la bienvenida.
  await pedir(persona, club, await cuentaDe(admin))

  const unir = { ficha: ficha.id, aceptar: true, unir_con: sinCuenta.id }
  expect((await admin.rpc('responder_pedido', unir)).error).toBeNull()
  expect(await miFicha(persona)).toMatchObject({ id: sinCuenta.id, club_id: club, bienvenida_cerrada: true })

  expect((await persona.rpc('sacar_del_club', { ficha: sinCuenta.id })).error).toBeNull()
  expect(await miFicha(persona)).toMatchObject({ id: sinCuenta.id, club_id: null, bienvenida_cerrada: true })
})

test('quien cerró la bienvenida no la vuelve a ver si queda con una ficha sin cuenta por un link de vinculación', async () => {
  const { admin, club } = await crearClub()
  const fichas = await filas(
    admin
      .from('fichas')
      .insert([
        { nombre: 'Para quien la cerró', club_id: club },
        { nombre: 'Para quien no la cerró', club_id: club },
      ])
      .select(),
  )
  const links = await filas(
    admin
      .from('links')
      .insert(fichas.map((ficha) => ({ tipo: 'vinculacion', club_id: club, ficha_id: ficha.id })))
      .select(),
  )
  const tokenDe = (ficha: { id: string }) => links.find((link) => link.ficha_id === ficha.id).token
  const [paraCerrada, paraAbierta] = fichas[0].nombre === 'Para quien la cerró' ? fichas : [fichas[1], fichas[0]]

  const cerrada = await nueva('Cerrada')
  const propia = await miFicha(cerrada)
  await filas(cerrada.from('fichas').update({ bienvenida_cerrada: true }).eq('id', propia.id).select())
  expect((await cerrada.rpc('vincular_ficha', { link: tokenDe(paraCerrada) })).data).toBe('ok')
  expect(await miFicha(cerrada)).toMatchObject({ id: paraCerrada.id, club_id: club, bienvenida_cerrada: true })
  expect((await cerrada.rpc('sacar_del_club', { ficha: paraCerrada.id })).error).toBeNull()
  expect(await miFicha(cerrada)).toMatchObject({ club_id: null, bienvenida_cerrada: true })

  // Quien no la cerró queda como estaba.
  const abierta = await nueva('Abierta')
  expect((await abierta.rpc('vincular_ficha', { link: tokenDe(paraAbierta) })).data).toBe('ok')
  expect(await miFicha(abierta)).toMatchObject({ id: paraAbierta.id, bienvenida_cerrada: false })
})
