const { query, transaction } = require('../config/database');
const { bogotaNow, isCalendarDate, parseScheduledAt, generateSlots } = require('../config/appointmentTime');
const { getPublicClinic, validId, validSlug } = require('./clinicController');
const { sendAppointmentConfirmation } = require('../services/emailService');

const activeStatuses = ['pending', 'confirmed', 'rescheduled'];
const unavailable = { error: 'Ese horario ya no está disponible. Elige otro.' };
const notFound = { error: 'Cita no encontrada.' };
const patientUnavailable = { error: 'Ya hay otra cita de este paciente durante ese horario. Elige otro.' };
const returning = `id, patient_id, clinic_patient_id, doctor_id, clinic_id,
  scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
  duration_minutes, source, status, notes, reminder_sent, created_at`;

function endAt(start, duration) {
  return new Date(Date.parse(start + 'Z') + duration * 60000).toISOString().slice(0, 19);
}

function overlaps(start, end, booking) {
  return start < booking.ends_at && end > booking.starts_at;
}

function slotsFor(schedule, duration = schedule.slot_duration_minutes) {
  const periods = schedule.break_start
    ? [[schedule.start_time, schedule.break_start], [schedule.break_end, schedule.end_time]]
    : [[schedule.start_time, schedule.end_time]];
  return periods.flatMap(([start, end]) =>
    generateSlots(start, end, schedule.slot_duration_minutes).filter((time) => {
      return endAt('2000-01-01T' + time + ':00', duration) <= '2000-01-01T' + end.slice(0, 5) + ':00';
    })
  );
}

async function getAvailable(req, res, next, existing = null) {
  try {
    const { date } = req.query;
    const { specialtyId, doctorId, durationMinutes } = existing || req.query;
    const duration = durationMinutes === undefined ? null : Number(durationMinutes);
    if (!validId(specialtyId) || !isCalendarDate(date) ||
        (doctorId !== undefined && !validId(doctorId)) ||
        (duration !== null && (!validId(durationMinutes) || duration > 1439))) {
      return res.status(400).json({ error: 'Indica una especialidad y una fecha válidas.' });
    }

    const clinic = existing ? { id: existing.clinicId } : req.clinic || (req.params.slug ? await getPublicClinic(req.params.slug) : null);
    if (req.params.slug && !clinic) return res.status(404).json({ error: 'Consultorio no disponible para reservas.' });
    const now = bogotaNow();
    if (date < now.slice(0, 10)) return res.json([]);

    const { rows: doctors } = await query(
      `SELECT d.id AS doctor_id, u.name AS doctor_name, sp.name AS specialty,
              ds.start_time, ds.end_time, ds.slot_duration_minutes, ds.break_start, ds.break_end
       FROM doctors d
       JOIN clinics c ON c.id = d.clinic_id
       JOIN users u ON u.id = d.user_id
       JOIN specialties sp ON sp.id = d.specialty_id
       JOIN doctor_schedules ds ON ds.doctor_id = d.id
       WHERE d.specialty_id = $1 AND d.active = TRUE AND ds.day_of_week = $2
       AND (($3::int IS NULL AND c.slug = 'saludya' AND c.public_booking) OR d.clinic_id = $3)
       AND ($4::int IS NULL OR d.id = $4)`,
      [specialtyId, new Date(date).getUTCDay(), clinic?.id ?? null, doctorId ?? null]
    );
    if (doctors.length === 0) return res.json([]);

    const ids = doctors.map((doctor) => doctor.doctor_id);
    const [blocked, booked] = await Promise.all([
      query('SELECT doctor_id FROM blocked_dates WHERE doctor_id = ANY($1::int[]) AND blocked_date = $2', [ids, date]),
      query(
        `SELECT doctor_id, to_char(scheduled_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS starts_at,
                to_char(scheduled_at + make_interval(mins => duration_minutes), 'YYYY-MM-DD"T"HH24:MI:SS') AS ends_at
         FROM appointments WHERE doctor_id = ANY($1::int[])
           AND scheduled_at < $2::date + INTERVAL '1 day'
           AND scheduled_at + make_interval(mins => duration_minutes) > $2::date
           AND status IN ('pending', 'confirmed', 'rescheduled')
           AND ($3::int IS NULL OR id <> $3)`,
        [ids, date, existing?.id ?? null]
      ),
    ]);
    const blockedIds = new Set(blocked.rows.map((row) => row.doctor_id));
    const intervalsByDoctor = new Map();
    for (const interval of booked.rows) {
      if (!intervalsByDoctor.has(interval.doctor_id)) intervalsByDoctor.set(interval.doctor_id, []);
      intervalsByDoctor.get(interval.doctor_id).push(interval);
    }

    return res.json(doctors.filter((doctor) => !blockedIds.has(doctor.doctor_id)).map((doctor) => {
      const size = duration ?? doctor.slot_duration_minutes;
      const intervals = intervalsByDoctor.get(doctor.doctor_id) || [];
      return {
        doctorId: doctor.doctor_id,
        doctorName: doctor.doctor_name,
        specialty: doctor.specialty,
        slots: slotsFor(doctor, size).filter((slot) => {
          const start = date + 'T' + slot + ':00';
          return start > now && start !== existing?.currentStart && !intervals.some((interval) => overlaps(start, endAt(start, size), interval));
        }),
      };
    }).filter((doctor) => doctor.slots.length));
  } catch (err) {
    return next(err);
  }
}

