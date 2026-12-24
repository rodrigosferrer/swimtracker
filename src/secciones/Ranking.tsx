import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { leerTodo } from '../leerTodo'
import { conCambios, rankingDe, semanaEnCurso, sumarDias } from '../semana'
import { Boton, EstadoVacio, MensajeError, nombrePropio } from '../ui'
import './Ranking.css'

type Total = { ficha_id: string; nombre: string; semana: string; metros: number }
// `actual` es la semana en curso del club. `totales` son todos sus totales semanales.
type Datos = { club: string; actual: string; totales: Total[] }

const numero = (n: number) => n.toLocaleString('es-AR')

function dia(fecha: string, mes: 'long' | 'short' = 'long') {
  return new Date(fecha + 'T00:00:00Z').toLocaleDateString('es', {
    day: 'numeric',
    month: mes,
    timeZone: 'UTC',
  })
}

function Cambio({ cambio }: { cambio: number | null }) {
  if (cambio === null) return <span className="cambio">nuevo</span>
  if (cambio > 0) return <span className="cambio sube">▲ sube {cambio}</span>
  if (cambio < 0) return <span className="cambio baja">▼ baja {-cambio}</span>
  return <span className="cambio">= igual</span>
}

// Puesto de una persona en 8 semanas seguidas. La última es la semana en curso.
// Una semana sin `posicion` deja un hueco en la línea.
function LineaDePuestos({ puntos }: { puntos: { semana: string; posicion?: number }[] }) {
  const maximo = Math.max(3, ...puntos.map((punto) => punto.posicion ?? 0))
  const paso = Math.ceil(maximo / 7)
  const x = (i: number) => 34 + (i * 268) / 7
  const y = (posicion: number) => 18 + ((posicion - 1) * 144) / (maximo - 1)
  const puestos = puntos.map((punto) => punto.posicion ?? 'sin cargas')
  const marcas = []
  for (let posicion = 1; posicion <= maximo; posicion += paso) marcas.push(posicion)

  return (
    <svg
      className="puestos"
      viewBox="0 0 320 196"
      role="img"
      aria-label={`Puesto en las últimas ocho semanas: ${puestos.slice(0, 7).join(', ')} y, en la semana en curso, ${puestos[7]}.`}
    >
      {marcas.map((posicion) => (
        <g key={posicion}>
          <line
            className="guia"
            x1="28"
            x2="320"
            y1={y(posicion)}
            y2={y(posicion)}
            strokeDasharray={posicion === 1 ? undefined : '3 4'}
          />
          <text x="0" y={y(posicion) + 4}>
            {posicion}.º
          </text>
        </g>
      ))}
      {puntos.map((punto, i) => {
        const anterior = puntos[i - 1]?.posicion
        return (
          <g key={punto.semana}>
            {anterior && punto.posicion && (
              <line
                x1={x(i - 1)}
                y1={y(anterior)}
                x2={x(i)}
                y2={y(punto.posicion)}
                strokeDasharray={i === 7 ? '4 5' : undefined}
              />
            )}
            <text x={x(i)} y="190" textAnchor="middle">
              {i === 0 || punto.semana.slice(8) <= '07' ? dia(punto.semana, 'short') : Number(punto.semana.slice(8))}
            </text>
          </g>
        )
      })}
      {puntos.map(
        (punto, i) =>
          punto.posicion && (
            <circle
              key={punto.semana}
              className={i === 7 ? 'actual' : undefined}
              cx={x(i)}
              cy={y(punto.posicion)}
              r="6"
            />
          ),
      )}
    </svg>
  )
}

