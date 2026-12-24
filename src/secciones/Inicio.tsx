import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useSesion, type Ficha } from '../sesion'
import { hoyEn } from '../cargas'
import { serieDiaria } from '../evolucion'
import { leerTodo } from '../leerTodo'
import { logros, proximoLogro, rachas, semanasGanadas, type Carga, type Logro } from '../progreso'
import { conPosiciones, lunesDe, sumarDias } from '../semana'
import { Boton, EstadoVacio, GraficoDeBarras, MensajeError, nombrePropio } from '../ui'
import './Inicio.css'

const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

type Total = { ficha_id: string; nombre: string; semana: string; metros: number }
type Datos = {
  // Sin club: undefined.
  club?: string
  hoy: string
  cargas: Carga[]
  // Totales semanales del club actual. Sin club: vacío.
  totales: Total[]
}

const numero = (n: number) => n.toLocaleString('es-AR')
const km = (metros: number) => (metros / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })
const suma = (dias: { metros: number }[]) => dias.reduce((total, dia) => total + dia.metros, 0)

// Lee todas las cargas de la ficha y todos los totales de su club, aunque pasen de 1.000 filas.
async function leer(ficha: Ficha): Promise<Datos> {
  const cargas = leerTodo<Carga>((desde, hasta) =>
    supabase.from('cargas').select('fecha, metros').eq('ficha_id', ficha.id).order('id').range(desde, hasta),
  )
  if (!ficha.club_id) return { hoy: hoyEn(), cargas: await cargas, totales: [] }
  const totales = leerTodo<Total>((desde, hasta) =>
    supabase
      .from('totales_semanales')
      .select('ficha_id, nombre, semana, metros')
      .eq('club_id', ficha.club_id)
      .order('semana')
      .order('ficha_id')
      .range(desde, hasta),
  )
  const [club, lasCargas, losTotales] = await Promise.all([
    supabase.from('clubes').select('nombre, zona_horaria').eq('id', ficha.club_id).single(),
    cargas,
    totales,
  ])
  if (club.error) throw club.error
  return {
    club: club.data.nombre,
    hoy: hoyEn(club.data.zona_horaria),
    cargas: lasCargas,
    totales: losTotales,
  }
}

function textoDelLogro({ id, valor, meta }: Logro) {
  if (id === 'ganar') return 'Quedá en el primer puesto de tu club en una semana cerrada.'
  if (id === 'racha10') {
    return `Llevás ${valor} ${valor === 1 ? 'semana seguida' : 'semanas seguidas'}. Te faltan ${meta - valor}.`
  }
  return `Llevás ${km(valor)} km${id === 'semana10' ? ' esta semana' : ''}. Te faltan ${km(meta - valor)}.`
}

