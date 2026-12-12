import api from './api'

export const doctorService = {
  closeAppointment: (id, status) => api.patch(`/doctors/appointments/${id}/outcome`, { status }),
  getAppointment: (id) => api.get(`/doctors/appointments/${id}`),
  getAppointments: (date) => api.get('/doctors/appointments', { params: { date } }),
  getSchedule: () => api.get('/doctors/schedule'),
  saveSchedule: (schedules) => api.put('/doctors/schedule', { schedules, replace: true }),
  getBlockedDates: () => api.get('/doctors/blocked-dates'),
  blockDate: (date, reason) => api.post('/doctors/blocked-dates', { date, reason }),
  unblockDate: (id) => api.delete(`/doctors/blocked-dates/${id}`),
}