function RankingDelClub({ clubId, fichaId }: { clubId: string; fichaId: string }) {
  const [datos, setDatos] = useState<Datos | 'error'>()
  const [semana, setSemana] = useState('')

  useEffect(() => {
    let vigente = true
    async function leer() {
      const [club, totales] = await Promise.all([
        supabase.from('clubes').select('nombre, zona_horaria').eq('id', clubId).single(),
        leerTodo<Total>((desde, hasta) =>
          supabase
            .from('totales_semanales')
            .select('ficha_id, nombre, semana, metros')
            .eq('club_id', clubId)
            .order('semana')
            .order('ficha_id')
            .range(desde, hasta),
        ),
      ])
      if (club.error) throw club.error
      return { club: club.data.nombre, actual: semanaEnCurso(club.data.zona_horaria), totales }
    }
    leer().then(
      (nuevos) => {
        if (!vigente) return
        setDatos(nuevos)
        setSemana(nuevos.actual)
      },
      () => vigente && setDatos('error'),
    )
    return () => {
      vigente = false
    }
  }, [clubId])

  if (!datos) return <h1>Ranking</h1>
  if (datos === 'error') {
    return (
      <>
        <h1>Ranking</h1>
        <MensajeError>No se pudo cargar el ranking. Probá de nuevo.</MensajeError>
      </>
    )
  }

  const { club, actual, totales } = datos
  // Primera semana con cargas del club: el límite del historial.
  const primera = totales[0]?.semana ?? actual
  const cerrada = semana < actual
  const domingo = sumarDias(semana, 6)
  const filas = conCambios(rankingDe(totales, semana), rankingDe(totales, sumarDias(semana, -7)))
  const propio = (fila: { ficha_id: string }) => fila.ficha_id === fichaId

  const yo = filas.find(propio)
  // Quien tiene arriba: la persona más cercana con los mismos metros o más.
  const arriba = yo && filas.filter((fila) => fila !== yo && fila.metros >= yo.metros).at(-1)
  const abajo = yo && filas.find((fila) => fila.metros < yo.metros)

  const puntos = Array.from({ length: 8 }, (_, i) => {
    const deLaSemana = sumarDias(actual, (i - 7) * 7)
    return { semana: deLaSemana, posicion: rankingDe(totales, deLaSemana).find(propio)?.posicion }
  })

  return (
    <>
      <h1>Ranking de {club}</h1>
      <div className="semanas">
        <Boton
          secundario
          aria-label="Semana anterior"
          disabled={semana <= primera}
          onClick={() => setSemana(sumarDias(semana, -7))}
        >
          ←
        </Boton>
        <div>
          <h2>
            {semana.slice(0, 7) === domingo.slice(0, 7) ? Number(semana.slice(8)) : dia(semana)} al {dia(domingo)}
          </h2>
          <small>{cerrada ? 'Semana cerrada' : 'En curso. Cierra el domingo a las 23:59'}</small>
        </div>
        <Boton
          secundario
          aria-label="Semana siguiente"
          disabled={!cerrada}
          onClick={() => setSemana(sumarDias(semana, 7))}
        >
          →
        </Boton>
      </div>
      <div className="ranking">
        <div className="pila">
          {filas.length === 0 && (
            <EstadoVacio titulo="Nadie cargó metros esta semana">
              El ranking aparece cuando alguien del club carga metros con fecha de esta semana.
            </EstadoVacio>
          )}
          {cerrada && filas.length > 0 && (
            <section className="bloque destacado podio" aria-label="Podio">
              {[1, 2, 3].map((puesto) => {
                const escalon = filas.filter((fila) => fila.posicion === puesto)
                if (escalon.length === 0) return null
                return (
                  <div key={puesto} className={`p${puesto} ${escalon.some(propio) ? 'yo' : ''}`}>
                    {escalon.map((fila) =>
                      propio(fila) ? (
                        <strong key={fila.ficha_id}>
                          <span className="largo">{nombrePropio(fila.nombre)}</span>
                          <span className="corto">{nombrePropio(fila.nombre, true)}</span>
                        </strong>
                      ) : (
                        <strong key={fila.ficha_id}>{fila.nombre}</strong>
                      ),
                    )}
                    <small>{numero(escalon[0].metros)} m</small>
                    <span className="num cajon">{puesto}</span>
                  </div>
                )
              })}
            </section>
          )}
          {filas.length > 0 && (
            <section className="pileta" aria-label="Metros por nadador">
              {filas.map((fila) => (
                <div
                  key={fila.ficha_id}
                  className={`andarivel ${propio(fila) ? 'yo' : ''} ${fila.posicion === 1 ? 'primero' : ''}`}
                >
                  <span className="num puesto">{fila.posicion}</span>
                  <span>
                    <strong>{propio(fila) ? nombrePropio(fila.nombre) : fila.nombre}</strong>{' '}
                    <Cambio cambio={fila.cambio} />
                  </span>
                  <span className="num metros">{numero(fila.metros)} m</span>
                  <i className="barra" style={{ width: `${(fila.metros / filas[0].metros) * 100}%` }} />
                </div>
              ))}
            </section>
          )}
        </div>
        <div className="pila">
          {!cerrada && (
            <section className="bloque">
              {!yo ? (
                <>
                  <h2>Entrá en la carrera</h2>
                  <p>Todavía no cargaste metros esta semana. Cargá para aparecer en el ranking.</p>
                </>
              ) : arriba ? (
                <>
                  <h2>Para pasar a {arriba.nombre}</h2>
                  <p className="num grande">{numero(arriba.metros - yo.metros + 1)} m</p>
                  {abajo && (
                    <small>
                      {abajo.nombre} te sigue a {numero(yo.metros - abajo.metros)} m.
                    </small>
                  )}
                </>
              ) : abajo ? (
                <>
                  <h2>Tu ventaja sobre {abajo.nombre}</h2>
                  <p className="num grande">{numero(yo.metros - abajo.metros)} m</p>
                  <small>Vas en el primer puesto.</small>
                </>
              ) : (
                <>
                  <h2>Vas en el primer puesto</h2>
                  <p>Nadie más cargó metros esta semana.</p>
                </>
              )}
              <Link className="boton" to="/cargar">
                Cargar metros
              </Link>
            </section>
          )}
          <section className="bloque">
            <h2>Tu puesto, semana a semana</h2>
            {puntos.some((punto) => punto.posicion) ? (
              <>
                <LineaDePuestos puntos={puntos} />
                <small>El último punto es la semana en curso: todavía puede cambiar.</small>
              </>
            ) : (
              <p>No tenés cargas en las últimas 8 semanas. Tu puesto aparece cuando cargás metros.</p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

export default function Ranking() {
  const { ficha } = useSesion()
  return ficha!.club_id ? (
    <RankingDelClub clubId={ficha!.club_id} fichaId={ficha!.id} />
  ) : (
    <>
      <h1>Ranking</h1>
      <EstadoVacio titulo="El ranking es por club">
        Todavía no pertenecés a un club. Cuando te sumes a uno, vas a ver acá cuánto nadó cada integrante por
        semana.
      </EstadoVacio>
    </>
  )
}
