import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { hoyEn, ritmo, ritmoPromedio } from '../cargas'
import { leerCargas, metrosPorSemana, serieDiaria, type CargaConRitmo, type Dia, type Semana } from '../evolucion'
import { leerTodo } from '../leerTodo'
import { fechasDeLogros, logros, mejorPuesto, rachas, semanasGanadas, type Logro } from '../progreso'
import { lunesDe, sumarDias } from '../semana'
import { EstadoVacio, MensajeError, nombrePropio } from '../ui'
import './MiEvolucion.css'

const PERIODOS = [
  { nombre: '1 mes', dias: 30 },
  { nombre: '3 meses', dias: 90 },
  { nombre: '1 año', dias: 365 },
]

type Nadador = { id: string; nombre: string }
type Total = { ficha_id: string; semana: string; metros: number }

type Estado =
  | { tipo: 'cargando' | 'denegado' | 'error' }
  | {
      tipo: 'listo'
      // Fichas del club. Vacío si quien mira no es profesor.
      nadadores: Nadador[]
      cargas: CargaConRitmo[]
      // Totales semanales del club de quien mira. Vacío sin club o al mirar a otro nadador.
      totales: Total[]
      hoy: string
    }

const numero = (n: number) => n.toLocaleString('es-AR')
const km = (metros: number) => (metros / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })

function fechaCorta(fecha: string, opciones: Intl.DateTimeFormatOptions) {
  return new Date(`${fecha}T00:00:00Z`).toLocaleDateString('es-AR', { ...opciones, timeZone: 'UTC' })
}

const DIA_Y_MES: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }

// Ancho del elemento en píxeles. Cada gráfico se dibuja a ese ancho: así su texto no cambia de tamaño.
function useAncho() {
  const caja = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(0)
  useEffect(() => {
    const observador = new ResizeObserver(([entrada]) => setAncho(entrada.contentRect.width))
    observador.observe(caja.current!)
    return () => observador.disconnect()
  }, [])
  return [caja, ancho] as const
}

// Medidas de los gráficos por día y de ritmo, en píxeles. Los dos comparten el eje horizontal.
const ALTO = 196
const IZQUIERDA = 40
const ARRIBA = 10
const BASE = 170

function Guias({ marcas, ancho }: { marcas: { y: number; texto: string }[]; ancho: number }) {
  return marcas.map((marca) => (
    <g key={marca.texto}>
      <line className="guia" x1={IZQUIERDA - 2} x2={ancho} y1={marca.y} y2={marca.y} />
      <text x={IZQUIERDA - 8} y={marca.y + 4} textAnchor="end">
        {marca.texto}
      </text>
    </g>
  ))
}

function Extremos({ serie, ancho }: { serie: Dia[]; ancho: number }) {
  return (
    <>
      <text x={IZQUIERDA} y={ALTO - 6}>
        {fechaCorta(
          serie[0].fecha,
          serie.length > 90 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' },
        )}
      </text>
      <text x={ancho} y={ALTO - 6} textAnchor="end">
        Hoy
      </text>
    </>
  )
}

