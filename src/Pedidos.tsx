// Pedidos para entrar a un club y profesor elegido por cada nadador.
// Lo usan la bienvenida, Inicio, Club, Perfil y la entrada por link.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { leerTodo } from './leerTodo'
import { Avatar, Boton, Campo, Dialogo, MensajeError } from './ui'
import './Pedidos.css'

// Fila de `directorio`: un profesor de un club.
type Profesor = { club_id: string; club: string; profesor_id: string; profesor: string }

// Clubes que se muestran sin escribir más letras del nombre.
const CLUBES_A_LA_VISTA = 6

// Busca un club por nombre, elige a uno de sus profesores y envía el pedido.
export function PedirEntrada({ alEnviar }: { alEnviar: () => void }) {
  const [directorio, setDirectorio] = useState<Profesor[] | 'error'>()
  const [intento, setIntento] = useState(0)
  const [busqueda, setBusqueda] = useState('')
  const [clubId, setClubId] = useState('')
  const [profesorId, setProfesorId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    setDirectorio(undefined)
    leerTodo<Profesor>((desde, hasta) =>
      supabase
        .from('directorio')
        .select('club_id, club, profesor_id, profesor')
        .order('club')
        .order('club_id')
        .order('profesor')
        .order('profesor_id')
        .range(desde, hasta),
    ).then(
      (filas) => vigente && setDirectorio(filas),
      () => vigente && setDirectorio('error'),
    )
    return () => {
      vigente = false
    }
  }, [intento])

  if (!directorio) return null
  if (directorio === 'error') {
    return (
      <>
        <MensajeError>No se pudieron leer los clubes. Revisá tu conexión y probá de nuevo.</MensajeError>
        <Boton secundario onClick={() => setIntento(intento + 1)}>
          Reintentar
        </Boton>
      </>
    )
  }
  if (directorio.length === 0) {
    return <p>Todavía no hay clubes cargados. Podés crear uno o seguir sin club.</p>
  }

  const profesoresDe = (id: string) => directorio.filter((fila) => fila.club_id === id)
  const texto = busqueda.trim().toLowerCase()
  // Una fila por club. Las filas llegan ordenadas por club.
  const encontrados = directorio.filter(
    (fila, i) => fila.club_id !== directorio[i - 1]?.club_id && fila.club.toLowerCase().includes(texto),
  )
  const elegido = encontrados.find((fila) => fila.club_id === clubId)

  function elegirClub(id: string) {
    const profesores = profesoresDe(id)
    setClubId(id)
    setProfesorId(profesores.length === 1 ? profesores[0].profesor_id : '')
  }

  async function enviar() {
    setError('')
    const { error } = await supabase.rpc('pedir_entrada', { club: clubId, profesor: profesorId })
    if (error) return setError('No se pudo enviar el pedido. Revisá tu conexión y probá de nuevo.')
    alEnviar()
  }

  return (
    <div className="pila">
      <Campo
        etiqueta="Buscá tu club por nombre"
        type="search"
        value={busqueda}
        onChange={(evento) => setBusqueda(evento.target.value)}
      />
      <div className="pila" role="group" aria-label="Clubes">
        {encontrados.slice(0, CLUBES_A_LA_VISTA).map(({ club_id, club }) => {
          const profesores = profesoresDe(club_id)
          return (
            <button
              key={club_id}
              type="button"
              className="opcion"
              aria-pressed={club_id === clubId}
              onClick={() => elegirClub(club_id)}
            >
              <strong>{club}</strong>
              <small>
                {profesores.length === 1 ? 'Profesor: ' : 'Profesores: '}
                {profesores.map((fila) => fila.profesor).join(', ')}
              </small>
            </button>
          )
        })}
      </div>
      {encontrados.length === 0 && <p>Ningún club tiene ese nombre.</p>}
      {encontrados.length > CLUBES_A_LA_VISTA && (
        <small>Hay {encontrados.length} clubes con ese nombre. Escribí más letras para ver el tuyo.</small>
      )}
      {elegido && (
        <div className="campo">
          Tu profesor en {elegido.club}
          <div className="fila" role="group" aria-label={`Tu profesor en ${elegido.club}`}>
            {profesoresDe(clubId).map((fila) => (
              <button
                key={fila.profesor_id}
                type="button"
                className="chip"
                aria-pressed={fila.profesor_id === profesorId}
                onClick={() => setProfesorId(fila.profesor_id)}
              >
                {fila.profesor}
              </button>
            ))}
          </div>
        </div>
      )}
      <small>
        Un profesor del club tiene que aceptar tu pedido. Todos los profesores del club ven a todos sus nadadores,
        no solo el que elijas.
      </small>
      {error && <MensajeError>{error}</MensajeError>}
      <Boton disabled={!elegido || !profesorId} onClick={enviar}>
        Enviar pedido
      </Boton>
    </div>
  )
}

