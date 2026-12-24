import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useSesion } from '../sesion'
import { Boton, Campo, EstadoVacio, MensajeError, Tabla } from '../ui'
import { leerNombres } from './nombres'

export default function Club() {
  const { ficha } = useSesion()
  return ficha!.club_id ? <MiClub clubId={ficha!.club_id} /> : <CrearClub />
}

function CrearClub() {
  const { recargarFicha } = useSesion()
  const [nombre, setNombre] = useState('')
  const [zona, setZona] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [error, setError] = useState('')

  async function crear(evento: FormEvent) {
    evento.preventDefault()
    setError('')
    const { error } = await supabase
      .from('clubes')
      .insert({ nombre: nombre.trim(), zona_horaria: zona })
    if (error) return setError('No se pudo crear el club. Probá de nuevo.')
    await recargarFicha()
  }

  return (
    <div className="pila">
      <h1>Club</h1>
      <EstadoVacio titulo="Todavía no pertenecés a un club">
        Para unirte a un club, abrí el link de invitación que comparte su profesor. También podés
        crear un club nuevo.
      </EstadoVacio>
      <h2>Crear un club</h2>
      <form onSubmit={crear}>
        <Campo
          etiqueta="Nombre del club"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          required
        />
        <label className="campo">
          Zona horaria
          <select value={zona} onChange={(evento) => setZona(evento.target.value)}>
            {Intl.supportedValuesOf('timeZone').map((opcion) => (
              <option key={opcion}>{opcion}</option>
            ))}
          </select>
        </label>
        <p>Vas a quedar como administrador y profesor del club.</p>
        {error && <MensajeError>{error}</MensajeError>}
        <Boton type="submit" disabled={!nombre.trim()}>
          Crear club
        </Boton>
      </form>
    </div>
  )
}

type Miembro = { id: string; nombre: string; cuenta_id: string | null }

type Datos = {
  club: { nombre: string; zona_horaria: string; admin_id: string }
  miembros: Miembro[]
  // Cuentas con rol de profesor, sin contar al administrador.
  profesores: string[]
  // Solo los profesores leen los links.
  links: { token: string; ficha_id: string | null }[]
}

