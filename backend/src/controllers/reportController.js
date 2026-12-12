const { query } = require('../config/database');
const { isCalendarDate } = require('../config/appointmentTime');
const { validId } = require('./clinicController');

async function getAppointmentReport(req, res, next) {
  try {
    const { from, to, doctorId = null } = req.query;
    if (!isCalendarDate(from) || !isCalendarDate(to) || from > to ||
        (Date.parse(to) - Date.parse(from)) / 86400000 >= 90 ||
        (doctorId !== null && !validId(doctorId))) {
      return res.status(400).json({ error: 'Elige un periodo de hasta 90 días y un profesional válido.' });
    }
    const { rows } = await query(
      `SELECT to_char(scheduled_at::date, 'YYYY-MM-DD') AS day, status, source,
              COUNT(*)::int AS count, SUM(duration_minutes)::int AS minutes
       FROM appointments WHERE clinic_id = $1
         AND scheduled_at >= $2::date AND scheduled_at < $3::date + INTERVAL '1 day'
         AND ($4::int IS NULL OR doctor_id = $4)
       GROUP BY scheduled_at::date, status, source ORDER BY scheduled_at::date, status, source`,
      [req.clinic.id, from, to, doctorId]
    );

    const days = new Map();
    const totals = emptyRow();
    for (const row of rows) {
      if (!days.has(row.day)) days.set(row.day, { date: row.day, ...emptyRow() });
      add(totals, row);
      add(days.get(row.day), row);
    }
    const outcomes = totals.attended + totals.noShow;
    return res.json({
      from, to,
      totals: { ...totals, noShowRate: outcomes ? Math.round(totals.noShow * 1000 / outcomes) / 10 : null },
      days: [...days.values()],
    });
  } catch (err) {
    return next(err);
  }
}

function emptyRow() {
  return { total: 0, online: 0, reception: 0, open: 0, attended: 0, noShow: 0, cancelled: 0, reservedMinutes: 0 };
}

function add(target, row) {
  target.total += row.count;
  target[row.source === 'reception' ? 'reception' : 'online'] += row.count;
  if (row.status === 'cancelled') {
    target.cancelled += row.count;
    return;
  }
  target.reservedMinutes += row.minutes;
  const outcome = { completed: 'attended', no_show: 'noShow' }[row.status] || 'open';
  target[outcome] += row.count;
}

module.exports = { getAppointmentReport };
