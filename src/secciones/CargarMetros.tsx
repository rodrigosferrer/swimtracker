import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { hoyEn, motivoDeRechazo } from '../cargas'
import { Boton, Campo, EstadoVacio, MensajeError, Tabla, nombrePropio } from '../ui'

type Club = { id: string; nombre: string; zona_horaria: string; admin_id: string }
type Persona = { id: string; nombre: string; cuenta_id: string | null; club_id: string | null }
type Carga = { id: string; fecha: string; metros: number; club_id: string | null; creado_por: string | null }
// Clubes y fichas que la persona puede ver.
type Datos = { clubes: Club[]; fichas: Persona[] }

function mensajeDeError(error: { code?: string }) {
  // 23514: la base rechazó la carga por sus reglas de metros o de fecha.
  return error.code === '23514'
    ? 'No se guardó: los metros van de 1 a 50.000 y la fecha no puede ser futura.'
    : 'No se pudo guardar. Revisá la conexión y probá de nuevo.'
}

function zonaDe(clubId: string | null, clubes: Club[]) {
  return clubes.find((club) => club.id === clubId)?.zona_horaria
}

function fechaLegible(fecha: string) {
  return new Date(`${fecha}T00:00`).toLocaleDateString('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// Cargas de una ficha, de la más reciente a la más antigua. Cada una se corrige o se borra.
function Lista({ fichaId, clubes, fichas }: Datos & { fichaId: string }) {
  const { sesion, ficha } = useSesion()
  const [cargas, setCargas] = useState<Carga[]>()
  const [error, setError] = useState('')
  const [edicion, setEdicion] = useState<{ id: string; fecha: string; metros: string }>()

  async function leer() {
    const { data, error } = await supabase
      .from('cargas')
      .select('id, fecha, metros, club_id, creado_por')
      .eq('ficha_id', fichaId)
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) return setError('No se pudieron leer las cargas. Revisá la conexión y probá de nuevo.')
    setCargas(data)
  }

  useEffect(() => {
    leer()
  }, [])

  async function guardar(carga: Carga) {
    const motivo = motivoDeRechazo(edicion!.fecha, edicion!.metros, hoyEn(zonaDe(carga.club_id, clubes)))
    if (motivo) return setError(motivo)
    const { error } = await supabase
      .from('cargas')
      .update({ fecha: edicion!.fecha, metros: Number(edicion!.metros) })
      .eq('id', carga.id)
    if (error) return setError(mensajeDeError(error))
    setError('')
    setEdicion(undefined)
    await leer()
  }

  async function borrar(carga: Carga) {
    if (!confirm(`¿Borrar la carga de ${carga.metros} m del ${fechaLegible(carga.fecha)}?`)) return
    const { error } = await supabase.from('cargas').delete().eq('id', carga.id)
    if (error) return setError('No se pudo borrar. Revisá la conexión y probá de nuevo.')
    setError('')
    await leer()
  }

  function quienCargo(carga: Carga) {
    if (carga.creado_por === sesion!.user.id) return nombrePropio(ficha!.nombre, true)
    return fichas.find((ficha) => ficha.cuenta_id && ficha.cuenta_id === carga.creado_por)?.nombre ?? 'Otra persona'
  }

  // Si una fecha tiene varias cargas, la primera fila de esa fecha muestra la suma.
  function totalDelDia(i: number) {
    const { fecha } = cargas![i]
    if (cargas![i - 1]?.fecha === fecha || cargas![i + 1]?.fecha !== fecha) return null
    const total = cargas!.reduce((suma, carga) => suma + (carga.fecha === fecha ? carga.metros : 0), 0)
    return <small> (total del día: {total.toLocaleString('es-AR')} m)</small>
  }

  if (!cargas) return error ? <MensajeError>{error}</MensajeError> : null
  if (cargas.length === 0) return <EstadoVacio titulo="Todavía no hay cargas" />

  return (
    <>
      {error && <MensajeError>{error}</MensajeError>}
      <Tabla
        columnas={['Fecha', 'Metros', 'Cargó', '']}
        filas={cargas.map((carga, i) =>
          edicion?.id === carga.id
            ? [
                <input
                  type="date"
                  aria-label="Fecha"
                  value={edicion.fecha}
                  max={hoyEn(zonaDe(carga.club_id, clubes))}
                  onChange={(evento) => setEdicion({ ...edicion, fecha: evento.target.value })}
                />,
                <input
                  inputMode="numeric"
                  aria-label="Metros"
                  size={6}
                  value={edicion.metros}
                  onChange={(evento) => setEdicion({ ...edicion, metros: evento.target.value })}
                />,
                quienCargo(carga),
                <div className="fila">
                  <Boton onClick={() => guardar(carga)}>Guardar</Boton>
                  <Boton
                    secundario
                    onClick={() => {
                      setError('')
                      setEdicion(undefined)
                    }}
                  >
                    Cancelar
                  </Boton>
                </div>,
              ]
            : [
                <>
                  {fechaLegible(carga.fecha)}
                  {totalDelDia(i)}
                </>,
                `${carga.metros.toLocaleString('es-AR')}\u00a0m`,
                quienCargo(carga),
                <div className="fila">
                  <Boton
                    secundario
                    onClick={() => {
                      setError('')
                      setEdicion({ id: carga.id, fecha: carga.fecha, metros: String(carga.metros) })
                    }}
                  >
                    Corregir
                  </Boton>
                  <Boton secundario onClick={() => borrar(carga)}>
                    Borrar
                  </Boton>
                </div>,
              ],
        )}
      />
    </>
  )
}

// Carga de la propia ficha y lista de sus cargas.
function MisMetros({ clubes, fichas }: Datos) {
  const { ficha, refrescarFicha } = useSesion()
  const hoy = hoyEn(zonaDe(ficha!.club_id, clubes))
  const [fecha, setFecha] = useState(hoy)
  const [metros, setMetros] = useState('')
  const [error, setError] = useState('')
  const [guardadas, setGuardadas] = useState(0)

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    const motivo = motivoDeRechazo(fecha, metros, hoy)
    if (motivo) return setError(motivo)
    // Sin club, la ficha pudo cambiar: un profesor pudo aceptar el pedido y unirla con otra ficha.
    const { id } = ficha!.club_id ? ficha! : (await refrescarFicha())!
    const { error } = await supabase.from('cargas').insert({ ficha_id: id, fecha, metros: Number(metros) })
    if (error) return setError(mensajeDeError(error))
    setError('')
    setMetros('')
    setGuardadas(guardadas + 1)
  }

  return (
    <>
      <form onSubmit={guardar} noValidate>
        <Campo
          etiqueta="Fecha"
          type="date"
          value={fecha}
          max={hoy}
          onChange={(evento) => setFecha(evento.target.value)}
        />
        <Campo
          etiqueta="Metros"
          inputMode="numeric"
          value={metros}
          onChange={(evento) => setMetros(evento.target.value)}
        />
        {error && <MensajeError>{error}</MensajeError>}
        <Boton type="submit">Guardar</Boton>
      </form>
      <h2>Mis cargas</h2>
      <Lista key={guardadas} fichaId={ficha!.id} clubes={clubes} fichas={fichas} />
    </>
  )
}

