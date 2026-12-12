import { matchPath } from 'react-router-dom'

export const portal = {
  admin: { label: 'Administrador', home: '/admin/dashboard', paths: [
    '/admin', '/admin/dashboard', '/admin/agenda', '/admin/agenda/:id',
    '/admin/doctors', '/admin/doctors/:id', '/admin/pacientes', '/admin/pacientes/:id',
    '/admin/informes', '/admin/configuracion',
  ] },
  doctor: { label: 'Profesional', home: '/doctor/dashboard', paths: [
    '/doctor', '/doctor/dashboard', '/doctor/agenda', '/doctor/availability', '/doctor/citas/:id',
  ] },
  patient: { label: 'Paciente', home: '/dashboard', paths: [
    '/dashboard', '/appointments', '/appointments/book', '/appointments/:id/reschedule',
  ] },
}

export function portalFor(role) {
  return Object.hasOwn(portal, role) ? portal[role] : null
}

export function homeFor(role) {
  return portalFor(role)?.home || '/login'
}

export function currentPath({ pathname, search }) {
  return pathname + search
}

export function portalReturn(value, role) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\s]/.test(value)) return null
  const path = value.split(/[?#]/)[0]
  if (matchPath('/profile', path) || portalFor(role)?.paths.some((pattern) => {
    const target = matchPath(pattern, path)
    return target && (target.params.id === undefined || /^[1-9]\d*$/.test(target.params.id))
  })) return value
  return null
}
