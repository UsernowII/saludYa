const { query, transaction } = require('../config/database');
const { bogotaNow, isCalendarDate, generateSlots } = require('../config/appointmentTime');

async function getDoctorId(userId, db = query, lock = false) {
  const { rows } = await db(
    lock ? 'SELECT id FROM doctors WHERE user_id = $1 FOR UPDATE' : 'SELECT id FROM doctors WHERE user_id = $1',
    [userId]
  );
  return rows[0]?.id;
}

const doctorNotFound = { error: 'No se encontró el perfil profesional.' };

async function getMyAppointments(req, res) {
  try {
    const date = req.query.date ?? bogotaNow().slice(0, 10);
    if (!isCalendarDate(date)) return res.status(400).json({ error: 'Indica una fecha válida.' });
    const doctorId = await getDoctorId(req.user.id);
    if (!doctorId) return res.status(404).json(doctorNotFound);

    const { rows } = await query(
      `SELECT a.id, a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
              a.status, a.notes, a.reminder_sent, a.created_at, a.duration_minutes, a.source,
              p.name AS patient_name, p.email AS patient_email, p.phone AS patient_phone
       FROM appointments a JOIN clinic_patients p ON p.id = a.clinic_patient_id
       WHERE a.doctor_id = $1 AND a.scheduled_at::date = $2
       ORDER BY a.scheduled_at ASC`,
      [doctorId, date]
    );
    return res.json(rows);
  } catch (err) {
    console.error('doctor getMyAppointments error:', err);
    return res.status(500).json({ error: 'No se pudo cargar la agenda.' });
  }
}

async function getSchedule(req, res) {
  try {
    const doctorId = await getDoctorId(req.user.id);
    if (!doctorId) return res.status(404).json(doctorNotFound);
    const { rows } = await query(
      `SELECT id, day_of_week, start_time, end_time, slot_duration_minutes, break_start, break_end
       FROM doctor_schedules WHERE doctor_id = $1 ORDER BY day_of_week`,
      [doctorId]
    );
    return res.json(rows);
  } catch (err) {
    console.error('getSchedule error:', err);
    return res.status(500).json({ error: 'No se pudo cargar el horario semanal.' });
  }
}

async function updateSchedule(req, res) {
  try {
    const { schedules, replace = false } = req.body;
    if (typeof replace !== 'boolean' || !Array.isArray(schedules) ||
        schedules.length > 7 || (!replace && schedules.length === 0)) {
      return res.status(400).json({ error: 'Indica los días del horario semanal.' });
    }

    const days = new Set();
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/;
    const entries = [];
    for (const item of schedules) {
      const { dayOfWeek, startTime, endTime, slotDurationMinutes = 30, breakStart = null, breakEnd = null } = item || {};
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || days.has(dayOfWeek) ||
          typeof startTime !== 'string' || typeof endTime !== 'string' ||
          !time.test(startTime) || !time.test(endTime) ||
          !generateSlots(startTime, endTime, slotDurationMinutes).length) {
        return res.status(400).json({ error: 'Revisa los horarios: cada día debe ser único y tener espacio para al menos una cita.' });
      }
      if (breakStart !== null || breakEnd !== null) {
        if (typeof breakStart !== 'string' || typeof breakEnd !== 'string' ||
            !time.test(breakStart) || !time.test(breakEnd) ||
            breakStart.slice(0, 5) >= breakEnd.slice(0, 5) ||
            !generateSlots(startTime, breakStart, slotDurationMinutes).length ||
            !generateSlots(breakEnd, endTime, slotDurationMinutes).length) {
          return res.status(400).json({ error: 'El descanso debe quedar dentro de la jornada y permitir al menos una cita antes y después.' });
        }
      }
      days.add(dayOfWeek);
      entries.push({
        day_of_week: dayOfWeek, start_time: startTime, end_time: endTime,
        slot_duration_minutes: slotDurationMinutes, break_start: breakStart, break_end: breakEnd,
      });
    }

    const rows = await transaction(async (db) => {
      const doctorId = await getDoctorId(req.user.id, db, true);
      if (!doctorId) return null;
      if (replace) {
        await db('DELETE FROM doctor_schedules WHERE doctor_id = $1 AND NOT (day_of_week = ANY($2::int[]))', [doctorId, [...days]]);
      }
      if (entries.length === 0) return [];
      const result = await db(
        `INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, break_start, break_end)
         SELECT $1, day_of_week, start_time, end_time, slot_duration_minutes, break_start, break_end
         FROM json_to_recordset($2::json) AS schedule(
           day_of_week int, start_time time, end_time time, slot_duration_minutes int, break_start time, break_end time
         )
         ON CONFLICT (doctor_id, day_of_week) DO UPDATE SET
           start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
           slot_duration_minutes = EXCLUDED.slot_duration_minutes,
           break_start = EXCLUDED.break_start, break_end = EXCLUDED.break_end
         RETURNING *`,
        [doctorId, JSON.stringify(entries)]
      );
      return result.rows;
    });

    return rows ? res.json(rows) : res.status(404).json(doctorNotFound);
  } catch (err) {
    console.error('updateSchedule error:', err);
    return res.status(500).json({ error: 'No se pudo guardar el horario semanal.' });
  }
}

