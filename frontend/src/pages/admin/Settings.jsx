import React, { useEffect, useState } from 'react'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import BookingLink from '../../components/BookingLink'
import { adminService } from '../../services/adminService'

const fields = (clinic) => ({ name: clinic.name, publicBooking: clinic.public_booking })

export default function Settings() {
  const [clinic, setClinic] = useState(null)
  const [form, setForm] = useState(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let stale = false
    setError('')
    adminService.getClinic().then((org) => {
      if (!stale) { setClinic(org); setForm(fields(org)) }
    }).catch(() => {
      if (!stale) setError('No se pudo cargar la configuración.')
    })
    return () => { stale = true }
  }, [retry])

  function change(partial) {
    setForm((current) => ({ ...current, ...partial }))
    setNotice('')
  }

  async function save(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const saved = await adminService.updateClinic(form)
      setClinic(saved)
      setForm(fields(saved))
      setNotice('Configuración guardada.')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar la configuración.')
    } finally {
      setBusy(false)
    }
  }

  const dirty = Boolean(form && (form.name.trim() !== clinic.name || form.publicBooking !== clinic.public_booking))
  return (
    <div className="page page--no-nav">
      <AppBar title="Configuración" />
      <AdminNav />
      <main className="page-content content-pad">
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {notice && <p role="status" className="alert alert--success">{notice}</p>}
        {!clinic && (error
          ? <button type="button" className="btn btn--secondary" onClick={() => setRetry((value) => value + 1)}>Volver a intentar</button>
          : <p role="status">Cargando configuración…</p>)}
        {form && (
          <div className="management-grid">
            <form className="card workspace-panel" onSubmit={save} aria-busy={busy}>
              <h2 className="section-title">Datos del consultorio</h2>
              <fieldset disabled={busy}>
                <legend className="sr-only">Datos y opciones de reserva</legend>
                <label className="input-group">Nombre público
                  <input type="text" maxLength="160" required value={form.name} onChange={(event) => change({ name: event.target.value })} />
                </label>
                <div className="setting-switch">
                  <label className="check-label">
                    <input type="checkbox" checked={form.publicBooking} onChange={(event) => change({ publicBooking: event.target.checked })} />
                    Permitir nuevas reservas en línea
                  </label>
                  <p className="text-sm text-muted">Puedes seguir agendando en recepción. Los pacientes conservan el acceso a sus citas actuales.</p>
                </div>
                <button className="btn btn--primary mt-4" disabled={!dirty || !form.name.trim()}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
                {dirty && <button className="btn btn--ghost mt-4" type="button" onClick={() => setForm(fields(clinic))}>Descartar cambios</button>}
              </fieldset>
            </form>
            <section className="card workspace-panel">
              <header className="workspace-panel__header">
                <h2 className="section-title">Enlace público</h2>
                <span className={`badge badge--${clinic.public_booking ? 'confirmed' : 'pending'}`}>{clinic.public_booking ? 'Activo' : 'Pausado'}</span>
              </header>
              {clinic.public_booking ? <BookingLink slug={clinic.slug} /> : <p>Activa las reservas en línea para compartir el enlace.</p>}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
