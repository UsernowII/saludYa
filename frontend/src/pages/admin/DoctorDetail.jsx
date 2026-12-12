import React, { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import RecordFeedback from '../../components/RecordFeedback'
import { useRecord } from '../../hooks/useRecord'
import { adminService } from '../../services/adminService'

function initialFields(doctor) {
  return { name: doctor.name, phone: doctor.phone || '', bio: doctor.bio || '' }
}

function DoctorForm({ doctor, onSave }) {
  const [form, setForm] = useState(() => initialFields(doctor))
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = ['name', 'phone', 'bio'].some((field) => form[field].trim() !== initialFields(doctor)[field])

  function change(event) {
    setForm((value) => ({ ...value, [event.target.name]: event.target.value }))
    setStatus('')
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setStatus('')
    try {
      const updated = await adminService.updateDoctor(doctor.id, form)
      onSave(updated)
      setForm(initialFields(updated))
      setStatus('Perfil profesional actualizado.')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar el perfil.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="card workspace-panel" onSubmit={submit}>
      <h2 className="section-title">Datos del profesional</h2>
      {status && <p role="status" className="alert alert--success">{status}</p>}
      {error && <p role="alert" className="alert alert--error">{error}</p>}
      <fieldset disabled={saving}>
        <legend className="sr-only">Editar datos profesionales</legend>
        <label className="input-group">Nombre
          <input type="text" name="name" maxLength="255" required value={form.name} onChange={change} />
        </label>
        <label className="input-group">Teléfono
          <input type="tel" name="phone" maxLength="50" value={form.phone} onChange={change} />
        </label>
        <label className="input-group">Biografía
          <textarea name="bio" rows="4" maxLength="1000" value={form.bio} onChange={change} />
        </label>
        <button className="btn btn--primary" disabled={!dirty || !form.name.trim()}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
      </fieldset>
    </form>
  )
}

export default function DoctorDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const record = useRecord(id, adminService.getDoctor)
  const doctor = record.value
  return (
    <div className="page page--no-nav">
      <AppBar title="Ficha del profesional" showBack onBack={() => navigate('/admin/doctors')} />
      <AdminNav />
      <main className="page-content content-pad">
        <RecordFeedback record={record} />
        {doctor && (
          <div className="management-grid">
            <section className="card workspace-panel">
              <h2 className="section-title">{doctor.name}</h2>
              <dl className="profile-details">
                <div><dt>Especialidad</dt><dd>{doctor.specialty}</dd></div>
                <div><dt>Correo de acceso</dt><dd>{doctor.email}</dd></div>
                <div><dt>Reservas nuevas</dt><dd>{doctor.active ? 'Habilitadas' : 'Pausadas'}</dd></div>
              </dl>
            </section>
            <DoctorForm key={doctor.id} doctor={doctor} onSave={record.update} />
          </div>
        )}
        <Link to="/admin/doctors" className="btn btn--secondary mt-4">Volver a profesionales</Link>
      </main>
    </div>
  )
}
