import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppBar from '../../components/AppBar'
import DoctorNav from '../../components/DoctorNav'
import { doctorService } from '../../services/doctorService'
import { bogotaToday, calendarDay, formatDateOnly } from '../../utils/appointmentTime'

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DEFAULT_HOURS = {
  enabled: false, startTime: '08:00', endTime: '17:00', slotDurationMinutes: 30,
  breakEnabled: false, breakStart: '12:00', breakEnd: '13:00',
}

export default function Availability() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const agendaDate = params.get('date')
  const agenda = '/doctor/dashboard' + (calendarDay(agendaDate) ? '?date=' + agendaDate : '')
  const [revision, setRevision] = useState(0)
  const [week, setWeek] = useState(null)
  const [blocks, setBlocks] = useState([])
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setMessage(null)
    Promise.all([doctorService.getSchedule(), doctorService.getBlockedDates()])
      .then(([schedule, blocked]) => {
        if (cancelled) return
        const days = Array.from({ length: 7 }, () => ({ ...DEFAULT_HOURS }))
        for (const row of schedule) {
          days[row.day_of_week] = {
            ...DEFAULT_HOURS,
            enabled: true,
            startTime: row.start_time.slice(0, 5),
            endTime: row.end_time.slice(0, 5),
            slotDurationMinutes: row.slot_duration_minutes,
            ...(row.break_start && row.break_end && {
              breakEnabled: true, breakStart: row.break_start.slice(0, 5), breakEnd: row.break_end.slice(0, 5),
            }),
          }
        }
        setWeek(days)
        setBlocks(blocked)
      })
      .catch(() => { if (!cancelled) setMessage({ error: true, text: 'No se pudo cargar la disponibilidad.' }) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [revision])

  function updateDay(day, change) {
    setWeek((current) => current.map((row, index) => index === day ? { ...row, ...change } : row))
  }

  async function run(action, task, ok) {
    setBusy(action)
    setMessage(null)
    try {
      await task()
      setMessage({ action, text: ok })
    } catch (err) {
      setMessage({ action, error: true, text: err.response?.data?.error || 'No se pudo guardar el cambio. Intenta de nuevo.' })
    } finally {
      setBusy('')
    }
  }

  function saveWeek(event) {
    event.preventDefault()
    const schedules = week.flatMap(({ enabled, breakEnabled, breakStart, breakEnd, ...hours }, dayOfWeek) => enabled ? [{
      ...hours,
      dayOfWeek,
      slotDurationMinutes: Number(hours.slotDurationMinutes),
      breakStart: breakEnabled ? breakStart : null,
      breakEnd: breakEnabled ? breakEnd : null,
    }] : [])
    run('week', () => doctorService.saveSchedule(schedules), 'Horario semanal guardado.')
  }

  function block(event) {
    event.preventDefault()
    run('block', async () => {
      const added = await doctorService.blockDate(date, reason)
      setBlocks((current) => [...current, added].sort((a, b) => a.blocked_date.localeCompare(b.blocked_date)))
      setDate('')
      setReason('')
    }, 'Fecha bloqueada.')
  }

  function unblock(id) {
    run('unblock', async () => {
      await doctorService.unblockDate(id)
      setBlocks((current) => current.filter((item) => item.id !== id))
    }, 'Fecha desbloqueada.')
  }

  const feedback = message && (
    <p className={`alert mt-4 alert--${message.error ? 'error' : 'success'}`}
      role={message.error ? 'alert' : 'status'}>{message.text}</p>
  )

  return (
    <div className="page page--no-nav">
      <AppBar title="Disponibilidad" showBack onBack={() => navigate(agenda)} />
      <DoctorNav date={agendaDate} />
      <main className="page-content content-pad">
        {loading && <p role="status">Cargando disponibilidad…</p>}
        {message && !message.action && feedback}
        {!week && !loading && message?.error && <button className="btn btn--secondary" type="button"
          onClick={() => setRevision((value) => value + 1)}>Volver a intentar</button>}
        {week && (
          <div className="management-grid">
            <form className="card" onSubmit={saveWeek}>
              <h2 className="section-title">Horario semanal</h2>
              <p className="text-muted mb-2">Activa los días que atiendes y agrega un descanso si trabajas en dos tramos.</p>
              <p className="text-sm text-muted mb-4">Hora de Bogotá. Las citas ya agendadas se conservan.</p>
              <fieldset disabled={Boolean(busy)}>
                <legend className="sr-only">Días y horas de atención</legend>
                {DAYS.map((label, index) => {
                  const day = (index + 1) % 7
                  const entry = week[day]
                  return (
                    <div className="schedule-day" key={label}>
                      <label className="check-label">
                        <input type="checkbox" checked={entry.enabled}
                          onChange={(event) => updateDay(day, { enabled: event.target.checked })} />
                        {label}
                      </label>
                      {entry.enabled && (
                        <>
                          <div className="schedule-fields">
                            <label className="input-group">Inicio de jornada
                              <input aria-label={`Inicio de jornada, ${label}`} type="time" required value={entry.startTime}
                                onChange={(event) => updateDay(day, { startTime: event.target.value })} />
                            </label>
                            <label className="input-group">Fin de jornada
                              <input aria-label={`Fin de jornada, ${label}`} type="time" required value={entry.endTime}
                                onChange={(event) => updateDay(day, { endTime: event.target.value })} />
                            </label>
                            <label className="input-group">Minutos por cita
                              <input aria-label={`Minutos por cita, ${label}`} type="number" min="1" max="1439" required value={entry.slotDurationMinutes}
                                onChange={(event) => updateDay(day, { slotDurationMinutes: event.target.value })} />
                            </label>
                          </div>
                          <label className="check-label">
                            <input type="checkbox" aria-label={`Agregar descanso, ${label}`} checked={entry.breakEnabled}
                              onChange={(event) => updateDay(day, { breakEnabled: event.target.checked })} />
                            Agregar descanso
                          </label>
                          {entry.breakEnabled && (
                            <div className="schedule-fields">
                              <label className="input-group">Inicio del descanso
                                <input aria-label={`Inicio del descanso, ${label}`} type="time" required value={entry.breakStart}
                                  onChange={(event) => updateDay(day, { breakStart: event.target.value })} />
                              </label>
                              <label className="input-group">Fin del descanso
                                <input aria-label={`Fin del descanso, ${label}`} type="time" required value={entry.breakEnd}
                                  onChange={(event) => updateDay(day, { breakEnd: event.target.value })} />
                              </label>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
                <button className="btn btn--primary mt-4">{busy === 'week' ? 'Guardando…' : 'Guardar horario'}</button>
                {message?.action === 'week' && feedback}
              </fieldset>
            </form>
            <section className="card">
              <h2 className="section-title">Fechas bloqueadas</h2>
              <p className="text-muted mb-4">El bloqueo evita reservas nuevas. Las citas existentes se conservan.</p>
              <form onSubmit={block}>
                <fieldset disabled={Boolean(busy)}>
                  <legend className="sr-only">Bloquear una fecha</legend>
                  <div className="input-group">
                    <label htmlFor="block-date">Fecha</label>
                    <input id="block-date" type="date" min={bogotaToday()} required value={date}
                      onChange={(event) => setDate(event.target.value)} />
                  </div>
                  <div className="input-group">
                    <label htmlFor="block-reason">Motivo (opcional)</label>
                    <input id="block-reason" type="text" maxLength="255" value={reason}
                      onChange={(event) => setReason(event.target.value)} />
                  </div>
                  <button className="btn btn--secondary">Bloquear fecha</button>
                </fieldset>
              </form>
              {message?.action && message.action !== 'week' && feedback}
              {blocks.length === 0 ? <p className="text-muted mt-4">No tienes fechas bloqueadas.</p> : (
                <ul className="record-list mt-4">
                  {blocks.map((item) => (
                    <li key={item.id}>
                      <div>
                        <strong>{formatDateOnly(item.blocked_date)}</strong>
                        {item.reason && <p className="text-muted">{item.reason}</p>}
                      </div>
                      <button type="button" className="btn btn--secondary btn--sm"
                        disabled={Boolean(busy)} onClick={() => unblock(item.id)}
                        aria-label={`Desbloquear fecha ${formatDateOnly(item.blocked_date)}`}>Desbloquear</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
