import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { appointmentService } from '../services/appointmentService'
import BookAppointment from './patient/BookAppointment'

function BookingForClinic({ slug }) {
  const [clinic, setClinic] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let stale = false
    appointmentService.getClinic(slug)
      .then((data) => { if (!stale) setClinic(data) })
      .catch((err) => {
        if (!stale) setError(err.response?.data?.error || 'No se pudo abrir la página de reservas.')
      })
    return () => { stale = true }
  }, [slug])

  if (clinic) return <BookAppointment clinic={clinic} />
  return (
    <main className="form-page">
      <div className="form-page__inner">
        {error ? <p role="alert" className="alert alert--error">{error}</p> : <p role="status">Cargando consultorio…</p>}
        {error && <Link to="/login">Ir a SaludYa</Link>}
      </div>
    </main>
  )
}

export default function PublicBooking() {
  const { slug } = useParams()
  return <BookingForClinic key={slug} slug={slug} />
}