// Para un profesor: carga de varios nadadores del club en una fecha, y cargas de cada nadador.
function MetrosDelClub({ club, clubes, fichas }: Datos & { club: Club }) {
  const nadadores = fichas
    .filter((ficha) => ficha.club_id === club.id)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const hoy = hoyEn(club.zona_horaria)
  const [fecha, setFecha] = useState(hoy)
  // Texto de metros y motivo de rechazo, por id de ficha.
  const [metros, setMetros] = useState<Record<string, string>>({})
  const [motivos, setMotivos] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [guardadas, setGuardadas] = useState(0)
  const [elegida, setElegida] = useState('')

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setAviso('')
    // Los nadadores en blanco no reciben ninguna carga.
    const filas = nadadores.filter((ficha) => metros[ficha.id]?.trim())
    const rechazos: Record<string, string> = {}
    for (const ficha of filas) {
      const motivo = motivoDeRechazo(fecha, metros[ficha.id], hoy)
      if (motivo) rechazos[ficha.id] = motivo
    }
    setMotivos(rechazos)
    if (Object.keys(rechazos).length > 0) return setError('No se guardó ninguna carga. Corregí las filas marcadas.')
    if (filas.length === 0) return setError('Completá los metros de al menos un nadador.')
    // Un solo pedido: la base guarda todas las filas o ninguna.
    const { error } = await supabase
      .from('cargas')
      .insert(filas.map((ficha) => ({ ficha_id: ficha.id, fecha, metros: Number(metros[ficha.id]) })))
    if (error) return setError(mensajeDeError(error))
    setError('')
    setMetros({})
    setAviso(filas.length === 1 ? 'Se guardó 1 carga.' : `Se guardaron ${filas.length} cargas.`)
    setGuardadas(guardadas + 1)
  }

  return (
    <>
      <form onSubmit={guardar} noValidate>
        <Campo
          etiqueta="Fecha"
          type="date"
          value={fecha}
          max={hoy}
          onChange={(evento) => setFecha(evento.target.value)}
        />
        {nadadores.map((ficha) => (
          <div key={ficha.id} className="pila">
            <Campo
              etiqueta={`Metros de ${ficha.nombre}`}
              inputMode="numeric"
              aria-invalid={ficha.id in motivos}
              value={metros[ficha.id] ?? ''}
              onChange={(evento) => setMetros({ ...metros, [ficha.id]: evento.target.value })}
            />
            {motivos[ficha.id] && <MensajeError>{motivos[ficha.id]}</MensajeError>}
          </div>
        ))}
        {error && <MensajeError>{error}</MensajeError>}
        {aviso && <p role="status">{aviso}</p>}
        <Boton type="submit">Guardar todo</Boton>
      </form>
      <h2>Cargas de un nadador</h2>
      <label className="campo">
        Nadador
        <select value={elegida} onChange={(evento) => setElegida(evento.target.value)}>
          <option value="">Elegí un nadador</option>
          {nadadores.map((ficha) => (
            <option key={ficha.id} value={ficha.id}>
              {ficha.nombre}
            </option>
          ))}
        </select>
      </label>
      {elegida && <Lista key={elegida + guardadas} fichaId={elegida} clubes={clubes} fichas={fichas} />}
    </>
  )
}

