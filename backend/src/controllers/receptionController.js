const { query, transaction } = require('../config/database');
const { isCalendarDate, bogotaNow } = require('../config/appointmentTime');
const { validId } = require('./clinicController');

const contactFields = 'id, name, email, phone, (user_id IS NOT NULL) AS has_account';

function patientDetails(body) {
  const { name, phone = '', email = '' } = body;
  if (typeof name !== 'string' || typeof phone !== 'string' || typeof email !== 'string') return null;
  const details = [name.trim(), email.trim().toLowerCase() || null, phone.trim() || null];
  if (!details[0] || details[0].length > 255 ||
      (details[1] && (details[1].length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details[1]))) ||
      (details[2] && details[2].length > 50) || (!details[1] && !details[2])) return null;
  return details;
}

async function getPatients(req, res, next) {
  try {
    const { q = '' } = req.query;
    if (typeof q !== 'string' || q.length > 100) return res.status(400).json({ error: 'Búsqueda inválida.' });
    const { rows } = await query(
      `SELECT ${contactFields} FROM clinic_patients WHERE clinic_id = $1
       AND strpos(lower(concat_ws(' ', name, email, phone)), lower($2)) > 0
       ORDER BY name, id LIMIT 100`,
      [req.clinic.id, q.trim()]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function createPatient(req, res, next) {
  try {
    const contact = patientDetails(req.body);
    if (!contact) return res.status(400).json({ error: 'Ingresa el nombre y al menos un teléfono o correo válido.' });

    const result = await transaction(async (db) => {
      await db('SELECT id FROM clinics WHERE id = $1 FOR UPDATE', [req.clinic.id]);
      const { rows: [existing] } = await db(
        `SELECT id FROM clinic_patients WHERE clinic_id = $1
          AND (($2::text IS NOT NULL AND lower(email) = $2)
            OR ($3::text IS NOT NULL AND phone = $3 AND lower(name) = lower($4)))
          LIMIT 1`,
        [req.clinic.id, contact[1], contact[2], contact[0]]
      );
      if (existing) return null;

      const { rows } = await db(
        `INSERT INTO clinic_patients (clinic_id, name, email, phone)
         VALUES ($1, $2, $3, $4) RETURNING ${contactFields}`,
        [req.clinic.id, ...contact]
      );
      return rows[0];
    });

    if (!result) return res.status(409).json({ error: 'Ya hay un paciente con esos datos. Búscalo antes de crear otro.' });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function updatePatient(req, res, next) {
  try {
    const contact = patientDetails(req.body);
    const { id } = req.params;
    if (!validId(id) || !contact) return res.status(400).json({ error: 'Revisa los datos del paciente.' });
    const { rows } = await query(
      `UPDATE clinic_patients SET name = $1, email = $2, phone = $3
       WHERE clinic_id = $4 AND id = $5 RETURNING ${contactFields}`,
      [...contact, req.clinic.id, id]
    );

    if (!rows[0]) return res.status(404).json({ error: 'Paciente no encontrado.' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
}

async function getAppointments(req, res, next) {
  try {
    const date = req.query.date ?? bogotaNow().slice(0, 10);
    const { doctorId = null } = req.query;
    if (!isCalendarDate(date) || (doctorId !== null && !validId(doctorId))) {
      return res.status(400).json({ error: 'Selecciona una fecha y un profesional válidos.' });
    }

    const { rows } = await query(
      `SELECT a.id, a.status, a.source, a.duration_minutes,
              a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
              d.id AS doctor_id, u.name AS doctor_name, d.specialty_id,
              p.name AS patient_name
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users u ON u.id = d.user_id
       JOIN clinic_patients p ON p.id = a.clinic_patient_id
       WHERE a.clinic_id = $1 AND a.scheduled_at::date = $2
       AND ($3::int IS NULL OR d.id = $3)
       ORDER BY a.scheduled_at, a.id`,
      [req.clinic.id, date, doctorId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function getPatient(req, res, next) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Paciente inválido.' });
    const { rows: [patient] } = await query(
      `SELECT ${contactFields} FROM clinic_patients WHERE clinic_id = $1 AND id = $2`,
      [req.clinic.id, id]
    );
    if (!patient) return res.status(404).json({ error: 'Paciente no encontrado.' });

    const { rows: appointments } = await query(
      `SELECT a.id, a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
              a.status, a.duration_minutes, u.name AS doctor_name
       FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
       WHERE a.clinic_id = $1 AND a.clinic_patient_id = $2
       ORDER BY a.scheduled_at DESC, a.id DESC LIMIT 30`,
      [req.clinic.id, id]
    );
    return res.json({ patient, appointments });
  } catch (err) {
    return next(err);
  }
}

function getClinic(req, res) {
  res.json(req.clinic);
}

async function updateClinic(req, res, next) {
  try {
    const { name, publicBooking } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 160 || typeof publicBooking !== 'boolean') {
      return res.status(400).json({ error: 'Ingresa un nombre válido y el estado del enlace.' });
    }
    const { rows: [clinic] } = await query(
      'UPDATE clinics SET name = $1, public_booking = $2 WHERE id = $3 RETURNING id, slug, name, public_booking',
      [name.trim(), publicBooking, req.clinic.id]
    );
    if (!clinic) return res.status(404).json({ error: 'Consultorio no encontrado.' });
    return res.json(clinic);
  } catch (err) {
    return next(err);
  }
}

module.exports = { updateClinic, getPatients, getPatient, createPatient, updatePatient, getAppointments, getClinic };
