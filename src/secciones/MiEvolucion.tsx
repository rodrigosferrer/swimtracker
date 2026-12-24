import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { serieDiaria, type Dia } from '../evolucion'
import { Boton, EstadoVacio, MensajeError } from '../ui'
import './MiEvolucion.css'

const PERIODOS = [
  { nombre: '1 mes', dias: 30 },
  { nombre: '3 meses', dias: 90 },
  { nombre: '1 año', dias: 365 },
]

type Nadador = { id: string; nombre: string }

type Estado =
  | { tipo: 'cargando' | 'denegado' | 'error' }
  | {
      tipo: 'listo'
      // Fichas del club. Vacío si quien mira no es profesor.
      nadadores: Nadador[]
      cargas: { fecha: string; metros: number }[]
      hoy: string
    }

const numero = (n: number) => n.toLocaleString('es-AR')

function fechaCorta(fecha: string, opciones: Intl.DateTimeFormatOptions) {
  return new Date(`${fecha}T00:00:00Z`).toLocaleDateString('es-AR', { ...opciones, timeZone: 'UTC' })
}

// Medidas del gráfico, en unidades del viewBox.
const ANCHO = 360
const ALTO = 200
const IZQUIERDA = 40
const DERECHA = 8
const ARRIBA = 8
const ABAJO = 22

