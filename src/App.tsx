import { useEffect } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ProveedorDeSesion, useSesion } from './sesion'
import { supabase } from './supabase'
import { Avatar, Boton, MensajeError } from './ui'
import Login from './Login'
import Perfil from './Perfil'
import AbrirLink from './AbrirLink'
import Bienvenida from './Bienvenida'
import Inicio from './secciones/Inicio'
import Club from './secciones/Club'
import CargarMetros from './secciones/CargarMetros'
import Ranking from './secciones/Ranking'
import MiEvolucion from './secciones/MiEvolucion'

// Secciones privadas: sin sesión, manda al login y recuerda la sección pedida.
function Privado() {
  const { sesion, ficha, errorDeFicha, recargarFicha, refrescarFicha } = useSesion()
  const { pathname, search } = useLocation()
  const sinClub = !!ficha && !ficha.club_id

  // Un profesor puede aceptar el pedido de una persona sin club en cualquier momento.
  // Sin club, la app lee la ficha otra vez al cambiar de sección y al volver a la ventana.
  useEffect(() => {
    if (!sinClub) return
    refrescarFicha()
    const alVolver = () => {
      if (document.visibilityState === 'visible') refrescarFicha()
    }
    window.addEventListener('focus', alVolver)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.removeEventListener('focus', alVolver)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [sinClub, pathname])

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
  // Primer ingreso sin club. Un link de invitación o de vinculación da entrada directa.
  if (!ficha.club_id && !ficha.bienvenida_cerrada && !/^\/(invitacion|vincular)\//.test(pathname)) {
    return <Bienvenida />
  }

  return (
    <>
      <nav className="menu" aria-label="Secciones">
        <b>SwimTracker</b>
        <NavLink to="/" end>
          <Icono trazo="M2 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0M4 14l5-4 3 3 5-2M17 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3" />
          Inicio
        </NavLink>
        <NavLink to="/ranking">
          <Icono trazo="M3 20v-6h6v6M9 20V7h6v13M15 20v-9h6v9" />
          Ranking
        </NavLink>
        <NavLink to="/cargar" className="cargar">
          <Icono trazo="M12 5v14M5 12h14" />
          Cargar
        </NavLink>
        <NavLink to="/evolucion">
          <Icono trazo="M3 16l5-5 4 3 8-8M16 6h4v4M3 21h18" />
          Evolución
        </NavLink>
        <NavLink to="/club">
          <Icono trazo="M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2 20c0-3.5 3-6 7-6s7 2.5 7 6M16 5a3.5 3.5 0 0 1 0 7M19 14.5c2 1 3 3 3 5.5" />
          Club
        </NavLink>
      </nav>
      <main>
        {pathname === '/perfil' ? (
          <span className="perfil">
            <Avatar nombre={ficha.nombre} yo />
          </span>
        ) : (
          <Link className="perfil" to="/perfil" aria-label="Tu perfil">
            <Avatar nombre={ficha.nombre} yo />
          </Link>
        )}
        <Outlet />
      </main>
    </>
  )
}

function Icono({ trazo }: { trazo: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={trazo} />
    </svg>
  )
}

export default function App() {
  return (
    <ProveedorDeSesion>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Privado />}>
            <Route path="/" element={<Inicio />} />
            <Route path="/club" element={<Club />} />
            <Route path="/invitacion/:token" element={<AbrirLink funcion="unirse_al_club" />} />
            <Route path="/vincular/:token" element={<AbrirLink funcion="vincular_ficha" />} />
            <Route path="/cargar" element={<CargarMetros />} />
            <Route path="/ranking" element={<Ranking />} />
            <Route path="/evolucion" element={<MiEvolucion />} />
            <Route path="/perfil" element={<Perfil />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ProveedorDeSesion>
  )
}
