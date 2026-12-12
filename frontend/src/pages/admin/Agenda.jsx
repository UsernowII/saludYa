import React, { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { currentPath } from '../../utils/portalNavigation'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import ReceptionBooking from '../../components/ReceptionBooking'
import { adminService } from '../../services/adminService'
import { bogotaToday, calendarDay, formatAppointment } from '../../utils/appointmentTime'
import { APPOINTMENT_STATUS, isOpenAppointment } from '../../utils/appointmentStatus'

export default function Agenda() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const requestedDate = params.get('date')
  const date = calendarDay(requestedDate) ? requestedDate : bogotaToday()
  const professional = params.get('doctorId')
  const doctorId = /^[1-9]\d*$/.test(professional || '') && Number(professional) <= 2147483647 ? professional : ''

  function changeFilters(day, professionalId) {
    setParams({ date: day, ...(professionalId ? { doctorId: professionalId } : {}) })
  }
  const [doctors, setDoctors] = useState([])
  const [appointments, setAppointments] = useState([])
  const [revision, setRevision] = useState(0)
  const [edit, setEdit] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [professionalsError, setProfessionalsError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let stale = false
    adminService.listDoctors().then((rows) => { if (!stale) setDoctors(rows) })
      .catch(() => { if (!stale) setProfessionalsError('No se pudieron cargar los profesionales.') })
    return () => { stale = true }
  }, [])

  useEffect(() => {
    let stale = false
    setLoading(true)
    setAppointments([])
    setError('')
    adminService.getAgenda(date, doctorId)
      .then((rows) => { if (!stale) setAppointments(rows) })
      .catch(() => { if (!stale) setError('No se pudo cargar la agenda.') })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [date, doctorId, revision])

  async function changeStatus(appointment, status) {
    const label = status === 'cancelled' ? 'cancelar la cita' : `marcar la cita como ${APPOINTMENT_STATUS[status].toLowerCase()}`
    if (!window.confirm(`¿Confirmas ${label} de ${appointment.patient_name}?`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const changed = status === 'cancelled'
        ? await adminService.cancel(appointment.id)
        : await adminService.close(appointment.id, status)
      setAppointments((rows) => rows.map((row) => row.id === appointment.id ? { ...row, status: changed.status } : row))
      setNotice('Estado de la cita actualizado.')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo actualizar la cita.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page page--no-nav">
      <AppBar title="Agenda del consultorio" />
      <AdminNav />
      <main className="page-content content-pad">
        {notice && <p className="alert alert--success" role="status">{notice}</p>}
        {error && (
          <div className="alert alert--error" role="alert">
            <p>{error}</p>
            {!edit && <button className="btn btn--secondary btn--sm mt-2" type="button"
              onClick={() => setRevision((value) => value + 1)}>Actualizar agenda</button>}
          </div>
        )}
        {professionalsError && <p className="alert alert--error" role="alert">{professionalsError}</p>}
        {edit !== null ? (
          <ReceptionBooking key={edit.id || 'new'} doctors={doctors} initialDate={date} appointment={edit.id ? edit : null}
            onCancel={() => setEdit(null)} onSave={(newDate) => {
              setNotice(edit.id ? 'Cita reprogramada.' : 'Cita registrada en la agenda.')
              changeFilters(newDate, '')
              setRevision((value) => value + 1)
              setEdit(null)
            }} />
        ) : (
          <>
            <div className="reception-toolbar">
              <label className="input-group">Fecha de la agenda
                <input type="date" value={date} onChange={(event) => event.target.value && changeFilters(event.target.value, doctorId)} />
              </label>
              <label className="input-group">Profesional
                <select value={doctorId} onChange={(event) => changeFilters(date, event.target.value)}>
                  <option value="">Todos</option>
                  {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
                </select>
              </label>
              <button className="btn btn--primary" disabled={busy || !doctors.some((item) => item.active)}
                onClick={() => { setEdit({}); setNotice('') }}>Nueva cita</button>
            </div>
            {loading && <p role="status">Cargando agenda…</p>}
            {!loading && !error && appointments.length === 0 && <p>No hay citas para la fecha y el filtro seleccionados.</p>}
            {!loading && appointments.map((appointment) => {
              const started = new Date(appointment.scheduled_at) <= new Date()
              const open = isOpenAppointment(appointment)
              return (
                <article className="appt-card" key={appointment.id}>
                  <div className="appt-card__header">
                    <strong>{appointment.patient_name}</strong>
                    <span className={`badge badge--${appointment.status}`}>{APPOINTMENT_STATUS[appointment.status]}</span>
                  </div>
                  <div className="appt-card__info">
                    <p>{appointment.doctor_name} · {formatAppointment(appointment.scheduled_at)}</p>
                    <p>{appointment.duration_minutes} min · {appointment.source === 'reception' ? 'Recepción' : 'En línea'}</p>
                  </div>
                  <div className="appt-card__actions">
                    <Link to={`/admin/agenda/${appointment.id}?date=${date}`} state={{ from: currentPath(location) }}
                      className="btn btn--secondary btn--sm">Ver cita</Link>
                  </div>
                  {open && (
                    <div className="appt-card__actions">
                      {!started && <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => setEdit(appointment)}>Reprogramar</button>}
                      <button className="btn btn--danger btn--sm" disabled={busy} onClick={() => changeStatus(appointment, 'cancelled')}>Cancelar cita</button>
                      {started && (
                        <>
                          <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => changeStatus(appointment, 'completed')}>Marcar atendida</button>
                          <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => changeStatus(appointment, 'no_show')}>Marcar inasistencia</button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </>
        )}
      </main>
    </div>
  )
}
