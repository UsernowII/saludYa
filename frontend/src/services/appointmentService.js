import api from './api'

export const appointmentService = {
  /**
   * Get available slots for a specialty on a given date.
   * Returns an array of { doctor, slots[] } objects.
   */
  getClinic: (slug) => api.get(`/clinics/${encodeURIComponent(slug)}`),
  getAvailable: (specialtyId, date, clinicSlug, doctorId, durationMinutes) =>
    api.get(clinicSlug ? `/clinics/${encodeURIComponent(clinicSlug)}/availability` : '/appointments/available',
      { params: { specialtyId, date, doctorId, durationMinutes } }),

  /**
   * Book an appointment.
   * scheduledAt: ISO 8601 string
   */
  create: (doctorId, scheduledAt, notes = '', clinicSlug) =>
    api.post('/appointments', { doctorId, scheduledAt, notes, clinicSlug }),

  /**
   * Get appointments for the currently authenticated patient.
   */
  getMyAppointments: () =>
    api.get('/appointments/my'),

  /**
   * Cancel an appointment by id.
   */
  cancel: (id) =>
    api.patch(`/appointments/${id}/cancel`),

  /**
   * Reschedule an existing appointment.
   * scheduledAt: ISO 8601 string
   */
  getRebookingAvailability: (id, date) => api.get(`/appointments/${id}/availability`, { params: { date } }),
  reschedule: (id, scheduledAt) =>
    api.patch(`/appointments/${id}/reschedule`, { scheduledAt }),

  /**
   * Get all available medical specialties.
   */
  getSpecialties: () =>
    api.get('/specialties'),

  /**
   * Admin: get aggregated metrics (today's totals).
   */
  getAdminMetrics: () =>
    api.get('/admin/metrics'),
}
