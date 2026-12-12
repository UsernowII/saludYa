import React, { useState } from 'react'

export default function BookingLink({ slug }) {
  const [notice, setNotice] = useState('')
  const input = React.useRef(null)
  const url = new URL(`/consultorios/${encodeURIComponent(slug)}/reservar`, window.location.origin).href

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Enlace copiado.')
    } catch {
      input.current?.focus()
      input.current?.select()
      setNotice('Copia la dirección seleccionada.')
    }
  }

  return (
    <>
      <label className="input-group">Dirección de reservas
        <input type="text" ref={input} readOnly value={url} />
      </label>
      <div className="inline-actions">
        <button className="btn btn--primary" type="button" onClick={copy}>Copiar enlace</button>
        <a className="btn btn--secondary" href={url} target="_blank" rel="noreferrer">Abrir página de reservas</a>
      </div>
      {notice && <p className="mt-2" role="status">{notice}</p>}
    </>
  )
}
