import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import { Boton, Campo, MensajeError } from './ui'
import { ElegirProfesor } from './Pedidos'

export default function Perfil() {
  const { sesion, ficha, recargarFicha } = useSesion()
  const [nombre, setNombre] = useState(ficha?.nombre ?? '')
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState(false)
  const [club, setClub] = useState<{ nombre: string; rol: string }>()

  useEffect(() => {
    setClub(undefined)
    if (!ficha!.club_id) return
    Promise.all([
      supabase.from('clubes').select('nombre, admin_id').eq('id', ficha!.club_id).single(),
      supabase.rpc('es_profesor', { club: ficha!.club_id }),
    ]).then(([club, profesor]) => {
      if (club.error || profesor.error) return
      const rol =
        club.data.admin_id === sesion!.user.id
          ? 'administrador, profesor y nadador'
          : profesor.data
            ? 'profesor y nadador'
            : 'nadador'
      setClub({ nombre: club.data.nombre, rol })
    })
  }, [ficha!.club_id])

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
    <div className="pila angosto">
      <h1>Perfil</h1>
      <form className="bloque" onSubmit={guardar}>
        <Campo
          etiqueta="Nombre que ve tu club"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          required
        />
        {error && <MensajeError>{error}</MensajeError>}
        <Boton type="submit" disabled={!nombre.trim()}>
          Guardar nombre
        </Boton>
        {guardado && (
          <p className="sube" role="status">
            Nombre guardado.
          </p>
        )}
      </form>
      <section className="bloque">
        {club ? (
          <>
            <h2>{club.nombre}</h2>
            <p>Sos {club.rol} de este club.</p>
            <ElegirProfesor />
          </>
        ) : (
          !ficha!.club_id && (
            <>
              <h2>Sin club</h2>
              <p>Para sumarte a un club, pedí entrar desde Club o abrí el link de invitación que comparte su profesor.</p>
            </>
          )
        )}
        <Link className="boton secundario" to="/club">
          Ver el club
        </Link>
      </section>
      <Boton secundario onClick={() => supabase.auth.signOut()}>
        Cerrar sesión
      </Boton>
    </div>
  )
}
