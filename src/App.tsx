import { useEffect } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ProveedorDeSesion, useSesion } from './sesion'
import { supabase } from './supabase'
import { Boton, MensajeError } from './ui'
import Login from './Login'
import Perfil from './Perfil'
import AbrirLink from './AbrirLink'
import Club from './secciones/Club'
import CargarMetros from './secciones/CargarMetros'
import Ranking from './secciones/Ranking'
import MiEvolucion from './secciones/MiEvolucion'

// Secciones privadas: sin sesión, manda al login y recuerda la sección pedida.
function Privado() {
  const { sesion, ficha, errorDeFicha, recargarFicha } = useSesion()
  const { pathname, search } = useLocation()

  useEffect(() => {
    if (sesion) sessionStorage.removeItem('volver')
  }, [sesion])

  if (sesion === undefined) return null
  if (!sesion) {
    sessionStorage.setItem('volver', pathname + search)
    return <Navigate to="/login" replace />
  }
  if (errorDeFicha) {
    return (
      <main className="pila">
        <MensajeError>No se pudieron cargar tus datos. Revisá tu conexión y probá de nuevo.</MensajeError>
        <Boton onClick={recargarFicha}>Reintentar</Boton>
        <Boton secundario onClick={() => supabase.auth.signOut()}>
          Cerrar sesión
        </Boton>
      </main>
    )
  }
  if (!ficha) return null

  return (
    <>
      <main>
        <Outlet />
      </main>
      <nav>
        <NavLink to="/club">Club</NavLink>
        <NavLink to="/cargar">Cargar</NavLink>
        <NavLink to="/ranking">Ranking</NavLink>
        <NavLink to="/evolucion">Evolución</NavLink>
        <NavLink to="/perfil">Perfil</NavLink>
      </nav>
    </>
  )
}

export default function App() {
  return (
    <ProveedorDeSesion>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Privado />}>
            <Route path="/club" element={<Club />} />
            <Route path="/invitacion/:token" element={<AbrirLink funcion="unirse_al_club" />} />
            <Route path="/vincular/:token" element={<AbrirLink funcion="vincular_ficha" />} />
            <Route path="/cargar" element={<CargarMetros />} />
            <Route path="/ranking" element={<Ranking />} />
            <Route path="/evolucion" element={<MiEvolucion />} />
            <Route path="/perfil" element={<Perfil />} />
            <Route path="*" element={<Navigate to="/cargar" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ProveedorDeSesion>
  )
}
