/**
 * In-memory mock database — activo cuando USE_MOCK_DB=true en .env
 *
 * Usuarios precargados:
 *   admin@saludya.co    / admin123    (role: admin)
 *   medico@saludya.co   / medico123   (role: doctor)
 *   paciente@saludya.co / paciente123 (role: patient)
 */

const bcrypt = require('bcryptjs');

// Estado en memoria (persiste mientras el servidor esté corriendo)
let initialized = false;
let mockUsers = [];
const mockAppointments = [];
const mockPatients = [];
const passwordResetTokens = [];
let nextResetId = 1;
const mockClinics = [{ id: 1, slug: 'saludya', name: 'SaludYa', public_booking: true }];

const mockSpecialties = [
  { id: 1, name: 'Medicina General', description: 'Atención médica primaria' },
  { id: 2, name: 'Pediatría',        description: 'Atención médica para niños' },
  { id: 3, name: 'Cardiología',      description: 'Enfermedades del corazón' },
];

const mockDoctors = [
  { id: 1, user_id: 2, clinic_id: 1, specialty_id: 1, bio: 'Especialista en medicina general.', active: true, created_at: new Date() },
];

const mockSchedules = [
  { id: 1, doctor_id: 1, day_of_week: 1, start_time: '08:00:00', end_time: '17:00:00', slot_duration_minutes: 30 },
  { id: 2, doctor_id: 1, day_of_week: 2, start_time: '08:00:00', end_time: '17:00:00', slot_duration_minutes: 30 },
  { id: 3, doctor_id: 1, day_of_week: 3, start_time: '08:00:00', end_time: '17:00:00', slot_duration_minutes: 30 },
  { id: 4, doctor_id: 1, day_of_week: 4, start_time: '08:00:00', end_time: '17:00:00', slot_duration_minutes: 30 },
  { id: 5, doctor_id: 1, day_of_week: 5, start_time: '08:00:00', end_time: '12:00:00', slot_duration_minutes: 30 },
];

async function init() {
  if (initialized) return;
  initialized = true;
  mockUsers = [
    { id: 1, name: 'Administrador SaludYa', email: 'admin@saludya.co',
      password_hash: await bcrypt.hash('admin123', 10),
      phone: '3001000001', session_version: 0, role: 'admin', clinic_id: 1, created_at: new Date() },
    { id: 2, name: 'Dra. Camila Ríos', email: 'medico@saludya.co',
      password_hash: await bcrypt.hash('medico123', 10),
      phone: '3001000002', session_version: 0, role: 'doctor', created_at: new Date() },
    { id: 3, name: 'Ana López', email: 'paciente@saludya.co',
      password_hash: await bcrypt.hash('paciente123', 10),
      phone: '3001000003', session_version: 0, role: 'patient', created_at: new Date() },
  ];
  console.log('[mockDB] ✓ Usuarios precargados listos');
}

const mockBlockedDates = [];
let nextBlockedId = 1;
let nextScheduleId = mockSchedules.length + 1;

function appointmentRow(appointment) {
  return { ...appointment, scheduled_at: new Date(appointment.scheduled_at + '-05:00') };
}

function doctorRecord(doctor) {
  const user = mockUsers.find((person) => person.id === doctor.user_id);
  const specialty = mockSpecialties.find((item) => item.id === doctor.specialty_id);
  return {
    ...doctor, name: user.name, email: user.email, phone: user.phone,
    doctor_name: user.name, specialty: specialty.name,
    ...clinicBookingInfo(doctor.clinic_id),
  };
}

function clinicBookingInfo(id) {
  const clinic = mockClinics.find((entry) => entry.id === id);
  return { slug: clinic.slug, public_booking: clinic.public_booking };
}

function contactRow(patient) {
  const { id, name, email, phone, user_id } = patient;
  return { id, name, email, phone, has_account: user_id !== null };
}

function advance(start, minutes) {
  return new Date(Date.parse(start + 'Z') + minutes * 60000).toISOString().slice(0, 19);
}

function idEquals(value, id) {
  return Number(value) === id;
}