// Barras: metros de cada día. Línea: promedio de 7 días. Ambas comparten el eje.
function GraficoPorDia({ serie }: { serie: Dia[] }) {
  const [caja, ancho] = useAncho()
  const [elegido, setElegido] = useState(serie.length - 1)
  const dia = serie[elegido]
  const anchoDia = (ancho - IZQUIERDA) / serie.length

  // Eje vertical: tres o cuatro marcas en números redondos.
  const maximo = Math.max(...serie.map((d) => Math.max(d.metros, d.promedio))) || 1000
  const potencia = 10 ** Math.floor(Math.log10(maximo / 4))
  const paso = [1, 2, 5, 10].find((m) => m * potencia >= maximo / 4)! * potencia
  const tope = Math.ceil(maximo / paso) * paso
  const y = (metros: number) => BASE - (metros / tope) * (BASE - ARRIBA)
  const centro = (i: number) => IZQUIERDA + (i + 0.5) * anchoDia
  const marcas = []
  for (let metros = 0; metros <= tope; metros += paso) marcas.push({ y: y(metros), texto: numero(metros) })

  function elegir(evento: PointerEvent<SVGSVGElement>) {
    const x = evento.clientX - evento.currentTarget.getBoundingClientRect().left
    setElegido(Math.max(0, Math.min(serie.length - 1, Math.floor((x - IZQUIERDA) / anchoDia))))
  }

  return (
    <>
      <p role="status">
        <strong>{fechaCorta(dia.fecha, DIA_Y_MES)}</strong>: {numero(dia.metros)} m. Promedio de 7 días:{' '}
        {numero(dia.promedio)} m por día.
      </p>
      <div className="grafico" ref={caja}>
        {ancho > 0 && (
          <svg
            viewBox={`0 0 ${ancho} ${ALTO}`}
            height={ALTO}
            role="img"
            aria-label="Metros por día en barras y promedio de 7 días en línea"
            onPointerDown={elegir}
            onPointerMove={elegir}
          >
            <Guias marcas={marcas} ancho={ancho} />
            {serie.map(
              (d, i) =>
                d.metros > 0 && (
                  <rect
                    key={d.fecha}
                    className={i === elegido ? 'barra elegida' : 'barra'}
                    x={centro(i) - anchoDia * 0.36}
                    y={y(d.metros)}
                    width={anchoDia * 0.72}
                    height={BASE - y(d.metros)}
                    rx={Math.min(3, anchoDia * 0.2)}
                  />
                ),
            )}
            <polyline className="promedio" points={serie.map((d, i) => `${centro(i)},${y(d.promedio)}`).join(' ')} />
            <circle className="punto" cx={centro(elegido)} cy={y(dia.promedio)} r={5} />
            <Extremos serie={serie} ancho={ancho} />
          </svg>
        )}
      </div>
      <div className="leyenda">
        <span>
          <i className="clave-barra" />
          Metros del día
        </span>
        <span>
          <i className="clave-linea" />
          Promedio de 7 días
        </span>
      </div>
    </>
  )
}

type ConDuracion = CargaConRitmo & { minutos: number }

function Marca({ carga, x, y, elegida }: { carga: ConDuracion; x: number; y: number; elegida: boolean }) {
  const radio = elegida ? 7 : 5
  const clase = `${carga.lugar === 'aguas_abiertas' ? 'aguas' : 'pileta'} ${elegida ? 'elegida' : ''}`
  // Pileta: círculo. Aguas abiertas: rombo.
  return carga.lugar === 'aguas_abiertas' ? (
    <rect
      className={clase}
      x={x - radio}
      y={y - radio}
      width={radio * 2}
      height={radio * 2}
      transform={`rotate(45 ${x} ${y})`}
    />
  ) : (
    <circle className={clase} cx={x} cy={y} r={radio} />
  )
}

const segundosCada100 = (carga: ConDuracion) => (carga.minutos * 60 * 100) / carga.metros

