import { useEffect, useState, type ButtonHTMLAttributes, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion, type Ficha } from '../sesion'
import {
  hoyEn,
  largos,
  motivoDeRechazo,
  motivoDeRechazoDeDuracion,
  motivoDeRechazoDeLargo,
  ritmo,
} from '../cargas'
import { leerTodo } from '../leerTodo'
import { conPosiciones, lunesDe, ochoSemanasCerradas, sumarDias, vieneBajando } from '../semana'
import { Boton, Campo, Dialogo, EstadoVacio, MensajeError, MenuDeAcciones, Minilinea, nombrePropio } from '../ui'
import './CargarMetros.css'

type Club = { id: string; nombre: string; zona_horaria: string; admin_id: string; largo_pileta: number }
type Persona = { id: string; nombre: string; cuenta_id: string | null; club_id: string | null }
type Lugar = 'pileta' | 'aguas_abiertas'
type Carga = {
  id: string
  fecha: string
  metros: number
  // Una carga anterior a la duración y el lugar no los tiene.
  minutos: number | null
  lugar: Lugar | null
  largo_pileta: number | null
  club_id: string | null
  creado_por: string | null
}
// Clubes y fichas que la persona puede ver.
type Datos = { clubes: Club[]; fichas: Persona[] }
// Duración y lugar como los escribe la persona. Minutos vacíos o lugar null: sin indicar.
type Detalle = { minutos: string; lugar: Lugar | null; largo: string }

const DISTANCIAS = [1000, 1500, 2000, 2500, 3000]
const DURACIONES = ['30', '45', '60', '90']

const numero = (n: number) => n.toLocaleString('es-AR')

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

// '45 min', '1 h', '1 h 30'.
function duracionLegible(minutos: number) {
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas === 0) return `${resto} min`
  return resto ? `${horas} h ${resto}` : `${horas} h`
}

// Motivo por el que la duración o el lugar no son válidos. Null si son válidos.
// `sinDuracion` acepta la duración vacía: vale para una carga que no la tenía.
function motivoDeDetalle(detalle: Detalle, sinDuracion = false) {
  return (
    (sinDuracion && !detalle.minutos.trim() ? null : motivoDeRechazoDeDuracion(detalle.minutos)) ??
    (detalle.lugar === 'pileta' ? motivoDeRechazoDeLargo(detalle.largo) : null)
  )
}

// Columnas de una carga que salen de un detalle válido.
function columnasDe(detalle: Detalle) {
  return {
    minutos: detalle.minutos.trim() ? Number(detalle.minutos) : null,
    lugar: detalle.lugar,
    largo_pileta: detalle.lugar === 'pileta' ? Number(detalle.largo) : null,
  }
}

