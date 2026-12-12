const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authenticate');
const {
  getMetrics,
  getDoctors,
  getDoctor,
  updateDoctor,
  createDoctor,
  toggleDoctorStatus,
} = require('../controllers/adminController');

const { adminClinic } = require('../middlewares/clinicScope');
const { getAppointmentReport } = require('../controllers/reportController');
const reception = require('../controllers/receptionController');
const appointments = require('../controllers/appointmentController');

router.use(authenticate, authorize('admin'), adminClinic);

/**
 * @swagger
 * tags:
 *   name: Admin
 *   description: Administrative endpoints (admin role required)
 */

/**
 * @swagger
 * /admin/metrics:
 *   get:
 *     summary: Get today's appointment metrics
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Appointment statistics for today
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 totalToday:
 *                   type: integer
 *                 confirmedToday:
 *                   type: integer
 *                 cancelledToday:
 *                   type: integer
 *                 completedToday:
 *                   type: integer
 *                 cancellationRate:
 *                   type: number
 *                   description: Percentage of today's appointments that were cancelled
 *       403:
 *         description: Forbidden — admins only
 */
router.get('/metrics', getMetrics);

/**
 * @swagger
 * /admin/doctors:
 *   get:
 *     summary: List all doctors with their user info and specialty
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Array of doctor records
 */
router.get('/doctors', getDoctors);

/**
 * @swagger
 * /admin/doctors/{id}:
 *   get:
 *     summary: Get a professional belonging to this practice
 *     tags: [Admin]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Professional profile }
 *       404: { description: Professional not found in this practice }
 *   patch:
 *     summary: Update the professional's name, phone and bio
 *     tags: [Admin]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               phone: { type: string }
 *               bio: { type: string }
 *     responses:
 *       200: { description: Updated professional profile }
 *       404: { description: Professional not found in this practice }
 */
router.get('/doctors/:id', getDoctor);
router.patch('/doctors/:id', updateDoctor);

/**
 * @swagger
 * /admin/doctors:
 *   post:
 *     summary: Create a new doctor account
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, specialtyId]
 *             properties:
 *               name:
 *                 type: string
 *                 example: Dr. Carlos López
 *               email:
 *                 type: string
 *                 format: email
 *               specialtyId:
 *                 type: integer
 *               bio:
 *                 type: string
 *     responses:
 *       201:
 *         description: Doctor created (includes tempPassword field)
 *       409:
 *         description: Email already in use
 */
router.post('/doctors', createDoctor);

/**
 * @swagger
 * /admin/doctors/{id}/status:
 *   patch:
 *     summary: Set a doctor's availability status (toggle when active is omitted)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Doctor record ID
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               active:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Updated doctor record
 *       404:
 *         description: Doctor not found
 */
router.patch('/doctors/:id/status', toggleDoctorStatus);

/**
 * @swagger
 * /admin/patients:
 *   get:
 *     summary: Search up to 100 contacts in the administrator's practice
 *     tags: [Admin]
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string, maxLength: 100 }
 *     responses:
 *       200:
 *         description: Contacts with name, phone, email, and account indicator
 *   post:
 *     summary: Add a contact without creating login credentials
 *     tags: [Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               email: { type: string }
 *               phone: { type: string }
 *     responses:
 *       201:
 *         description: Contact created (requires email or phone)
 *       409:
 *         description: Potential duplicate in the same practice
 * /admin/patients/{id}:
 *   get:
 *     summary: Get this practice's contact and up to 30 recent appointments
 *     tags: [Admin]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Contact with appointment history }
 *       404: { description: Contact not found in this practice }
 *   patch:
 *     summary: Replace operational contact details in the administrator's practice
 *     tags: [Admin]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Updated contact
 *       404:
 *         description: Contact not found in this practice
 */
router.get('/patients', reception.getPatients);
router.post('/patients', reception.createPatient);
router.get('/patients/:id', reception.getPatient);
router.patch('/patients/:id', reception.updatePatient);

/**
 * @swagger
 * /admin/appointments:
 *   get:
 *     summary: List the administrator's appointments by date and optional doctorId
 *     tags: [Admin]
 *     parameters:
 *       - in: query
 *         name: date
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: doctorId
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Practice agenda with patient name, duration, status and source
 *   post:
 *     summary: Book a reception appointment for a contact in the same practice
 *     tags: [Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [doctorId, scheduledAt, clinicPatientId]
 *             properties:
 *               doctorId: { type: integer }
 *               scheduledAt: { type: string, format: date-time }
 *               clinicPatientId: { type: integer }
 *     responses:
 *       201:
 *         description: Appointment confirmed
 *       404:
 *         description: Professional or contact unavailable in this practice
 *       409:
 *         description: Time is unavailable or overlaps an active appointment
 */
router.get('/appointments', reception.getAppointments);
router.get('/appointments/available', appointments.getAvailable);
router.post('/appointments', appointments.create);
/**
 * @swagger
 * /admin/appointments/{id}:
 *   get:
 *     summary: Get the appointment and contact details in this practice
 *     tags: [Admin]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Appointment detail }
 *       404: { description: Appointment not found in this practice }
 */
router.get('/appointments/:id', appointments.getAppointmentDetail);
router.get('/appointments/:id/availability', appointments.getRebookingAvailability);
router.patch('/appointments/:id/reschedule', appointments.reschedule);
router.patch('/appointments/:id/cancel', appointments.cancel);
router.patch('/appointments/:id/outcome', appointments.close);
/**
 * @swagger
 * /admin/clinic:
 *   get:
 *     summary: Get the current practice settings
 *     tags: [Admin]
 *     responses:
 *       200:
 *         description: Name, slug, and public booking status of this practice
 *   patch:
 *     summary: Update the practice display name and ability to accept new online bookings
 *     tags: [Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, publicBooking]
 *             properties:
 *               name: { type: string, maxLength: 160 }
 *               publicBooking: { type: boolean }
 *     responses:
 *       200:
 *         description: Settings saved. The slug is unchanged.
 * /admin/reports/appointments:
 *   get:
 *     summary: Summarize appointments without patient information for up to 90 days
 *     tags: [Admin]
 *     parameters:
 *       - in: query
 *         name: from
 *         required: true
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         required: true
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: doctorId
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Totals and daily breakdown for this practice by status and source
 *       400:
 *         description: Invalid period or professional filter
 */
router.get('/clinic', reception.getClinic);
router.patch('/clinic', reception.updateClinic);
router.get('/reports/appointments', getAppointmentReport);

module.exports = router;
