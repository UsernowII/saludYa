import React from 'react'
import { NavLink } from 'react-router-dom'

const links = [
  ['/admin/dashboard', 'Resumen'],
  ['/admin/agenda', 'Agenda'],
  ['/admin/pacientes', 'Pacientes'],
  ['/admin/doctors', 'Profesionales'],
  ['/admin/informes', 'Informes'],
  ['/admin/configuracion', 'Configuración'],
]

export default function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Administración">
      {links.map(([path, label]) => <NavLink to={path} key={path}>{label}</NavLink>)}
    </nav>
  )
}
