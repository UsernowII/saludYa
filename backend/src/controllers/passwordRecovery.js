const bcrypt = require('bcryptjs');
const { createHash, randomBytes } = require('node:crypto');
const { query, transaction } = require('../config/database');
const { sendEmail } = require('../services/emailService');

const genericMessage = 'Si hay una cuenta con ese correo, recibirás un enlace para cambiar tu contraseña.';
const invalidLink = 'El enlace es inválido, ya se usó o venció. Solicita uno nuevo.';
const digest = (token) => 'sha256:' + createHash('sha256').update(token).digest('hex');

async function issueToken(userId, hash) {
  return transaction(async (db) => {
    await db('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const { rows } = await db(
      `SELECT id FROM password_reset_tokens WHERE user_id = $1 AND NOT used
       AND expires_at > timezone('UTC', now()) + INTERVAL '59 minutes' LIMIT 1`,
      [userId]
    );
    if (rows.length) return false;

    await db(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES ($1, $2, timezone('UTC', now()) + INTERVAL '1 hour')`,
      [userId, hash]
    );
    return true;
  });
}

async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    if (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    res.set('Cache-Control', 'no-store');
    if (!process.env.SENDGRID_API_KEY) {
      return res.status(503).json({ error: 'La recuperación por correo no está disponible ahora. Intenta más tarde.' });
    }

    const { rows: [user] } = await query('SELECT id, email FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    if (user) {
      const url = new URL('/reset-password', process.env.FRONTEND_URL || 'http://localhost:5173');
      const token = randomBytes(32).toString('hex');
      url.hash = new URLSearchParams({ token }).toString();
      const hash = digest(token);

      if (await issueToken(user.id, hash)) {
        sendEmail({
          to: user.email,
          subject: 'Cambia tu contraseña de SaludYa',
          trackingSettings: {
            clickTracking: { enable: false, enableText: false },
            openTracking: { enable: false },
          },
          html: `<h1>Restablecer contraseña</h1>
            <p><a href="${url.href}">Elige una contraseña nueva</a></p>
            <p>El enlace vence en una hora. Si no solicitaste este cambio, ignora este correo.</p>`,
        }).then(async (accepted) => {
          if (!accepted) await query('DELETE FROM password_reset_tokens WHERE token = $1', [hash]);
        }).catch(async () => {
          console.error('No se pudo enviar el correo de recuperación.');
          try {
            await query('DELETE FROM password_reset_tokens WHERE token = $1', [hash]);
          } catch {
            console.error('No se pudo limpiar un enlace de recuperación no enviado.');
          }
        });
      }
    }
    return res.json({ message: genericMessage });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.body;
    res.set('Cache-Control', 'no-store');
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
      return res.status(400).json({ error: invalidLink, code: 'RESET_LINK_INVALID' });
    }
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Usa al menos 8 caracteres y un máximo de 72 bytes.' });
    }

    const hash = digest(token);
    const { rows: [candidate] } = await query(
      `SELECT user_id FROM password_reset_tokens WHERE token = $1
       AND NOT used AND expires_at > timezone('UTC', now())`,
      [hash]
    );
    if (!candidate) return res.status(400).json({ error: invalidLink, code: 'RESET_LINK_INVALID' });

    const passwordHash = await bcrypt.hash(password, 10);
    const changed = await transaction(async (db) => {
      await db('SELECT id FROM users WHERE id = $1 FOR UPDATE', [candidate.user_id]);
      const used = await db(
        `UPDATE password_reset_tokens SET used = TRUE WHERE token = $1
         AND NOT used AND expires_at > timezone('UTC', now()) RETURNING user_id`,
        [hash]
      );
      if (!used.rows.length) return false;
      await db('UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2',
        [passwordHash, candidate.user_id]);
      await db('UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1 AND NOT used', [candidate.user_id]);
      return true;
    });
    if (!changed) return res.status(400).json({ error: invalidLink, code: 'RESET_LINK_INVALID' });
    return res.json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = { forgotPassword, resetPassword };
