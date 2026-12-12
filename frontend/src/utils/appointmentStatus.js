export const APPOINTMENT_STATUS = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  rescheduled: 'Reprogramada',
  cancelled: 'Cancelada',
  completed: 'Atendida',
  no_show: 'Inasistencia',
}

export function isOpenAppointment(appointment) {
  return ['pending', 'confirmed', 'rescheduled'].includes(appointment.status)
}
