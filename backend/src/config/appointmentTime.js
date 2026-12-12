const BOGOTA = 'America/Bogota';
const dateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: BOGOTA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function bogotaNow() {
  return dateTime.format(new Date()).replace(' ', 'T');
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// The existing PostgreSQL TIMESTAMP column stores Bogotá wall time.
function parseScheduledAt(value) {
  if (typeof value !== 'string') return null;
  const parts = value.match(/^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)(?::([0-5]\d)(?:\.0{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!parts || !isCalendarDate(parts[1])) return null;

  const wall = parts[1] + 'T' + parts[2] + ':' + (parts[3] || '00');
  if (!parts[4]) return wall;

  const instant = new Date(wall + parts[4]);
  return Number.isNaN(instant.getTime()) ? null : dateTime.format(instant).replace(' ', 'T');
}

function generateSlots(start, end, duration) {
  const toMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const slots = [];
  if (!Number.isInteger(duration) || duration < 1) return slots;
  for (let minute = toMinutes(start); minute + duration <= toMinutes(end); minute += duration) {
    slots.push(String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'));
  }
  return slots;
}

module.exports = { BOGOTA, bogotaNow, isCalendarDate, parseScheduledAt, generateSlots };
