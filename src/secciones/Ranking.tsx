import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { conPosiciones, semanaEnCurso, sumarDias } from '../semana'
import { Boton, EstadoVacio, MensajeError, Tabla } from '../ui'
import './Ranking.css'

type Fila = { ficha_id: string; nombre: string; metros: number; posicion: number }

function dia(fecha: string) {
  return new Date(fecha + 'T00:00:00Z').toLocaleDateString('es', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

function RankingDelClub({ clubId }: { clubId: string }) {
  // Semana en curso y primera semana con cargas del club: los límites del historial.
  const [limites, setLimites] = useState<{ primera: string; actual: string }>()
  const [semana, setSemana] = useState('')
  const [filas, setFilas] = useState<Fila[]>()
  const [error, setError] = useState(false)

  useEffect(() => {
    async function cargarLimites() {
      const [club, primera] = await Promise.all([
        supabase.from('clubes').select('zona_horaria').eq('id', clubId).single(),
        supabase.from('totales_semanales').select('semana').eq('club_id', clubId).order('semana').limit(1),
      ])
      if (club.error || primera.error) return setError(true)
      const actual = semanaEnCurso(club.data.zona_horaria)
      setLimites({ primera: primera.data[0]?.semana ?? actual, actual })
      setSemana(actual)
    }
    cargarLimites()
  }, [clubId])

  useEffect(() => {
    if (!semana) return
    let vigente = true
    setFilas(undefined)
    supabase
      .from('totales_semanales')
      .select('ficha_id, nombre, metros')
      .eq('club_id', clubId)
      .eq('semana', semana)
      .order('metros', { ascending: false })
      .order('nombre')
      .then(({ data, error }) => {
        if (!vigente) return
        if (error) return setError(true)
        setFilas(conPosiciones(data))
      })
    return () => {
      vigente = false
    }
  }, [clubId, semana])

  if (error) return <MensajeError>No se pudo cargar el ranking. Probá de nuevo.</MensajeError>
  if (!limites) return null

  const cerrada = semana < limites.actual
  const ganadores = filas?.filter((fila) => fila.posicion === 1) ?? []

  return (
    <div className="pila">
      <div className="semanas">
        <Boton
          secundario
          aria-label="Semana anterior"
          disabled={semana <= limites.primera}
          onClick={() => setSemana(sumarDias(semana, -7))}
        >
          ←
        </Boton>
        <div>
          <strong>
            {dia(semana)} al {dia(sumarDias(semana, 6))}
          </strong>
          <div>{cerrada ? 'Semana cerrada' : 'Semana en curso'}</div>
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
      {filas?.length === 0 && (
        <EstadoVacio titulo="Nadie cargó metros esta semana">
          El ranking aparece cuando alguien del club carga metros con fecha de esta semana.
        </EstadoVacio>
      )}
      {filas && filas.length > 0 && (
        <>
          {cerrada && (
            <p className="ganador">🏆 Nadó más: {ganadores.map((fila) => fila.nombre).join(', ')}</p>
          )}
          <Tabla
            columnas={['Posición', 'Nombre', 'Metros']}
            filas={filas.map((fila) => {
              const nombre = cerrada && fila.posicion === 1 ? <strong>{fila.nombre}</strong> : fila.nombre
              return [fila.posicion, nombre, `${fila.metros.toLocaleString('es')} m`]
            })}
          />
        </>
      )}
    </div>
  )
}

export default function Ranking() {
  const { ficha } = useSesion()
  return (
    <>
      <h1>Ranking</h1>
      {ficha!.club_id ? (
        <RankingDelClub clubId={ficha!.club_id} />
      ) : (
        <EstadoVacio titulo="El ranking es por club">
          Todavía no pertenecés a un club. Cuando te sumes a uno, vas a ver acá cuánto nadó cada integrante por
          semana.
        </EstadoVacio>
      )}
    </>
  )
}
