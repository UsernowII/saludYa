const { query } = require('../config/database');

async function adminClinic(req, res, next) {
  try {
    const { rows } = await query(
      `SELECT c.id, c.slug, c.name, c.public_booking
       FROM clinics c JOIN users u ON u.clinic_id = c.id
       WHERE u.id = $1 AND u.role = 'admin'`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(403).json({ error: 'Tu cuenta no tiene un consultorio asignado.' });
    req.clinic = rows[0];
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { adminClinic };
