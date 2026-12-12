import React, { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import AppBar from '../../components/AppBar'
import AdminNav from '../../components/AdminNav'
import RecordFeedback from '../../components/RecordFeedback'
import { PatientFields } from '../../components/PatientDirectory'
import { useRecord } from '../../hooks/useRecord'
import { adminService } from '../../services/adminService'
import { formatAppointment } from '../../utils/appointmentTime'
import { APPOINTMENT_STATUS } from '../../utils/appointmentStatus'
import { currentPath, portalReturn } from '../../utils/portalNavigation'

export default function PatientDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const requestedBack = portalReturn(location.state?.from, 'admin')
  const back = requestedBack?.split('?')[0] === '/admin/pacientes' ? requestedBack : '/admin/pacientes'
  const record = useRecord(id, adminService.getPatient)
  const data = record.value
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')

  return (
    <div className="page page--no-nav">
      <AppBar title="Ficha del paciente" showBack onBack={() => navigate(back)} />
      <AdminNav />
      <main className="page-content content-pad">
        <RecordFeedback record={record} />
        {notice && <p role="status" className="alert alert--success">{notice}</p>}
        {data && (
          <div className="management-grid">
            <section className="card workspace-panel">
              <h2 className="section-title">{data.patient.name}</h2>
              {editing ? (
                <PatientFields patient={data.patient} onCancel={() => setEditing(false)} onSave={(patient) => {
                  record.update({ ...data, patient })
                  setEditing(false)
                  setNotice('Datos de contacto actualizados.')
                }} />
              ) : (
                <>
                  <dl className="profile-details">
                    <div><dt>Teléfono</dt><dd>{data.patient.phone || 'Sin registrar'}</dd></div>
                    <div><dt>Correo</dt><dd>{data.patient.email || 'Sin registrar'}</dd></div>
                    <div><dt>Cuenta en SaludYa</dt><dd>{data.patient.has_account ? 'Vinculada' : 'Contacto de recepción'}</dd></div>
                  </dl>
                  <button className="btn btn--secondary mt-4" type="button" onClick={() => { setNotice(''); setEditing(true) }}>Editar contacto</button>
                </>
              )}
            </section>
            <section className="card workspace-panel">
              <h2 className="section-title">Últimas citas</h2>
              {data.appointments.length === 0 ? <p>Este paciente aún no tiene citas en el consultorio.</p> : (
                <ul className="record-list">
                  {data.appointments.map((appointment) => (
                    <li key={appointment.id}>
                      <div>
                        <strong>{formatAppointment(appointment.scheduled_at)}</strong>
                        <p className="text-sm">{appointment.doctor_name} · {APPOINTMENT_STATUS[appointment.status]}</p>
                      </div>
                      <Link to={`/admin/agenda/${appointment.id}`} state={{ from: currentPath(location) }}
                        className="btn btn--secondary btn--sm">Ver cita</Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        <Link to={back} className="btn btn--secondary mt-4">Volver a pacientes</Link>
      </main>
    </div>
  )
}
