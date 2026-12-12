import React, { useContext, useEffect, useState } from 'react'
import { AuthContext } from '../../context/AuthContext'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { doctorService } from '../../services/doctorService'
import { BOGOTA, bogotaToday, calendarDay, formatDateOnly } from '../../utils/appointmentTime'
import AppBar from '../../components/AppBar'
import DoctorNav from '../../components/DoctorNav'
import { currentPath } from '../../utils/portalNavigation'

import { APPOINTMENT_STATUS, isOpenAppointment } from '../../utils/appointmentStatus'

function formatTime(dateStr) {
  return new Date(dateStr).toLocaleTimeString('es-CO', {
    hour:   '2-digit',
    timeZone: BOGOTA,
    minute: '2-digit',
  })
}

export default function DoctorDashboard() {
  const { user } = useContext(AuthContext)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function closeAppointment(appointment, status) {
    if (!window.confirm(`¿Marcar como ${APPOINTMENT_STATUS[status].toLowerCase()} la cita de ${appointment.patient_name}?`)) return
    setSaving(true)
    setNotice('')
    setActionError('')
    try {
      const updated = await doctorService.closeAppointment(appointment.id, status)
      setAppointments((rows) => rows.map((row) => row.id === appointment.id ? { ...row, status: updated.status } : row))
      setNotice('Resultado de la cita guardado.')
    } catch (err) {
      setActionError(err.response?.data?.error || 'No se pudo guardar el resultado.')
    } finally {
      setSaving(false)
    }
  }

  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')

  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const requestedDate = params.get('date')
  const date = calendarDay(requestedDate) ? requestedDate : bogotaToday()
  const [revision, setRevision] = useState(0)
  const dateLabel = formatDateOnly(date, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })

  useEffect(() => {
    let cancelled = false

    async function fetchAgenda() {
      setLoading(true)
      setError('')
      try {
        const data = await doctorService.getAppointments(date)
        if (!cancelled) {
          setAppointments(
            (data || []).sort((a, b) => {
              const dA = new Date(a.scheduled_at || a.scheduledAt)
              const dB = new Date(b.scheduled_at || b.scheduledAt)
              return dA - dB
            })
          )
        }
      } catch {
        if (!cancelled) setError('No se pudo cargar la agenda.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchAgenda()
    return () => { cancelled = true }
  }, [date, revision])

  return (
    <div className="page page--no-nav">
      <AppBar title="Mi agenda" />
      <DoctorNav date={date} />

      <main className="page-content content-pad">
        {/* Welcome + date */}
        <div className="card" style={{ marginBottom: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <div className="avatar avatar--lg">
              {user?.name?.charAt(0)?.toUpperCase() ?? 'D'}
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--gray-900)' }}>
                {user?.name ?? 'Médico'}
              </p>
              <p style={{ fontSize: '0.875rem', color: 'var(--gray-500)', textTransform: 'capitalize' }}>
                {dateLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Today's agenda */}
        <div className="agenda-toolbar">
          <label className="input-group">Fecha de la agenda
            <input type="date" value={date} onChange={(event) => event.target.value && setParams({ date: event.target.value })} />
          </label>
          {date !== bogotaToday() && <button className="btn btn--secondary" type="button" onClick={() => setParams({})}>Volver a hoy</button>}
        </div>
        <h2 className="section-title">{date === bogotaToday() ? 'Citas de hoy' : 'Citas de la fecha seleccionada'}</h2>

        {notice && <p className="alert alert--success" role="status">{notice}</p>}
        {actionError && <p className="alert alert--error" role="alert">{actionError}</p>}
        {loading && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
            <div className="spinner spinner--lg" role="status" aria-label="Cargando agenda..." />
          </div>
        )}

        {!loading && error && (
          <div className="alert alert--error" role="alert">
            <p>{error}</p>
            <button className="btn btn--secondary btn--sm mt-2" type="button" onClick={() => setRevision((value) => value + 1)}>Volver a intentar</button>
          </div>
        )}

        {!loading && !error && appointments.length === 0 && (
          <div className="empty-state">
            <span className="empty-state__icon">🗓️</span>
            <p className="empty-state__text">No tienes citas programadas para esta fecha.</p>
          </div>
        )}

        {!loading && !error && appointments.map((appt) => {
          const status    = appt.status || 'pending'
          const patient   = appt.patient_name || appt.patientName || 'Paciente'
          const timeStr   = formatTime(appt.scheduled_at || appt.scheduledAt)

          return (
            <div
              key={appt.id}
              className="appt-card"
              style={{ borderLeftColor: status === 'confirmed' ? 'var(--success-600)' : 'var(--primary-400)' }}
            >
              <div className="appt-card__header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <div className="avatar avatar--sm">
                    {patient.charAt(0).toUpperCase()}
                  </div>
                  <strong style={{ fontSize: '0.9375rem', color: 'var(--gray-900)' }}>
                    {patient}
                  </strong>
                </div>
                <span className={`badge badge--${status}`}>
                  {APPOINTMENT_STATUS[status] ?? status}
                </span>
              </div>
              <div className="appt-card__info">
                <span>🕐 {timeStr} · {appt.duration_minutes} min</span>
                {appt.notes && (
                  <span style={{ fontStyle: 'italic', color: 'var(--gray-500)' }}>
                    {appt.notes}
                  </span>
                )}
              </div>
              <div className="appt-card__actions">
                <Link className="btn btn--secondary btn--sm" to={`/doctor/citas/${appt.id}?date=${date}`}
                  state={{ from: currentPath(location) }}>Ver cita</Link>
              </div>
              {isOpenAppointment(appt) && new Date(appt.scheduled_at) <= new Date() && (
                <div className="appt-card__actions">
                  <button className="btn btn--primary btn--sm" disabled={saving} onClick={() => closeAppointment(appt, 'completed')}>Marcar atendida</button>
                  <button className="btn btn--secondary btn--sm" disabled={saving} onClick={() => closeAppointment(appt, 'no_show')}>Marcar inasistencia</button>
                </div>
              )}
            </div>
          )
        })}

      </main>
    </div>
  )
}