async function addBlockedDate(req, res) {
  try {
    const { date, reason = '' } = req.body;
    if (!isCalendarDate(date) || date < bogotaNow().slice(0, 10) ||
        typeof reason !== 'string' || reason.length > 255) {
      return res.status(400).json({ error: 'Indica una fecha vigente y un motivo de hasta 255 caracteres.' });
    }

    const result = await transaction(async (db) => {
      const doctorId = await getDoctorId(req.user.id, db, true);
      if (!doctorId) return null;
      return db(
        `INSERT INTO blocked_dates (doctor_id, blocked_date, reason)
         SELECT $1, $2::date, $3
         WHERE NOT EXISTS (SELECT 1 FROM blocked_dates WHERE doctor_id = $1 AND blocked_date = $2::date)
         RETURNING id, blocked_date::text, reason`,
        [doctorId, date, reason.trim() || null]
      );
    });

    if (!result) return res.status(404).json(doctorNotFound);
    if (!result.rows[0]) return res.status(409).json({ error: 'Esa fecha ya está bloqueada.' });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('addBlockedDate error:', err);
    return res.status(500).json({ error: 'No se pudo bloquear la fecha.' });
  }
}

async function getBlockedDates(req, res) {
  try {
    const doctorId = await getDoctorId(req.user.id);
    if (!doctorId) return res.status(404).json(doctorNotFound);
    const { rows } = await query(
      'SELECT id, blocked_date::text, reason FROM blocked_dates WHERE doctor_id = $1 ORDER BY blocked_date ASC',
      [doctorId]
    );
    return res.json(rows);
  } catch (err) {
    console.error('getBlockedDates error:', err);
    return res.status(500).json({ error: 'No se pudieron cargar las fechas bloqueadas.' });
  }
}

async function deleteBlockedDate(req, res) {
  try {
    const { id } = req.params;
    if (!/^[1-9]\d*$/.test(id)) return res.status(400).json({ error: 'Identificador inválido.' });
    const result = await transaction(async (db) => {
      const doctorId = await getDoctorId(req.user.id, db, true);
      if (!doctorId) return null;
      return db('DELETE FROM blocked_dates WHERE doctor_id = $1 AND id = $2 RETURNING id', [doctorId, id]);
    });
    if (!result?.rows.length) return res.status(404).json({ error: 'Fecha bloqueada no encontrada.' });
    return res.status(204).end();
  } catch (err) {
    console.error('deleteBlockedDate error:', err);
    return res.status(500).json({ error: 'No se pudo desbloquear la fecha.' });
  }
}

module.exports = { getMyAppointments, getSchedule, updateSchedule, addBlockedDate, getBlockedDates, deleteBlockedDate };
