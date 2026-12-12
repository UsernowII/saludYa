import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import { appointmentService } from '../../services/appointmentService'
import { adminService } from '../../services/adminService'

const EMPTY = { name: '', email: '', specialtyId: '', bio: '' }

export default function Doctors() {
  const navigate = useNavigate()
  const [doctors, setDoctors] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [credentials, setCredentials] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    Promise.all([adminService.listDoctors(), appointmentService.getSpecialties()])
      .then(([list, items]) => {
        if (cancelled) return
        setDoctors(list)
        setSpecialties(items)
        setAvailable(true)
      })
      .catch(() => { if (!cancelled) setError('No se pudo cargar la gestión de profesionales.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [revision])

  async function run(task) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await task()
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar el cambio. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  function create(event) {
    event.preventDefault()
    run(async () => {
      const { tempPassword, ...doctor } = await adminService.createDoctor({ ...form, specialtyId: Number(form.specialtyId) })
      const specialty = specialties.find((item) => item.id === doctor.specialty_id)
      setDoctors((current) => [...current, { ...doctor, specialty: specialty?.name }]
        .sort((a, b) => a.name.localeCompare(b.name, 'es-CO')))
      setCredentials({ email: doctor.email, tempPassword })
      setForm(EMPTY)
    })
  }

  function flip(doctor) {
    run(async () => {
      const updated = await adminService.setDoctorActive(doctor.id, !doctor.active)
      setDoctors((current) => current.map((item) => item.id === doctor.id ? { ...item, active: updated.active } : item))
      setNotice(updated.active ? 'Profesional habilitado para nuevas reservas.' : 'Se pausaron las nuevas reservas de este profesional.')
    })
  }

  function change(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  return (
    <div className="page page--no-nav">
      <AppBar title="Gestionar médicos" showBack onBack={() => navigate('/admin/dashboard')} />
      <AdminNav />
      <main className="page-content content-pad">
        {loading && <p role="status">Cargando profesionales…</p>}
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        {error && !available && !loading && <button className="btn btn--secondary" type="button" onClick={() => setRevision((value) => value + 1)}>Volver a intentar</button>}
        {notice && <div className="alert alert--success" role="status">{notice}</div>}
        {credentials && (
          <div className="card mb-4 credential-card">
            <p><strong>Cuenta creada para {credentials.email}.</strong></p>
            <p>Contraseña inicial: <code>{credentials.tempPassword}</code></p>
            <button className="btn btn--secondary btn--sm mt-2" type="button" onClick={() => setCredentials(null)}>Ocultar</button>
          </div>
        )}
        {available && (
          <div className="management-grid">
            <section className="card">
              <h2 className="section-title">Profesionales registrados</h2>
              <p className="text-muted mb-4">El estado indica si el profesional recibe nuevas reservas.</p>
              {doctors.length === 0 && <p>No hay profesionales registrados.</p>}
              <ul className="record-list">
                {doctors.map((doctor) => (
                  <li key={doctor.id}>
                    <div>
                      <strong>{doctor.name}</strong>
                      <p className="text-muted">{doctor.specialty}</p>
                      <p className="text-sm">{doctor.email}</p>
                    </div>
                    <div className="inline-actions">
                      <Link to={`/admin/doctors/${doctor.id}`} className="btn btn--secondary btn--sm">Ver ficha</Link>
                      <button type="button" className="btn btn--secondary btn--sm" disabled={busy}
                        aria-label={`${doctor.active ? 'Pausar' : 'Habilitar'} reservas de ${doctor.name}`}
                        onClick={() => flip(doctor)}>{doctor.active ? 'Pausar reservas' : 'Habilitar reservas'}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <form className="card" onSubmit={create}>
              <h2 className="section-title">Agregar profesional</h2>
              <fieldset disabled={busy || Boolean(credentials)}>
                <legend className="sr-only">Datos del profesional</legend>
                <label className="input-group">Nombre
                  <input type="text" name="name" required maxLength="255" value={form.name} onChange={change} />
                </label>
                <label className="input-group">Correo electrónico
                  <input type="email" name="email" required maxLength="255" value={form.email} onChange={change} />
                </label>
                <div className="input-group">
                  <label htmlFor="doctor-specialty">Especialidad</label>
                  <select id="doctor-specialty" name="specialtyId" required value={form.specialtyId} onChange={change}>
                    <option value="">Selecciona una especialidad</option>
                    {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </div>
                <label className="input-group">Biografía (opcional)
                  <textarea name="bio" rows="3" maxLength="1000" value={form.bio} onChange={change} />
                </label>
                <button className="btn btn--primary">Crear cuenta</button>
              </fieldset>
            </form>
          </div>
        )}
      </main>
    </div>
  )
}
