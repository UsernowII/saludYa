import React, { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { currentPath } from '../../utils/portalNavigation'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import { PatientDirectory, PatientFields } from '../../components/PatientDirectory'

export default function Patients() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const query = (params.get('q') || '').slice(0, 100)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')

  return (
    <div className="page page--no-nav">
      <AppBar title="Pacientes" />
      <AdminNav />
      <main className="page-content content-pad">
        {notice && <p className="alert alert--success" role="status">{notice}</p>}
        <div className="management-grid">
          <section className="card">
            <h2 className="section-title">Directorio del consultorio</h2>
            <PatientDirectory action="Ver ficha" revision={revision} search={query}
              onSearch={(q) => setParams(q ? { q } : {}, { replace: true })}
              onSelect={(entry) => navigate(`/admin/pacientes/${entry.id}`, { state: { from: currentPath(location) } })} />
          </section>
          <section className="card">
            <h2 className="section-title">Nuevo paciente</h2>
            <p className="text-muted mb-4">Estos datos se usan para gestionar citas del consultorio.</p>
            <PatientFields key={revision}
              onSave={() => {
                setNotice('Paciente registrado.')
                setRevision((value) => value + 1)
              }} />
          </section>
        </div>
      </main>
    </div>
  )
}