let initialization;
async function query(text, params = []) {
  initialization ??= init();
  await initialization;
  const sql = text.toLowerCase().trim();
  const [first, second, third, fourth, fifth, sixth, seventh, eighth] = params;
  const hasActiveStatus = (appointment) => ['pending', 'confirmed', 'rescheduled'].includes(appointment.status);
  const result = (rows) => ({ rows, rowCount: rows.length });

  if (sql.includes('from clinics c join users')) {
    const user = mockUsers.find((u) => idEquals(first, u.id) && u.role === 'admin');
    return result(mockClinics.filter((c) => c.id === user?.clinic_id));
  }

  if (sql.includes('from clinics where slug')) {
    return result(mockClinics.filter((c) => c.slug === first && (!sql.includes('public_booking') || c.public_booking)));
  }

  if (sql.startsWith('update clinics set name')) {
    const clinic = mockClinics.find((item) => idEquals(third, item.id));
    return result(clinic ? [Object.assign(clinic, { name: first, public_booking: second })] : []);
  }

  if (sql.includes('from clinics where id')) return result(mockClinics.filter((c) => idEquals(first, c.id)));

  if (sql.includes('from specialties s join doctors')) {
    return result(mockSpecialties.filter((s) =>
      mockDoctors.some((d) => d.active && d.specialty_id === s.id && idEquals(first, d.clinic_id))));
  }

  if (sql.startsWith('insert into clinic_patients')) {
    if (sql.includes('from users')) {
      const user = mockUsers.find((u) => idEquals(second, u.id) && u.role === 'patient');
      if (!user) return result([]);
      let contact = mockPatients.find((p) => p.clinic_id === Number(first) && p.user_id === user.id);
      if (!contact) {
        contact = { id: mockPatients.length + 1, clinic_id: Number(first), user_id: user.id, name: user.name, email: user.email, phone: user.phone };
        mockPatients.push(contact);
      }
      return result([contact]);
    }
    const contact = { id: mockPatients.length + 1, clinic_id: Number(first), user_id: null, name: second, email: third, phone: fourth };
    mockPatients.push(contact);
    return result([contactRow(contact)]);
  }

  if (sql.startsWith('update clinic_patients')) {
    const contact = mockPatients.find((p) => idEquals(fourth, p.clinic_id) && idEquals(fifth, p.id));
    return result(contact ? [contactRow(Object.assign(contact, { name: first, email: second, phone: third }))] : []);
  }

  if (sql.startsWith('select id from clinic_patients where id')) {
    return result(mockPatients.filter((patient) => idEquals(first, patient.id)));
  }

  if (sql.includes('from clinic_patients where clinic_id')) {
    const contacts = mockPatients.filter((p) => idEquals(first, p.clinic_id));
    if (sql.includes('strpos')) {
      return result(contacts.filter((p) => [p.name, p.email, p.phone].join(' ').toLowerCase().includes(second.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 100).map(contactRow));
    }
    if (sql.includes('lower(email)')) {
      return result(contacts.filter((p) => (second && p.email?.toLowerCase() === second) ||
        (third && p.phone === third && p.name.toLowerCase() === fourth.toLowerCase())).slice(0, 1));
    }
    const matches = contacts.filter((p) => idEquals(second, p.id));
    return result(sql.includes(' as has_account') ? matches.map(contactRow) : matches);
  }

  if (sql.startsWith('select') && sql.includes('from specialties')) {
    return result(first ? mockSpecialties.filter((s) => idEquals(first, s.id)) : mockSpecialties);
  }

  if (sql.startsWith('select') && sql.includes('from users')) {
    const lookupEmail = sql.includes('where email');
    const user = mockUsers.find((u) => lookupEmail
      ? u.email === String(first).toLowerCase()
      : idEquals(first, u.id));
    if (!user) return result([]);
    if (sql.includes('password_hash')) return result([user]);
    const { password_hash, session_version, ...profile } = user;
    if (sql.includes('session_version')) return result([{ ...profile, session_version }]);
    return result([profile]);
  }

  if (sql.startsWith('insert into users')) {
    if (mockUsers.some((u) => u.email === String(second).toLowerCase())) {
      throw Object.assign(new Error('Duplicate email'), { code: '23505' });
    }
    const user = {
      id: mockUsers.length + 1,
      name: first,
      email: String(second).toLowerCase(),
      password_hash: third,
      phone: fourth || null,
      session_version: 0,
      role: sql.includes("'doctor'") ? 'doctor' : 'patient',
      created_at: new Date(),
    };
    mockUsers.push(user);
    const { password_hash, ...profile } = user;
    return result([profile]);
  }

  if (sql.startsWith('update users set password_hash')) {
    const user = mockUsers.find((item) => idEquals(second, item.id));
    if (!user) return result([]);
    user.password_hash = first;
    user.session_version += 1;
    return result([user]);
  }

  if (sql.includes('from doctors') && sql.includes('join doctor_schedules')) {
    return result(mockDoctors.flatMap((doctor) => {
      const clinic = mockClinics.find((c) => c.id === doctor.clinic_id);
      const inClinic = third === null ? clinic.slug === 'saludya' && clinic.public_booking : idEquals(third, clinic.id);
      if (!idEquals(first, doctor.specialty_id) || !doctor.active || !inClinic || (fourth !== null && !idEquals(fourth, doctor.id))) return [];
      const schedule = mockSchedules.find((s) => s.doctor_id === doctor.id && s.day_of_week === second);
      return schedule ? [{ ...doctorRecord(doctor), ...schedule }] : [];
    }));
  }

  if (sql.includes('from doctors') && sql.includes('where user_id')) {
    return result(mockDoctors.filter((d) => idEquals(first, d.user_id)));
  }

  if (sql.includes('from doctors') && sql.includes('join users')) {
    const adminList = sql.includes('where d.clinic_id');
    return result(mockDoctors.filter((d) => idEquals(first, adminList ? d.clinic_id : d.id) &&
      (!adminList || !second || idEquals(second, d.id))).map(doctorRecord));
  }

  if (sql.startsWith('insert into doctors')) {
    const doctor = {
      id: mockDoctors.length + 1, user_id: first, specialty_id: Number(second),
      bio: third, clinic_id: Number(fourth), active: true, created_at: new Date(),
    };
    mockDoctors.push(doctor);
    return result([doctor]);
  }

  if (sql.startsWith('update doctors set bio')) {
    const doctor = mockDoctors.find((d) => idEquals(second, d.clinic_id) && idEquals(third, d.id));
    if (doctor) doctor.bio = first;
    return result(doctor ? [doctor] : []);
  }

  if (sql.startsWith('update users set name')) {
    const user = mockUsers.find((u) => idEquals(third, u.id));
    if (user) Object.assign(user, { name: first, phone: second });
    return result(user ? [user] : []);
  }

  if (sql.startsWith('update doctors set active')) {
    const doctor = mockDoctors.find((d) => idEquals(second, d.id) && idEquals(third, d.clinic_id));
    if (!doctor) return result([]);
    doctor.active = first ?? !doctor.active;
    return result([doctor]);
  }

  if (sql.startsWith('delete from doctor_schedules')) {
    for (let i = mockSchedules.length - 1; i >= 0; i--) {
      const schedule = mockSchedules[i];
      if (idEquals(first, schedule.doctor_id) && !second.includes(schedule.day_of_week)) mockSchedules.splice(i, 1);
    }
    return result([]);
  }

  if (sql.startsWith('insert into doctor_schedules')) {
    const entries = JSON.parse(second);
    return result(entries.map((entry) => {
      const existing = mockSchedules.find((s) => idEquals(first, s.doctor_id) && s.day_of_week === entry.day_of_week);
      if (existing) return Object.assign(existing, entry);
      const schedule = { id: nextScheduleId++, doctor_id: Number(first), ...entry };
      mockSchedules.push(schedule);
      return schedule;
    }));
  }

  if (sql.includes('from doctor_schedules')) {
    const schedules = mockSchedules.filter((s) => idEquals(first, s.doctor_id));
    if (second === undefined) return result(schedules.sort((a, b) => a.day_of_week - b.day_of_week));
    const blocked = mockBlockedDates.some((d) => idEquals(first, d.doctor_id) && d.blocked_date === third);
    return result(blocked ? [] : schedules.filter((s) => s.day_of_week === second));
  }

  if (sql.startsWith('insert into blocked_dates')) {
    if (mockBlockedDates.some((d) => idEquals(first, d.doctor_id) && d.blocked_date === second)) return result([]);
    const blocked = { id: nextBlockedId++, doctor_id: Number(first), blocked_date: second, reason: third };
    mockBlockedDates.push(blocked);
    return result([blocked]);
  }

  if (sql.startsWith('delete from blocked_dates')) {
    const index = mockBlockedDates.findIndex((d) => idEquals(first, d.doctor_id) && idEquals(second, d.id));
    return result(index < 0 ? [] : mockBlockedDates.splice(index, 1));
  }

  if (sql.includes('from blocked_dates')) {
    return result(Array.isArray(first)
      ? mockBlockedDates.filter((d) => first.includes(d.doctor_id) && d.blocked_date === second)
      : mockBlockedDates.filter((d) => idEquals(first, d.doctor_id)).sort((a, b) => a.blocked_date.localeCompare(b.blocked_date)));
  }

  if (sql.includes('from appointments') && sql.includes('any($1')) {
    const dayStart = second + 'T00:00:00';
    const dayEnd = advance(dayStart, 1440);
    return result(mockAppointments
      .filter((a) => first.includes(a.doctor_id) && hasActiveStatus(a) && !idEquals(third, a.id))
      .map((a) => ({ doctor_id: a.doctor_id, starts_at: a.scheduled_at, ends_at: advance(a.scheduled_at, a.duration_minutes) }))
      .filter((interval) => interval.starts_at < dayEnd && interval.ends_at > dayStart));
  }

  if (sql.startsWith('select 1 from appointments')) {
    const field = sql.includes('clinic_patient_id') ? 'clinic_patient_id' : 'doctor_id';
    return result(mockAppointments.filter((a) => idEquals(first, a[field]) && hasActiveStatus(a) &&
      a.scheduled_at < third && advance(a.scheduled_at, a.duration_minutes) > second && !idEquals(fourth, a.id)).slice(0, 1));
  }

  if (sql.includes('from appointments') && sql.includes('group by scheduled_at::date')) {
    const rows = new Map();
    for (const item of mockAppointments) {
      const day = item.scheduled_at.slice(0, 10);
      if (!idEquals(first, item.clinic_id) || day < second || day > third ||
          (fourth !== null && !idEquals(fourth, item.doctor_id))) continue;
      const key = day + '|' + item.status + '|' + item.source;
      if (!rows.has(key)) rows.set(key, { day, status: item.status, source: item.source, count: 0, minutes: 0 });
      const aggregate = rows.get(key);
      aggregate.count += 1;
      aggregate.minutes += item.duration_minutes;
    }
    return result([...rows.values()].sort((a, b) => a.day.localeCompare(b.day)));
  }

  if (sql.includes('count(*)') && sql.includes('from appointments')) {
    const appointments = mockAppointments.filter((a) => a.scheduled_at.startsWith(first) && idEquals(second, a.clinic_id));
    const count = (status) => appointments.filter((a) => a.status === status).length;
    return result([{
      total_today: appointments.length, confirmed_today: count('confirmed') + count('rescheduled'),
      cancelled_today: count('cancelled'), completed_today: count('completed'), no_show_today: count('no_show'),
    }]);
  }

  if (sql.includes('from appointments a') && sql.includes('where a.patient_id')) {
    return result(mockAppointments.filter((a) => idEquals(first, a.patient_id)).map((a) => {
      const doctor = doctorRecord(mockDoctors.find((d) => d.id === a.doctor_id));
      return {
        ...appointmentRow(a), doctor_name: doctor.name, specialty: doctor.specialty, specialty_id: doctor.specialty_id,
        clinic_slug: doctor.slug, clinic_name: mockClinics.find((c) => c.id === a.clinic_id).name,
      };
    }).sort((a, b) => b.scheduled_at - a.scheduled_at));
  }

  if (sql.includes('from appointments a') && sql.includes('a.clinic_patient_id = $2')) {
    return result(mockAppointments.filter((a) => idEquals(first, a.clinic_id) && idEquals(second, a.clinic_patient_id))
      .map((a) => ({ ...appointmentRow(a),
        doctor_name: doctorRecord(mockDoctors.find((d) => d.id === a.doctor_id)).name,
      })).sort((a, b) => b.scheduled_at - a.scheduled_at || b.id - a.id).slice(0, 30));
  }

  if (sql.includes('from appointments a') && sql.includes('where a.id') && sql.includes('as patient_phone')) {
    const appointment = mockAppointments.find((a) => idEquals(first, a.id));
    const professional = appointment && mockDoctors.find((d) => d.id === appointment.doctor_id);
    if (!professional || !(idEquals(second, appointment.clinic_id) || idEquals(third, professional.user_id))) return result([]);
    const patient = mockPatients.find((p) => p.id === appointment.clinic_patient_id);
    const { doctor_name, specialty } = doctorRecord(professional);
    return result([{
      ...appointmentRow(appointment), doctor_name, specialty,
      patient_name: patient.name, patient_phone: patient.phone, patient_email: patient.email,
    }]);
  }

  if (sql.includes('from appointments a') && sql.includes('where a.clinic_id')) {
    return result(mockAppointments.filter((a) => idEquals(first, a.clinic_id) && a.scheduled_at.startsWith(second) &&
      (third === null || idEquals(third, a.doctor_id))).map((a) => {
      const contact = mockPatients.find((p) => p.id === a.clinic_patient_id);
      const doctor = doctorRecord(mockDoctors.find((d) => d.id === a.doctor_id));
      return { ...appointmentRow(a), patient_name: contact.name, doctor_name: doctor.name, specialty_id: doctor.specialty_id };
    }).sort((a, b) => a.scheduled_at - b.scheduled_at));
  }

  if (sql.includes('from appointments a') && sql.includes('where a.doctor_id')) {
    return result(mockAppointments.filter((a) => idEquals(first, a.doctor_id) && a.scheduled_at.startsWith(second)).map((a) => {
      const patient = mockPatients.find((p) => p.id === a.clinic_patient_id);
      return { ...appointmentRow(a), patient_name: patient.name, patient_phone: patient.phone, patient_email: patient.email };
    }).sort((a, b) => a.scheduled_at - b.scheduled_at));
  }

  if (sql.includes('from appointments where scheduled_at::date') && sql.includes('not reminder_sent')) {
    return result(mockAppointments.filter((a) => a.scheduled_at.startsWith(first) &&
      ['confirmed', 'rescheduled'].includes(a.status) && !a.reminder_sent));
  }

  if (sql.includes('from appointments a') && sql.includes('skip locked')) {
    const appointment = mockAppointments.find((a) => idEquals(first, a.id) && a.scheduled_at.startsWith(second) &&
      ['confirmed', 'rescheduled'].includes(a.status) && !a.reminder_sent);
    const patient = mockPatients.find((p) => p.id === appointment?.clinic_patient_id);
    if (!patient?.email) return result([]);
    const doctor = doctorRecord(mockDoctors.find((d) => d.id === appointment.doctor_id));
    return result([{ ...appointmentRow(appointment), patient_name: patient.name, patient_email: patient.email,
      doctor_name: doctor.name, specialty: doctor.specialty }]);
  }

  if (sql.includes('from appointments a') && sql.includes('where a.id')) {
    return result(mockAppointments.filter((a) => idEquals(first, a.id)).map((a) => {
      const doctor = mockDoctors.find((d) => d.id === a.doctor_id);
      return { ...a, current_start: a.scheduled_at, doctor_user_id: doctor.user_id, specialty_id: doctor.specialty_id };
    }));
  }

  if (sql.startsWith('insert into appointments')) {
    const appointment = {
      id: mockAppointments.length + 1, patient_id: first === null ? null : Number(first),
      clinic_patient_id: Number(second), clinic_id: Number(third), doctor_id: Number(fourth),
      scheduled_at: fifth, duration_minutes: sixth, status: 'confirmed', notes: seventh, source: eighth,
      reminder_sent: false, created_at: new Date(),
    };
    mockAppointments.push(appointment);
    return result([appointmentRow(appointment)]);
  }

  if (sql.startsWith('update appointments')) {
    const moving = sql.includes('set scheduled_at = $1');
    const appointment = mockAppointments.find((a) => idEquals(moving ? second : first, a.id) && hasActiveStatus(a));
    if (!appointment) return result([]);
    if (moving) {
      if (appointment.scheduled_at <= third) return result([]);
      appointment.scheduled_at = first;
      appointment.status = 'confirmed';
      appointment.reminder_sent = false;
    } else if (sql.includes('set status = $2')) {
      if ((third === 'future' && appointment.scheduled_at <= fourth) ||
          (third === 'started' && appointment.scheduled_at > fourth)) return result([]);
      appointment.status = second;
    } else if (sql.includes('set reminder_sent = true')) {
      appointment.reminder_sent = true;
    }
    return result([appointmentRow(appointment)]);
  }

  if (sql.includes('password_reset_tokens')) {
    const now = Date.now();
    if (sql.startsWith('insert')) {
      passwordResetTokens.push({ id: nextResetId++, user_id: first, token: second, expires_at: now + 3600000, used: false });
      return result([]);
    }
    if (sql.startsWith('delete')) {
      const index = passwordResetTokens.findIndex((entry) => entry.token === first);
      return result(index >= 0 ? passwordResetTokens.splice(index, 1) : []);
    }
    const byUser = sql.includes('where user_id');
    const filtered = passwordResetTokens.filter((entry) => !entry.used &&
      (byUser ? idEquals(first, entry.user_id) : entry.token === first) &&
      (!sql.includes('expires_at >') || entry.expires_at > now + (sql.includes('59 minutes') ? 3540000 : 0)));
    if (sql.startsWith('update')) filtered.forEach((entry) => { entry.used = true; });
    return result(filtered);
  }
  console.warn('[mockDB] Query no manejada:', text.slice(0, 100));
  return result([]);
}

// Serialize write flows in the demo database as the doctor row lock does in PostgreSQL.
let pending = Promise.resolve();
function transaction(run) {
  const result = pending.then(() => run(query));
  pending = result.catch(() => {});
  return result;
}

module.exports = { query, transaction };
