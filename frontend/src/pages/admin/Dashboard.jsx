import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import BookingLink from '../../components/BookingLink'
import { bogotaToday, formatDateOnly } from '../../utils/appointmentTime'
import { appointmentService } from '../../services/appointmentService'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import { adminService } from '../../services/adminService'

const INITIAL_METRICS = {
  total:      null,
  confirmed:  null,
  cancelled:  null,
  attended:   null,
  absent:     null,
}

export default function AdminDashboard() {
  const [metrics, setMetrics] = useState(INITIAL_METRICS)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')
  const [clinic, setClinic] = useState(null)
  const [clinicError, setClinicError] = useState(false)

  useEffect(() => {
    let stale = false
    adminService.getClinic().then((data) => { if (!stale) setClinic(data) })
      .catch(() => { if (!stale) setClinicError(true) })
    return () => { stale = true }
  }, [])

  const todayLabel = formatDateOnly(bogotaToday(), {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })

  useEffect(() => {
    let cancelled = false

    async function fetchMetrics() {
      try {
        const data = await appointmentService.getAdminMetrics()
        if (!cancelled) {
          setMetrics({
            total:     data?.totalToday     ?? 0,
            confirmed: data?.confirmedToday ?? 0,
            cancelled: data?.cancelledToday ?? 0,
            attended:  data?.completedToday ?? 0,
            absent:    data?.noShowToday ?? 0,
          })
        }
      } catch {
        if (!cancelled) setError('No se pudieron cargar las métricas.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchMetrics()
    return () => { cancelled = true }
  }, [])

  const kpis = [
    {
      label: 'Total citas hoy',
      value: loading ? '…' : (metrics.total ?? '—'),
      color: 'var(--primary-400)',
    },
    {
      label: 'Confirmadas',
      value: loading ? '…' : (metrics.confirmed ?? '—'),
      color: 'var(--success-600)',
    },
    {
      label: 'Canceladas',
      value: loading ? '…' : (metrics.cancelled ?? '—'),
      color: 'var(--error-600)',
    },
    {
      label: 'Atendidas',
      value: loading ? '…' : (metrics.attended ?? '—'),
      color: 'var(--success-600)',
    },
    {
      label: 'Inasistencias',
      value: loading ? '…' : (metrics.absent ?? '—'),
      color: 'var(--warning-600)',
    },
  ]

  return (
    <div className="page page--no-nav">
      <AppBar title={clinic?.name || 'Administración'} />
      <AdminNav />

      <main className="page-content content-pad">
        {/* Date header */}
        <p
          style={{
            fontSize: '0.875rem',
            color: 'var(--gray-500)',
            textTransform: 'capitalize',
            marginBottom: 'var(--space-5)',
          }}
        >
          {todayLabel}
        </p>

        {/* Error */}
        {error && (
          <div className="alert alert--error">{error}</div>
        )}

        {/* KPI grid */}
        <h2 className="section-title">Resumen del día</h2>
        <div className="kpi-grid">
          {kpis.map(({ label, value, color }) => (
            <div
              key={label}
              className="kpi-card"
              style={{ borderLeftColor: color }}
            >
              <p className="kpi-card__label">{label}</p>
              <p className="kpi-card__value">{value}</p>
            </div>
          ))}
        </div>

        {clinicError && <p className="alert alert--error" role="alert">No se pudo cargar la configuración del consultorio.</p>}
        {clinic && (
          <div className="management-grid">
            <section className="card workspace-panel">
              <header className="workspace-panel__header">
                <h2 className="section-title">Reservas en línea</h2>
                <span className={`badge badge--${clinic.public_booking ? 'confirmed' : 'pending'}`}>{clinic.public_booking ? 'Activas' : 'Pausadas'}</span>
              </header>
              {clinic.public_booking
                ? <BookingLink slug={clinic.slug} />
                : <Link className="btn btn--secondary" to="/admin/configuracion">Configurar reservas</Link>}
            </section>
            <section className="card workspace-panel">
              <h2 className="section-title">Operación del consultorio</h2>
              <div className="inline-actions">
                <Link className="btn btn--primary" to="/admin/agenda">Abrir agenda</Link>
                <Link className="btn btn--secondary" to="/admin/informes">Consultar informes</Link>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
