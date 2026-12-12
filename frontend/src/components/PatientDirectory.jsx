import React, { useEffect, useState } from 'react'
import { adminService } from '../services/adminService'

export function PatientDirectory({ onSelect, action = 'Seleccionar', revision, search, onSearch }) {
  const [filter, setFilter] = useState('')
  const query = search ?? filter
  const setQuery = onSearch || setFilter
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let stale = false
    setLoading(true)
    setError('')
    const timer = setTimeout(() => {
      adminService.getPatients(query)
        .then((rows) => { if (!stale) setResults(rows) })
        .catch(() => { if (!stale) setError('No se pudo consultar el directorio.') })
        .finally(() => { if (!stale) setLoading(false) })
    }, 200)
    return () => { stale = true; clearTimeout(timer) }
  }, [query, revision])

  return (
    <>
      <label className="input-group">Buscar por nombre, teléfono o correo
        <input type="text" maxLength="100" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {loading && <p role="status">Buscando pacientes…</p>}
      {error && <p className="alert alert--error" role="alert">{error}</p>}
      {!loading && !error && (
        results.length === 0 ? <p>No hay pacientes que coincidan con la búsqueda.</p> : (
          <>
            <ul className="record-list">
              {results.map((patient) => (
                <li key={patient.id}>
                  <div>
                    <strong>{patient.name}</strong>
                    {patient.phone && <p className="text-sm">{patient.phone}</p>}
                    {patient.email && <p className="text-sm">{patient.email}</p>}
                    {!patient.has_account && <p className="text-sm text-muted">Contacto sin cuenta</p>}
                  </div>
                  <button type="button" className="btn btn--secondary btn--sm"
                    aria-label={`${action} a ${patient.name}`} onClick={() => onSelect(patient)}>{action}</button>
                </li>
              ))}
            </ul>
            {results.length >= 100 && <p className="text-muted text-sm">Se muestran los primeros 100 resultados. Acota la búsqueda para ver otros contactos.</p>}
          </>
        )
      )}
    </>
  )
}

export function PatientFields({ patient, onSave, onCancel }) {
  const [fields, setFields] = useState({ name: patient?.name || '', phone: patient?.phone || '', email: patient?.email || '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function input(event) {
    setFields({ ...fields, [event.target.name]: event.target.value })
  }

  async function submit(event) {
    event.preventDefault()
    if (!fields.phone.trim() && !fields.email.trim()) {
      setError('Ingresa un teléfono o un correo electrónico.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const contact = patient ? await adminService.updatePatient(patient.id, fields) : await adminService.createPatient(fields)
      onSave(contact)
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo guardar el contacto.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      {error && <p className="alert alert--error" role="alert">{error}</p>}
      <fieldset disabled={saving}>
        <legend className="sr-only">Datos de contacto</legend>
        <label className="input-group">Nombre completo
          <input name="name" type="text" value={fields.name} onChange={input} maxLength="255" required />
        </label>
        <label className="input-group">Teléfono
          <input name="phone" type="tel" value={fields.phone} onChange={input} maxLength="50" />
        </label>
        <label className="input-group">Correo electrónico
          <input name="email" type="email" value={fields.email} onChange={input} maxLength="255" />
        </label>
        <div className="inline-actions">
          <button type="submit" className="btn btn--primary">{saving ? 'Guardando…' : 'Guardar paciente'}</button>
          {onCancel && <button type="button" className="btn btn--secondary" onClick={onCancel}>Volver</button>}
        </div>
      </fieldset>
    </form>
  )
}