type Pedido = { estado: 'pendiente' | 'rechazado'; club: string; profesor: string | null }

// Pedido de quien usa la app, que no tiene club: pendiente, rechazado o sin enviar.
// `conFormulario` suma el formulario para enviar un pedido. Sin él, manda a Club.
export function MiPedido({ conFormulario }: { conFormulario?: boolean }) {
  const ficha = useSesion().ficha!
  const [pedido, setPedido] = useState<Pedido | null | 'error'>()
  const [error, setError] = useState('')

  async function leer() {
    const { data, error } = await supabase
      .from('pedidos_con_nombres')
      .select('estado, club, profesor')
      .eq('ficha_id', ficha.id)
      .maybeSingle()
    setPedido(error ? 'error' : data)
  }

  useEffect(() => {
    leer()
  }, [ficha.id])

  async function cancelar() {
    setError('')
    const { error } = await supabase.rpc('cancelar_pedido')
    if (error) return setError('No se pudo cancelar el pedido. Probá de nuevo.')
    await leer()
  }

  if (pedido === undefined) return null
  if (pedido === 'error') {
    return (
      <section className="bloque">
        <MensajeError>No se pudo leer tu pedido para entrar a un club. Probá de nuevo.</MensajeError>
        <Boton secundario onClick={leer}>
          Reintentar
        </Boton>
      </section>
    )
  }
  if (pedido?.estado === 'pendiente') {
    return (
      <section className="bloque">
        <h2>Pedido pendiente</h2>
        <p>
          Pediste entrar a <strong>{pedido.club}</strong>
          {pedido.profesor && (
            <>
              {' '}
              con <strong>{pedido.profesor}</strong> como profesor
            </>
          )}
          . Un profesor del club tiene que aceptarlo.
        </p>
        <small>
          Mientras tanto podés cargar metros y ver tu evolución. Esos metros todavía no suman al ranking. Si te
          aceptan, suman los que cargaste desde que enviaste el pedido.
        </small>
        {error && <MensajeError>{error}</MensajeError>}
        <Boton secundario onClick={cancelar}>
          Cancelar pedido
        </Boton>
      </section>
    )
  }
  return (
    <section className="bloque">
      <h2>{pedido ? 'Pedido rechazado' : 'Sumate a un club'}</h2>
      {pedido && <p>{pedido.club} rechazó tu pedido. Podés enviar otro.</p>}
      {conFormulario ? (
        <>
          <p>
            Elegí tu club y tu profesor. Si un profesor te pasó un link de invitación, abrilo y entrás directo.
          </p>
          <PedirEntrada alEnviar={leer} />
        </>
      ) : (
        <>
          <p>
            Para competir por el primer puesto, pedí entrar a un club desde Club o abrí el link de invitación que
            comparte su profesor. También podés crear un club nuevo.
          </p>
          <Link className="boton secundario" to="/club">
            Ir a Club
          </Link>
        </>
      )}
    </section>
  )
}

type PedidoDelClub = { ficha_id: string; nombre: string; profesor: string | null }

