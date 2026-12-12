import React, { useEffect, useState } from 'react'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import { adminService } from '../../services/adminService'
import { bogotaToday, formatDateOnly } from '../../utils/appointmentTime'

const columns = [
  ['total', 'Citas'], ['reception', 'Recepción'], ['online', 'En línea'],
  ['attended', 'Atendidas'], ['noShow', 'Inasistencias'], ['cancelled', 'Canceladas'],
  ['open', 'Sin cierre'], ['reservedMinutes', 'Minutos reservados'],
]

function defaultPeriod() {
  const today = bogotaToday()
  const start = new Date(today + 'T12:00:00Z')
  start.setUTCDate(start.getUTCDate() - 6)
  return { from: start.toISOString().slice(0, 10), to: today, doctorId: '' }
}

function download(report, doctorId) {
  const lines = [
    ['Fecha', ...columns.map(([, title]) => title)],
    ...report.days.map((day) => [day.date, ...columns.map(([key]) => day[key])]),
    ['Total', ...columns.map(([key]) => report.totals[key])],
  ]
  const blob = new Blob(['\uFEFF' + lines.map((cells) => cells.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  const professional = doctorId ? `-profesional-${doctorId}` : ''
  link.download = `saludya-citas-${report.from}-${report.to}${professional}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Reports() {
  const [filters, setFilters] = useState(defaultPeriod)
  const [query, setQuery] = useState(filters)
  const [report, setReport] = useState(null)
  const [doctors, setDoctors] = useState([])
  const [doctorError, setDoctorError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let stale = false
    adminService.listDoctors().then((rows) => { if (!stale) setDoctors(rows) })
      .catch(() => { if (!stale) setDoctorError(true) })
    return () => { stale = true }
  }, [])

  useEffect(() => {
    let stale = false
    setLoading(true)
    setError('')
    setReport(null)
    adminService.getReport(query)
      .then((results) => { if (!stale) setReport(results) })
      .catch((err) => { if (!stale) setError(err.response?.data?.error || 'No se pudo cargar el informe.') })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [query])

  const selectedDoctor = doctors.find((doctor) => String(doctor.id) === query.doctorId)

  function update(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  return (
    <div className="page page--no-nav">
      <AppBar title="Informes" />
      <AdminNav />
      <main className="page-content content-pad">
        <form className="card filter-panel" onSubmit={(event) => { event.preventDefault(); setQuery({ ...filters }) }}>
          <label className="input-group">Desde
            <input type="date" name="from" value={filters.from} max={filters.to || undefined} required onChange={update} />
          </label>
          <label className="input-group">Hasta
            <input type="date" name="to" value={filters.to} min={filters.from || undefined} required onChange={update} />
          </label>
          <label className="input-group">Profesional
            <select name="doctorId" value={filters.doctorId} onChange={update}>
              <option value="">Todos</option>
              {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
            </select>
          </label>
          <button className="btn btn--primary" disabled={loading}>Consultar</button>
        </form>
        {doctorError && <p className="text-muted mt-2">El filtro de profesionales no está disponible. Puedes consultar el total del consultorio.</p>}
        {loading && <p className="mt-4" role="status">Consultando citas…</p>}
        {error && <p className="alert alert--error mt-4" role="alert">{error}</p>}
        {report && (
          <section className="report-results" aria-labelledby="report-title">
            <div className="report-heading">
              <div>
                <h2 className="section-title" id="report-title">Citas del periodo</h2>
                <p className="text-muted text-sm">{formatDateOnly(report.from)} – {formatDateOnly(report.to)}{selectedDoctor ? ' · ' + selectedDoctor.name : ''}</p>
              </div>
              <button type="button" className="btn btn--secondary" disabled={!report.days.length} onClick={() => download(report, query.doctorId)}>Descargar CSV</button>
            </div>
            <div className="report-cards">
              {columns.filter(([key]) => ['total', 'attended', 'noShow', 'reservedMinutes'].includes(key)).map(([key, label]) => (
                <div className="report-card" key={key}>
                  <p>{label}</p>
                  <strong>{report.totals[key].toLocaleString('es-CO')}</strong>
                </div>
              ))}
            </div>
            {report.totals.noShowRate !== null && (
              <p className="text-muted text-sm mt-2">Inasistencias entre citas con resultado: {report.totals.noShowRate.toLocaleString('es-CO')} %.</p>
            )}
            {report.days.length ? (
              <div className="report-table" tabIndex="0" role="region" aria-label="Detalle de citas por día">
                <table>
                  <thead><tr><th scope="col">Fecha</th>{columns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
                  <tbody>{report.days.map((day) => (
                    <tr key={day.date}>
                      <th scope="row">{formatDateOnly(day.date)}</th>
                      {columns.map(([key]) => <td key={key}>{day[key]}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="card mt-4">No hay citas para este periodo y filtro.</p>}
            <p className="text-sm text-muted mt-4">Los minutos reservados excluyen las cancelaciones. Una cita queda sin cierre hasta que se registra su resultado.</p>
          </section>
        )}
      </main>
    </div>
  )
}
