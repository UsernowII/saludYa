export const BOGOTA = 'America/Bogota'

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: BOGOTA })

export function bogotaDate(date) {
  return calendar.format(new Date(date))
}

export function bogotaToday() {
  return bogotaDate(new Date())
}

export function calendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function formatDateOnly(date, options) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('es-CO', { ...options, timeZone: BOGOTA })
}

export function formatAppointment(date) {
  return new Date(date).toLocaleString('es-CO', {
    dateStyle: 'long', timeStyle: 'short', timeZone: BOGOTA,
  })
}

export function appointmentTime(date, slot) {
  return date + 'T' + slot + ':00-05:00'
}
