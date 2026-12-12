const bcrypt = require('bcryptjs');
const { randomBytes } = require('node:crypto');
const { query, transaction } = require('../config/database');
const { bogotaNow } = require('../config/appointmentTime');
const { validId } = require('./clinicController');

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * GET /api/admin/metrics
 * Return appointment counts for today.
 */
async function getMetrics(req, res) {
  try {
    const today = bogotaNow().slice(0, 10);

    const result = await query(
      `SELECT
         COUNT(*)                                                        AS total_today,
         COUNT(*) FILTER (WHERE status IN ('confirmed', 'rescheduled'))                   AS confirmed_today,
         COUNT(*) FILTER (WHERE status = 'cancelled')                   AS cancelled_today,
         COUNT(*) FILTER (WHERE status = 'completed')                   AS completed_today,
         COUNT(*) FILTER (WHERE status = 'no_show')                     AS no_show_today
       FROM appointments
       WHERE scheduled_at::date = $1 AND clinic_id = $2`,
      [today, req.clinic.id]
    );

    const row = result.rows[0];
    const totalToday = parseInt(row.total_today, 10);
    const cancelledToday = parseInt(row.cancelled_today, 10);

    const cancellationRate =
      totalToday > 0
        ? parseFloat(((cancelledToday / totalToday) * 100).toFixed(2))
        : 0;

    return res.status(200).json({
      totalToday,
      confirmedToday: parseInt(row.confirmed_today, 10),
      cancelledToday,
      completedToday: parseInt(row.completed_today, 10),
      noShowToday: parseInt(row.no_show_today, 10),
      cancellationRate,
    });
  } catch (err) {
    console.error('getMetrics error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
}

/**
 * GET /api/admin/doctors
 * Return all doctors with user info and specialty.
 */
async function getDoctors(req, res) {
  try {
    const result = await query(
      `SELECT
         d.id,
         d.bio,
         d.active,
         d.created_at,
         u.id    AS user_id,
         u.name,
         u.email,
         u.phone,
         sp.id   AS specialty_id,
         sp.name AS specialty
       FROM doctors d
       JOIN users       u  ON u.id  = d.user_id
       JOIN specialties sp ON sp.id = d.specialty_id
       WHERE d.clinic_id = $1 ORDER BY u.name ASC`,
      [req.clinic.id]
    );

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error('getDoctors error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
}

/**
 * POST /api/admin/doctors
 * Create a new doctor (also creates the underlying user account).
 * Body: { name, email, specialtyId, bio? }
 */
async function createDoctor(req, res) {
  try {
    const { name, email, specialtyId, bio = '' } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.length > 255 ||
        typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        !/^[1-9]\d*$/.test(String(specialtyId)) || typeof bio !== 'string' || bio.length > 1000) {
      return res.status(400).json({ error: 'Revisa el nombre, el correo, la especialidad y la biografía.' });
    }
    const tempPassword = randomBytes(18).toString('base64url');
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const doctor = await transaction(async (db) => {
      const specialty = await db('SELECT id FROM specialties WHERE id = $1', [specialtyId]);
      if (!specialty.rows.length) return null;

      const { rows: [user] } = await db(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'doctor')
         RETURNING id, name, email, role`,
        [name.trim(), email.trim().toLowerCase(), passwordHash]
      );
      const { rows } = await db(
        'INSERT INTO doctors (user_id, specialty_id, bio, clinic_id) VALUES ($1, $2, $3, $4) RETURNING *',
        [user.id, specialtyId, bio.trim() || null, req.clinic.id]
      );
      return { ...rows[0], name: user.name, email: user.email, role: user.role, specialtyId, tempPassword };
    });

    if (!doctor) return res.status(404).json({ error: 'Especialidad no encontrada.' });
    return res.status(201).json(doctor);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
    }
    console.error('createDoctor error:', err);
    return res.status(500).json({ error: 'No se pudo crear el profesional.' });
  }
}

async function readDoctor(db, clinicId, id, lock = false) {
  const { rows } = await db(
    `SELECT d.id, d.user_id, d.bio, d.active, u.name, u.email, u.phone,
            s.id AS specialty_id, s.name AS specialty
     FROM doctors d JOIN users u ON u.id = d.user_id JOIN specialties s ON s.id = d.specialty_id
     WHERE d.clinic_id = $1 AND d.id = $2 ${lock ? 'FOR UPDATE OF d' : ''}`,
    [clinicId, id]
  );
  return rows[0];
}

async function getDoctor(req, res, next) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'Profesional inválido.' });
    const doctor = await readDoctor(query, req.clinic.id, id);
    return doctor ? res.json(doctor) : res.status(404).json({ error: 'Profesional no encontrado.' });
  } catch (err) {
    return next(err);
  }
}

async function updateDoctor(req, res, next) {
  try {
    const { id } = req.params;
    const { name, phone = '', bio = '' } = req.body;
    if (!validId(id) || typeof name !== 'string' || !name.trim() || name.trim().length > 255 ||
        typeof phone !== 'string' || phone.trim().length > 50 ||
        typeof bio !== 'string' || bio.trim().length > 1000) {
      return res.status(400).json({ error: 'Revisa el nombre, el teléfono y la biografía.' });
    }

    const doctor = await transaction(async (db) => {
      const profile = await readDoctor(db, req.clinic.id, id, true);
      if (!profile) return null;
      const details = { name: name.trim(), phone: phone.trim() || null, bio: bio.trim() || null };
      await db('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [details.name, details.phone, profile.user_id]);
      await db('UPDATE doctors SET bio = $1 WHERE clinic_id = $2 AND id = $3', [details.bio, req.clinic.id, id]);
      return { ...profile, ...details };
    });

    return doctor ? res.json(doctor) : res.status(404).json({ error: 'Profesional no encontrado.' });
  } catch (err) {
    return next(err);
  }
}

async function toggleDoctorStatus(req, res) {
  try {
    const { id } = req.params;
    const { active } = req.body || {};
    if (!/^[1-9]\d*$/.test(id) || (active !== undefined && typeof active !== 'boolean')) {
      return res.status(400).json({ error: 'Estado o profesional inválido.' });
    }
    const { rows } = await query(
      'UPDATE doctors SET active = COALESCE($1::bool, NOT active) WHERE id = $2 AND clinic_id = $3 RETURNING *',
      [active ?? null, id, req.clinic.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Profesional no encontrado.' });
    return res.json(rows[0]);
  } catch (err) {
    console.error('toggleDoctorStatus error:', err);
    return res.status(500).json({ error: 'No se pudo actualizar el estado.' });
  }
}

module.exports = { getMetrics, getDoctors, getDoctor, createDoctor, updateDoctor, toggleDoctorStatus };
