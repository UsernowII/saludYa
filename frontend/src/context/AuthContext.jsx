import React, { createContext, useState, useEffect, useCallback } from 'react'
import { authService } from '../services/authService'
import { portalFor } from '../utils/portalNavigation'

export const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const end = () => setUser(null)
    window.addEventListener('saludya:session-ended', end)
    return () => window.removeEventListener('saludya:session-ended', end)
  }, [])

  useEffect(() => {
    let stale = false
    const token = localStorage.getItem('token')
    if (!token) {
      setLoading(false)
      return
    }

    authService.me().then(({ user: profile }) => {
      if (stale || localStorage.getItem('token') !== token) return
      localStorage.setItem('user', JSON.stringify(profile))
      setUser(profile)
    }).catch((error) => {
      if (stale || localStorage.getItem('token') !== token) return
      if (error.response?.status === 401 || error.response?.status === 404) {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        return
      }
      // Keep the last profile during transient outages. Protected data still needs authorization.
      try {
        const saved = JSON.parse(localStorage.getItem('user'))
        if (portalFor(saved?.role)) setUser(saved)
      } catch {
        localStorage.removeItem('user')
      }
    }).finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [])

  const setSession = useCallback(({ token, user: userData }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(userData))
    setUser(userData)
    setLoading(false)
    return userData
  }, [])

  const login = useCallback(async (email, password) => setSession(await authService.login(email, password)), [setSession])

  const logout = useCallback(() => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
  }, [])

  const value = { user, loading, login, logout, setSession }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
