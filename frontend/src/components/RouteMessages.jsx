import React, { useContext } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AuthContext } from '../context/AuthContext'
import { homeFor, portalFor, portalReturn } from '../utils/portalNavigation'
import { bookingReturn } from '../utils/bookingReturn'

export function RouteSpinner() {
  return <div className="spinner-page"><div className="spinner spinner--lg" role="status" aria-label="Cargando sesión…" /></div>
}

export function StartRoute() {
  const { user, loading } = useContext(AuthContext)
  return loading ? <RouteSpinner /> : <Navigate to={homeFor(user?.role)} replace />
}

export function GuestRoute({ children }) {
  const { user, loading } = useContext(AuthContext)
  const { state } = useLocation()
  if (loading) return <RouteSpinner />
  if (!portalFor(user?.role)) return children
  const booking = user.role === 'patient' && bookingReturn(state)
  return booking
    ? <Navigate to={booking.returnTo} state={{ booking: booking.booking }} replace />
    : <Navigate to={portalReturn(state?.from, user.role) || homeFor(user.role)} replace />
}

export function RouteMessage({ unauthorized = false }) {
  const { user, loading } = useContext(AuthContext)
  if (loading) return <RouteSpinner />

  return (
    <main className="form-page">
      <section className="form-page__inner card workspace-panel">
        <h1 className="section-title">{unauthorized ? 'Acceso restringido' : 'Página no encontrada'}</h1>
        <p className="text-muted mb-4">{unauthorized ? 'Tu cuenta no tiene permiso para esta sección.' : 'Revisa la dirección o vuelve a tu inicio.'}</p>
        <Link className="btn btn--primary" to={homeFor(user?.role)} replace>
          {user ? 'Volver a mi inicio' : 'Iniciar sesión'}
        </Link>
      </section>
    </main>
  )
}

export function RouteAlias({ to }) {
  const { search } = useLocation()
  return <Navigate to={to + search} replace />
}
