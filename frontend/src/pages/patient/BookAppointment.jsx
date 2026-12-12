import React, { useContext, useReducer, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthContext } from '../../context/AuthContext'
import { bookingReducer, initialState } from '../../reducers/bookingReducer'
import { appointmentService } from '../../services/appointmentService'
import AppBar from '../../components/AppBar'
import BottomNav from '../../components/BottomNav'
import TimeSlots from '../../components/TimeSlots'
import { appointmentTime, bogotaToday, BOGOTA, formatDateOnly } from '../../utils/appointmentTime'

// Specialty icons mapping (fallback to 🩺)
const SPECIALTY_ICONS = {
  'Medicina General':      '👨‍⚕️',
  'Cardiología':           '❤️',
  'Dermatología':          '🧴',
  'Ginecología':           '🌸',
  'Oftalmología':          '👁️',
  'Ortopedia':             '🦴',
  'Pediatría':             '🧒',
  'Psicología':            '🧠',
  'Odontología':           '🦷',
  'Nutrición':             '🥗',
}

function getSpecialtyIcon(name) {
  return SPECIALTY_ICONS[name] ?? '🩺'
}

function formatDisplayDateTime(date, slot) {
  const dateStr = formatDateOnly(date, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const timeStr = new Date(appointmentTime(date, slot)).toLocaleTimeString('es-CO', {
    hour: '2-digit', minute: '2-digit', timeZone: BOGOTA,
  })
  return { dateStr, timeStr }
}

/* ── Step components ─────────────────────────────────────── */

function StepSpecialty({ dispatch, clinic }) {
  const [specialties, setSpecialties] = useState([])
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState('')

  useEffect(() => {
    let cancelled = false
    const request = clinic ? Promise.resolve(clinic.specialties) : appointmentService.getSpecialties()
    request
      .then((data) => { if (!cancelled) setSpecialties(data || []) })
      .catch(() => { if (!cancelled) setError('No se pudieron cargar las especialidades.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [clinic])

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-10)' }}>
        <div className="spinner spinner--lg" />
      </div>
    )
  }

  return (
    <div style={{ padding: 'var(--space-4)' }}>
      <h2 className="section-title">¿Qué especialidad necesitas?</h2>
      {clinic && <p className="text-muted mb-4">Consulta los horarios disponibles. Para confirmar tu cita necesitarás una cuenta de paciente.</p>}
      {error && <div className="alert alert--error">{error}</div>}
      {!error && specialties.length === 0 && <p>El consultorio no tiene especialidades disponibles para reservas.</p>}
      <div className="specialty-grid">
        {specialties.map((s) => (
          <button
            key={s.id}
            className="specialty-card"
            onClick={() => dispatch({ type: 'SELECT_SPECIALTY', payload: s })}
          >
            <div className="specialty-card__icon" aria-hidden="true">{getSpecialtyIcon(s.name)}</div>
            <div className="specialty-card__name">{s.name}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function StepDate({ state, dispatch }) {
  const [date, setDate] = useState(state.date || '')

  return (
    <div style={{ padding: 'var(--space-4)' }}>
      <h2 className="section-title">Selecciona una fecha</h2>
      <p className="text-muted text-sm" style={{ marginBottom: 'var(--space-4)' }}>
        Especialidad: <strong>{state.specialty?.name}</strong>
      </p>
      <div className="input-group">
        <label htmlFor="booking-date">Fecha de la cita</label>
        <input
          id="booking-date"
          type="date"
          min={bogotaToday()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <button
        className="btn btn--primary btn--block btn--lg"
        disabled={!date || date < bogotaToday()}
        onClick={() => dispatch({ type: 'SELECT_DATE', payload: date })}
        style={{ marginTop: 'var(--space-2)' }}
      >
        Continuar
      </button>
    </div>
  )
}

function StepDoctorSlot({ state, dispatch, clinicSlug }) {
  const [doctors, setDoctors]  = useState([])
  const [loading, setLoading]  = useState(true)
  const [error, setError]      = useState('')
  const [selected, setSelected] = useState(
    state.doctor && state.slot ? { doctorId: state.doctor.doctorId, slot: state.slot } : null
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    appointmentService.getAvailable(state.specialty.id, state.date, clinicSlug)
      .then((data) => { if (!cancelled) setDoctors(data || []) })
      .catch(() => { if (!cancelled) setError('No se pudo consultar la disponibilidad. Vuelve a intentar.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [state.specialty.id, state.date, clinicSlug])

  const displayDate = formatDateOnly(state.date, {
    weekday: 'long', month: 'long', day: 'numeric',
  })

  const handleSlotClick = (doctor, slot) => {
    setSelected({ doctorId: doctor.doctorId, slot })
  }

  const handleContinue = () => {
    if (!selected) return
    const doctor = doctors.find((d) => d.doctorId === selected.doctorId)
    if (!doctor?.slots.includes(selected.slot)) return
    dispatch({
      type: 'SELECT_SLOT',
      payload: { doctor, slot: selected.slot },
    })
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-10)' }}>
        <div className="spinner spinner--lg" />
      </div>
    )
  }

  return (
    <div style={{ padding: 'var(--space-4)' }}>
      <h2 className="section-title">Elige médico y horario</h2>
      <p className="text-muted text-sm" style={{ marginBottom: 'var(--space-4)' }}>
        {state.specialty?.name} · {displayDate}
      </p>

      {error && <div className="alert alert--error">{error}</div>}

      {!error && doctors.length === 0 && (
        <div className="empty-state">
          <span className="empty-state__icon">🗓️</span>
          <p className="empty-state__text">No hay horarios disponibles para esta fecha.</p>
          <button type="button" className="btn btn--secondary mt-4" onClick={() => dispatch({ type: 'BACK' })}>
            Cambiar fecha
          </button>
        </div>
      )}

      {doctors.map((doctor) => (
        <div key={doctor.doctorId} className="doctor-group">
          <div className="doctor-group__header">
            <div className="avatar avatar--md">{doctor.doctorName?.charAt(0) ?? 'D'}</div>
            <div>
              <div className="doctor-group__name">{doctor.doctorName}</div>
              <div className="doctor-group__specialty">{doctor.specialty || state.specialty?.name}</div>
            </div>
          </div>
          <TimeSlots
            slots={doctor.slots}
            label={`Horarios de ${doctor.doctorName}`}
            selected={selected?.doctorId === doctor.doctorId ? selected.slot : null}
            onSelect={(slot) => handleSlotClick(doctor, slot)}
          />
        </div>
      ))}

      {doctors.length > 0 && (
        <button
          className="btn btn--primary btn--block btn--lg"
          disabled={!doctors.some((doctor) => doctor.doctorId === selected?.doctorId && doctor.slots.includes(selected.slot))}
          onClick={handleContinue}
          style={{ marginTop: 'var(--space-4)' }}
        >
          Continuar
        </button>
      )}
    </div>
  )
}

function StepConfirm({ state, dispatch, onConfirm, loading, signIn, staff }) {
  if (!state.doctor || !state.slot || !state.date) return null
  const { dateStr, timeStr } = formatDisplayDateTime(state.date, state.slot)

  return (
    <div style={{ padding: 'var(--space-4)' }}>
      <h2 className="section-title">{signIn ? 'Revisa el horario elegido' : 'Confirma tu cita'}</h2>

      <div className="card">
        <div className="confirm-row">
          <span className="confirm-row__label">Especialidad</span>
          <span className="confirm-row__value">{state.specialty?.name}</span>
        </div>
        <div className="confirm-row">
          <span className="confirm-row__label">Médico</span>
          <span className="confirm-row__value">{state.doctor?.doctorName}</span>
        </div>
        <div className="confirm-row">
          <span className="confirm-row__label">Fecha</span>
          <span className="confirm-row__value" style={{ textTransform: 'capitalize' }}>{dateStr}</span>
        </div>
        <div className="confirm-row">
          <span className="confirm-row__label">Hora</span>
          <span className="confirm-row__value">{timeStr}</span>
        </div>
      </div>

      {signIn ? (
        <div className="mt-4">
          <p className="text-muted mb-2">Guardaremos tu selección mientras ingresas o creas tu cuenta.</p>
          <div className="inline-actions">
            <Link className="btn btn--primary" to="/login" state={signIn}>Iniciar sesión</Link>
            <Link className="btn btn--secondary" to="/register" state={signIn}>Crear cuenta</Link>
          </div>
        </div>
      ) : staff ? (
        <p className="alert alert--warning mt-4">Para confirmar desde este enlace necesitas una cuenta de paciente. <Link to="/profile">Ir a perfil</Link></p>
      ) : (
        <button className="btn btn--primary btn--block btn--lg mt-4" onClick={onConfirm} disabled={loading}>
          {loading ? 'Agendando…' : 'Confirmar cita'}
        </button>
      )}

      <button
        className="btn btn--ghost btn--block"
        disabled={loading}
        onClick={() => dispatch({ type: 'BACK' })}
        style={{ marginTop: 'var(--space-2)' }}
      >
        Cambiar horario
      </button>
    </div>
  )
}

function StepSuccess({ state, navigate }) {
  if (!state.doctor || !state.slot || !state.date) return null
  const { dateStr, timeStr } = formatDisplayDateTime(state.date, state.slot)

  return (
    <div className="success-screen">
      <div className="success-screen__icon">✅</div>
      <h2 className="success-screen__title">¡Cita agendada!</h2>
      <p className="success-screen__subtitle">
        Tu cita con {state.doctor?.doctorName} fue confirmada.
      </p>
      <div className="card" style={{ width: '100%', maxWidth: 320, textAlign: 'left' }}>
        <div className="confirm-row">
          <span className="confirm-row__label">Fecha</span>
          <span className="confirm-row__value" style={{ textTransform: 'capitalize' }}>{dateStr}</span>
        </div>
        <div className="confirm-row">
          <span className="confirm-row__label">Hora</span>
          <span className="confirm-row__value">{timeStr}</span>
        </div>
      </div>
      <button
        className="btn btn--primary btn--lg"
        onClick={() => navigate('/appointments')}
        style={{ marginTop: 'var(--space-2)' }}
      >
        Ver mis citas
      </button>
    </div>
  )
}

/* ── Main component ──────────────────────────────────────── */

const TOTAL_STEPS = 4

export default function BookAppointment({ clinic }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, loading: loadingSession } = useContext(AuthContext)
  const saved = location.state?.booking
  const resume = clinic && saved?.step === 4 && saved.doctor?.doctorId && saved.specialty?.id && saved.date && saved.slot
  const [state, dispatch] = useReducer(bookingReducer, resume ? saved : initialState)
  const signIn = clinic && !user ? {
    returnTo: `/consultorios/${clinic.slug}/reservar`,
    booking: state,
  } : null
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [confirmError, setConfirmError]     = useState('')

  const handleBack = () => {
    if (confirmLoading) return
    setConfirmError('')
    if (state.step <= 1) {
      navigate('/dashboard')
    } else {
      dispatch({ type: 'BACK' })
    }
  }

  const handleConfirm = async () => {
    if (user?.role !== 'patient' || confirmLoading) return
    setConfirmError('')
    setConfirmLoading(true)
    try {
      const scheduledAt = appointmentTime(state.date, state.slot)
      await appointmentService.create(state.doctor.doctorId, scheduledAt, '', clinic?.slug)
      dispatch({ type: 'CONFIRM' })
    } catch (err) {
      if (err.response?.status === 409) dispatch({ type: 'BACK' })
      setConfirmError(
        err.response?.data?.error || 'No se pudo agendar la cita. Intenta de nuevo.'
      )
    } finally {
      setConfirmLoading(false)
    }
  }

  return (
    <div className={`page${user?.role === 'patient' ? '' : ' page--no-nav'}`}>
      <AppBar
        title={clinic?.name || 'Agendar cita'}
        showBack={state.step < 5 && (!clinic || state.step > 1)}
        onBack={handleBack}
      />

      <main className="page-content booking-content">
        {/* Step indicator */}
        {state.step < 5 && (
          <div className="step-indicator">
            {Array.from({ length: TOTAL_STEPS }, (_, i) => (
              <div
                key={i}
                className={`step-dot${
                  i + 1 === state.step ? ' step-dot--active'
                  : i + 1 < state.step  ? ' step-dot--done'
                  : ''
                }`}
              />
            ))}
          </div>
        )}

        {/* Confirm error */}
        {confirmError && (
          <div style={{ padding: '0 var(--space-4)' }}>
            <div className="alert alert--error">{confirmError}</div>
          </div>
        )}

        {/* Step content */}
        {state.step === 1 && (
          <StepSpecialty dispatch={dispatch} clinic={clinic} />
        )}

        {state.step === 2 && (
          <StepDate state={state} dispatch={dispatch} />
        )}

        {state.step === 3 && (
          <StepDoctorSlot state={state} dispatch={dispatch} clinicSlug={clinic?.slug} />
        )}

        {state.step === 4 && !loadingSession && (
          <StepConfirm
            state={state}
            dispatch={dispatch}
            onConfirm={handleConfirm}
            loading={confirmLoading}
            signIn={signIn}
            staff={Boolean(user && user.role !== 'patient')}
          />
        )}

        {state.step === 5 && (
          <StepSuccess state={state} navigate={navigate} />
        )}

      </main>
      {user?.role === 'patient' && <BottomNav />}
    </div>
  )
}
