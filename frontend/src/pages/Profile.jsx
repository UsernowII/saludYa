import React, { useContext } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AuthContext } from '../context/AuthContext'
import AppBar from '../components/AppBar'
import BottomNav from '../components/BottomNav'

import { homeFor, portalFor, portalReturn } from '../utils/portalNavigation'

export default function Profile() {
  const { user, logout } = useContext(AuthContext)
  const navigate = useNavigate()
  const { state } = useLocation()
  const role = portalFor(user.role)
  const from = portalReturn(state?.from, user.role)
  const back = from && !from.startsWith('/profile') ? from : homeFor(user.role)
  const showNav = user.role === 'patient'

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`page${showNav ? '' : ' page--no-nav'}`}>
      <AppBar title="Perfil" showBack onBack={() => navigate(back, { replace: true })} />
      <main className="page-content content-pad booking-content">
        <section className="card">
          <h2 className="section-title">{user.name}</h2>
          <dl className="profile-details">
            <div><dt>Rol</dt><dd>{role?.label}</dd></div>
            <div><dt>Correo electrónico</dt><dd>{user.email}</dd></div>
            {user.phone && <div><dt>Teléfono</dt><dd>{user.phone}</dd></div>}
          </dl>
          <button className="btn btn--secondary mt-4" onClick={signOut}>Cerrar sesión</button>
        </section>
      </main>
      {showNav && <BottomNav />}
    </div>
  )
}
