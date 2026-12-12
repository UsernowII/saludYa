import React, { useContext } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { AuthContext } from '../context/AuthContext'
import { RouteSpinner } from './RouteMessages'
import { currentPath } from '../utils/portalNavigation'

export default function PrivateRoute({ allowedRoles }) {
  const { user, loading } = useContext(AuthContext)
  const location = useLocation()

  if (loading) return <RouteSpinner />
  if (!user) return <Navigate to="/login" state={{ from: currentPath(location) }} replace />
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to="/unauthorized" replace />
  return <Outlet />
}