// Un punto por carga con duración. El ritmo más rápido queda arriba.
function GraficoDeRitmo({ cargas, serie }: { cargas: ConDuracion[]; serie: Dia[] }) {
  const [caja, ancho] = useAncho()
  const [elegido, setElegido] = useState(cargas.length - 1)
  const carga = cargas[elegido]
  const anchoDia = (ancho - IZQUIERDA) / serie.length

  // Eje vertical: hasta seis marcas, en pasos redondos de segundos.
  const ritmos = cargas.map(segundosCada100)
  const minimo = Math.min(...ritmos)
  const maximo = Math.max(...ritmos)
  const paso = [5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600].find(
    (segundos) => (maximo - minimo) / segundos <= 4,
  )!
  const rapido = Math.floor(minimo / paso) * paso
  const lento = Math.max(Math.ceil(maximo / paso) * paso, rapido + paso)
  const marcas = []
  for (let segundos = rapido; segundos <= lento; segundos += paso) marcas.push(segundos)

  const puntos = cargas.map((c, i) => ({
    x: IZQUIERDA + (serie.findIndex((dia) => dia.fecha === c.fecha) + 0.5) * anchoDia,
    y: ARRIBA + ((ritmos[i] - rapido) / (lento - rapido)) * (BASE - ARRIBA),
  }))

  // Elige el punto más cercano al dedo o al cursor.
  function elegir(evento: PointerEvent<SVGSVGElement>) {
    const marco = evento.currentTarget.getBoundingClientRect()
    const distancia = (punto: { x: number; y: number }) =>
      Math.hypot(punto.x - (evento.clientX - marco.left), punto.y - (evento.clientY - marco.top))
    setElegido(puntos.reduce((cercano, punto, i) => (distancia(punto) < distancia(puntos[cercano]) ? i : cercano), 0))
  }

  return (
    <>
      <p role="status">
        <strong>{fechaCorta(carga.fecha, DIA_Y_MES)}</strong>: {numero(carga.metros)} m en {numero(carga.minutos)} min,{' '}
        {carga.lugar === 'aguas_abiertas' ? 'en aguas abiertas' : `en pileta de ${carga.largo_pileta} m`}. Ritmo:{' '}
        {ritmo(carga.metros, carga.minutos)} cada 100 m.
      </p>
      <div className="grafico" ref={caja}>
        {ancho > 0 && (
          <svg
            viewBox={`0 0 ${ancho} ${ALTO}`}
            height={ALTO}
            role="img"
            aria-label="Ritmo de cada carga, en minutos cada 100 metros. El ritmo más rápido está arriba."
            onPointerDown={elegir}
            onPointerMove={elegir}
          >
            <Guias
              marcas={marcas.map((segundos) => ({
                y: ARRIBA + ((segundos - rapido) / (lento - rapido)) * (BASE - ARRIBA),
                texto: ritmo(100, segundos / 60),
              }))}
              ancho={ancho}
            />
            {cargas.map((c, i) => i !== elegido && <Marca key={i} carga={c} {...puntos[i]} elegida={false} />)}
            {/* La carga elegida va última para quedar encima de las demás. */}
            <Marca carga={carga} {...puntos[elegido]} elegida />
            <Extremos serie={serie} ancho={ancho} />
          </svg>
        )}
      </div>
      <div className="leyenda">
        <span>
          <i className="clave-pileta" />
          Pileta
        </span>
        <span>
          <i className="clave-aguas" />
          Aguas abiertas
        </span>
        <span>Minutos cada 100 m. Arriba, lo más rápido.</span>
      </div>
    </>
  )
}

// Barras de las últimas 13 semanas. La mejor semana lleva amarillo, estrella y su número.
// La semana en curso lleva borde punteado y su número va abajo.
function GraficoPorSemana({ ultimas, mejor }: { ultimas: Semana[]; mejor: Semana }) {
  const [caja, ancho] = useAncho()
  const paso = ancho / 13
  const maximo = Math.max(1, ...ultimas.map((semana) => semana.metros))
  const alto = (metros: number) => (metros / maximo) * 136
  const laMejor = ultimas.findIndex((semana) => semana.semana === mejor.semana)
  const actual = ultimas[12]
  // Margen para que un número no se salga por un costado.
  const centro = (i: number) => Math.max(30, Math.min(ancho - 30, (i + 0.5) * paso))

  return (
    <>
      <div className="grafico" ref={caja}>
        {ancho > 0 && (
          <svg
            viewBox={`0 0 ${ancho} 184`}
            height={184}
            role="img"
            aria-label={`Metros de las últimas 13 semanas, de la más antigua a la semana en curso: ${ultimas
              .map((semana) => numero(semana.metros))
              .join(', ')}.${
              laMejor < 0
                ? ''
                : ` La mejor fue la del ${fechaCorta(mejor.semana, { day: 'numeric', month: 'long' })}, con ${numero(mejor.metros)}.`
            }`}
          >
            {ultimas.map((semana, i) => (
              <rect
                key={semana.semana}
                className={`${i === laMejor ? 'mejor' : 'semana'} ${i === 12 ? 'en-curso' : ''}`}
                x={i * paso + paso * 0.12}
                // La semana en curso se dibuja aunque todavía no tenga metros.
                y={160 - Math.max(alto(semana.metros), i === 12 ? 4 : 0)}
                width={paso * 0.76}
                height={Math.max(alto(semana.metros), i === 12 ? 4 : 0)}
                rx={3}
              />
            ))}
            {laMejor >= 0 && (
              <text className="valor" x={centro(laMejor)} y={153 - alto(mejor.metros)} textAnchor="middle">
                ★ {km(mejor.metros)} km
              </text>
            )}
            <text x={0} y={180}>
              {fechaCorta(ultimas[0].semana, { day: 'numeric', month: 'short' })}
            </text>
            {/* El número de la semana en curso va acá: sobre su barra pisa a las barras vecinas, que suelen ser más altas. */}
            <text className="valor" x={ancho} y={180} textAnchor="end">
              Esta semana: {km(actual.metros)} km
            </text>
          </svg>
        )}
      </div>
      <small>
        {laMejor < 0
          ? `La mejor semana, de ${numero(mejor.metros)} m, es anterior a estas 13.`
          : 'En amarillo y con estrella, la mejor semana.'}{' '}
        La última, con borde punteado, todavía está en curso.
      </small>
    </>
  )
}

