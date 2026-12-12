import React, { useEffect, useState } from 'react'
import { adminService } from '../services/adminService'
import { appointmentTime, bogotaToday, formatAppointment } from '../utils/appointmentTime'
import { PatientDirectory, PatientFields } from './PatientDirectory'
import TimeSlots from './TimeSlots'

export default function ReceptionBooking({ doctors, initialDate, appointment, onSave, onCancel }) {
  const [patient, setPatient] = useState(null)
  const [addPatient, setAddPatient] = useState(false)
  const [date, setDate] = useState(initialDate < bogotaToday() ? bogotaToday() : initialDate)
  const [doctorId, setDoctorId] = useState(appointment?.doctor_id || '')
  const [slots, setSlots] = useState([])
  const [slot, setSlot] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lookup, setLookup] = useState(0)
  const [availabilityError, setAvailabilityError] = useState('')
  const [error, setError] = useState('')
  const doctor = doctors.find((entry) => entry.id === Number(doctorId))

  useEffect(() => {
    if (!date || !doctor) return
    let stale = false
    setLoading(true)
    setAvailabilityError('')
    const availability = appointment
      ? adminService.getRebookingAvailability(appointment.id, date)
      : adminService.getAvailable(doctor.specialty_id, date, doctor.id)
    availability
      .then((rows) => { if (!stale) setSlots(rows.find((item) => item.doctorId === doctor.id)?.slots || []) })
      .catch(() => { if (!stale) setAvailabilityError('No se pudo consultar la disponibilidad.') })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [appointment, date, doctor, lookup])

  async function save(event) {
    event.preventDefault()
    if (!doctor || !slots.includes(slot) || (!appointment && !patient)) return
    setSaving(true)
    setError('')
    try {
      const scheduledAt = appointmentTime(date, slot)
      if (appointment) await adminService.move(appointment.id, scheduledAt)
      else await adminService.book({ doctorId: doctor.id, clinicPatientId: patient.id, scheduledAt })
      onSave(date)
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar la cita.')
      if (err.response?.status === 409) {
        setSlot('')
        setSlots([])
        setLookup((value) => value + 1)
      }
    } finally {
      setSaving(false)
    }
  }

  function changeDate(value) {
    setDate(value)
    setSlot('')
    setSlots([])
    setError('')
  }

  return (
    <section className="card" aria-labelledby="reception-booking">
      <h2 className="section-title" id="reception-booking">{appointment ? 'Reprogramar cita' : 'Nueva cita de recepción'}</h2>
      {appointment ? (
        <div className="mb-4">
          <p><strong>{appointment.patient_name}</strong> con {appointment.doctor_name}</p>
          <p>Cita actual: {formatAppointment(appointment.scheduled_at)}</p>
        </div>
      ) : (
        <div className="mb-4">
          {patient ? (
            <div className="inline-actions">
              <p>Paciente: <strong>{patient.name}</strong></p>
              <button className="btn btn--secondary btn--sm" type="button" disabled={saving} onClick={() => setPatient(null)}>Cambiar paciente</button>
            </div>
          ) : addPatient ? (
            <PatientFields onSave={(contact) => { setPatient(contact); setAddPatient(false) }}
              onCancel={() => setAddPatient(false)} />
          ) : (
            <>
              <PatientDirectory onSelect={setPatient} />
              <button className="btn btn--secondary mt-2" type="button" onClick={() => setAddPatient(true)}>Registrar paciente</button>
            </>
          )}
        </div>
      )}
      {error && <p className="alert alert--error" role="alert">{error}</p>}
      <form onSubmit={save}>
        <fieldset disabled={saving}>
          <legend className="sr-only">Fecha y disponibilidad</legend>
          {!appointment && (
            <label className="input-group">Profesional
              <select value={doctorId} required onChange={(event) => { setDoctorId(event.target.value); changeDate(date) }}>
                <option value="">Selecciona un profesional</option>
                {doctors.filter((entry) => entry.active).map((entry) =>
                  <option value={entry.id} key={entry.id}>{entry.name} · {entry.specialty}</option>)}
              </select>
            </label>
          )}
          <label className="input-group">Fecha de la cita
            <input type="date" min={bogotaToday()} value={date} onChange={(event) => changeDate(event.target.value)} required />
          </label>
          {doctor && date && loading && <p role="status">Buscando horarios…</p>}
          {availabilityError && <p className="alert alert--error" role="alert">{availabilityError}</p>}
          {doctor && date && !loading && !availabilityError && slots.length === 0 && <p>No hay horarios disponibles para esta fecha.</p>}
          {slots.length > 0 && !loading && <TimeSlots slots={slots} selected={slot} onSelect={setSlot} label="Horarios en Bogotá" />}
          <div className="inline-actions mt-4">
            <button className="btn btn--primary" disabled={!slot || loading || (!patient && !appointment)}>
              {saving ? 'Guardando…' : appointment ? 'Confirmar cambio' : 'Confirmar cita'}
            </button>
            <button className="btn btn--secondary" type="button" onClick={onCancel}>Volver a agenda</button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}