function MiClub({ clubId }: { clubId: string }) {
  const { sesion, ficha, recargarFicha } = useSesion()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [lista, setLista] = useState('')
  // Nombres repetidos que el profesor decidió crear igual.
  const [incluidos, setIncluidos] = useState<string[]>([])

  async function cargar() {
    const [club, miembros, profesores, links] = await Promise.all([
      supabase.from('clubes').select('nombre, zona_horaria, admin_id').eq('id', clubId).single(),
      supabase.from('fichas').select('id, nombre, cuenta_id').eq('club_id', clubId).order('nombre'),
      supabase.from('profesores').select('cuenta_id').eq('club_id', clubId),
      supabase.from('links').select('token, ficha_id').eq('club_id', clubId),
    ])
    if (!club.data || !miembros.data || !profesores.data || !links.data)
      return setError('No se pudo cargar el club. Probá de nuevo.')
    setDatos({
      club: club.data,
      miembros: miembros.data,
      profesores: profesores.data.map((profesor) => profesor.cuenta_id),
      links: links.data,
    })
  }

  useEffect(() => {
    cargar()
  }, [clubId])

  if (!datos) return error ? <MensajeError>{error}</MensajeError> : null

  const { club, miembros, profesores, links } = datos
  const cuentaId = sesion!.user.id
  const soyAdmin = club.admin_id === cuentaId
  const soyProfesor = soyAdmin || profesores.includes(cuentaId)
  const invitacion = links.find((link) => !link.ficha_id)

  // Ejecuta un cambio y vuelve a cargar el club.
  async function hacer(cambio: PromiseLike<{ error: unknown }>) {
    setError('')
    setAviso('')
    const { error } = await cambio
    if (error) setError('No se pudo guardar el cambio. Probá de nuevo.')
    await cargar()
    return !error
  }

  async function copiar(url: string) {
    await navigator.clipboard.writeText(url)
    setAviso('Link copiado.')
  }

  const crearLink = (ficha_id?: string) =>
    hacer(
      supabase
        .from('links')
        .insert({ tipo: ficha_id ? 'vinculacion' : 'invitacion', club_id: clubId, ficha_id }),
    )
  const anularLink = (token: string) => supabase.from('links').delete().eq('token', token)

  async function renovarInvitacion() {
    if (!confirm('El link actual deja de funcionar. ¿Generar un link nuevo?')) return
    if (await hacer(anularLink(invitacion!.token))) await crearLink()
  }

  async function salir() {
    if (!confirm(`¿Salir de ${club.nombre}? Tus cargas anteriores se conservan.`)) return
    const { error } = await supabase.rpc('sacar_del_club', { ficha: ficha!.id })
    if (error) return setError('No se pudo salir del club. Probá de nuevo.')
    await recargarFicha()
  }

  const nombres = leerNombres(
    lista,
    miembros.map((miembro) => miembro.nombre),
  )
  const repetidos = nombres.filter((item) => item.repetido)
  const porCrear = nombres.filter((item) => !item.repetido || incluidos.includes(item.nombre))

  async function crearFichas(evento: FormEvent) {
    evento.preventDefault()
    const creadas = await hacer(
      supabase.from('fichas').insert(porCrear.map(({ nombre }) => ({ nombre, club_id: clubId }))),
    )
    if (!creadas) return
    setLista('')
    setIncluidos([])
    setAviso(`Fichas creadas: ${porCrear.length}.`)
  }

  function acciones(miembro: Miembro) {
    const esAdmin = miembro.cuenta_id === club.admin_id
    const esProfesor = !!miembro.cuenta_id && profesores.includes(miembro.cuenta_id)
    // El link de una ficha ya vinculada queda guardado para avisar que ya se usó. No se muestra.
    const link = !miembro.cuenta_id && links.find((link) => link.ficha_id === miembro.id)
    const rol = { club_id: clubId, cuenta_id: miembro.cuenta_id }
    if (esAdmin) return 'No se puede sacar: el club necesita un administrador.'
    return (
      <div className="pila">
        {soyAdmin && miembro.cuenta_id && !esProfesor && (
          <Boton secundario onClick={() => hacer(supabase.from('profesores').insert(rol))}>
            Dar rol de profesor
          </Boton>
        )}
        {soyAdmin && esProfesor && (
          <Boton
            secundario
            onClick={() =>
              confirm(`¿Quitar el rol de profesor a ${miembro.nombre}?`) &&
              hacer(supabase.from('profesores').delete().match(rol))
            }
          >
            Quitar rol de profesor
          </Boton>
        )}
        {!miembro.cuenta_id && !link && (
          <Boton secundario onClick={() => crearLink(miembro.id)}>
            Generar link de vinculación
          </Boton>
        )}
        {link && (
          <>
            <Boton secundario onClick={() => copiar(`${location.origin}/vincular/${link.token}`)}>
              Copiar link de vinculación
            </Boton>
            <Boton
              secundario
              onClick={() =>
                confirm(`¿Anular el link de vinculación de ${miembro.nombre}? Deja de funcionar.`) &&
                hacer(anularLink(link.token))
              }
            >
              Anular link de vinculación
            </Boton>
          </>
        )}
        {(soyAdmin || (soyProfesor && !esProfesor)) && miembro.id !== ficha!.id && (
          <Boton
            secundario
            onClick={() =>
              confirm(`¿Sacar a ${miembro.nombre} del club? Sus cargas anteriores se conservan.`) &&
              hacer(supabase.rpc('sacar_del_club', { ficha: miembro.id }))
            }
          >
            Sacar del club
          </Boton>
        )}
      </div>
    )
  }

  const urlInvitacion = invitacion && `${location.origin}/invitacion/${invitacion.token}`

  return (
    <div className="pila">
      <h1>{club.nombre}</h1>
      <p>Zona horaria: {club.zona_horaria}</p>
      {error && <MensajeError>{error}</MensajeError>}
      {aviso && <p role="status">{aviso}</p>}

      <h2>Miembros</h2>
      <Tabla
        columnas={soyProfesor ? ['Nombre', 'Rol', 'Acciones'] : ['Nombre', 'Rol']}
        filas={miembros.map((miembro) => {
          const rol =
            miembro.cuenta_id === club.admin_id
              ? 'Administrador y profesor'
              : miembro.cuenta_id && profesores.includes(miembro.cuenta_id)
                ? 'Profesor'
                : 'Nadador'
          const fila = [miembro.nombre, miembro.cuenta_id ? rol : `${rol} (sin cuenta)`]
          return soyProfesor ? [...fila, acciones(miembro)] : fila
        })}
      />

      {soyProfesor && (
        <>
          <h2>Link de invitación</h2>
          <p>Quien abre este link e inicia sesión entra al club como nadador.</p>
          {urlInvitacion ? (
            <>
              <Campo etiqueta="Link vigente" value={urlInvitacion} readOnly />
              <Boton onClick={() => copiar(urlInvitacion)}>Copiar link</Boton>
              <Boton secundario onClick={renovarInvitacion}>
                Generar un link nuevo
              </Boton>
              <Boton
                secundario
                onClick={() =>
                  confirm('¿Anular el link de invitación? Deja de funcionar.') &&
                  hacer(anularLink(invitacion.token))
                }
              >
                Anular link
              </Boton>
            </>
          ) : (
            <Boton onClick={() => crearLink()}>Generar link de invitación</Boton>
          )}

          <h2>Agregar nadadores sin cuenta</h2>
          <form onSubmit={crearFichas}>
            <label className="campo">
              Nombres, uno por línea
              <textarea rows={6} value={lista} onChange={(evento) => setLista(evento.target.value)} />
            </label>
            {repetidos.length > 0 && (
              <div className="pila" role="alert">
                <strong>Estos nombres ya existen en el club o están repetidos en la lista.</strong>
                {repetidos.map(({ nombre }, i) => (
                  <label key={i}>
                    <input
                      type="checkbox"
                      checked={!incluidos.includes(nombre)}
                      onChange={(evento) =>
                        setIncluidos(
                          evento.target.checked
                            ? incluidos.filter((incluido) => incluido !== nombre)
                            : [...incluidos, nombre],
                        )
                      }
                    />{' '}
                    Omitir a {nombre}
                  </label>
                ))}
              </div>
            )}
            <Boton type="submit" disabled={porCrear.length === 0}>
              Crear {porCrear.length} {porCrear.length === 1 ? 'ficha' : 'fichas'}
            </Boton>
          </form>
        </>
      )}

      {soyAdmin ? (
        <p>
          No podés salir del club porque sos su administrador: el club necesita un administrador.
        </p>
      ) : (
        <Boton secundario onClick={salir}>
          Salir del club
        </Boton>
      )}
    </div>
  )
}
