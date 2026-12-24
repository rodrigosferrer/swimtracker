import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, MensajeError } from './ui'
import { ElegirProfesor } from './Pedidos'

// Mensaje para cada resultado de las funciones `unirse_al_club` y `vincular_ficha`.
const MENSAJES: Record<string, Record<string, string>> = {
  unirse_al_club: {
    anulado:
      'Este link de invitación fue anulado o no existe. Pedile un link nuevo a un profesor del club.',
    otro_club:
      'Ya pertenecés a otro club. Primero salí de tu club actual desde la sección Club. Después abrí este link de nuevo.',
  },
  vincular_ficha: {
    anulado:
      'Este link de vinculación fue anulado o no existe. Pedile un link nuevo a un profesor del club.',
    usado:
      'Este link de vinculación ya se usó. Cada link sirve una sola vez. Si la ficha es tuya, entrá con la cuenta que usaste esa vez.',
    otro_club:
      'Pertenecés a otro club, así que no podés vincular esta ficha. Primero salí de tu club actual desde la sección Club. Después abrí este link de nuevo.',
  },
}

// Pantalla que abre un link de invitación o de vinculación.
export default function AbrirLink({ funcion }: { funcion: 'unirse_al_club' | 'vincular_ficha' }) {
  const { token } = useParams()
  const { recargarFicha } = useSesion()
  const navegar = useNavigate()
  const [error, setError] = useState('')
  const [unido, setUnido] = useState(false)
  const irAClub = () => navegar('/club', { replace: true })

  useEffect(() => {
    supabase.rpc(funcion, { link: token }).then(async ({ data, error }) => {
      if (error) return setError('No se pudo abrir el link. Probá de nuevo.')
      if (data !== 'ok') return setError(MENSAJES[funcion][data])
      await recargarFicha()
      setUnido(true)
    })
  }, [funcion, token])

  // El link ya dio entrada al club. Elegir profesor es opcional.
  if (unido) {
    return (
      <div className="pila angosto">
        <h1>Ya estás en el club</h1>
        <section className="bloque">
          <p>Si querés, elegí a tu profesor. Podés elegirlo o cambiarlo después desde Perfil.</p>
          <ElegirProfesor alElegir={irAClub} />
        </section>
        <Boton secundario onClick={irAClub}>
          Saltear este paso
        </Boton>
      </div>
    )
  }

  return (
    <>
      <h1>Club</h1>
      {error ? <MensajeError>{error}</MensajeError> : <p>Abriendo el link…</p>}
    </>
  )
}