// Barras: metros de cada día. Línea: promedio de 7 días. Ambas comparten el eje.
function Grafico({ serie }: { serie: Dia[] }) {
  const [elegido, setElegido] = useState(serie.length - 1)
  const dia = serie[Math.min(elegido, serie.length - 1)]

  const anchoDia = (ANCHO - IZQUIERDA - DERECHA) / serie.length
  const anchoBarra = anchoDia >= 4 ? anchoDia - 2 : anchoDia >= 2 ? anchoDia - 1 : anchoDia
  const base = ALTO - ABAJO

  // Eje vertical: tres o cuatro marcas en números redondos.
  const maximo = Math.max(...serie.map((d) => Math.max(d.metros, d.promedio))) || 1000
  const potencia = 10 ** Math.floor(Math.log10(maximo / 4))
  const paso = [1, 2, 5, 10].find((m) => m * potencia >= maximo / 4)! * potencia
  const tope = Math.ceil(maximo / paso) * paso
  const y = (metros: number) => base - (metros / tope) * (base - ARRIBA)
  const centro = (i: number) => IZQUIERDA + (i + 0.5) * anchoDia

  const marcas = []
  for (let metros = 0; metros <= tope; metros += paso) marcas.push(metros)

  function elegir(evento: PointerEvent<SVGSVGElement>) {
    const caja = evento.currentTarget.getBoundingClientRect()
    const x = ((evento.clientX - caja.left) / caja.width) * ANCHO
    const i = Math.floor((x - IZQUIERDA) / anchoDia)
    setElegido(Math.max(0, Math.min(serie.length - 1, i)))
  }

  const etiqueta: Intl.DateTimeFormatOptions =
    serie.length > 90 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }

  return (
    <div className="grafico">
      {/* Detalle del día elegido. También es la leyenda: barra para los metros, línea para el promedio. */}
      <p className="detalle" role="status">
        <strong>
          {fechaCorta(dia.fecha, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </strong>
        <span>
          <i className="clave-barra" />
          Metros del día: <b>{numero(dia.metros)}</b>
        </span>
        <span>
          <i className="clave-linea" />
          Promedio de 7 días: <b>{numero(dia.promedio)}</b> por día
        </span>
      </p>
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        role="img"
        aria-label="Metros por día en barras y promedio de 7 días en línea"
        onPointerDown={elegir}
        onPointerMove={elegir}
      >
        {marcas.map((metros) => (
          <g key={metros}>
            <line className="guia" x1={IZQUIERDA} x2={ANCHO - DERECHA} y1={y(metros)} y2={y(metros)} />
            <text x={IZQUIERDA - 6} y={y(metros) + 3.5} textAnchor="end">
              {numero(metros)}
            </text>
          </g>
        ))}
        <line className="cursor" x1={centro(elegido)} x2={centro(elegido)} y1={ARRIBA} y2={base} />
        {serie.map(
          (d, i) =>
            d.metros > 0 && (
              <rect
                key={d.fecha}
                className={i === elegido ? 'barra elegida' : 'barra'}
                x={centro(i) - anchoBarra / 2}
                y={y(d.metros)}
                width={anchoBarra}
                height={base - y(d.metros)}
              />
            ),
        )}
        <polyline className="promedio" points={serie.map((d, i) => `${centro(i)},${y(d.promedio)}`).join(' ')} />
        <circle className="punto" cx={centro(elegido)} cy={y(dia.promedio)} r={4} />
        <text x={IZQUIERDA} y={ALTO - 6}>
          {fechaCorta(serie[0].fecha, etiqueta)}
        </text>
        <text x={ANCHO - DERECHA} y={ALTO - 6} textAnchor="end">
          {fechaCorta(serie[serie.length - 1].fecha, etiqueta)}
        </text>
      </svg>
    </div>
  )
}

export default function MiEvolucion() {
  const ficha = useSesion().ficha!
  const [parametros, setParametros] = useSearchParams()
  // Sin `?ficha=`, la evolución es la de quien inició sesión.
  const fichaId = parametros.get('ficha') ?? ficha.id
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [dias, setDias] = useState(PERIODOS[0].dias)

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
      // La base devuelve hasta 1.000 cargas: se piden las más recientes.
      const cargas = await supabase
        .from('cargas')
        .select('fecha, metros')
        .eq('ficha_id', fichaId)
        .order('fecha', { ascending: false })
      if (cargas.error) return { tipo: 'error' }
      // Hoy según la zona horaria del club. Sin club, según el dispositivo.
      const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(new Date())
      return { tipo: 'listo', nadadores, cargas: cargas.data, hoy }
    }

    leer().then((nuevo) => {
      if (vigente) setEstado(nuevo)
    })
    return () => {
      vigente = false
    }
  }, [ficha.id, ficha.club_id, fichaId])

  const serie = useMemo(
    () => (estado.tipo === 'listo' ? serieDiaria(estado.cargas, estado.hoy, dias) : []),
    [estado, dias],
  )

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

  const propia = fichaId === ficha.id
  const nombre = estado.nadadores.find((nadador) => nadador.id === fichaId)?.nombre

  return (
    <div className="pila">
      <h1>{propia ? 'Mi evolución' : `Evolución de ${nombre}`}</h1>
      {estado.nadadores.length > 0 && (
        <label className="campo">
          Nadador
          <select
            value={fichaId}
            onChange={(evento) =>
              setParametros(evento.target.value === ficha.id ? {} : { ficha: evento.target.value })
            }
          >
            {estado.nadadores.map((nadador) => (
              <option key={nadador.id} value={nadador.id}>
                {nadador.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      {estado.cargas.length === 0 ? (
        propia ? (
          <EstadoVacio titulo="Todavía no cargaste metros">
            <Link to="/cargar">Cargá tus primeros metros</Link> para ver tu evolución.
          </EstadoVacio>
        ) : (
          <EstadoVacio titulo={`${nombre} todavía no tiene cargas`} />
        )
      ) : (
        <>
          <div className="periodos">
            {PERIODOS.map((periodo) => (
              <Boton
                key={periodo.dias}
                secundario={periodo.dias !== dias}
                aria-pressed={periodo.dias === dias}
                onClick={() => setDias(periodo.dias)}
              >
                {periodo.nombre}
              </Boton>
            ))}
          </div>
          <Grafico key={`${fichaId} ${dias}`} serie={serie} />
        </>
      )}
    </div>
  )
}