function Chip({ activo, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { activo?: boolean }) {
  return <button type="button" className="chip" aria-pressed={activo} {...props} />
}

// Duraciones frecuentes con un toque. "Otra" abre un campo para escribir los minutos.
function ElegirDuracion({ minutos, alCambiar }: { minutos: string; alCambiar: (minutos: string) => void }) {
  const [otra, setOtra] = useState(minutos !== '' && !DURACIONES.includes(minutos))
  return (
    <>
      <div className="fila" role="group" aria-label="Duración">
        {DURACIONES.map((duracion) => (
          <Chip
            key={duracion}
            activo={!otra && minutos === duracion}
            onClick={() => {
              setOtra(false)
              alCambiar(duracion)
            }}
          >
            {duracionLegible(Number(duracion))}
          </Chip>
        ))}
        <Chip activo={otra} onClick={() => setOtra(true)}>
          Otra
        </Chip>
      </div>
      {otra && (
        <Campo
          etiqueta="Duración en minutos"
          inputMode="numeric"
          value={minutos}
          onChange={(evento) => alCambiar(evento.target.value)}
        />
      )}
    </>
  )
}

// Lugar: la pileta de largo `largoBase`, una pileta de otro largo o aguas abiertas.
function ElegirLugar({
  lugar,
  largo,
  largoBase,
  alCambiar,
}: {
  lugar: Lugar | null
  largo: string
  largoBase: number
  alCambiar: (cambio: { lugar: Lugar; largo: string }) => void
}) {
  const [otra, setOtra] = useState(lugar === 'pileta' && largo !== String(largoBase))
  return (
    <>
      <div className="fila" role="group" aria-label="Lugar">
        <Chip
          activo={lugar === 'pileta' && !otra}
          onClick={() => {
            setOtra(false)
            alCambiar({ lugar: 'pileta', largo: String(largoBase) })
          }}
        >
          Pileta de {largoBase} m
        </Chip>
        <Chip
          activo={lugar === 'pileta' && otra}
          onClick={() => {
            setOtra(true)
            alCambiar({ lugar: 'pileta', largo })
          }}
        >
          Otra pileta
        </Chip>
        <Chip
          activo={lugar === 'aguas_abiertas'}
          onClick={() => {
            setOtra(false)
            alCambiar({ lugar: 'aguas_abiertas', largo })
          }}
        >
          Aguas abiertas
        </Chip>
      </div>
      {lugar === 'pileta' && otra && (
        <Campo
          etiqueta="Largo de la pileta en metros"
          inputMode="numeric"
          value={largo}
          onChange={(evento) => alCambiar({ lugar: 'pileta', largo: evento.target.value })}
        />
      )}
    </>
  )
}

// Cargas de una ficha, de la más reciente a la más antigua. Cada una se corrige o se borra.
// `alCambiar` avisa que una carga cambió o se borró.
function Lista({
  fichaId,
  clubes,
  fichas,
  alCambiar,
}: Datos & { fichaId: string; alCambiar?: () => void }) {
  const { sesion, ficha } = useSesion()
  const [cargas, setCargas] = useState<Carga[]>()
  const [error, setError] = useState('')
  const [edicion, setEdicion] = useState<Detalle & { carga: Carga; fecha: string; metros: string }>()
  const [porBorrar, setPorBorrar] = useState<Carga>()
  const [visibles, setVisibles] = useState(5)

  async function leer() {
    const { data, error } = await supabase
      .from('cargas')
      .select('id, fecha, metros, minutos, lugar, largo_pileta, club_id, creado_por')
      .eq('ficha_id', fichaId)
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) return setError('No se pudieron leer las cargas. Revisá la conexión y probá de nuevo.')
    setCargas(data)
  }

  useEffect(() => {
    leer()
  }, [])

  function cerrar() {
    setError('')
    setEdicion(undefined)
    setPorBorrar(undefined)
  }

  async function guardar() {
    const { carga, fecha, metros, ...detalle } = edicion!
    const motivo =
      motivoDeRechazo(fecha, metros, hoyEn(zonaDe(carga.club_id, clubes))) ??
      motivoDeDetalle(detalle, carga.minutos === null)
    if (motivo) return setError(motivo)
    const { error } = await supabase
      .from('cargas')
      .update({ fecha, metros: Number(metros), ...columnasDe(detalle) })
      .eq('id', carga.id)
    if (error) return setError(mensajeDeError(error))
    cerrar()
    await leer()
    alCambiar?.()
  }

  async function borrar() {
    const { error } = await supabase.from('cargas').delete().eq('id', porBorrar!.id)
    if (error) return setError('No se pudo borrar. Revisá la conexión y probá de nuevo.')
    cerrar()
    await leer()
    alCambiar?.()
  }

  function cuando(carga: Carga) {
    const hoy = hoyEn(zonaDe(carga.club_id, clubes))
    if (carga.fecha === hoy) return 'Hoy'
    return carga.fecha === sumarDias(hoy, -1) ? 'Ayer' : fechaLegible(carga.fecha)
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
    return <strong>Total del día: {numero(total)} m</strong>
  }

  const aviso = error && <MensajeError>{error}</MensajeError>
  if (!cargas) return aviso || null
  if (cargas.length === 0) return <EstadoVacio titulo="Todavía no hay cargas" />

  return (
    <div className="cargas">
      {!edicion && !porBorrar && aviso}
      {cargas.slice(0, visibles).map((carga, i) => (
        <div key={carga.id} className="carga">
          <div>
            {cuando(carga)}
            {totalDelDia(i)}
            <small>
              {[
                carga.minutos === null ? 'Sin duración' : duracionLegible(carga.minutos),
                carga.lugar === 'pileta' && `Pileta de ${carga.largo_pileta} m`,
                carga.lugar === 'aguas_abiertas' && 'Aguas abiertas',
                carga.minutos !== null && `${ritmo(carga.metros, carga.minutos)} cada 100 m`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            <small>Cargó: {quienCargo(carga)}</small>
          </div>
          <span className="num">{numero(carga.metros)} m</span>
          <MenuDeAcciones
            etiqueta={`Acciones de la carga de ${numero(carga.metros)} m del ${fechaLegible(carga.fecha)}`}
            acciones={[
              {
                nombre: 'Corregir',
                alElegir: () =>
                  setEdicion({
                    carga,
                    fecha: carga.fecha,
                    metros: String(carga.metros),
                    minutos: carga.minutos === null ? '' : String(carga.minutos),
                    lugar: carga.lugar,
                    largo: String(carga.largo_pileta ?? largoDe(carga.club_id, clubes)),
                  }),
              },
              { nombre: 'Borrar', peligro: true, alElegir: () => setPorBorrar(carga) },
            ]}
          />
        </div>
      ))}
      {cargas.length > visibles && (
        <Boton secundario onClick={() => setVisibles(visibles + 20)}>
          Ver más
        </Boton>
      )}
      {edicion && (
        <Dialogo titulo="Corregir la carga" alCerrar={cerrar}>
          <Campo
            etiqueta="Fecha"
            type="date"
            value={edicion.fecha}
            max={hoyEn(zonaDe(edicion.carga.club_id, clubes))}
            onChange={(evento) => setEdicion({ ...edicion, fecha: evento.target.value })}
          />
          <Campo
            etiqueta="Metros"
            inputMode="numeric"
            value={edicion.metros}
            onChange={(evento) => setEdicion({ ...edicion, metros: evento.target.value })}
          />
          <div className="pila">
            <strong>Duración</strong>
            <ElegirDuracion
              minutos={edicion.minutos}
              alCambiar={(minutos) => setEdicion({ ...edicion, minutos })}
            />
          </div>
          <div className="pila">
            <strong>Lugar</strong>
            <ElegirLugar
              lugar={edicion.lugar}
              largo={edicion.largo}
              largoBase={largoDe(edicion.carga.club_id, clubes)}
              alCambiar={(cambio) => setEdicion({ ...edicion, ...cambio })}
            />
          </div>
          {aviso}
          <Boton onClick={guardar}>Guardar</Boton>
          <Boton secundario onClick={cerrar}>
            Cancelar
          </Boton>
        </Dialogo>
      )}
      {porBorrar && (
        <Dialogo titulo="¿Borrar la carga?" alCerrar={cerrar}>
          <p>
            Vas a borrar la carga de {numero(porBorrar.metros)} m del {fechaLegible(porBorrar.fecha)}.
          </p>
          {aviso}
          <Boton onClick={borrar}>Borrar</Boton>
          <Boton secundario onClick={cerrar}>
            Cancelar
          </Boton>
        </Dialogo>
      )}
    </div>
  )
}

// Largo de la pileta de un club. Sin club, 25 metros.
function largoDe(clubId: string | null, clubes: Club[]) {
  return clubes.find((club) => club.id === clubId)?.largo_pileta ?? 25
}

// Semana de una fecha después de guardar una carga de `metros`: total de la ficha y, con club, su puesto.
// `superados` son las personas del club que la ficha pasó con esa carga. Null si no se pudo leer.
async function semanaDespuesDe(
  ficha: Ficha,
  fecha: string,
  metros: number,
): Promise<{ total: number; posicion?: number; superados?: string[] } | null> {
  const semana = lunesDe(fecha)
  if (!ficha.club_id) {
    const { data } = await supabase
      .from('cargas')
      .select('metros')
      .eq('ficha_id', ficha.id)
      .gte('fecha', semana)
      .lte('fecha', sumarDias(semana, 6))
    return data && { total: data.reduce((suma, carga) => suma + carga.metros, 0) }
  }
  const { data } = await supabase
    .from('totales_semanales')
    .select('ficha_id, nombre, metros')
    .eq('club_id', ficha.club_id)
    .eq('semana', semana)
    .order('metros', { ascending: false })
    .order('nombre')
  const puestos = conPosiciones(data ?? [])
  const yo = puestos.find((puesto) => puesto.ficha_id === ficha.id)
  if (!yo) return null
  return {
    total: yo.metros,
    posicion: yo.posicion,
    superados: puestos
      .filter((puesto) => puesto !== yo && puesto.metros >= yo.metros - metros && puesto.metros < yo.metros)
      .map((puesto) => puesto.nombre),
  }
}

// Carga de la propia ficha y lista de sus cargas.
function MisMetros({ clubes, fichas }: Datos) {
  const sesion = useSesion()
  const ficha = sesion.ficha!
  const club = clubes.find((club) => club.id === ficha.club_id)
  const hoy = hoyEn(club?.zona_horaria)
  const ayer = sumarDias(hoy, -1)
  const [fecha, setFecha] = useState(hoy)
  const [otraFecha, setOtraFecha] = useState(false)
  const [metros, setMetros] = useState('2000')
  const [detalle, setDetalle] = useState<Detalle>({
    minutos: '60',
    lugar: 'pileta',
    largo: String(largoDe(ficha.club_id, clubes)),
  })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  // Datos de la confirmación de la última carga guardada.
  const [guardada, setGuardada] = useState<{
    fecha: string
    metros: number
    ritmo: string
    semana: Awaited<ReturnType<typeof semanaDespuesDe>>
  }>()
  const [guardadas, setGuardadas] = useState(0)

  const metrosValidos = motivoDeRechazo(hoy, metros, hoy) === null
  const motivo = motivoDeRechazo(fecha, metros, hoy) ?? motivoDeDetalle(detalle)

  function elegirFecha(fecha: string) {
    setOtraFecha(false)
    setFecha(fecha)
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setGuardando(true)
    // Sin club, la ficha pudo cambiar: un profesor pudo aceptar el pedido y unirla con otra ficha.
    const actual = ficha.club_id ? ficha : (await sesion.refrescarFicha())!
    const { error } = await supabase
      .from('cargas')
      .insert({ ficha_id: actual.id, fecha, metros: Number(metros), ...columnasDe(detalle) })
    if (error) {
      setGuardando(false)
      return setError(mensajeDeError(error))
    }
    setError('')
    const semana = await semanaDespuesDe(actual, fecha, Number(metros))
    setGuardando(false)
    setGuardada({
      fecha,
      metros: Number(metros),
      ritmo: ritmo(Number(metros), Number(detalle.minutos)),
      semana,
    })
    setGuardadas(guardadas + 1)
  }

  const enCurso = guardada && lunesDe(guardada.fecha) === lunesDe(hoy)
  const semana = guardada?.semana

  return (
    <div className="dos">
      <form className="bloque" onSubmit={guardar} noValidate>
        <div className="pila">
          <h2>¿Cuándo nadaste?</h2>
          <div className="fila">
            <Chip activo={!otraFecha && fecha === hoy} onClick={() => elegirFecha(hoy)}>
              Hoy
            </Chip>
            <Chip activo={!otraFecha && fecha === ayer} onClick={() => elegirFecha(ayer)}>
              Ayer
            </Chip>
            <Chip activo={otraFecha} onClick={() => setOtraFecha(true)}>
              Otra fecha
            </Chip>
          </div>
          {otraFecha && (
            <Campo
              etiqueta="Fecha"
              type="date"
              value={fecha}
              max={hoy}
              onChange={(evento) => setFecha(evento.target.value)}
            />
          )}
        </div>
        <div className="pila">
          <h2>
            <label htmlFor="metros">¿Cuántos metros?</label>
          </h2>
          <div className="metros">
            {[-100, 100].map((paso) => (
              <Boton
                key={paso}
                type="button"
                secundario
                aria-label={paso < 0 ? 'Restar 100 metros' : 'Sumar 100 metros'}
                onClick={() =>
                  setMetros(String(Math.min(50000, Math.max(100, (Number(metros) || 0) + paso))))
                }
              >
                {paso < 0 ? '−' : '+'}
              </Boton>
            ))}
            <input
              id="metros"
              className="num"
              inputMode="numeric"
              value={metros}
              onChange={(evento) => setMetros(evento.target.value)}
            />
          </div>
          <div className="fila centro">
            {DISTANCIAS.map((distancia) => (
              <Chip
                key={distancia}
                activo={metros.trim() === String(distancia)}
                onClick={() => setMetros(String(distancia))}
              >
                {numero(distancia)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="pila">
          <h2>¿Cuánto tiempo?</h2>
          <ElegirDuracion minutos={detalle.minutos} alCambiar={(minutos) => setDetalle({ ...detalle, minutos })} />
        </div>
        <div className="pila">
          <h2>¿Dónde?</h2>
          <ElegirLugar
            lugar={detalle.lugar}
            largo={detalle.largo}
            largoBase={largoDe(ficha.club_id, clubes)}
            alCambiar={(cambio) => setDetalle({ ...detalle, ...cambio })}
          />
        </div>
        {!motivo && (
          <p>
            Ritmo: <strong>{ritmo(Number(metros), Number(detalle.minutos))} cada 100 m</strong>
            {detalle.lugar === 'pileta' && ` · ${largos(Number(metros), Number(detalle.largo))}`}
          </p>
        )}
        {(motivo || error) && <MensajeError>{motivo || error}</MensajeError>}
        <Boton type="submit" disabled={!!motivo || guardando}>
          {metrosValidos ? `Guardar ${numero(Number(metros))} m` : 'Guardar'}
        </Boton>
      </form>
      <section className="bloque">
        <h2>Tus últimas cargas</h2>
        <Lista key={guardadas} fichaId={ficha.id} clubes={clubes} fichas={fichas} />
      </section>
      {guardada && (
        <Dialogo titulo="Guardaste" alCerrar={() => setGuardada(undefined)}>
          <p className="num grande">{numero(guardada.metros)} m</p>
          <p>Ritmo: {guardada.ritmo} cada 100 m.</p>
          {semana && (
            <p>
              {enCurso ? 'Llevás' : 'Sumás'} {numero(semana.total)} m{' '}
              {enCurso ? 'esta semana' : `en la semana del ${fechaLegible(lunesDe(guardada.fecha))}`}.
              {semana.posicion && ` ${enCurso ? 'Vas' : 'Quedás'} ${semana.posicion}.º en ${club?.nombre}.`}
              {enCurso &&
                !!semana.superados?.length &&
                ` ¡Pasaste a ${new Intl.ListFormat('es').format(semana.superados)}!`}
            </p>
          )}
          {club && (
            <Link className="boton" to="/ranking">
              Ver el ranking
            </Link>
          )}
          <Boton secundario onClick={() => setGuardada(undefined)}>
            Seguir cargando
          </Boton>
        </Dialogo>
      )}
    </div>
  )
}

type Total = { ficha_id: string; semana: string; metros: number }

// Para un profesor: planilla con todos los nadadores del club para cargar un entrenamiento.
// El nombre de cada nadador abre sus cargas, para corregirlas o borrarlas.
function Planilla({ club, clubes, fichas }: Datos & { club: Club }) {
  const ficha = useSesion().ficha!
  const nadadores = fichas
    .filter((ficha) => ficha.club_id === club.id)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const hoy = hoyEn(club.zona_horaria)
  const semana = lunesDe(hoy)
  const [fecha, setFecha] = useState(hoy)
  // Duración y lugar de todo el entrenamiento.
  const [detalle, setDetalle] = useState<Detalle>({
    minutos: '60',
    lugar: 'pileta',
    largo: String(club.largo_pileta),
  })
  // Texto de metros, por id de ficha.
  const [metros, setMetros] = useState<Record<string, string>>({})
  // Minutos de los nadadores con una duración distinta de la general, por id de ficha.
  const [excepciones, setExcepciones] = useState<Record<string, string>>({})
  // Motivo de rechazo y campo rechazado, por id de ficha.
  const [motivos, setMotivos] = useState<Record<string, { campo: 'metros' | 'minutos'; texto: string }>>({})
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState<{ metros: number; cantidad: number }>()
  // Totales semanales del club desde 8 semanas antes de la semana en curso.
  const [totales, setTotales] = useState<Total[]>([])
  // Cantidad de cambios en las cargas. Cada cambio vuelve a leer los totales.
  const [cambios, setCambios] = useState(0)
  const [guardando, setGuardando] = useState(false)
  // Ficha con sus cargas a la vista.
  const [abierta, setAbierta] = useState('')

  useEffect(() => {
    leerTodo<Total>((desde, hasta) =>
      supabase
        .from('totales_semanales')
        .select('ficha_id, semana, metros')
        .eq('club_id', club.id)
        .gte('semana', sumarDias(semana, -56))
        .order('semana')
        .order('ficha_id')
        .range(desde, hasta),
    ).then(setTotales, () =>
      setError('No se pudieron leer los metros de las semanas anteriores. Revisá la conexión y recargá la página.'),
    )
  }, [cambios])

  // Los nadadores en blanco no reciben ninguna carga.
  const llenos = nadadores.filter((nadador) => metros[nadador.id]?.trim())
  const total = llenos.reduce(
    (suma, nadador) =>
      suma + (motivoDeRechazo(hoy, metros[nadador.id], hoy) ? 0 : Number(metros[nadador.id])),
    0,
  )

  function escribir(
    donde: Record<string, string>,
    guardar: (textos: Record<string, string>) => void,
    id: string,
    texto: string,
  ) {
    guardar({ ...donde, [id]: texto })
    const { [id]: _, ...otros } = motivos
    setMotivos(otros)
    setError('')
  }

  async function guardar() {
    if (guardando) return
    const general = motivoDeDetalle(detalle)
    const rechazos: typeof motivos = {}
    for (const { id } of llenos) {
      const deMetros = motivoDeRechazo(fecha, metros[id], hoy)
      const deMinutos = excepciones[id]?.trim() ? motivoDeRechazoDeDuracion(excepciones[id]) : null
      if (deMetros) rechazos[id] = { campo: 'metros', texto: deMetros }
      else if (deMinutos) rechazos[id] = { campo: 'minutos', texto: deMinutos }
    }
    setMotivos(rechazos)
    if (Object.keys(rechazos).length > 0) return setError('No se guardó ninguna carga. Corregí las filas marcadas.')
    if (general) return setError(`No se guardó ninguna carga. ${general}`)
    // Un solo pedido: la base guarda todas las filas o ninguna.
    setGuardando(true)
    const { error } = await supabase.from('cargas').insert(
      llenos.map(({ id }) => ({
        ficha_id: id,
        fecha,
        metros: Number(metros[id]),
        ...columnasDe({ ...detalle, minutos: excepciones[id]?.trim() || detalle.minutos }),
      })),
    )
    setGuardando(false)
    if (error) return setError(mensajeDeError(error))
    setError('')
    setGuardado({ metros: total, cantidad: llenos.length })
    // Vacía solo lo que se envió: lo que el profesor escribió durante el guardado queda.
    const sinLoEnviado = (enviado: Record<string, string>) => (actual: Record<string, string>) =>
      Object.fromEntries(Object.entries(actual).filter(([id, texto]) => texto !== enviado[id]))
    setMetros(sinLoEnviado(metros))
    setExcepciones(sinLoEnviado(excepciones))
    setCambios(cambios + 1)
  }

  const cantidad = (n: number) => (n === 1 ? '1 nadador' : `${n} nadadores`)

  return (
    <>
      <div className="controles">
        <Campo
          etiqueta="Fecha del entrenamiento"
          type="date"
          value={fecha}
          max={hoy}
          onChange={(evento) => setFecha(evento.target.value)}
        />
        <div className="pila">
          <small>Duración del entrenamiento</small>
          <ElegirDuracion minutos={detalle.minutos} alCambiar={(minutos) => setDetalle({ ...detalle, minutos })} />
        </div>
        <div className="pila">
          <small>Lugar del entrenamiento</small>
          <ElegirLugar
            lugar={detalle.lugar}
            largo={detalle.largo}
            largoBase={club.largo_pileta}
            alCambiar={(cambio) => setDetalle({ ...detalle, ...cambio })}
          />
        </div>
        <div className="pila">
          <small>Completar los vacíos con</small>
          <div className="fila">
            {[2000, 2500].map((valor) => (
              <Chip
                key={valor}
                onClick={() =>
                  setMetros(
                    Object.fromEntries(
                      nadadores.map(({ id }) => [id, metros[id]?.trim() ? metros[id] : String(valor)]),
                    ),
                  )
                }
              >
                {numero(valor)}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <section className="planilla">
        <div className="linea cabecera">
          <span className="nombre">Nadador</span>
          <span className="tendencia">8 semanas</span>
          <span className="semana">Esta semana</span>
          <span className="minutos">Minutos</span>
          <span className="metros">Metros</span>
        </div>
        {nadadores.map((nadador) => {
          const suyos = totales.filter((total) => total.ficha_id === nadador.id)
          const ocho = ochoSemanasCerradas(suyos, semana)
          const motivo = motivos[nadador.id]
          return (
            <div key={nadador.id} className="linea">
              <div className="nombre">
                <button
                  type="button"
                  aria-expanded={abierta === nadador.id}
                  title="Ver sus cargas"
                  onClick={() => setAbierta(abierta === nadador.id ? '' : nadador.id)}
                >
                  {nadador.id === ficha.id ? nombrePropio(nadador.nombre) : nadador.nombre}
                </button>
                {vieneBajando(ocho) && <small className="baja">Viene bajando</small>}
              </div>
              <span className="tendencia">
                <Minilinea
                  valores={ocho}
                  descripcion={`Metros por semana de ${nadador.nombre}, últimas 8 semanas cerradas: ${ocho.map(numero).join(', ')}`}
                />
              </span>
              <span className="semana num">
                {numero(suyos.find((total) => total.semana === semana)?.metros ?? 0)} m
              </span>
              <span className="campo minutos">
                <input
                  inputMode="numeric"
                  aria-label={`Duración de ${nadador.nombre}, en minutos. Vacía: la del entrenamiento`}
                  aria-invalid={motivo?.campo === 'minutos'}
                  placeholder={`${detalle.minutos} min`}
                  value={excepciones[nadador.id] ?? ''}
                  onChange={(evento) => escribir(excepciones, setExcepciones, nadador.id, evento.target.value)}
                />
              </span>
              <span className="campo metros">
                <input
                  inputMode="numeric"
                  aria-label={`Metros de ${nadador.nombre}`}
                  aria-invalid={motivo?.campo === 'metros'}
                  placeholder="–"
                  value={metros[nadador.id] ?? ''}
                  onChange={(evento) => escribir(metros, setMetros, nadador.id, evento.target.value)}
                />
              </span>
              {motivo && (
                <p className="baja ancho" role="alert">
                  {motivo.texto}
                </p>
              )}
              {abierta === nadador.id && (
                <div className="ancho">
                  <Lista
                    key={cambios}
                    fichaId={nadador.id}
                    clubes={clubes}
                    fichas={fichas}
                    alCambiar={() => setCambios(cambios + 1)}
                  />
                </div>
              )}
            </div>
          )
        })}
      </section>
      {error && <MensajeError>{error}</MensajeError>}
      <div className="bloque destacado pie">
        <div>
          <span className="num">{numero(total)} m</span>
          <small>{cantidad(llenos.length)}</small>
        </div>
        <Boton disabled={llenos.length === 0 || guardando} onClick={guardar}>
          Guardar todo
        </Boton>
      </div>
      <small>Quien quede en blanco no recibe ninguna carga. El nombre de un nadador abre sus cargas.</small>
      {guardado && (
        <Dialogo titulo="Listo" alCerrar={() => setGuardado(undefined)}>
          <p className="num grande">{numero(guardado.metros)} m</p>
          <p>Guardado para {cantidad(guardado.cantidad)}.</p>
          <Link className="boton" to="/ranking">
            Ver el ranking
          </Link>
          <Boton secundario onClick={() => setGuardado(undefined)}>
            Volver a la planilla
          </Boton>
        </Dialogo>
      )}
    </>
  )
}

export default function CargarMetros() {
  const { sesion, ficha } = useSesion()
  // `aCargo`: el club de la persona, si es su profesor.
  const [datos, setDatos] = useState<Datos & { aCargo?: Club }>()
  const [error, setError] = useState('')
  const [equipo, setEquipo] = useState(false)

  useEffect(() => {
    async function leer() {
      const yo = sesion!.user.id
      const [clubes, fichas, profesores] = await Promise.all([
        supabase.from('clubes').select('id, nombre, zona_horaria, admin_id, largo_pileta'),
        supabase.from('fichas').select('id, nombre, cuenta_id, club_id'),
        supabase.from('profesores').select('club_id').eq('cuenta_id', yo),
      ])
      if (clubes.error || fichas.error || profesores.error)
        return setError('No se pudieron leer los datos. Revisá la conexión y recargá la página.')
      setDatos({
        clubes: clubes.data,
        fichas: fichas.data,
        aCargo: clubes.data.find(
          (club) =>
            club.id === ficha!.club_id &&
            (club.admin_id === yo || profesores.data.some((profesor) => profesor.club_id === club.id)),
        ),
      })
    }
    leer()
  }, [])

  return (
    <div className="cargar">
      <h1>{equipo ? 'Cargar al equipo' : 'Cargar metros'}</h1>
      {error && <MensajeError>{error}</MensajeError>}
      {datos && (
        <>
          {datos.aCargo && (
            <div className="fila">
              <Boton secundario aria-pressed={!equipo} onClick={() => setEquipo(false)}>
                Mis metros
              </Boton>
              <Boton secundario aria-pressed={equipo} onClick={() => setEquipo(true)}>
                Todo el equipo
              </Boton>
            </div>
          )}
          {equipo ? <Planilla club={datos.aCargo!} {...datos} /> : <MisMetros {...datos} />}
        </>
      )}
    </div>
  )
}