// Booking writers and schedule changes take the same doctor lock.
async function getDoctorForBooking(db, doctorId) {
  const { rows } = await db(
    `SELECT d.id, d.clinic_id, d.active, u.name AS doctor_name, sp.name AS specialty, c.slug, c.public_booking
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     JOIN specialties sp ON sp.id = d.specialty_id
     JOIN clinics c ON c.id = d.clinic_id
     WHERE d.id = $1 FOR UPDATE OF d`,
    [doctorId]
  );
  return rows[0];
}

async function availableDuration(db, doctorId, start, duration = null, appointmentId = null) {
  const date = start.slice(0, 10);
  if (!start.endsWith(':00') || start <= bogotaNow()) return null;

  const { rows: [schedule] } = await db(
    `SELECT start_time, end_time, slot_duration_minutes, break_start, break_end FROM doctor_schedules
     WHERE doctor_id = $1 AND day_of_week = $2
     AND NOT EXISTS (SELECT 1 FROM blocked_dates WHERE doctor_id = $1 AND blocked_date = $3)`,
    [doctorId, new Date(date).getUTCDay(), date]
  );
  if (!schedule) return null;
  const size = duration ?? schedule.slot_duration_minutes;
  if (!slotsFor(schedule, size).includes(start.slice(11, 16))) return null;

  const conflict = await db(
    `SELECT 1 FROM appointments WHERE doctor_id = $1
     AND status IN ('pending', 'confirmed', 'rescheduled')
     AND scheduled_at < $3::timestamp
     AND scheduled_at + make_interval(mins => duration_minutes) > $2::timestamp
     AND ($4::int IS NULL OR id <> $4) LIMIT 1`,
    [doctorId, start, endAt(start, size), appointmentId]
  );
  return conflict.rows.length ? null : size;
}

async function hasPatientConflict(db, patientId, start, duration, appointmentId = null) {
  // Share the contact row lock across booking channels and professionals.
  await db('SELECT id FROM clinic_patients WHERE id = $1 FOR UPDATE', [patientId]);
  const { rows } = await db(
    `SELECT 1 FROM appointments WHERE clinic_patient_id = $1
     AND status IN ('pending', 'confirmed', 'rescheduled')
     AND scheduled_at < $3::timestamp
     AND scheduled_at + make_interval(mins => duration_minutes) > $2::timestamp
     AND ($4::int IS NULL OR id <> $4) LIMIT 1`,
    [patientId, start, endAt(start, duration), appointmentId]
  );
  return rows.length > 0;
}

async function getPatient(db, req, clinicId) {
  if (req.clinic) {
    const { rows } = await db(
      'SELECT id, user_id, name, email FROM clinic_patients WHERE clinic_id = $1 AND id = $2',
      [clinicId, req.body.clinicPatientId]
    );
    return rows[0];
  }
  const { rows } = await db(
    `INSERT INTO clinic_patients (clinic_id, user_id, name, email, phone)
     SELECT $1, id, name, email, phone FROM users WHERE id = $2 AND role = 'patient'
     ON CONFLICT (clinic_id, user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING id, user_id, name, email`,
    [clinicId, req.user.id]
  );
  return rows[0];
}

