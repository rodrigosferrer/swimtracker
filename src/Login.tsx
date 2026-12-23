import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, MensajeError } from './ui'

// Cuentas de supabase/seed.sql.
const PERSONAS_DE_EJEMPLO = [
  ['ana', 'Ana (administradora de Delfines)'],
  ['pablo', 'Pablo (profesor de Delfines)'],
  ['nico', 'Nico (nadador de Delfines)'],
  ['bruno', 'Bruno (administrador de Tiburones)'],
  ['carla', 'Carla (nadadora de Tiburones)'],
  ['lucia', 'Lucía (sin club)'],
]

export default function Login() {
  const { sesion } = useSesion()
  const [error, setError] = useState('')

  if (sesion === undefined) return null
  if (sesion) return <Navigate to={sessionStorage.getItem('volver') ?? '/'} replace />

  async function entrarConGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/login` },
    })
    if (error) setError('No se pudo iniciar sesión con Google. Probá de nuevo.')
  }

  async function entrarComo(persona: string) {
    const { error } = await supabase.auth.signInWithPassword({
      email: `${persona}@ejemplo.test`,
      password: 'swimtracker',
    })
    if (error) setError('No se pudo entrar. Revisá que la base local tenga los datos de ejemplo.')
  }

  return (
    <main className="pila">
      <h1>SwimTracker</h1>
      <p>Registrá los metros que nadás.</p>
      {error && <MensajeError>{error}</MensajeError>}
      <Boton onClick={entrarConGoogle}>Entrar con Google</Boton>
      {/* Acceso sin Google: solo existe en desarrollo local. */}
      {import.meta.env.DEV && (
        <>
          <p>Entrar como persona de ejemplo:</p>
          {PERSONAS_DE_EJEMPLO.map(([persona, descripcion]) => (
            <Boton key={persona} secundario onClick={() => entrarComo(persona)}>
              {descripcion}
            </Boton>
          ))}
        </>
      )}
    </main>
  )
}
