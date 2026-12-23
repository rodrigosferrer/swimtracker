import { useState, type FormEvent } from 'react'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, Campo, MensajeError } from './ui'

export default function Perfil() {
  const { ficha, recargarFicha } = useSesion()
  const [nombre, setNombre] = useState(ficha?.nombre ?? '')
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState(false)

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError('')
    setGuardado(false)
    const { error } = await supabase
      .from('fichas')
      .update({ nombre: nombre.trim() })
      .eq('id', ficha!.id)
    if (error) return setError('No se pudo guardar el nombre. Probá de nuevo.')
    await recargarFicha()
    setGuardado(true)
  }

  return (
    <div className="pila">
      <h1>Perfil</h1>
      <form onSubmit={guardar}>
        <Campo
          etiqueta="Nombre que se muestra"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          required
        />
        {error && <MensajeError>{error}</MensajeError>}
        {guardado && <p role="status">Nombre guardado.</p>}
        <Boton type="submit" disabled={!nombre.trim()}>
          Guardar
        </Boton>
      </form>
      <Boton secundario onClick={() => supabase.auth.signOut()}>
        Cerrar sesión
      </Boton>
    </div>
  )
}