// Pedidos pendientes de un club, para sus profesores. Sin pedidos, no muestra nada.
// `sinCuenta` son las fichas sin cuenta del club. `alResponder` avisa que un pedido se respondió.
export function PedidosDelClub({
  clubId,
  club,
  sinCuenta,
  alResponder,
}: {
  clubId: string
  club: string
  sinCuenta: { id: string; nombre: string }[]
  alResponder: () => void
}) {
  const [pedidos, setPedidos] = useState<PedidoDelClub[]>([])
  const [error, setError] = useState('')
  const [sinLeer, setSinLeer] = useState(false)
  const [aceptando, setAceptando] = useState<PedidoDelClub>()
  const [unirCon, setUnirCon] = useState('')
  // Hay una respuesta en curso. Mientras tanto, la app ignora otro toque.
  const respondiendo = useRef(false)

  async function leer() {
    const { data, error } = await supabase
      .from('pedidos_con_nombres')
      .select('ficha_id, nombre, profesor')
      .eq('club_id', clubId)
      .eq('estado', 'pendiente')
      .order('created_at')
    setSinLeer(!!error)
    if (data) setPedidos(data)
  }

  useEffect(() => {
    leer()
  }, [clubId])

  async function responder(pedido: PedidoDelClub, aceptar: boolean, unir_con?: string) {
    if (respondiendo.current) return
    respondiendo.current = true
    setError('')
    const { error } = await supabase.rpc('responder_pedido', { ficha: pedido.ficha_id, aceptar, unir_con })
    if (error) {
      setError(
        `No se pudo ${aceptar ? 'aceptar' : 'rechazar'} el pedido de ${pedido.nombre}. Puede que ya no esté pendiente. Probá de nuevo.`,
      )
    }
    await leer()
    respondiendo.current = false
    if (!error) alResponder()
  }

  if (sinLeer) {
    return (
      <section className="bloque">
        <MensajeError>No se pudieron leer los pedidos para entrar al club. Probá de nuevo.</MensajeError>
        <Boton secundario onClick={leer}>
          Reintentar
        </Boton>
      </section>
    )
  }
  if (pedidos.length === 0 && !error) return null

  const fichaElegida = sinCuenta.find((ficha) => ficha.id === unirCon)

  return (
    <section className="bloque">
      <div className="entre">
        <h2>Pedidos para entrar</h2>
        <small>Los ven todos los profesores del club</small>
      </div>
      <div>
        {pedidos.map((pedido) => (
          <div key={pedido.ficha_id} className="pedido">
            <Avatar nombre={pedido.nombre} />
            <span>
              <strong>{pedido.nombre}</strong>
              <small>
                {pedido.profesor
                  ? `Eligió a ${pedido.profesor} como profesor`
                  : 'El profesor que eligió ya no es profesor del club'}
              </small>
            </span>
            <div className="fila">
              <Boton
                onClick={() => {
                  if (sinCuenta.length === 0) return responder(pedido, true)
                  setUnirCon('')
                  setAceptando(pedido)
                }}
              >
                Aceptar
              </Boton>
              <Boton secundario onClick={() => responder(pedido, false)}>
                Rechazar
              </Boton>
            </div>
          </div>
        ))}
      </div>
      {error && <MensajeError>{error}</MensajeError>}

      {aceptando && (
        <Dialogo titulo={`Aceptar a ${aceptando.nombre}`} alCerrar={() => setAceptando(undefined)}>
          <p>
            Entra a {club} como nadador. Las cargas que hizo desde que envió el pedido pasan a sumar al club.
          </p>
          <label className="campo">
            ¿Ya tiene una ficha sin cuenta en el club?
            <select value={unirCon} onChange={(evento) => setUnirCon(evento.target.value)}>
              <option value="">No, es un nadador nuevo</option>
              {sinCuenta.map((ficha) => (
                <option key={ficha.id} value={ficha.id}>
                  Sí: {ficha.nombre}
                </option>
              ))}
            </select>
          </label>
          {fichaElegida && (
            <small>
              {aceptando.nombre} queda con la ficha de {fichaElegida.nombre}. Esa ficha conserva su nombre y las
              cargas de las dos.
            </small>
          )}
          <div className="fila">
            <Boton secundario onClick={() => setAceptando(undefined)}>
              Cancelar
            </Boton>
            <Boton
              onClick={() => {
                setAceptando(undefined)
                responder(aceptando, true, unirCon || undefined)
              }}
            >
              Aceptar
            </Boton>
          </div>
        </Dialogo>
      )}
    </section>
  )
}

// Profesores del club de quien usa la app, para elegir o cambiar el suyo.
// `alElegir` avisa que la elección se guardó.
export function ElegirProfesor({ alElegir }: { alElegir?: () => void }) {
  const { sesion, ficha, recargarFicha } = useSesion()
  const [profesores, setProfesores] = useState<Pick<Profesor, 'profesor_id' | 'profesor'>[]>()
  const [error, setError] = useState('')

  async function leer() {
    setError('')
    const { data, error } = await supabase
      .from('directorio')
      .select('profesor_id, profesor')
      .eq('club_id', ficha!.club_id!)
      .order('profesor')
    if (error) return setError('No se pudieron leer los profesores del club.')
    // Nadie se elige a sí mismo.
    setProfesores(data.filter((fila) => fila.profesor_id !== sesion!.user.id))
  }

  useEffect(() => {
    leer()
  }, [ficha!.club_id])

  async function elegir(profesor: string) {
    setError('')
    const { error } = await supabase.rpc('elegir_profesor', { profesor })
    if (error) return setError('No se pudo guardar tu profesor. Probá de nuevo.')
    await recargarFicha()
    alElegir?.()
  }

  if (!profesores) {
    return error ? (
      <>
        <MensajeError>{error}</MensajeError>
        <Boton secundario onClick={leer}>
          Reintentar
        </Boton>
      </>
    ) : null
  }
  if (profesores.length === 0) return <small>No hay otros profesores en tu club para elegir.</small>

  return (
    <div className="campo">
      Tu profesor
      <div className="fila" role="group" aria-label="Tu profesor">
        {profesores.map((fila) => (
          <button
            key={fila.profesor_id}
            type="button"
            className="chip"
            aria-pressed={fila.profesor_id === ficha!.profesor_id}
            onClick={() => elegir(fila.profesor_id)}
          >
            {fila.profesor}
          </button>
        ))}
      </div>
      {!ficha!.profesor_id && 'Todavía no elegiste profesor.'}
      {error && <MensajeError>{error}</MensajeError>}
    </div>
  )
}
