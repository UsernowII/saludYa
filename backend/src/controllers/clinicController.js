const { query } = require('../config/database');

const validSlug = (value) => typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
const validId = (value) => ['number', 'string'].includes(typeof value) &&
  /^[1-9]\d*$/.test(String(value)) && Number(value) <= 2147483647;

async function getPublicClinic(slug) {
  if (!validSlug(slug)) return null;
  const { rows } = await query('SELECT id, name, slug FROM clinics WHERE slug = $1 AND public_booking', [slug]);
  return rows[0] || null;
}

async function getProfile(req, res, next) {
  try {
    const clinic = await getPublicClinic(req.params.slug);
    if (!clinic) return res.status(404).json({ error: 'Consultorio no disponible para reservas.' });

    const { rows: specialties } = await query(
      `SELECT DISTINCT s.id, s.name FROM specialties s JOIN doctors d ON d.specialty_id = s.id
       WHERE d.clinic_id = $1 AND d.active ORDER BY s.name`,
      [clinic.id]
    );
    return res.json({ name: clinic.name, slug: clinic.slug, specialties });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getPublicClinic, getProfile, validId, validSlug };