async function create(req, res, next) {
  try {
    const { doctorId, notes = '', clinicSlug = 'saludya', clinicPatientId } = req.body;
    const start = parseScheduledAt(req.body.scheduledAt);
    if (!validId(doctorId) || !start || typeof notes !== 'string' || notes.length > 1000 ||
        (req.clinic ? !validId(clinicPatientId) : !validSlug(clinicSlug))) {
      return res.status(400).json({ error: 'Revisa los datos de la cita.' });
    }
    const result = await transaction(async (db) => {
      const doctor = await getDoctorForBooking(db, doctorId);
      if (!doctor?.active || (req.clinic
        ? doctor.clinic_id !== req.clinic.id
        : doctor.slug !== clinicSlug || !doctor.public_booking)) {
        return { status: 404, body: { error: 'Profesional no disponible.' } };
      }
      const duration = await availableDuration(db, doctorId, start);
      if (duration === null) return { status: 409, body: unavailable };
      const patient = await getPatient(db, req, doctor.clinic_id);
      if (!patient) return { status: 404, body: { error: 'Paciente no encontrado en el consultorio.' } };
      if (await hasPatientConflict(db, patient.id, start, duration)) {
        return { status: 409, body: patientUnavailable };
      }

      const { rows: [appointment] } = await db(
        `INSERT INTO appointments
           (patient_id, clinic_patient_id, clinic_id, doctor_id, scheduled_at, duration_minutes, notes, source, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'confirmed')
         RETURNING ${returning}`,
        [patient.user_id, patient.id, doctor.clinic_id, doctorId, start, duration, notes.trim() || null,
          req.clinic ? 'reception' : 'online']
      );
      return {
        status: 201, body: { ...appointment, doctorName: doctor.doctor_name, specialty: doctor.specialty },
        doctor, patient,
      };
    });

    if (result.patient?.email) {
      sendAppointmentConfirmation(result.patient, result.body, result.doctor)
        .catch(() => console.error('No se pudo enviar la confirmación de la cita.'));
    }
    return res.status(result.status).json(result.body);
  } catch (err) {
    return next(err);
  }
}

async function getMyAppointments(req, res, next) {
  try {
    const { rows } = await query(
      `SELECT a.id, a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
              a.status, a.notes, a.reminder_sent, a.created_at, a.duration_minutes, a.source,
              u.name AS doctor_name, sp.name AS specialty, sp.id AS specialty_id, d.id AS doctor_id,
              c.slug AS clinic_slug, c.name AS clinic_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN clinics c ON c.id = a.clinic_id
       JOIN users u ON u.id = d.user_id
       JOIN specialties sp ON sp.id = d.specialty_id
       WHERE a.patient_id = $1
       ORDER BY a.scheduled_at DESC`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

function canAccess(appointment, req) {
  if (!appointment) return false;
  if (req.clinic) return appointment.clinic_id === req.clinic.id;
  if (req.user.role === 'doctor') return appointment.doctor_user_id === req.user.id;
  return req.user.role === 'patient' && appointment.patient_id === req.user.id;
}

function lookup(db, id) {
  return db(
    `SELECT a.id, a.patient_id, a.clinic_patient_id, a.doctor_id, a.clinic_id, a.duration_minutes, a.status,
      to_char(a.scheduled_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS current_start,
      d.user_id AS doctor_user_id, d.specialty_id
     FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE a.id = $1`,
    [id]
  );
}

async function getAppointmentDetail(req, res, next) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Cita inválida.' });
    const { rows: [appointment] } = await query(
      `SELECT a.id, a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
              a.status, a.source, a.duration_minutes, a.notes, p.id AS clinic_patient_id,
              p.name AS patient_name, p.email AS patient_email, p.phone AS patient_phone,
              u.name AS doctor_name, s.name AS specialty
       FROM appointments a JOIN clinic_patients p ON p.id = a.clinic_patient_id
       JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
       JOIN specialties s ON s.id = d.specialty_id
       WHERE a.id = $1 AND (($2::int IS NOT NULL AND a.clinic_id = $2) OR d.user_id = $3)`,
      [id, req.clinic?.id ?? null, req.user.role === 'doctor' ? req.user.id : null]
    );
    if (!appointment) return res.status(404).json(notFound);
    return res.json(appointment);
  } catch (err) {
    return next(err);
  }
}

async function getRebookingAvailability(req, res, next) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Cita inválida.' });
    const { rows: [appointment] } = await lookup(query, id);
    if (!canAccess(appointment, req)) return res.status(404).json(notFound);
    if (!activeStatuses.includes(appointment.status) || appointment.current_start <= bogotaNow()) {
      return res.status(409).json({ error: 'La cita ya no se puede reprogramar.' });
    }
    return getAvailable(req, res, next, {
      id: appointment.id, clinicId: appointment.clinic_id, specialtyId: appointment.specialty_id, doctorId: appointment.doctor_id,
      durationMinutes: appointment.duration_minutes, currentStart: appointment.current_start,
    });
  } catch (err) {
    return next(err);
  }
}