export default function Inicio() {
  const ficha = useSesion().ficha!
  const [datos, setDatos] = useState<Datos | 'error'>()
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    setDatos(undefined)
    leer(ficha).then(
      (nuevos) => vigente && setDatos(nuevos),
      () => vigente && setDatos('error'),
    )
    return () => {
      vigente = false
    }
  }, [ficha.id, ficha.club_id, intento])

  const titulo = <h1>Hola, {ficha.nombre}</h1>
  if (!datos) return titulo
  if (datos === 'error') {
    return (
      <>
        {titulo}
        <MensajeError>No se pudieron leer tus datos. Revisá la conexión y probá de nuevo.</MensajeError>
        <Boton onClick={() => setIntento(intento + 1)}>Reintentar</Boton>
      </>
    )
  }

  const { club, hoy, cargas, totales } = datos
  const sinClub = !club && (
    <section className="bloque">
      <h2>Sumate a un club</h2>
      <p>
        Para competir por el primer puesto, abrí el link de invitación que comparte el profesor de un club.
        También podés crear un club nuevo.
      </p>
      <Link className="boton secundario" to="/club">
        Ir a Club
      </Link>
    </section>
  )

  if (cargas.length === 0) {
    return (
      <>
        {titulo}
        <EstadoVacio titulo="Todavía no cargaste metros">
          Cargá lo que nadaste hoy y empezá tu racha. Acá vas a ver tu semana, tu puesto y tus logros.
        </EstadoVacio>
        <Link className="boton" to="/cargar">
          Cargar mis primeros metros
        </Link>
        {sinClub}
      </>
    )
  }

  const semana = lunesDe(hoy)
  const diaDeHoy = DIAS.findIndex((_, i) => sumarDias(semana, i) === hoy)
  // Catorce días: la semana pasada y la semana en curso, de lunes a domingo.
  const dias = serieDiaria(cargas, sumarDias(semana, 6), 14)
  const pasada = dias.slice(0, 7)
  const actual = dias.slice(7)
  const metros = suma(actual)
  const diferencia = metros - suma(pasada.slice(0, diaDeHoy + 1))

  const puestos = conPosiciones(
    totales
      .filter((total) => total.semana === semana)
      .sort((a, b) => b.metros - a.metros || a.nombre.localeCompare(b.nombre, 'es')),
  )
  const mio = puestos.findIndex((puesto) => puesto.ficha_id === ficha.id)
  const yo = puestos[mio]
  // Puesto superior: la persona más cercana con más metros.
  const superior = yo && puestos.filter((puesto) => puesto.metros > yo.metros).at(-1)

  const racha = rachas(cargas, semana).actual
  const conCarga = new Set(cargas.map((carga) => lunesDe(carga.fecha)))
  const proximo = proximoLogro(logros(cargas, semana, semanasGanadas(totales, ficha.id, semana)))

  const lista = (serie: typeof dias) =>
    serie
      .map((dia, i) => dia.metros > 0 && `${DIAS[i]} ${numero(dia.metros)}`)
      .filter(Boolean)
      .join(', ') || 'sin cargas'

  return (
    <>
      {titulo}
      <div className="inicio">
        <section className="bloque destacado semana">
          <div>
            <h2>Esta semana nadaste</h2>
            <p className="num total">
              {numero(metros)}
              <span>m</span>
            </p>
          </div>
          {yo && (
            <p>
              Vas{' '}
              <strong>
                {yo.posicion}.º en {club}
              </strong>
              . {superior && `${superior.nombre} te lleva ${numero(superior.metros - yo.metros)} m. `}
              <Link to="/ranking">Ver la carrera</Link>
            </p>
          )}
          <GraficoDeBarras
            descripcion={`Metros por día. Esta semana: ${lista(actual)}. Semana pasada: ${lista(pasada)}.`}
            barras={actual.map((dia, i) => ({
              etiqueta: i === diaDeHoy ? 'Hoy' : DIAS[i][0].toUpperCase() + DIAS[i].slice(1, 3),
              valor: dia.metros || null,
              detras: pasada[i].metros,
              actual: i === diaDeHoy,
            }))}
          />
          <div className="leyenda">
            <span>
              <i className="yo" />
              Esta semana
            </span>
            <span>
              <i />
              Semana pasada
            </span>
          </div>
          <p>
            {diferencia === 0 ? (
              <strong>Igual</strong>
            ) : (
              <strong>
                {numero(Math.abs(diferencia))} m {diferencia > 0 ? 'más' : 'menos'}
              </strong>
            )}{' '}
            que el {DIAS[diaDeHoy]} pasado a esta altura.
          </p>
          <Link className="boton" to="/cargar">
            Cargar metros
          </Link>
        </section>
        <div className="pila lateral">
          {sinClub}
          {club && (
            <section className="bloque">
              <div className="entre">
                <h2>Tu puesto</h2>
                <small>Cierra el domingo</small>
              </div>
              {yo ? (
                <div className="puestos">
                  {puestos.slice(Math.max(0, mio - 1), mio + 2).map((puesto) => (
                    <div key={puesto.ficha_id} className={puesto === yo ? 'yo' : undefined}>
                      <span className="num">{puesto.posicion}</span>
                      <span>{puesto === yo ? nombrePropio(puesto.nombre) : puesto.nombre}</span>
                      <span className="num">{numero(puesto.metros)} m</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p>Todavía no cargaste metros en {club} esta semana. Cargá para entrar en la carrera.</p>
              )}
            </section>
          )}
          <section className="bloque">
            <h2>Racha</h2>
            <p>
              <span className="num grande">{racha}</span>{' '}
              {racha === 1 ? 'semana seguida nadando' : 'semanas seguidas nadando'}
            </p>
            {/* Las últimas 13 semanas. La última es la semana en curso. */}
            <div className="racha" aria-hidden="true">
              {Array.from({ length: 13 }, (_, i) => {
                const hecha = conCarga.has(sumarDias(semana, (i - 12) * 7))
                return <i key={i} className={`${hecha ? 'hecha' : ''} ${i === 12 ? 'actual' : ''}`} />
              })}
            </div>
            <small>Una carga por semana alcanza para mantenerla.</small>
          </section>
          {proximo && (
            <section className="bloque">
              <h2>Próximo logro: {proximo.titulo}</h2>
              <div className="avance">
                <i style={{ width: `${(proximo.valor / proximo.meta) * 100}%` }} />
              </div>
              <small>{textoDelLogro(proximo)}</small>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