// Medidas del calendario, en unidades del viewBox.
const CUADRO = 22
const CAL_IZQUIERDA = 22
const CAL_ARRIBA = 20

// Un cuadro por día de las últimas 13 semanas: una columna por semana, de lunes a domingo.
// `dias` son 91 días que terminan el domingo de la semana en curso. Los días futuros no llevan cuadro.
function Calendario({ dias, hoy }: { dias: Dia[]; hoy: string }) {
  const [elegido, setElegido] = useState(dias.findIndex((dia) => dia.fecha === hoy))
  const dia = dias[elegido]
  const ancho = CAL_IZQUIERDA + 13 * CUADRO
  const mes = (semana: number) => dias[semana * 7].fecha.slice(5, 7)

  function elegir(evento: PointerEvent<SVGSVGElement>) {
    const marco = evento.currentTarget.getBoundingClientRect()
    const escala = ancho / marco.width
    const columna = Math.floor(((evento.clientX - marco.left) * escala - CAL_IZQUIERDA) / CUADRO)
    const fila = Math.floor(((evento.clientY - marco.top) * escala - CAL_ARRIBA) / CUADRO)
    const i = columna * 7 + fila
    if (columna >= 0 && columna < 13 && fila >= 0 && fila < 7 && dias[i].fecha <= hoy) setElegido(i)
  }

  return (
    <>
      <p role="status">
        <strong>{fechaCorta(dia.fecha, DIA_Y_MES)}</strong>: {numero(dia.metros)} m.
      </p>
      <svg
        className="calendario"
        viewBox={`0 0 ${ancho} ${CAL_ARRIBA + 7 * CUADRO}`}
        role="img"
        aria-label="Calendario de las últimas 13 semanas. Un cuadro por día: más oscuro, más metros."
        onPointerDown={elegir}
        onPointerMove={elegir}
      >
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((letra, i) => (
          <text key={i} x={0} y={CAL_ARRIBA + 14 + i * CUADRO}>
            {letra}
          </text>
        ))}
        {/* Nombre del mes sobre la primera semana que empieza en ese mes. */}
        {Array.from(
          { length: 13 },
          (_, semana) =>
            (semana === 0 ? mes(1) === mes(0) : mes(semana) !== mes(semana - 1)) && (
              <text key={semana} x={CAL_IZQUIERDA + semana * CUADRO} y={12}>
                {fechaCorta(dias[semana * 7].fecha, { month: 'short' })}
              </text>
            ),
        )}
        {dias.map(
          (d, i) =>
            d.fecha <= hoy && (
              <rect
                key={d.fecha}
                className={`nivel${d.metros === 0 ? 0 : d.metros < 2000 ? 1 : d.metros < 3000 ? 2 : 3} ${
                  i === elegido ? 'elegido' : ''
                }`}
                x={CAL_IZQUIERDA + Math.floor(i / 7) * CUADRO}
                y={CAL_ARRIBA + (i % 7) * CUADRO}
                width={CUADRO - 4}
                height={CUADRO - 4}
                rx={4}
              />
            ),
        )}
      </svg>
      <div className="leyenda">
        <span>Menos</span>
        <span>
          <i className="nivel0" />
          <i className="nivel1" />
          <i className="nivel2" />
          <i className="nivel3" />
        </span>
        <span>Más metros</span>
      </div>
    </>
  )
}

// Número y nombre de cada logro, como se muestran en su tarjeta.
const TARJETAS: Record<Logro['id'], [string, string]> = {
  semana10: ['10 km', 'en una semana'],
  total100: ['100 km', 'en total'],
  total250: ['250 km', 'en total'],
  racha10: ['10', 'semanas de racha'],
  ganar: ['1.º', 'Ganar una semana'],
}