async function reschedule(req, res, next) {
  try {
    const { id } = req.params;
    const start = parseScheduledAt(req.body.scheduledAt);
    if (!validId(id) || !start) return res.status(400).json({ error: 'Indica una cita, fecha y hora válidas.' });

    const result = await transaction(async (db) => {
      const { rows: [appointment] } = await lookup(db, id);
      if (!canAccess(appointment, req)) return { status: 404, body: notFound };
      if (!activeStatuses.includes(appointment.status)) {
        return { status: 409, body: { error: 'La cita ya no se puede reprogramar.' } };
      }

      if (start === appointment.current_start) return { status: 409, body: { error: 'Selecciona un horario diferente al actual.' } };
      const doctor = await getDoctorForBooking(db, appointment.doctor_id);
      if (!doctor?.active ||
          (await availableDuration(db, appointment.doctor_id, start, appointment.duration_minutes, id)) === null) {
        return { status: 409, body: unavailable };
      }
      if (await hasPatientConflict(db, appointment.clinic_patient_id, start, appointment.duration_minutes, id)) {
        return { status: 409, body: patientUnavailable };
      }

      const updated = await db(
        `UPDATE appointments SET scheduled_at = $1, status = 'confirmed', reminder_sent = FALSE
         WHERE id = $2 AND status IN ('pending', 'confirmed', 'rescheduled') AND scheduled_at > $3::timestamp
         RETURNING ${returning}`,
        [start, id, bogotaNow()]
      );
      if (!updated.rows[0]) return { status: 409, body: { error: 'La cita cambió o ya pasó. Actualiza la agenda.' } };
      return { status: 200, body: updated.rows[0] };
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    return next(err);
  }
}

async function changeStatus(req, res, next, status) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Cita inválida.' });
    const { rows: [appointment] } = await lookup(query, id);
    if (!canAccess(appointment, req)) return res.status(404).json(notFound);

    // Only a patient cancellation needs to happen before the appointment.
    const timeLimit = status === 'cancelled' ? (req.user.role === 'patient' ? 'future' : 'any') : 'started';
    const { rows } = await query(
      `UPDATE appointments SET status = $2 WHERE id = $1 AND status IN ('pending', 'confirmed', 'rescheduled')
       AND ($3::text = 'any' OR ($3 = 'future' AND scheduled_at > $4::timestamp)
         OR ($3 = 'started' AND scheduled_at <= $4::timestamp))
       RETURNING ${returning}`,
      [id, status, timeLimit, bogotaNow()]
    );
    if (!rows[0]) return res.status(409).json({ error: 'La cita ya cambió o todavía no puede pasar a ese estado.' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
}

function cancel(req, res, next) {
  return changeStatus(req, res, next, 'cancelled');
}

function close(req, res, next) {
  const { status } = req.body;
  if (status !== 'completed' && status !== 'no_show') {
    return res.status(400).json({ error: 'Selecciona Atendida o Inasistencia.' });
  }
  return changeStatus(req, res, next, status);
}

module.exports = { getAvailable, getAppointmentDetail, getRebookingAvailability, create, getMyAppointments, cancel, reschedule, close };
