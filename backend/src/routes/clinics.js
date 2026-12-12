const router = require('express').Router();
const { getProfile } = require('../controllers/clinicController');
const { getAvailable } = require('../controllers/appointmentController');

/**
 * @swagger
 * /clinics/{slug}:
 *   get:
 *     summary: Public booking information for a practice
 *     security: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Public name, slug and bookable specialties
 *       404:
 *         description: The practice is unknown or online booking is disabled
 */
router.get('/:slug', getProfile);

/**
 * @swagger
 * /clinics/{slug}/availability:
 *   get:
 *     summary: Public appointment slots for one practice in Bogotá time
 *     security: []
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: specialtyId
 *         required: true
 *         schema: { type: integer }
 *       - in: query
 *         name: date
 *         required: true
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Available slots without patient information
 *       404:
 *         description: The practice is unknown or online booking is disabled
 */
router.get('/:slug/availability', getAvailable);

module.exports = router;