export default function CargarMetros() {
  const { sesion } = useSesion()
  const [datos, setDatos] = useState<Datos & { clubesACargo: Club[] }>()
  const [error, setError] = useState('')
  // '': la ficha propia. Si no, el id de un club del que la persona es profesor.
  const [vista, setVista] = useState('')

  useEffect(() => {
    async function leer() {
      const yo = sesion!.user.id
      const [clubes, fichas, profesores] = await Promise.all([
        supabase.from('clubes').select('id, nombre, zona_horaria, admin_id'),
        supabase.from('fichas').select('id, nombre, cuenta_id, club_id'),
        supabase.from('profesores').select('club_id').eq('cuenta_id', yo),
      ])
      if (clubes.error || fichas.error || profesores.error)
        return setError('No se pudieron leer los datos. Revisá la conexión y recargá la página.')
      setDatos({
        clubes: clubes.data,
        fichas: fichas.data,
        clubesACargo: clubes.data.filter(
          (club) => club.admin_id === yo || profesores.data.some((profesor) => profesor.club_id === club.id),
        ),
      })
    }
    leer()
  }, [])

  const club = datos?.clubesACargo.find((club) => club.id === vista)

  return (
    <div className="pila">
      <h1>Cargar metros</h1>
      {error && <MensajeError>{error}</MensajeError>}
      {datos && (
        <>
          {datos.clubesACargo.length > 0 && (
            <div className="fila">
              <Boton secundario={vista !== ''} onClick={() => setVista('')}>
                Mis metros
              </Boton>
              {datos.clubesACargo.map((club) => (
                <Boton key={club.id} secundario={vista !== club.id} onClick={() => setVista(club.id)}>
                  Nadadores de {club.nombre}
                </Boton>
              ))}
            </div>
          )}
          {club ? <MetrosDelClub key={club.id} club={club} {...datos} /> : <MisMetros {...datos} />}
        </>
      )}
    </div>
  )
}
