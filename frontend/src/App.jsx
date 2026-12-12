import React from 'react'
import { BrowserRouter, createRoutesFromElements, useRoutes, Route } from 'react-router-dom'

import PrivateRoute from './components/PrivateRoute'
import { GuestRoute, RouteMessage, StartRoute, RouteAlias } from './components/RouteMessages'
import AppointmentDetail from './pages/AppointmentDetail'
import DoctorDetail from './pages/admin/DoctorDetail'
import PatientDetail from './pages/admin/PatientDetail'
import Profile from './pages/Profile'
import PublicBooking from './pages/PublicBooking'
import Reschedule from './pages/patient/Reschedule'
import Availability from './pages/doctor/Availability'
import Doctors from './pages/admin/Doctors'
import Agenda from './pages/admin/Agenda'
import Patients from './pages/admin/Patients'
import Settings from './pages/admin/Settings'
import Reports from './pages/admin/Reports'
import { ForgotPassword, ResetPassword } from './pages/PasswordRecovery'

// Public pages
import Login    from './pages/Login'
import Register from './pages/Register'

// Patient pages
import PatientDashboard   from './pages/patient/Dashboard'
import MyAppointments     from './pages/patient/MyAppointments'
import BookAppointment    from './pages/patient/BookAppointment'

// Doctor pages
import DoctorDashboard from './pages/doctor/Dashboard'

// Admin pages
import AdminDashboard from './pages/admin/Dashboard'

export const routeTree = createRoutesFromElements(
  <>

    {/* ── Public routes ───────────────────────────── */}
    <Route path="/login"    element={<GuestRoute><Login /></GuestRoute>} />
    <Route path="/consultorios/:slug/reservar" element={<PublicBooking />} />
    <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/unauthorized" element={<RouteMessage unauthorized />} />

    <Route element={<PrivateRoute />}>
      <Route path="/profile" element={<Profile />} />
    </Route>

    {/* ── Patient routes ──────────────────────────── */}
    <Route element={<PrivateRoute allowedRoles={['patient']} />}>
      <Route path="/dashboard"           element={<PatientDashboard />} />
      <Route path="/appointments"        element={<MyAppointments />} />
      <Route path="/appointments/:id/reschedule" element={<Reschedule />} />
      <Route path="/appointments/book"   element={<BookAppointment />} />
    </Route>

    {/* ── Doctor routes ───────────────────────────── */}
    <Route element={<PrivateRoute allowedRoles={['doctor']} />}>
      <Route path="/doctor" element={<RouteAlias to="/doctor/dashboard" />} />
      <Route path="/doctor/agenda" element={<RouteAlias to="/doctor/dashboard" />} />
      <Route path="/doctor/citas/:id" element={<AppointmentDetail />} />
      <Route path="/doctor/availability" element={<Availability />} />
      <Route path="/doctor/dashboard" element={<DoctorDashboard />} />
    </Route>

    {/* ── Admin routes ────────────────────────────── */}
    <Route element={<PrivateRoute allowedRoles={['admin']} />}>
      <Route path="/admin" element={<RouteAlias to="/admin/dashboard" />} />
      <Route path="/admin/agenda/:id" element={<AppointmentDetail admin />} />
      <Route path="/admin/doctors/:id" element={<DoctorDetail />} />
      <Route path="/admin/pacientes/:id" element={<PatientDetail />} />
      <Route path="/admin/agenda" element={<Agenda />} />
      <Route path="/admin/pacientes" element={<Patients />} />
      <Route path="/admin/doctors" element={<Doctors />} />
      <Route path="/admin/configuracion" element={<Settings />} />
      <Route path="/admin/informes" element={<Reports />} />
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
    </Route>

    <Route path="/" element={<StartRoute />} />
    <Route path="*" element={<RouteMessage />} />
  </>
)

function AppRoutes() {
  return useRoutes(routeTree)
}

export default function App() {
  return <BrowserRouter><AppRoutes /></BrowserRouter>
}