export default function MiEvolucion() {
  const ficha = useSesion().ficha!
  const [parametros, setParametros] = useSearchParams()
  // Sin `?ficha=`, la evolución es la de quien inició sesión.
  const fichaId = parametros.get('ficha') ?? ficha.id
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [periodo, setPeriodo] = useState(PERIODOS[0])

  // Lee los datos cada vez que se abre la sección o cambia el nadador.
  useEffect(() => {
    let vigente = true
    setEstado({ tipo: 'cargando' })

    async function leer(): Promise<Estado> {
      let nadadores: Nadador[] = []
      let zona: string | undefined
      if (ficha.club_id) {
        const [profesor, club] = await Promise.all([
          supabase.rpc('es_profesor', { club: ficha.club_id }),
          supabase.from('clubes').select('zona_horaria').eq('id', ficha.club_id).single(),
        ])
        if (profesor.error || club.error) return { tipo: 'error' }
        zona = club.data.zona_horaria
        if (profesor.data) {
          const fichas = await supabase
            .from('fichas')
            .select('id, nombre')
            .eq('club_id', ficha.club_id)
            .order('nombre')
          if (fichas.error) return { tipo: 'error' }
          nadadores = fichas.data
        }
      }
      // La evolución de otra ficha solo la ve un profesor de su club. No se piden sus cargas.
      if (fichaId !== ficha.id && !nadadores.some((nadador) => nadador.id === fichaId)) {
        return { tipo: 'denegado' }
      }
      // Los totales del club solo sirven para el logro de ganar una semana, que ve solo el propio nadador.
      const [cargas, totales] = await Promise.all([
        leerCargas(supabase, fichaId),
        fichaId === ficha.id && ficha.club_id
          ? leerTodo<Total>((desde, hasta) =>
              supabase
                .from('totales_semanales')
                .select('ficha_id, semana, metros')
                .eq('club_id', ficha.club_id)
                .order('semana')
                .order('ficha_id')
                .range(desde, hasta),
            )
          : [],
      ])
      // Hoy según la zona horaria del club. Sin club, según el dispositivo.
      return { tipo: 'listo', nadadores, cargas, totales, hoy: hoyEn(zona) }
    }

    leer().then(
      (nuevo) => vigente && setEstado(nuevo),
      () => vigente && setEstado({ tipo: 'error' }),
    )
    return () => {
      vigente = false
    }
  }, [ficha.id, ficha.club_id, fichaId])

  if (estado.tipo !== 'listo') {
    return (
      <>
        <h1>Mi evolución</h1>
        {estado.tipo === 'denegado' && (
          <MensajeError>
            Acceso denegado. La evolución de un nadador solo la ven ese nadador y los profesores de su club.
          </MensajeError>
        )}
        {estado.tipo === 'error' && <MensajeError>No se pudo leer la evolución. Probá de nuevo.</MensajeError>}
      </>
    )
  }

  const { nadadores, cargas, totales, hoy } = estado
  const propia = fichaId === ficha.id
  const nombre = nadadores.find((nadador) => nadador.id === fichaId)?.nombre

  const encabezado = (
    <div className="arriba">
      <h1>{propia ? 'Mi evolución' : `Evolución de ${nombre}`}</h1>
      {nadadores.length > 0 && (
        <select
          aria-label="Nadador"
          value={fichaId}
          onChange={(evento) =>
            setParametros(evento.target.value === ficha.id ? {} : { ficha: evento.target.value })
          }
        >
          {nadadores.map((nadador) => (
            <option key={nadador.id} value={nadador.id}>
              {nadador.id === ficha.id ? nombrePropio(nadador.nombre) : nadador.nombre}
            </option>
          ))}
        </select>
      )}
    </div>
  )

  if (cargas.length === 0) {
    return (
      <div className="evolucion">
        {encabezado}
        {propia ? (
          <EstadoVacio titulo="Todavía no cargaste metros">
            <Link to="/cargar">Cargá tus primeros metros</Link> para ver tu evolución.
          </EstadoVacio>
        ) : (
          <EstadoVacio titulo={`${nombre} todavía no tiene cargas`} />
        )}
      </div>
    )
  }

  const semana = lunesDe(hoy)
  const { ultimas, mejor } = metrosPorSemana(cargas, semana)
  const total = cargas.reduce((suma, carga) => suma + carga.metros, 0)
  const racha = rachas(cargas, semana).actual

  const serie = serieDiaria(cargas, hoy, periodo.dias)
  // Cargas del período con duración, de la más antigua a la más reciente.
  const conDuracion = cargas
    .filter((carga): carga is ConDuracion => carga.minutos !== null && carga.fecha >= serie[0].fecha && carga.fecha <= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

  const fechas = fechasDeLogros(cargas)
  const puesto = mejorPuesto(totales, ficha.id, semana)
  if (puesto?.posicion === 1) fechas.ganar = sumarDias(puesto.semana, 6)
  const añoActual = hoy.slice(0, 4)

  function textoDelLogro({ id, alcanzado, valor, meta }: Logro) {
    const fecha = fechas[id]
    if (alcanzado && fecha) {
      return fechaCorta(fecha, {
        day: 'numeric',
        month: 'long',
        ...(!fecha.startsWith(añoActual) && { year: 'numeric' }),
      })
    }
    if (id === 'ganar') {
      if (!ficha.club_id) return 'Necesitás un club para competir por el primer puesto'
      return puesto ? `Tu mejor puesto fue ${puesto.posicion}.º` : 'Todavía no cerraste una semana con metros en tu club'
    }
    if (id === 'racha10') return meta - valor === 1 ? 'Te falta 1 semana' : `Te faltan ${meta - valor} semanas`
    return `Te faltan ${km(meta - valor)} km${id === 'semana10' ? ' esta semana' : ''}`
  }

  const todos = logros(cargas, semana, semanasGanadas(totales, ficha.id, semana))

  return (
    <div className="evolucion">
      {encabezado}
      <section className="bloque destacado cifras">
        <div>
          <small>Total nadado</small>
          <span className="num">{km(total)} km</span>
        </div>
        <div>
          <small>Mejor semana</small>
          <span className="num">{numero(mejor!.metros)} m</span>
        </div>
        <div>
          <small>Racha</small>
          <span className="num">{racha} sem.</span>
        </div>
      </section>
      <section className="bloque">
        <div className="entre">
          <h2>Metros por día</h2>
          <div className="fila">
            {PERIODOS.map((opcion) => (
              <button
                key={opcion.dias}
                type="button"
                className="periodo"
                aria-pressed={opcion === periodo}
                onClick={() => setPeriodo(opcion)}
              >
                {opcion.nombre}
              </button>
            ))}
          </div>
        </div>
        <GraficoPorDia key={`${fichaId} ${periodo.dias}`} serie={serie} />
      </section>
      <section className="bloque">
        <div className="entre">
          <h2>Ritmo de cada carga</h2>
          {conDuracion.length > 0 && (
            <p>
              Promedio de {periodo.nombre}: <strong className="num">{ritmoPromedio(conDuracion)}</strong> cada 100 m
            </p>
          )}
        </div>
        {conDuracion.length > 0 ? (
          <GraficoDeRitmo key={`${fichaId} ${periodo.dias}`} cargas={conDuracion} serie={serie} />
        ) : (
          <p className="sin-ritmo">
            Ninguna carga de este período tiene duración. El ritmo se calcula con los metros y la duración de cada
            carga.
          </p>
        )}
      </section>
      <div className="par">
        <section className="bloque">
          <h2>Metros por semana</h2>
          <GraficoPorSemana ultimas={ultimas} mejor={mejor!} />
        </section>
        <section className="bloque">
          <h2>Qué días nadaste</h2>
          <Calendario key={fichaId} dias={serieDiaria(cargas, sumarDias(semana, 6), 91)} hoy={hoy} />
        </section>
      </div>
      {propia && (
        <section className="pila">
          <h2>Logros</h2>
          <div className="logros">
            {/* Primero los alcanzados. */}
            {[...todos.filter((logro) => logro.alcanzado), ...todos.filter((logro) => !logro.alcanzado)].map(
              (logro) => (
                <div key={logro.id} className={logro.alcanzado ? 'logro' : 'logro pendiente'}>
                  <span className="num">{TARJETAS[logro.id][0]}</span>
                  <strong>{TARJETAS[logro.id][1]}</strong>
                  <small>{textoDelLogro(logro)}</small>
                </div>
              ),
            )}
          </div>
        </section>
      )}
    </div>
  )
}
