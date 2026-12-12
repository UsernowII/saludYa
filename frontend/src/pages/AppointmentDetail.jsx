import React, { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import AppBar from '../components/AppBar'
import AdminNav from '../components/AdminNav'
import DoctorNav from '../components/DoctorNav'
import RecordFeedback from '../components/RecordFeedback'
import { useRecord } from '../hooks/useRecord'
import { adminService } from '../services/adminService'
import { doctorService } from '../services/doctorService'
import { calendarDay, bogotaDate, formatAppointment } from '../utils/appointmentTime'
import { APPOINTMENT_STATUS, isOpenAppointment } from '../utils/appointmentStatus'
import { portalReturn } from '../utils/portalNavigation'

export default function AppointmentDetail({ admin = false }) {
  const { id } = useParams()
  const { state, search } = useLocation()
  const navigate = useNavigate()
  const service = admin ? adminService : doctorService
  const record = useRecord(id, service.getAppointment)
  const appointment = record.value
  const requestedDate = new URLSearchParams(search).get('date')
  const date = calendarDay(requestedDate) ? requestedDate : appointment ? bogotaDate(appointment.scheduled_at) : ''
  const agenda = (admin ? '/admin/agenda' : '/doctor/dashboard') + (date ? '?date=' + date : '')
  const requestedBack = portalReturn(state?.from, admin ? 'admin' : 'doctor')
  const back = requestedBack && (admin ? /^\/admin\/(agenda(?:\?|$)|pacientes\/[1-9]\d*(?:\?|$))/.test(requestedBack)
    : requestedBack.split('?')[0] === '/doctor/dashboard') ? requestedBack : agenda
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const open = appointment && isOpenAppointment(appointment)
  const started = appointment && new Date(appointment.scheduled_at) <= new Date()

  async function change(status) {
    if (!window.confirm(status === 'cancelled' ? '¿Cancelar esta cita?' : `¿Marcar la cita como ${APPOINTMENT_STATUS[status].toLowerCase()}?`)) return
    setSaving(true)
    setNotice('')
    setError('')
    try {
      const updated = status === 'cancelled' ? await adminService.cancel(id)
        : admin ? await adminService.close(id, status) : await doctorService.closeAppointment(id, status)
      record.update({ ...appointment, status: updated.status })
      setNotice('Estado de la cita actualizado.')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo actualizar la cita.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page page--no-nav">
      <AppBar title="Detalle de cita" showBack onBack={() => navigate(back)} />
      {admin ? <AdminNav /> : <DoctorNav date={date} />}
      <main className="page-content content-pad">
        <RecordFeedback record={record} />
        {notice && <p role="status" className="alert alert--success">{notice}</p>}
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {appointment && (
          <div className="management-grid">
            <section className="card workspace-panel">
              <header className="workspace-panel__header">
                <h2 className="section-title">{formatAppointment(appointment.scheduled_at)}</h2>
                <span className={`badge badge--${appointment.status}`}>{APPOINTMENT_STATUS[appointment.status]}</span>
              </header>
              <dl className="profile-details">
                <div><dt>Profesional</dt><dd>{appointment.doctor_name} · {appointment.specialty}</dd></div>
                <div><dt>Duración</dt><dd>{appointment.duration_minutes} min</dd></div>
                <div><dt>Origen</dt><dd>{appointment.source === 'reception' ? 'Recepción' : 'En línea'}</dd></div>
                {appointment.notes && <div><dt>Notas de la reserva</dt><dd>{appointment.notes}</dd></div>}
              </dl>
              {open && (started || admin) && (
                <div className="inline-actions mt-4">
                  {started && (
                    <>
                      <button className="btn btn--primary" disabled={saving} type="button" onClick={() => change('completed')}>Marcar atendida</button>
                      <button className="btn btn--secondary" disabled={saving} type="button" onClick={() => change('no_show')}>Marcar inasistencia</button>
                    </>
                  )}
                  {admin && <button className="btn btn--danger" disabled={saving} type="button" onClick={() => change('cancelled')}>Cancelar cita</button>}
                </div>
              )}
            </section>
            <section className="card workspace-panel">
              <h2 className="section-title">{appointment.patient_name}</h2>
              <dl className="profile-details">
                <div><dt>Teléfono</dt><dd>{appointment.patient_phone || 'Sin registrar'}</dd></div>
                <div><dt>Correo</dt><dd>{appointment.patient_email || 'Sin registrar'}</dd></div>
              </dl>
              {admin && <Link className="btn btn--secondary mt-4" to={`/admin/pacientes/${appointment.clinic_patient_id}`}>Abrir ficha del paciente</Link>}
            </section>
          </div>
        )}
        <Link to={back} className="btn btn--secondary mt-4">{back.startsWith('/admin/pacientes/') ? 'Volver a la ficha del paciente' : 'Volver a la agenda'}</Link>
      </main>
    </div>
  )
}
