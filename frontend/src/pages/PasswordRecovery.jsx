import React, { useContext, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthContext } from '../context/AuthContext'
import { authService } from '../services/authService'
import { bookingReturn } from '../utils/bookingReturn'

function RecoveryFrame({ title, description, children }) {
  return (
    <main className="form-page recovery-page">
      <div className="form-page__inner recovery-panel">
        <p className="recovery-brand">SaludYa</p>
        <h1>{title}</h1>
        {description && <p className="text-muted mb-4">{description}</p>}
        {children}
      </div>
    </main>
  )
}

export function ForgotPassword() {
  const resume = bookingReturn(useLocation().state)
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('ready')
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setStatus('busy')
    setError('')
    try {
      await authService.forgotPassword(email.trim())
      setStatus('sent')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo solicitar el enlace. Intenta de nuevo.')
      setStatus('ready')
    }
  }

  return (
    <RecoveryFrame title={status === 'sent' ? 'Revisa tu correo' : 'Recupera tu contraseña'}
      description={status === 'sent' ? 'Si hay una cuenta con ese correo, recibirás un enlace que vence en una hora. Revisa también el correo no deseado.' : 'Ingresa el correo que usas en SaludYa.'}>
      {status === 'sent' ? (
        <div className="recovery-links">
          <Link to="/login" state={resume} className="btn btn--primary btn--block">Volver a iniciar sesión</Link>
          <button className="btn btn--ghost" type="button" onClick={() => setStatus('ready')}>Usar otro correo</button>
        </div>
      ) : (
        <form onSubmit={submit} aria-busy={status === 'busy'}>
          {error && <p role="alert" className="alert alert--error">{error}</p>}
          <label className="input-group">Correo electrónico
            <input type="email" autoComplete="username" required maxLength="255"
              value={email} onChange={(event) => setEmail(event.target.value)} disabled={status === 'busy'} />
          </label>
          <button className="btn btn--primary btn--block btn--lg" disabled={status === 'busy'}>
            {status === 'busy' ? 'Solicitando enlace…' : 'Solicitar enlace'}
          </button>
          <Link to="/login" state={resume} className="btn btn--ghost btn--block mt-2">Volver a iniciar sesión</Link>
        </form>
      )}
    </RecoveryFrame>
  )
}

export function ResetPassword() {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout } = useContext(AuthContext)
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ||
    new URLSearchParams(location.search).get('token'))
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [visible, setVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(!/^[0-9a-f]{64}$/.test(token || ''))

  useEffect(() => {
    if (location.hash || location.search) navigate(location.pathname, { replace: true })
  }, [location.hash, location.search, location.pathname, navigate])

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (new TextEncoder().encode(password).length > 72) {
      setError('La contraseña es demasiado larga. Usa una más corta.')
      return
    }
    if (password !== repeat) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setSaving(true)
    try {
      await authService.resetPassword(token, password)
      logout()
      navigate('/login', { replace: true, state: { notice: 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.' } })
    } catch (err) {
      if (err.response?.data?.code === 'RESET_LINK_INVALID') setExpired(true)
      setError(err.response?.data?.error || 'No se pudo cambiar tu contraseña. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <RecoveryFrame title={expired ? 'Solicita un enlace nuevo' : 'Crea una contraseña nueva'}
      description={expired ? 'Este enlace de recuperación ya no está disponible.' : 'Las demás sesiones se cerrarán al guardar.'}>
      {error && <p role="alert" className="alert alert--error">{error}</p>}
      {expired ? (
        <Link to="/forgot-password" className="btn btn--primary btn--block">Solicitar otro enlace</Link>
      ) : (
        <form onSubmit={submit} aria-busy={saving}>
          <fieldset disabled={saving}>
            <legend className="sr-only">Nueva contraseña</legend>
            <label className="input-group">Contraseña nueva
              <input type={visible ? 'text' : 'password'} autoComplete="new-password" minLength="8" maxLength="72"
                required aria-describedby="recovery-password-min" value={password} onChange={(event) => setPassword(event.target.value)} />
              <span id="recovery-password-min" className="text-sm text-muted">Al menos 8 caracteres.</span>
            </label>
            <label className="input-group">Repite la contraseña
              <input type={visible ? 'text' : 'password'} autoComplete="new-password" minLength="8" maxLength="72"
                required value={repeat} onChange={(event) => setRepeat(event.target.value)} />
            </label>
            <label className="check-label mb-4">
              <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
              Mostrar contraseñas
            </label>
            <button className="btn btn--primary btn--block btn--lg">{saving ? 'Guardando…' : 'Guardar contraseña'}</button>
          </fieldset>
        </form>
      )}
      <Link to="/login" className="btn btn--ghost btn--block mt-2">Volver a iniciar sesión</Link>
    </RecoveryFrame>
  )
}
