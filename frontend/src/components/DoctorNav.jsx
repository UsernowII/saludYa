import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { calendarDay } from '../utils/appointmentTime'

export default function DoctorNav({ date }) {
  const { pathname } = useLocation()
  const availability = pathname === '/doctor/availability'
  const search = calendarDay(date) ? '?date=' + date : ''
  return (
    <nav className="admin-nav doctor-nav" aria-label="Portal profesional">
      <Link to={'/doctor/dashboard' + search} aria-current={pathname === '/doctor/dashboard' ? 'page' : undefined}>Agenda</Link>
      <Link to={'/doctor/availability' + search} aria-current={availability ? 'page' : undefined}>Disponibilidad</Link>
    </nav>
  )
}
