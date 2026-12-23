// Ayudas comunes a las pruebas contra la base local con los datos de supabase/seed.sql.
import { createClient } from '@supabase/supabase-js'
import { expect } from 'vitest'

export const DELFINES = 'c0000000-0000-0000-0000-000000000001'
export const TIBURONES = 'c0000000-0000-0000-0000-000000000002'
export const SOFIA = 'f0000000-0000-0000-0000-000000000001' // ficha sin cuenta de Delfines
export const TOMAS = 'f0000000-0000-0000-0000-000000000002' // ficha sin cuenta de Delfines
export const DIEGO = 'f0000000-0000-0000-0000-000000000003' // ficha sin cuenta de Tiburones
export const CUENTA_ANA = 'a0000000-0000-0000-0000-000000000001'
export const CUENTA_NICO = 'a0000000-0000-0000-0000-000000000003'

// Fecha (AAAA-MM-DD) en una zona horaria, corrida una cantidad de días desde hoy.
export function dia(zona: string, dias = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(Date.now() + dias * 86_400_000)
}

// Hoy en la zona horaria de los clubes de ejemplo. La base rechaza fechas futuras.
export const HOY = dia('America/Argentina/Buenos_Aires')

export function cliente() {
  return createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  })
}

// Cliente sin restricciones, para preparar y restaurar datos. Usa la clave service_role de
// Supabase local, que es la misma en toda instalación local: no es un secreto.
export const admin = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU',
  { auth: { persistSession: false } },
)

// Cambia el club de una ficha, como lo harán las funciones de la sección Club.
export async function moverFicha(ficha_id: string, club_id: string | null) {
  expect(await filas(admin.from('fichas').update({ club_id }).eq('id', ficha_id).select())).toHaveLength(1)
}

export async function entrar(persona: string) {
  const db = cliente()
  const { error } = await db.auth.signInWithPassword({
    email: `${persona}@ejemplo.test`,
    password: 'swimtracker',
  })
  if (error) throw error
  return db
}

// Filas que devuelve una consulta. Falla si la consulta da error.
export async function filas<T>(consulta: PromiseLike<{ data: T[] | null; error: unknown }>) {
  const { data, error } = await consulta
  expect(error).toBeNull()
  return data!
}

export async function miFicha(db: ReturnType<typeof cliente>) {
  const { data } = await db.auth.getUser()
  const [ficha] = await filas(db.from('fichas').select().eq('cuenta_id', data.user!.id))
  return ficha
}
