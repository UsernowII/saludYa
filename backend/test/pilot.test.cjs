const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mail = require('@sendgrid/mail');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-isolated-saludya-pilot';
process.env.SENDGRID_API_KEY = '';

async function setup(t) {
  const databaseUrl = process.env.SALUDYA_TEST_DATABASE_URL;
  process.env.USE_MOCK_DB = databaseUrl ? 'false' : 'true';
  if (!databaseUrl) return { admin: 1, doctor: 2, patient: 3, doctorId: 1, patientEmail: 'paciente@saludya.co' };

  const url = new URL(databaseUrl);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use an isolated local PostgreSQL instance');
  const pool = new Pool({ connectionString: databaseUrl });
  const schema = 'saludya_test_' + randomBytes(8).toString('hex');
  t.after(async () => {
    const db = require('../src/config/database');
    await db.pool?.end();
    try { await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); } finally { await pool.end(); }
  });
  const client = await pool.connect();
  try {
    await client.query('CREATE SCHEMA ' + schema);
    await client.query('SET search_path TO ' + schema);
    const migration = (name) => readFileSync(new URL('../migrations/' + name, 'file://' + __filename), 'utf8');
    await client.query(migration('001_initial.sql'));
    const { rows: users } = await client.query(
      `INSERT INTO users(name,email,password_hash,role) VALUES
        ('Profesional','doctor@example.test','unused','doctor'),
        ('Paciente','patient@example.test',$1,'patient'),
        ('Segunda administración','admin2@example.test','unused','admin')
        RETURNING id`,
      [await bcrypt.hash('paciente123', 4)]
    );
    const [doctor, patient, externalAdmin] = users.map(({ id }) => id);
    const { rows: [{ id: admin }] } = await client.query("SELECT id FROM users WHERE email = 'admin@saludya.co'");
    const { rows: [{ id: doctorId }] } = await client.query(
      'INSERT INTO doctors(user_id,specialty_id) VALUES ($1,1) RETURNING id', [doctor]
    );
    await client.query("INSERT INTO appointments(patient_id,doctor_id,scheduled_at,status) VALUES ($1,$2,'2025-04-07 09:00','completed')",
      [patient, doctorId]);
    await client.query(migration('002_clinic_scheduling.sql'));
    await client.query(migration('003_password_recovery.sql'));
    await client.query(migration('004_weekly_schedule_breaks.sql'));
    const { rows: [legacy] } = await client.query('SELECT clinic_patient_id, duration_minutes, status FROM appointments');
    assert.ok(legacy.clinic_patient_id);
    assert.equal(legacy.duration_minutes, 30);
    assert.equal(legacy.status, 'completed');

    const { rows: [{ id: secondClinic }] } = await client.query(
      "INSERT INTO clinics(slug,name,public_booking) VALUES ('otro','Otro consultorio',false) RETURNING id"
    );
    await client.query('UPDATE users SET clinic_id = $1 WHERE id = $2', [secondClinic, externalAdmin]);

    url.searchParams.set('options', '-c search_path=' + schema);
    process.env.DATABASE_URL = url.href;
    return { admin, doctor, patient, doctorId, externalAdmin, patientEmail: 'patient@example.test' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

test('MVP: recepción, autoservicio, agenda y recordatorios', async (t) => {
  const ids = await setup(t);
  const app = require('../src/app');
  const { bogotaNow } = require('../src/config/appointmentTime');
  const { runReminderJob } = require('../src/services/reminderJob');
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const token = (role, id = ids[role]) => jwt.sign({ role, id }, process.env.JWT_SECRET);
  const admin = token('admin');
  const doctor = token('doctor');
  const patient = token('patient');

  async function request(path, { method = 'GET', auth, body } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(auth && { Authorization: 'Bearer ' + auth }), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
  }
  async function ok(path, code, options) {
    const response = await request(path, options);
    assert.equal(response.status, code, methodDescription(path, options));
    return response.body;
  }

  const tomorrow = new Date(bogotaNow().slice(0, 10));
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const date = tomorrow.toISOString().slice(0, 10);
  const at = (time) => date + 'T' + time + ':00-05:00';
  const schedule = (startTime, slotDurationMinutes = 30) => ok('/doctors/schedule', 200, {
    method: 'PUT', auth: doctor, body: { replace: true, schedules: [
      { dayOfWeek: tomorrow.getUTCDay(), startTime, endTime: '12:00', slotDurationMinutes },
    ] },
  });
  const publicSlots = async () => (await ok('/clinics/saludya/availability?specialtyId=1&date=' + date, 200))[0]?.slots || [];
  const book = (time) => request('/appointments', {
    method: 'POST', auth: patient, body: { doctorId: ids.doctorId, scheduledAt: at(time), clinicSlug: 'saludya' },
  });
  const my = () => ok('/appointments/my', 200, { auth: patient });
  let reception;
  let online;
  let secondDoctor;

  await t.test('Recepción registra un contacto sin cuenta y la cita ocupa un horario público', async () => {
    await ok('/admin/patients', 401);
    await ok('/admin/patients', 403, { auth: patient });
    await ok('/clinics/desconocido', 404);
    assert.equal((await ok('/clinics/saludya', 200)).slug, 'saludya');
    await schedule('09:00');
    const info = { name: 'Paciente piloto', phone: '3005550100', email: 'piloto@example.test' };
    const contact = await ok('/admin/patients', 201, { method: 'POST', auth: admin, body: info });
    assert.equal(contact.has_account, false);
    assert.equal((await ok('/admin/patients?q=piloto', 200, { auth: admin }))[0].id, contact.id);
    await ok('/admin/patients', 409, { method: 'POST', auth: admin, body: info });
    await ok('/admin/patients/' + contact.id, 200, { method: 'PATCH', auth: admin, body: { ...info, phone: '3005550123' } });

    if (ids.externalAdmin) {
      const another = token('admin', ids.externalAdmin);
      assert.deepEqual(await ok('/admin/patients?q=piloto', 200, { auth: another }), []);
      await ok('/admin/patients/' + contact.id, 404, { method: 'PATCH', auth: another, body: info });
      assert.deepEqual(await ok('/admin/doctors', 200, { auth: another }), []);
      await ok('/admin/appointments', 404, { method: 'POST', auth: another, body: {
        doctorId: ids.doctorId, clinicPatientId: contact.id, scheduledAt: at('09:00'),
      } });
    }

    reception = await ok('/admin/appointments', 201, { method: 'POST', auth: admin, body: {
      doctorId: ids.doctorId, clinicPatientId: contact.id, scheduledAt: at('09:00'),
    } });
    assert.equal(reception.duration_minutes, 30);
    assert.equal(reception.source, 'reception');
    assert.equal(reception.patient_id, null);
    assert.ok(!(await publicSlots()).includes('09:00'));
    assert.ok(!(await my()).some(({ id }) => id === reception.id));
    await ok('/appointments/' + reception.id + '/cancel', 404, { method: 'PATCH', auth: patient });
  });

  await t.test('Las fichas de administración y del profesional respetan los permisos', async () => {
    const detail = await ok('/admin/appointments/' + reception.id, 200, { auth: admin });
    assert.equal(detail.patient_name, 'Paciente piloto');
    assert.equal(detail.patient_phone, '3005550123');
    assert.equal(detail.source, 'reception');
    const history = await ok('/admin/patients/' + detail.clinic_patient_id, 200, { auth: admin });
    assert.equal(history.patient.id, detail.clinic_patient_id);
    assert.equal(history.appointments[0].id, reception.id);
    const doctorDetail = await ok('/doctors/appointments/' + reception.id, 200, { auth: doctor });
    assert.equal(doctorDetail.id, detail.id);
    await ok('/doctors/appointments/99999', 404, { auth: doctor });
    await ok('/admin/appointments/' + reception.id, 403, { auth: doctor });
    await ok('/admin/patients/' + detail.clinic_patient_id, 403, { auth: patient });
    const newDoctor = await ok('/admin/doctors', 201, { method: 'POST', auth: admin, body: {
      name: 'Otro profesional', specialtyId: 1, email: 'other-doctor@example.test',
    } });
    const otherDoctor = await ok('/auth/login', 200, { method: 'POST', body: {
      email: newDoctor.email, password: newDoctor.tempPassword,
    } });
    secondDoctor = { id: newDoctor.id, auth: otherDoctor.token };
    const directory = await ok('/admin/doctors', 200, { auth: admin });
    assert.ok(directory.some(({ id }) => id === secondDoctor.id));
    await ok('/doctors/appointments/' + reception.id, 404, { auth: otherDoctor.token });

    const doctorPath = '/admin/doctors/' + ids.doctorId;
    const initial = await ok(doctorPath, 200, { auth: admin });
    const revised = await ok(doctorPath, 200, { method: 'PATCH', auth: admin, body: {
      name: 'Profesional actualizado', phone: '3005550199', bio: 'Atención en consulta.',
    } });
    assert.equal(revised.email, initial.email);
    assert.equal(revised.specialty, initial.specialty);
    assert.equal((await ok(doctorPath, 200, { auth: admin })).phone, '3005550199');
    assert.equal((await ok('/doctors/appointments/' + reception.id, 200, { auth: doctor })).doctor_name, revised.name);
    if (ids.externalAdmin) {
      const other = token('admin', ids.externalAdmin);
      await ok(doctorPath, 404, { auth: other });
      await ok(doctorPath, 404, { method: 'PATCH', auth: other, body: { name: 'No autorizado' } });
      await ok('/admin/appointments/' + reception.id, 404, { auth: other });
      await ok('/admin/patients/' + detail.clinic_patient_id, 404, { auth: other });
    }
  });

  await t.test('Un cambio de horario conserva la duración y no permite cruces ni dobles reservas', async () => {
    await schedule('09:15', 15);
    assert.ok(!(await publicSlots()).includes('09:15'));
    assert.equal((await book('09:15')).status, 409);
    assert.ok((await publicSlots()).includes('09:30'));
    const attempts = await Promise.all([book('09:30'), book('09:30')]);
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
    online = attempts.find(({ status }) => status === 201).body;
    assert.equal(online.duration_minutes, 15);
    const path = '/admin/appointments/' + reception.id + '/reschedule';
    await ok(path, 409, { method: 'PATCH', auth: admin, body: { scheduledAt: at('09:15') } });
    const before = await ok('/admin/appointments?date=' + date, 200, { auth: admin });
    assert.equal(before.find(({ id }) => id === reception.id).scheduled_at, reception.scheduled_at);
    const moved = await ok(path, 200, { method: 'PATCH', auth: admin, body: { scheduledAt: at('10:00') } });
    assert.equal(moved.duration_minutes, 30);
    assert.ok(!(await publicSlots()).includes('10:15'));
    assert.ok((await publicSlots()).includes('10:30'));
    const { id } = await ok('/doctors/blocked-dates', 201, { method: 'POST', auth: doctor, body: { date } });
    assert.deepEqual(await publicSlots(), []);
    const agenda = await ok('/doctors/appointments?date=' + date, 200, { auth: doctor });
    assert.equal(agenda.filter(({ id: item }) => item === reception.id || item === online.id).length, 2);
    const response = await fetch(base + '/doctors/blocked-dates/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + doctor } });
    assert.equal(response.status, 204);
  });

  await t.test('Pausar el enlace impide reservas nuevas y conserva las alternativas para una cita existente', async () => {
    await ok('/admin/clinic', 403, { method: 'PATCH', auth: patient, body: { name: 'Otra', publicBooking: false } });
    const saved = await ok('/admin/clinic', 200, { method: 'PATCH', auth: admin, body: {
      name: 'Consultorio piloto', publicBooking: false,
    } });
    assert.equal(saved.slug, 'saludya');
    assert.equal(saved.public_booking, false);
    await ok('/clinics/saludya', 404);
    assert.equal((await book('11:00')).status, 404);

    await ok('/appointments/' + reception.id + '/availability?date=' + date, 404, { auth: patient });
    const path = '/appointments/' + online.id;
    const options = await ok(path + '/availability?date=' + date, 200, { auth: patient });
    assert.ok(options[0].slots.includes('11:00'));
    const updated = await ok(path + '/reschedule', 200, { method: 'PATCH', auth: patient, body: { scheduledAt: at('10:30') } });
    assert.equal(updated.duration_minutes, 15);
    online = updated;

    await ok('/admin/clinic', 200, { method: 'PATCH', auth: admin, body: { name: 'Consultorio piloto', publicBooking: true } });
    assert.equal((await ok('/clinics/saludya', 200)).name, 'Consultorio piloto');

    if (ids.externalAdmin) {
      const other = token('admin', ids.externalAdmin);
      await ok('/admin/clinic', 200, { method: 'PATCH', auth: other, body: { name: 'Nombre del segundo', publicBooking: true } });
      assert.equal((await ok('/admin/clinic', 200, { auth: admin })).name, 'Consultorio piloto');
    }
  });

  await t.test('Los recordatorios se marcan solo si el transporte los acepta', async () => {
    await runReminderJob();
    assert.equal((await my()).find(({ id }) => id === online.id).reminder_sent, false);
    const accepted = [];
    const mailbox = async (_contact, appointment) => { accepted.push(appointment.id); return true; };
    await Promise.all([runReminderJob(mailbox), runReminderJob(mailbox)]);
    assert.equal(accepted.filter((id) => id === online.id).length, 1);
    assert.equal((await my()).find(({ id }) => id === online.id).reminder_sent, true);
  });

  await t.test('El profesional cierra la cita, con fecha y alcance verificados', async () => {
    const outcome = '/doctors/appointments/' + reception.id + '/outcome';
    await ok(outcome, 409, { method: 'PATCH', auth: doctor, body: { status: 'completed' } });
    t.mock.timers.enable({ apis: ['Date'], now: new Date(at('11:00')) });
    try {
      const result = await ok(outcome, 200, { method: 'PATCH', auth: doctor, body: { status: 'completed' } });
      assert.equal(result.status, 'completed');
      const missed = await ok('/doctors/appointments/' + online.id + '/outcome', 200, {
        method: 'PATCH', auth: doctor, body: { status: 'no_show' },
      });
      assert.equal(missed.status, 'no_show');
      const metrics = await ok('/admin/metrics', 200, { auth: admin });
      assert.equal(metrics.completedToday, 1);
      assert.equal(metrics.noShowToday, 1);
    } finally {
      t.mock.timers.reset();
    }
  });
  await t.test('El informe agrupa resultados sin exponer contactos y excluye minutos cancelados', async () => {
    const extra = await book('11:30');
    assert.equal(extra.status, 201);
    await ok('/appointments/' + extra.body.id + '/cancel', 200, { method: 'PATCH', auth: patient });
    const path = '/admin/reports/appointments?from=' + date + '&to=' + date;
    await ok(path, 403, { auth: patient });
    const report = await ok(path + '&doctorId=' + ids.doctorId, 200, { auth: admin });
    assert.deepEqual(report.totals, {
      total: 3, online: 2, reception: 1, open: 0, attended: 1, noShow: 1, cancelled: 1,
      reservedMinutes: 45, noShowRate: 50,
    });
    assert.equal(report.days[0].date, date);
    assert.ok(!JSON.stringify(report).includes('@'));
    await ok('/admin/reports/appointments?from=2000-01-01&to=2000-04-01', 400, { auth: admin });
    if (ids.externalAdmin) {
      const empty = await ok(path, 200, { auth: token('admin', ids.externalAdmin) });
      assert.equal(empty.totals.total, 0);
      assert.equal(empty.totals.noShowRate, null);
    }
  });

  await t.test('La jornada partida excluye el descanso y conserva citas existentes al bloquear un día', async () => {
    const day = { dayOfWeek: tomorrow.getUTCDay(), startTime: '09:00', endTime: '18:00', slotDurationMinutes: 30 };
    const split = { ...day, breakStart: '12:00', breakEnd: '13:00' };
    const saveSchedule = (entries) => ({
      method: 'PUT', auth: doctor, body: { replace: true, schedules: entries },
    });
    await ok('/doctors/schedule', 200, saveSchedule([split]));
    const [saved] = await ok('/doctors/schedule', 200, { auth: doctor });
    assert.equal(saved.break_start.slice(0, 5), '12:00');
    assert.equal(saved.break_end.slice(0, 5), '13:00');

    for (const invalid of [{ ...day, breakStart: '12:00' }, { ...split, breakEnd: '11:00' },
      { ...split, breakStart: '09:15' }, { ...split, breakEnd: '17:45' }]) {
      await ok('/doctors/schedule', 400, saveSchedule([invalid]));
    }

    const available = (target) => '/clinics/saludya/availability?specialtyId=1&doctorId=' + ids.doctorId + '&date=' + target;
    const [professional] = await ok(available(date), 200);
    assert.ok(professional.slots.includes('11:30'));
    assert.ok(professional.slots.includes('13:00'));
    assert.ok(!professional.slots.some((slot) => slot >= '12:00' && slot < '13:00'));
    assert.equal((await book('12:30')).status, 409);

    const nextDay = new Date(tomorrow);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    assert.deepEqual(await ok(available(nextDay.toISOString().slice(0, 10)), 200), []);

    const afternoon = await book('13:00');
    assert.equal(afternoon.status, 201);
    const block = await ok('/doctors/blocked-dates', 201, { method: 'POST', auth: doctor, body: { date } });
    assert.deepEqual(await ok(available(date), 200), []);
    assert.ok((await my()).some(({ id }) => id === afternoon.body.id));
    await ok('/doctors/blocked-dates/' + block.id, 204, { method: 'DELETE', auth: doctor });
    const [unblocked] = await ok(available(date), 200);
    assert.ok(unblocked.slots.includes('13:30'));
    assert.ok(!unblocked.slots.includes('13:00'));
  });

  await t.test('El mismo paciente no puede ocupar horarios cruzados con distintos profesionales', async () => {
    await ok('/doctors/schedule', 200, {
      method: 'PUT', auth: secondDoctor.auth, body: { schedules: [
        { dayOfWeek: tomorrow.getUTCDay(), startTime: '13:00', endTime: '16:00', slotDurationMinutes: 15 },
      ] },
    });
    const bookWithSecond = (time) => request('/appointments', {
      method: 'POST', auth: patient, body: { doctorId: secondDoctor.id, scheduledAt: at(time) },
    });
    const clash = await bookWithSecond('13:15');
    assert.equal(clash.status, 409);
    assert.match(clash.body.error, /otra cita/);
    const consecutive = await bookWithSecond('13:30');
    assert.equal(consecutive.status, 201);

    const path = '/appointments/' + consecutive.body.id;
    await ok(path + '/reschedule', 409, { method: 'PATCH', auth: patient, body: { scheduledAt: at('13:15') } });
    assert.equal((await my()).find(({ id }) => id === consecutive.body.id).scheduled_at, consecutive.body.scheduled_at);

    const directory = await ok('/admin/patients?q=' + encodeURIComponent(ids.patientEmail), 200, { auth: admin });
    assert.equal(directory.length, 1);
    await ok('/admin/appointments', 409, { method: 'POST', auth: admin, body: {
      doctorId: secondDoctor.id, clinicPatientId: directory[0].id, scheduledAt: at('13:00'),
    } });

    const concurrent = await Promise.all([book('14:00'), bookWithSecond('14:15')]);
    assert.deepEqual(concurrent.map(({ status }) => status).sort(), [201, 409]);
  });

  await t.test('Recuperar contraseña usa un enlace único e invalida la sesión anterior', async () => {
    const originalSend = mail.send;
    const messages = [];
    mail.send = async (message) => { messages.push(message); return [{ statusCode: 202 }]; };
    const requestLink = (email) => request('/auth/forgot-password', { method: 'POST', body: { email } });
    try {
      assert.equal((await requestLink(ids.patientEmail)).status, 503);
      process.env.SENDGRID_API_KEY = 'SG.integration-stub';
      const known = await requestLink(ids.patientEmail);
      const unknown = await requestLink('no-cuenta@example.test');
      assert.equal(known.status, 200);
      assert.equal(known.headers.get('cache-control'), 'no-store');
      assert.deepEqual(unknown.body, known.body);
      assert.equal((await requestLink(ids.patientEmail)).status, 200);
      assert.equal(messages.length, 1);
      const url = new URL(messages[0].html.match(/href="([^"]+)"/)[1]);
      assert.equal(url.pathname, '/reset-password');
      const resetToken = new URLSearchParams(url.hash.slice(1)).get('token');
      const reset = (password) => request('/auth/reset-password', { method: 'POST', body: { token: resetToken, password } });
      assert.equal((await reset('short')).status, 400);
      const results = await Promise.all([reset('new-local-password'), reset('new-local-password')]);
      assert.deepEqual(results.map(({ status }) => status).sort(), [200, 400]);
      assert.equal((await reset('another-local-password')).body.code, 'RESET_LINK_INVALID');
      await ok('/auth/me', 401, { auth: patient });

      const login = (password) => request('/auth/login', { method: 'POST', body: { email: ids.patientEmail, password } });
      assert.equal((await login('paciente123')).status, 401);
      const signedIn = await login('new-local-password');
      assert.equal(signedIn.status, 200);
      assert.equal('session_version' in signedIn.body.user, false);
      await ok('/auth/me', 200, { auth: signedIn.body.token });
    } finally {
      mail.send = originalSend;
      process.env.SENDGRID_API_KEY = '';
    }
  });

});

function methodDescription(path, options) {
  return (options?.method || 'GET') + ' ' + path;
}
