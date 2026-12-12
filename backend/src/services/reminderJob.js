const cron = require('node-cron');
const { bogotaNow } = require('../config/appointmentTime');
const { query, transaction } = require('../config/database');
const { sendReminder } = require('./emailService');

async function runReminderJob(deliver = sendReminder) {
  try {
    const tomorrow = new Date(bogotaNow().slice(0, 10));
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const date = tomorrow.toISOString().slice(0, 10);

    const { rows } = await query(
      `SELECT id FROM appointments WHERE scheduled_at::date = $1
       AND status IN ('confirmed', 'rescheduled') AND NOT reminder_sent`,
      [date]
    );

    for (const { id } of rows) {
      try {
        await transaction(async (db) => {
          const { rows: [row] } = await db(
            `SELECT a.id, a.scheduled_at AT TIME ZONE 'America/Bogota' AS scheduled_at,
                    p.name AS patient_name, p.email AS patient_email, u.name AS doctor_name, s.name AS specialty
             FROM appointments a
             JOIN clinic_patients p ON p.id = a.clinic_patient_id
             JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
             JOIN specialties s ON s.id = d.specialty_id
             WHERE a.id = $1 AND a.scheduled_at::date = $2
               AND a.status IN ('confirmed', 'rescheduled') AND NOT a.reminder_sent AND p.email IS NOT NULL
             FOR UPDATE OF a SKIP LOCKED`,
            [id, date]
          );
          if (!row) return;

          const accepted = await deliver(
            { name: row.patient_name, email: row.patient_email },
            { id: row.id, scheduled_at: row.scheduled_at },
            { doctor_name: row.doctor_name, specialty: row.specialty }
          );
          if (accepted) await db('UPDATE appointments SET reminder_sent = TRUE WHERE id = $1', [id]);
        });
      } catch {
        console.error('No se pudo enviar el recordatorio de cita', id);
      }
    }
  } catch {
    console.error('No se pudo consultar el lote de recordatorios.');
  }
}

function startReminderJob() {
  if (!process.env.SENDGRID_API_KEY) return;
  cron.schedule('0 8 * * *', () => runReminderJob(), { timezone: 'America/Bogota' });
}

module.exports = { startReminderJob, runReminderJob };
