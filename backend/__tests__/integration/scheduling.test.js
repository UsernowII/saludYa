const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../../src/config/database', () => require('../../src/config/mockDatabase'));
jest.mock('../../src/services/emailService', () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
  sendAppointmentConfirmation: jest.fn().mockResolvedValue(undefined),
}));

const app = require('../../src/app');
const { bogotaNow } = require('../../src/config/appointmentTime');

function auth(id, role) {
  return 'Bearer ' + jwt.sign({ id, role }, process.env.JWT_SECRET);
}

function nextWeekday(weekday) {
  const day = new Date(bogotaNow().slice(0, 10));
  day.setUTCDate(day.getUTCDate() + 7 + (weekday - day.getUTCDay() + 7) % 7);
  return day.toISOString().slice(0, 10);
}

test('two booking attempts share a slot, and a failed move preserves the reservation', async () => {
  const day = nextWeekday(1);
  const patient = auth(3, 'patient');
  const doctor = auth(2, 'doctor');
  const book = () => request(app).post('/api/appointments').set('Authorization', patient)
    .send({ doctorId: 1, scheduledAt: day + 'T09:00:00-05:00' });

  const attempts = await Promise.all([book(), book()]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
  const { body: first } = attempts.find(({ status }) => status === 201);

  const move = (time) => request(app).patch('/api/appointments/' + first.id + '/reschedule')
    .set('Authorization', patient).send({ scheduledAt: day + 'T' + time + ':00-05:00' });
  const ownAppointments = () => request(app).get('/api/appointments/my').set('Authorization', patient);

  const invalid = await move('09:15');
  expect(invalid.status).toBe(409);
  expect((await ownAppointments()).body.find(({ id }) => id === first.id).scheduled_at)
    .toEqual(day + 'T14:00:00.000Z');

  const updated = await move('09:30');
  expect(updated.status).toBe(200);
  expect(updated.body.scheduled_at).toEqual(day + 'T14:30:00.000Z');

  const availability = await request(app).get('/api/appointments/available')
    .query({ specialtyId: 1, date: day }).set('Authorization', patient);
  expect(availability.body[0].slots).toContain('09:00');
  expect(availability.body[0].slots).not.toContain('09:30');

  const agenda = await request(app).get('/api/doctors/appointments')
    .query({ date: day }).set('Authorization', doctor);
  expect(agenda.body.find(({ id }) => id === first.id).scheduled_at).toEqual(day + 'T14:30:00.000Z');
});

test('blocked dates suppress new reservations and can be removed by the professional', async () => {
  const day = nextWeekday(2);
  const doctor = auth(2, 'doctor');
  const patient = auth(3, 'patient');
  const blocked = await request(app).post('/api/doctors/blocked-dates')
    .set('Authorization', doctor).send({ date: day });
  expect(blocked.status).toBe(201);

  const availability = () => request(app).get('/api/appointments/available')
    .query({ specialtyId: 1, date: day }).set('Authorization', patient);
  expect((await availability()).body).toEqual([]);

  const create = await request(app).post('/api/appointments').set('Authorization', patient)
    .send({ doctorId: 1, scheduledAt: day + 'T09:00:00' });
  expect(create.status).toBe(409);

  const path = '/api/doctors/blocked-dates/' + blocked.body.id;
  expect((await request(app).delete(path).set('Authorization', patient)).status).toBe(403);
  expect((await request(app).delete(path).set('Authorization', doctor)).status).toBe(204);
  expect((await availability()).body[0].slots).toContain('09:00');
});
