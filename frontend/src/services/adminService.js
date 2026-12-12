import api from './api'

export const adminService = {
  getClinic: () => api.get('/admin/clinic'),
  updateClinic: (settings) => api.patch('/admin/clinic', settings),
  getReport: ({ from, to, doctorId }) =>
    api.get('/admin/reports/appointments', { params: { from, to, doctorId: doctorId || undefined } }),
  getPatients: (q = '') => api.get('/admin/patients', { params: { q } }),
  getPatient: (id) => api.get(`/admin/patients/${id}`),
  createPatient: (details) => api.post('/admin/patients', details),
  updatePatient: (id, details) => api.patch(`/admin/patients/${id}`, details),
  getAppointment: (id) => api.get(`/admin/appointments/${id}`),
  getAgenda: (date, doctorId) => api.get('/admin/appointments', { params: { date, doctorId: doctorId || undefined } }),
  getAvailable: (specialtyId, date, doctorId, durationMinutes) =>
    api.get('/admin/appointments/available', { params: { specialtyId, date, doctorId, durationMinutes } }),
  getRebookingAvailability: (id, date) => api.get(`/admin/appointments/${id}/availability`, { params: { date } }),
  book: (details) => api.post('/admin/appointments', details),
  move: (id, scheduledAt) => api.patch(`/admin/appointments/${id}/reschedule`, { scheduledAt }),
  cancel: (id) => api.patch(`/admin/appointments/${id}/cancel`),
  close: (id, status) => api.patch(`/admin/appointments/${id}/outcome`, { status }),
  listDoctors: () => api.get('/admin/doctors'),
  getDoctor: (id) => api.get(`/admin/doctors/${id}`),
  updateDoctor: (id, details) => api.patch(`/admin/doctors/${id}`, details),
  createDoctor: (data) => api.post('/admin/doctors', data),
  setDoctorActive: (id, active) => api.patch(`/admin/doctors/${id}/status`, { active }),
}
