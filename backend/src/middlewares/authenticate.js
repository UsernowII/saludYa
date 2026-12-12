const jwt = require('jsonwebtoken');
const { query } = require('../config/database');

/**
 * Verify the JWT sent in the Authorization: Bearer <token> header.
 * Attaches req.user = { id, email, role } on success.
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided. Authorization header required.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!Number.isInteger(decoded.id) || decoded.id < 1) throw new Error('Invalid subject');
  } catch (err) {
    const error = err.name === 'TokenExpiredError' ? 'Token expired.' : 'Invalid token.';
    return res.status(401).json({ error });
  }

  try {
    const { rows: [user] } = await query('SELECT id, email, role, session_version FROM users WHERE id = $1', [decoded.id]);
    if (!user || user.role !== decoded.role || user.session_version !== (decoded.sv ?? 0)) {
      return res.status(401).json({ error: 'La sesión ya no es válida. Inicia sesión de nuevo.' });
    }
    req.user = { id: user.id, email: user.email, role: user.role };
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-based authorisation middleware factory.
 * @param  {...string} roles  - Allowed role names.
 * @returns Express middleware
 *
 * @example
 *   router.post('/admin', authenticate, authorize('admin'), handler)
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden. Required role(s): ${roles.join(', ')}.`,
      });
    }

    next();
  };
}

module.exports = { authenticate, authorize };
