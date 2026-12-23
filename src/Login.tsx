import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, MensajeError } from './ui'
import './Login.css'

// Cuentas de supabase/seed.sql.
const PERSONAS_DE_EJEMPLO = [
  ['ana', 'Ana (administradora de Delfines)'],
  ['pablo', 'Pablo (profesor de Delfines)'],
  ['nico', 'Nico (nadador de Delfines)'],
  ['bruno', 'Bruno (administrador de Tiburones)'],
  ['carla', 'Carla (nadadora de Tiburones)'],
  ['lucia', 'Lucía (sin club, primer ingreso)'],
  ['marcos', 'Marcos (pedido pendiente en Delfines)'],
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
    <div className="entrar">
      {/* Una pileta vista desde arriba: seis carriles, cada uno con un nadador que avanza. */}
      <div className="carriles" aria-hidden="true">
        {[18, 34, 26, 52, 40, 12].map((avance, i) => (
          <i key={i} className={i === 3 ? 'yo' : undefined}>
            <b style={{ width: `${avance}%` }} />
          </i>
        ))}
      </div>
      <main>
        <strong className="marca">SwimTracker</strong>
        <h1>Cada metro cuenta para tu club</h1>
        <div className="pie">
          <p>Cargá lo que nadás, mirá cómo mejorás y peleá el primer puesto cada semana.</p>
          {error && <MensajeError>{error}</MensajeError>}
          <Boton onClick={entrarConGoogle}>Entrar con Google</Boton>
          <small>Si tu profesor te pasó un link, abrilo y entrás directo a tu club.</small>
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
        </div>
      </main>
    </div>
  )
}
