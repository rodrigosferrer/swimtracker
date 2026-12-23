import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, MensajeError } from './ui'
import { PedirEntrada } from './Pedidos'

// Primer ingreso de una persona sin club: elige club y profesor, crea un club o sigue sin club.
// Al enviar un pedido o cerrarla, la ficha guarda que la bienvenida ya se cerró.
export default function Bienvenida() {
  const { ficha, recargarFicha } = useSesion()
  const navegar = useNavigate()
  const [error, setError] = useState('')

  async function cerrar(destino: string) {
    setError('')
    const { error } = await supabase.from('fichas').update({ bienvenida_cerrada: true }).eq('id', ficha!.id)
    if (error) return setError('No se pudo guardar. Revisá tu conexión y probá de nuevo.')
    navegar(destino)
    await recargarFicha()
  }

  return (
    <main className="angosto bienvenida">
      <section className="bloque destacado">
        <strong className="marca">SwimTracker</strong>
        <h1>Hola, {ficha!.nombre}</h1>
        <p>Elegí tu club y tu profesor. Así tus metros suman al ranking del club.</p>
      </section>
      <section className="bloque">
        <h2>Tu club y tu profesor</h2>
        <PedirEntrada alEnviar={recargarFicha} />
      </section>
      <section className="bloque">
        <h2>¿Tu club no está?</h2>
        <p>
          Si un profesor te pasó un link de invitación, abrilo y entrás directo. También podés crear un club o
          seguir sin club. Sin club cargás metros igual, y después podés pedir entrar a un club desde Club.
        </p>
        {error && <MensajeError>{error}</MensajeError>}
        <div className="fila">
          <Boton secundario onClick={() => cerrar('/club')}>
            Crear un club
          </Boton>
          <Boton secundario onClick={() => cerrar('/')}>
            Seguir sin club
          </Boton>
        </div>
      </section>
    </main>
  )
}
