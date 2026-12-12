import { isOpenAppointment } from '../../utils/appointmentStatus'
import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { appointmentService } from '../../services/appointmentService'
import { appointmentTime, bogotaDate, bogotaToday, formatAppointment } from '../../utils/appointmentTime'
import AppBar from '../../components/AppBar'
import BottomNav from '../../components/BottomNav'
import TimeSlots from '../../components/TimeSlots'

export default function Reschedule() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [appointment, setAppointment] = useState(null)
  const [date, setDate] = useState('')
  const [slots, setSlots] = useState([])
  const [slot, setSlot] = useState('')
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [lookup, setLookup] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setAppointment(null)
    appointmentService.getMyAppointments().then((rows) => {
      if (cancelled) return
      const item = rows.find((row) => String(row.id) === id)
      if (!item || !isOpenAppointment(item) || new Date(item.scheduled_at) <= new Date()) {
        setError('Esta cita ya no está disponible para reprogramar.')
      } else {
        setDate(bogotaDate(item.scheduled_at))
        setAppointment(item)
      }
    }).catch(() => {
      if (!cancelled) setError('No se pudo cargar la cita.')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [id])

  useEffect(() => {
    if (!appointment || !date) return
    let cancelled = false
    setSearching(true)
    appointmentService.getRebookingAvailability(appointment.id, date)
      .then((doctors) => {
        if (cancelled) return
        const doctor = doctors.find((item) => item.doctorId === appointment.doctor_id)
        setSlots(doctor?.slots || [])
      })
      .catch(() => {
        if (!cancelled) setError('No se pudieron consultar los horarios. Cambia la fecha para volver a intentar.')
      })
      .finally(() => { if (!cancelled) setSearching(false) })
    return () => { cancelled = true }
  }, [appointment, date, lookup])

  async function confirm(event) {
    event.preventDefault()
    if (!slots.includes(slot) || saving) return
    setSaving(true)
    setError('')
    try {
      await appointmentService.reschedule(id, appointmentTime(date, slot))
      navigate('/appointments', { replace: true, state: { notice: 'Tu cita fue reprogramada.' } })
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo cambiar el horario. Tu cita conserva su horario original.')
      if (err.response?.status === 409) {
        setSlot('')
        setSlots([])
        setLookup((value) => value + 1)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <AppBar title="Reprogramar cita" showBack onBack={() => navigate('/appointments')} />
      <main className="page-content content-pad booking-content">
        {loading && <p role="status">Cargando cita…</p>}
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        {appointment && (
          <>
            <section className="card mb-4" aria-labelledby="current-appointment">
              <h2 className="section-title" id="current-appointment">Cita actual</h2>
              <p><strong>{appointment.doctor_name}</strong> · {appointment.specialty}</p>
              <p>{formatAppointment(appointment.scheduled_at)}</p>
            </section>
            <form className="card" onSubmit={confirm}>
              <div className="input-group">
                <label htmlFor="reschedule-date">Nueva fecha</label>
                <input id="reschedule-date" type="date" min={bogotaToday()} value={date} required disabled={saving}
                  onChange={(event) => {
                    setDate(event.target.value)
                    setSlot('')
                    setSlots([])
                    setError('')
                  }} />
              </div>
              {date && searching && <p role="status">Buscando horarios…</p>}
              {date && !searching && !error && slots.length === 0 && <p>No hay horarios con este profesional para esa fecha.</p>}
              {slots.length > 0 && !searching && (
                <fieldset disabled={saving}>
                  <legend>Nuevo horario</legend>
                  <TimeSlots slots={slots} selected={slot} onSelect={setSlot} label="Horarios disponibles" />
                </fieldset>
              )}
              {slot && <p className="mt-4">Nuevo horario: <strong>{formatAppointment(appointmentTime(date, slot))}</strong></p>}
              <button className="btn btn--primary mt-4" disabled={!slot || searching || saving}>
                {saving ? 'Guardando…' : 'Confirmar cambio'}
              </button>
            </form>
          </>
        )}
        <Link className="btn btn--ghost mt-4" to="/appointments">Volver a mis citas</Link>
      </main>
      <BottomNav />
    </div>
  )
}
