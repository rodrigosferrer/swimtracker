import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Ficha = { id: string; nombre: string; club_id: string | null }

type Sesion = {
  // undefined: todavía no se sabe si hay sesión.
  sesion: Session | null | undefined
  // Ficha de la cuenta que inició sesión.
  ficha: Ficha | null
  recargarFicha: () => Promise<void>
}

const Contexto = createContext<Sesion | null>(null)

export function ProveedorDeSesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined)
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const cuentaId = sesion?.user.id

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, nueva) => setSesion(nueva))
    return () => data.subscription.unsubscribe()
  }, [])

  async function recargarFicha() {
    if (!cuentaId) return setFicha(null)
    const { data } = await supabase
      .from('fichas')
      .select('id, nombre, club_id')
      .eq('cuenta_id', cuentaId)
      .single()
    setFicha(data)
  }

  useEffect(() => {
    recargarFicha()
  }, [cuentaId])

  return <Contexto.Provider value={{ sesion, ficha, recargarFicha }}>{children}</Contexto.Provider>
}

export function useSesion() {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useSesion se usa dentro de ProveedorDeSesion')
  return valor
}
