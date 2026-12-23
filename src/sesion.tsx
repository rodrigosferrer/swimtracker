import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Ficha = {
  id: string
  nombre: string
  club_id: string | null
  // Cuenta del profesor que eligió la persona.
  profesor_id: string | null
  bienvenida_cerrada: boolean
}

type Sesion = {
  // undefined: todavía no se sabe si hay sesión.
  sesion: Session | null | undefined
  // Ficha de la cuenta que inició sesión.
  ficha: Ficha | null
  // La última lectura de la ficha falló.
  errorDeFicha: boolean
  recargarFicha: () => Promise<void>
  // Lee la ficha otra vez y la devuelve. Si la lectura falla, queda la ficha anterior, sin error.
  refrescarFicha: () => Promise<Ficha | null>
}

const Contexto = createContext<Sesion | null>(null)

export function ProveedorDeSesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined)
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [errorDeFicha, setErrorDeFicha] = useState(false)
  const cuentaId = sesion?.user.id

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, nueva) => setSesion(nueva))
    return () => data.subscription.unsubscribe()
  }, [])

  async function recargarFicha() {
    setErrorDeFicha(false)
    if (!cuentaId) return setFicha(null)
    const { data, error } = await supabase
      .from('fichas')
      .select('id, nombre, club_id, profesor_id, bienvenida_cerrada')
      .eq('cuenta_id', cuentaId)
      .single()
    if (error) return setErrorDeFicha(true)
    setFicha(data)
  }

  async function refrescarFicha() {
    if (!cuentaId) return ficha
    const { data } = await supabase
      .from('fichas')
      .select('id, nombre, club_id, profesor_id, bienvenida_cerrada')
      .eq('cuenta_id', cuentaId)
      .single()
    if (!data) return ficha
    // Sin cambios, queda el mismo objeto: las pantallas no vuelven a leer sus datos.
    setFicha((anterior) => (JSON.stringify(anterior) === JSON.stringify(data) ? anterior : data))
    return data
  }

  useEffect(() => {
    recargarFicha()
  }, [cuentaId])

  return <Contexto.Provider value={{ sesion, ficha, errorDeFicha, recargarFicha, refrescarFicha }}>{children}</Contexto.Provider>
}

export function useSesion() {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useSesion se usa dentro de ProveedorDeSesion')
  return valor
}
