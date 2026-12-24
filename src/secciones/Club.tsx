import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { motivoDeRechazoDeLargo } from '../cargas'
import { metrosPorSemana } from '../equipo'
import { leerTodo } from '../leerTodo'
import { semanaEnCurso, sumarDias } from '../semana'
import {
  Avatar,
  Boton,
  Campo,
  Dialogo,
  EstadoVacio,
  GraficoDeBarras,
  MensajeError,
  MenuDeAcciones,
  Minilinea,
  nombrePropio,
} from '../ui'
import { MiPedido, PedidosDelClub } from '../Pedidos'
import { leerNombres } from './nombres'
import './Club.css'

export default function Club() {
  const { ficha } = useSesion()
  return <div className="club">{ficha!.club_id ? <MiClub clubId={ficha!.club_id} /> : <CrearClub />}</div>
}

const numero = (n: number) => n.toLocaleString('es-AR')
const cantidad = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

// Largo de pileta: 25 metros, 50 metros u otro, que la persona escribe.
function ElegirPileta({ largo, alCambiar }: { largo: string; alCambiar: (largo: string) => void }) {
  const [otro, setOtro] = useState(largo !== '25' && largo !== '50')
  return (
    <div className="pila">
      <div className="campo">
        Largo de la pileta
        <div className="fila" role="group" aria-label="Largo de la pileta">
          {['25', '50'].map((opcion) => (
            <button
              key={opcion}
              type="button"
              className="chip"
              aria-pressed={!otro && largo === opcion}
              onClick={() => {
                setOtro(false)
                alCambiar(opcion)
              }}
            >
              {opcion} metros
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={otro} onClick={() => setOtro(true)}>
            Otro
          </button>
        </div>
      </div>
      {otro && (
        <Campo
          etiqueta="Largo en metros, de 10 a 100"
          inputMode="numeric"
          value={largo}
          onChange={(evento) => alCambiar(evento.target.value)}
        />
      )}
    </div>
  )
}

function CrearClub() {
  const { recargarFicha } = useSesion()
  const [nombre, setNombre] = useState('')
  const [zona, setZona] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [largo, setLargo] = useState('25')
  const [error, setError] = useState('')

  async function crear(evento: FormEvent) {
    evento.preventDefault()
    const motivo = motivoDeRechazoDeLargo(largo)
    if (motivo) return setError(motivo)
    setError('')
    const { error } = await supabase
      .from('clubes')
      .insert({ nombre: nombre.trim(), zona_horaria: zona, largo_pileta: Number(largo) })
    if (error) return setError('No se pudo crear el club. Probá de nuevo.')
    await recargarFicha()
  }

  return (
    <>
      <h1>Club</h1>
      <div className="angosto">
        <MiPedido conFormulario />
      </div>
      <form className="bloque" onSubmit={crear}>
        <h2>Creá un club propio</h2>
        <Campo
          etiqueta="Nombre del club"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          required
        />
        <label className="campo">
          Zona horaria
          <select value={zona} onChange={(evento) => setZona(evento.target.value)}>
            {Intl.supportedValuesOf('timeZone').map((opcion) => (
              <option key={opcion}>{opcion}</option>
            ))}
          </select>
        </label>
        <ElegirPileta largo={largo} alCambiar={setLargo} />
        <p>Vas a quedar como administrador y profesor del club.</p>
        {error && <MensajeError>{error}</MensajeError>}
        <Boton type="submit" disabled={!nombre.trim()}>
          Crear club
        </Boton>
      </form>
    </>
  )
}

// Diálogo con el que el administrador cambia el largo de la pileta del club.
function CambiarPileta({
  clubId,
  actual,
  alCerrar,
  alGuardar,
}: {
  clubId: string
  actual: number
  alCerrar: () => void
  alGuardar: () => void
}) {
  const [largo, setLargo] = useState(String(actual))
  const [error, setError] = useState('')

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    const motivo = motivoDeRechazoDeLargo(largo)
    if (motivo) return setError(motivo)
    setError('')
    const { error } = await supabase.from('clubes').update({ largo_pileta: Number(largo) }).eq('id', clubId)
    if (error) return setError('No se pudo guardar el largo de la pileta. Probá de nuevo.')
    alGuardar()
  }

  return (
    <Dialogo titulo="Pileta del club" alCerrar={alCerrar}>
      <form onSubmit={guardar}>
        <ElegirPileta largo={largo} alCambiar={setLargo} />
        <p>Las cargas anteriores no cambian: conservan el largo con el que se guardaron.</p>
        {error && <MensajeError>{error}</MensajeError>}
        <div className="fila">
          <Boton type="button" secundario onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit">Guardar</Boton>
        </div>
      </form>
    </Dialogo>
  )
}

type Miembro = { id: string; nombre: string; cuenta_id: string | null; profesor_id: string | null }
type Total = { ficha_id: string; semana: string; metros: number }

type Datos = {
  club: { nombre: string; zona_horaria: string; admin_id: string; largo_pileta: number }
  miembros: Miembro[]
  // Cuentas con rol de profesor, sin contar al administrador.
  profesores: string[]
  // Solo los profesores leen los links.
  links: { token: string; ficha_id: string | null }[]
  // Semana en curso del club.
  semana: string
  // Totales del club de la semana en curso y de las 8 anteriores. Incluyen a quienes ya salieron.
  totales: Total[]
}

// Acción que quita acceso y espera la confirmación de la persona.
type Confirmacion = { titulo: string; texto: string; boton: string; alConfirmar: () => void }

const PARTES = ['Equipo', 'Invitar', 'Agregar nadadores']

function MiClub({ clubId }: { clubId: string }) {
  const { sesion, ficha, recargarFicha } = useSesion()
  const navegar = useNavigate()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [parteElegida, setParteElegida] = useState(0)
  const [confirmacion, setConfirmacion] = useState<Confirmacion>()
  // Link que el navegador no permitió copiar.
  const [linkAMano, setLinkAMano] = useState('')
  const [cambiandoPileta, setCambiandoPileta] = useState(false)
  const [lista, setLista] = useState('')
  // Nombres repetidos que el profesor decidió crear igual.
  const [incluidos, setIncluidos] = useState<string[]>([])

  async function cargar() {
    const [club, miembros, profesores, links] = await Promise.all([
      supabase.from('clubes').select('nombre, zona_horaria, admin_id, largo_pileta').eq('id', clubId).single(),
      supabase.from('fichas').select('id, nombre, cuenta_id, profesor_id').eq('club_id', clubId).order('nombre'),
      supabase.from('profesores').select('cuenta_id').eq('club_id', clubId),
      supabase.from('links').select('token, ficha_id').eq('club_id', clubId),
    ])
    if (!club.data || !miembros.data || !profesores.data || !links.data)
      return setError('No se pudo cargar el club. Probá de nuevo.')
    const semana = semanaEnCurso(club.data.zona_horaria)
    let totales: Total[]
    try {
      totales = await leerTodo<Total>((desde, hasta) =>
        supabase
          .from('totales_semanales')
          .select('ficha_id, semana, metros')
          .eq('club_id', clubId)
          .gte('semana', sumarDias(semana, -56))
          .order('semana')
          .order('ficha_id')
          .range(desde, hasta),
      )
    } catch {
      return setError('No se pudo cargar el club. Probá de nuevo.')
    }
    setDatos({
      club: club.data,
      miembros: miembros.data,
      profesores: profesores.data.map((profesor) => profesor.cuenta_id),
      links: links.data,
      semana,
      totales,
    })
  }

  useEffect(() => {
    cargar()
  }, [clubId])

  // El aviso de una acción hecha se va solo. Un error queda hasta la acción siguiente.
  useEffect(() => {
    if (!aviso) return
    const espera = setTimeout(() => setAviso(''), 4000)
    return () => clearTimeout(espera)
  }, [aviso])

  if (!datos) return error ? <MensajeError>{error}</MensajeError> : null

  const { club, miembros, profesores, links, semana, totales } = datos
  const cuentaId = sesion!.user.id
  const soyAdmin = club.admin_id === cuentaId
  const soyProfesor = soyAdmin || profesores.includes(cuentaId)
  const parte = soyProfesor ? parteElegida : 0
  const invitacion = links.find((link) => !link.ficha_id)
  const urlInvitacion = invitacion && `${location.origin}/invitacion/${invitacion.token}`
  const admin = miembros.find((miembro) => miembro.cuenta_id === club.admin_id)

  // Ejecuta un cambio y vuelve a cargar el club. `hecho` es el aviso si el cambio se guardó.
  async function hacer(cambio: PromiseLike<{ error: unknown }>, hecho = '') {
    setError('')
    setAviso('')
    const { error } = await cambio
    if (error) setError('No se pudo guardar el cambio. Probá de nuevo.')
    await cargar()
    if (!error) setAviso(hecho)
    return !error
  }

  async function copiar(url: string) {
    setError('')
    try {
      await navigator.clipboard.writeText(url)
      setAviso('Link copiado.')
    } catch {
      setLinkAMano(url)
    }
  }

  const crearLink = (ficha_id?: string, hecho = '') =>
    hacer(
      supabase
        .from('links')
        .insert({ tipo: ficha_id ? 'vinculacion' : 'invitacion', club_id: clubId, ficha_id }),
      hecho,
    )
  const anularLink = (token: string) => supabase.from('links').delete().eq('token', token)

  async function renovarInvitacion() {
    if (await hacer(anularLink(invitacion!.token))) await crearLink(undefined, 'Link nuevo generado.')
  }

  async function salir() {
    setError('')
    const { error } = await supabase.rpc('sacar_del_club', { ficha: ficha!.id })
    if (error) return setError('No se pudo salir del club. Probá de nuevo.')
    await recargarFicha()
  }

  const nombres = leerNombres(
    lista,
    miembros.map((miembro) => miembro.nombre),
  )
  const repetidos = nombres.filter((item) => item.repetido)
  const porCrear = nombres.filter((item) => !item.repetido || incluidos.includes(item.nombre))

  async function crearFichas(evento: FormEvent) {
    evento.preventDefault()
    const creadas = await hacer(
      supabase.from('fichas').insert(porCrear.map(({ nombre }) => ({ nombre, club_id: clubId }))),
      `Nadadores agregados: ${porCrear.length}.`,
    )
    if (!creadas) return
    setLista('')
    setIncluidos([])
  }

  const esProfesor = (miembro: Miembro) => !!miembro.cuenta_id && profesores.includes(miembro.cuenta_id)

  function rolDe(miembro: Miembro) {
    if (miembro.cuenta_id === club.admin_id) return 'Administrador y profesor'
    if (esProfesor(miembro)) return 'Profesor'
    return miembro.cuenta_id ? 'Nadador' : 'Nadador, sin cuenta'
  }

  // Acciones del menú de un integrante, según el rol de quien mira.
  function acciones(miembro: Miembro) {
    const lista: { nombre: string; peligro?: boolean; alElegir: () => void }[] = []
    if (miembro.id === ficha!.id) {
      if (!soyAdmin)
        lista.push({
          nombre: 'Salir del club',
          peligro: true,
          alElegir: () =>
            setConfirmacion({
              titulo: `¿Salir de ${club.nombre}?`,
              texto: 'Dejás de ver el club y su ranking. Tus cargas anteriores se conservan.',
              boton: 'Salir del club',
              alConfirmar: salir,
            }),
        })
      return lista
    }
    if (!soyProfesor) return lista
    lista.push({ nombre: 'Ver su evolución', alElegir: () => navegar(`/evolucion?ficha=${miembro.id}`) })
    // Nadie cambia el rol del administrador ni lo saca del club.
    if (miembro.cuenta_id === club.admin_id) return lista

    // El link de una ficha ya vinculada queda guardado para avisar que ya se usó. No se muestra.
    const link = !miembro.cuenta_id && links.find((link) => link.ficha_id === miembro.id)
    const rol = { club_id: clubId, cuenta_id: miembro.cuenta_id }
    if (soyAdmin && miembro.cuenta_id && !esProfesor(miembro))
      lista.push({
        nombre: 'Dar rol de profesor',
        alElegir: () => hacer(supabase.from('profesores').insert(rol), `${miembro.nombre} ahora es profesor.`),
      })
    if (soyAdmin && esProfesor(miembro))
      lista.push({
        nombre: 'Quitar rol de profesor',
        peligro: true,
        alElegir: () =>
          setConfirmacion({
            titulo: `¿Quitar el rol de profesor a ${miembro.nombre}?`,
            texto: 'Deja de cargar metros de otros, de invitar y de agregar nadadores. Sigue en el club como nadador.',
            boton: 'Quitar rol de profesor',
            alConfirmar: () => hacer(supabase.from('profesores').delete().match(rol)),
          }),
      })
    if (!miembro.cuenta_id && !link)
      lista.push({
        nombre: 'Generar su link de vinculación',
        alElegir: () =>
          crearLink(miembro.id, `Link de vinculación generado. Copialo desde el menú de ${miembro.nombre}.`),
      })
    if (link)
      lista.push(
        {
          nombre: 'Copiar su link de vinculación',
          alElegir: () => copiar(`${location.origin}/vincular/${link.token}`),
        },
        {
          nombre: 'Anular su link de vinculación',
          peligro: true,
          alElegir: () =>
            setConfirmacion({
              titulo: `¿Anular el link de vinculación de ${miembro.nombre}?`,
              texto: 'El link deja de funcionar. Podés generar otro después.',
              boton: 'Anular link',
              alConfirmar: () => hacer(anularLink(link.token)),
            }),
        },
      )
    if (soyAdmin || !esProfesor(miembro))
      lista.push({
        nombre: 'Sacar del club',
        peligro: true,
        alElegir: () =>
          setConfirmacion({
            titulo: `¿Sacar a ${miembro.nombre} del club?`,
            texto: 'Deja de ver el club y su ranking. Sus cargas anteriores se conservan.',
            boton: 'Sacar del club',
            alConfirmar: () => hacer(supabase.rpc('sacar_del_club', { ficha: miembro.id })),
          }),
      })
    return lista
  }

  // Gráfico del equipo: 8 semanas cerradas y la semana en curso.
  const equipo = metrosPorSemana(totales, semana, 9)
  const mejor = Math.max(...equipo.slice(0, 8))
  // Kilómetros de una barra: enteros, o con un decimal por debajo de 10.
  const km = (metros: number) => (metros < 9950 ? Math.round(metros / 100) / 10 : Math.round(metros / 1000))
  const primerDia = new Date(sumarDias(semana, -56) + 'T00:00:00Z').toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

  return (
    <>
      <header>
        <h1>{club.nombre}</h1>
        <small>
          {cantidad(miembros.length, 'nadador', 'nadadores')},{' '}
          {cantidad(profesores.length + 1, 'profesor', 'profesores')}
        </small>
      </header>
      <div className="entre">
        <small>
          Pileta de {club.largo_pileta} metros. Zona horaria: {club.zona_horaria}.
        </small>
        {soyAdmin && (
          <Boton secundario onClick={() => setCambiandoPileta(true)}>
            Cambiar la pileta
          </Boton>
        )}
      </div>

      {equipo.some((metros) => metros > 0) ? (
        <section className="bloque destacado">
          <h2>
            El equipo nadó {(equipo[7] / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km la semana
            pasada
          </h2>
          <GraficoDeBarras
            descripcion={`Kilómetros del equipo por semana, desde el ${primerDia}: ${equipo
              .slice(0, 8)
              .map((metros) => numero(km(metros)))
              .join(', ')} y ${numero(km(equipo[8]))} en la semana en curso.`}
            barras={equipo.map((metros, i) => ({
              etiqueta: i === 0 ? primerDia : i === 8 ? 'Esta semana' : '',
              valor: km(metros) || null,
              tono: i < 8 && metros > 0 && metros === mejor ? 'primero' : 'otro',
              actual: i === 8,
            }))}
          />
          <small>
            {mejor > 0 &&
              (equipo[7] === mejor
                ? 'La semana pasada es la mejor de las últimas 8. '
                : 'La estrella marca la mejor de las últimas 8 semanas. ')}
            La última barra todavía está en curso.
          </small>
        </section>
      ) : (
        <EstadoVacio titulo="El equipo no cargó metros en las últimas 9 semanas">
          Cuando alguien del club cargue metros, acá vas a ver los kilómetros del equipo por semana.
        </EstadoVacio>
      )}

      {soyProfesor && (
        <PedidosDelClub
          clubId={clubId}
          club={club.nombre}
          sinCuenta={miembros.filter((miembro) => !miembro.cuenta_id)}
          alResponder={cargar}
        />
      )}

      {soyProfesor && (
        <div className="fila" role="tablist" aria-label="Partes de Club">
          {PARTES.map((nombre, i) => (
            <button
              key={nombre}
              type="button"
              role="tab"
              className="chip"
              aria-selected={parte === i}
              onClick={() => {
                setError('')
                setParteElegida(i)
              }}
            >
              {nombre}
            </button>
          ))}
        </div>
      )}

      {parte === 0 && (
        <section className="bloque">
          <div className="entre">
            <h2>Equipo</h2>
            <small>La línea muestra sus últimas 8 semanas</small>
          </div>
          <div>
            {miembros.map((miembro) => {
              const soyYo = miembro.id === ficha!.id
              const semanas = metrosPorSemana(
                totales.filter((total) => total.ficha_id === miembro.id),
                sumarDias(semana, -7),
                8,
              )
              const lista = acciones(miembro)
              const suProfesor = miembros.find((otro) => otro.cuenta_id && otro.cuenta_id === miembro.profesor_id)
              return (
                <div key={miembro.id} className={soyYo ? 'persona yo' : 'persona'}>
                  <Avatar nombre={miembro.nombre} yo={soyYo} />
                  <span>
                    <strong>{soyYo ? nombrePropio(miembro.nombre) : miembro.nombre}</strong>
                    <small>
                      {rolDe(miembro)}
                      {suProfesor && ` · Su profesor: ${suProfesor.nombre}`}
                    </small>
                  </span>
                  <Minilinea
                    valores={semanas}
                    descripcion={`Metros por semana de ${miembro.nombre}, últimas 8 semanas cerradas: ${semanas.map(numero).join(', ')}.`}
                  />
                  {lista.length > 0 ? (
                    <MenuDeAcciones etiqueta={`Acciones de ${miembro.nombre}`} acciones={lista} />
                  ) : (
                    <span />
                  )}
                </div>
              )
            })}
          </div>
          <small>
            {soyAdmin
              ? 'No podés salir del club porque sos su administrador: el club necesita un administrador.'
              : soyProfesor && admin && `Nadie puede sacar a ${admin.nombre}: el club necesita un administrador.`}
          </small>
        </section>
      )}

      {parte === 1 && (
        <section className="bloque angosto">
          <h2>Invitá con un link</h2>
          <p>Quien lo abre y entra con Google se suma a {club.nombre} como nadador.</p>
          {urlInvitacion ? (
            <>
              <Campo etiqueta="Link vigente" value={urlInvitacion} readOnly />
              <Boton onClick={() => copiar(urlInvitacion)}>Copiar link</Boton>
              <div className="entre">
                <Boton
                  secundario
                  onClick={() =>
                    setConfirmacion({
                      titulo: '¿Generar un link nuevo?',
                      texto: 'El link actual deja de funcionar. Quien lo tenga ya no puede sumarse con él.',
                      boton: 'Generar uno nuevo',
                      alConfirmar: renovarInvitacion,
                    })
                  }
                >
                  Generar uno nuevo
                </Boton>
                <button
                  type="button"
                  className="boton secundario baja"
                  onClick={() =>
                    setConfirmacion({
                      titulo: '¿Anular el link de invitación?',
                      texto: 'El link deja de funcionar. Nadie más puede sumarse hasta que generes otro.',
                      boton: 'Anular link',
                      alConfirmar: () => hacer(anularLink(invitacion.token), 'Link anulado.'),
                    })
                  }
                >
                  Anular
                </button>
              </div>
            </>
          ) : (
            <>
              <p>No hay un link vigente.</p>
              <Boton onClick={() => crearLink(undefined, 'Link generado.')}>Generar link de invitación</Boton>
            </>
          )}
        </section>
      )}

      {parte === 2 && (
        <form className="bloque" onSubmit={crearFichas}>
          <h2>Agregá nadadores sin cuenta</h2>
          <p>
            Escribí un nombre por línea. Podés cargarles metros desde hoy, y después les mandás su link para que se
            vinculen.
          </p>
          <label className="campo">
            Nombres
            <textarea rows={6} value={lista} onChange={(evento) => setLista(evento.target.value)} />
          </label>
          {repetidos.length > 0 && (
            <div className="pila repetidos" role="alert">
              <strong className="baja">
                Estos nombres ya están en el club o repetidos en la lista. No se van a crear, salvo que los marques.
              </strong>
              {repetidos.map(({ nombre }, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={incluidos.includes(nombre)}
                    onChange={(evento) =>
                      setIncluidos(
                        evento.target.checked
                          ? [...incluidos, nombre]
                          : incluidos.filter((incluido) => incluido !== nombre),
                      )
                    }
                  />{' '}
                  Crear igual a {nombre}
                </label>
              ))}
            </div>
          )}
          <Boton type="submit" disabled={porCrear.length === 0}>
            Agregar {cantidad(porCrear.length, 'nadador', 'nadadores')}
          </Boton>
        </form>
      )}

      <div className="avisos">
        {error && <MensajeError>{error}</MensajeError>}
        {aviso && <p role="status">{aviso}</p>}
      </div>

      {confirmacion && (
        <Dialogo titulo={confirmacion.titulo} alCerrar={() => setConfirmacion(undefined)}>
          <p>{confirmacion.texto}</p>
          <div className="fila">
            <Boton secundario onClick={() => setConfirmacion(undefined)}>
              Cancelar
            </Boton>
            <button
              type="button"
              className="boton secundario baja"
              onClick={() => {
                setConfirmacion(undefined)
                confirmacion.alConfirmar()
              }}
            >
              {confirmacion.boton}
            </button>
          </div>
        </Dialogo>
      )}

      {linkAMano && (
        <Dialogo titulo="Copiá el link a mano" alCerrar={() => setLinkAMano('')}>
          <p>El navegador no permitió copiar el link.</p>
          <Campo etiqueta="Link" value={linkAMano} readOnly onFocus={(evento) => evento.target.select()} />
          <Boton onClick={() => setLinkAMano('')}>Cerrar</Boton>
        </Dialogo>
      )}

      {cambiandoPileta && (
        <CambiarPileta
          clubId={clubId}
          actual={club.largo_pileta}
          alCerrar={() => setCambiandoPileta(false)}
          alGuardar={async () => {
            setCambiandoPileta(false)
            await cargar()
            setAviso('Largo de la pileta guardado.')
          }}
        />
      )}
    </>
  )
}
