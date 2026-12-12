import React from 'react'

export default function RecordFeedback({ record }) {
  if (record.loading) return <p role="status">Cargando información…</p>
  if (!record.error) return null
  return (
    <div className="alert alert--error" role="alert">
      <p>{record.error}</p>
      {!record.missing && <button className="btn btn--secondary btn--sm mt-2" type="button" onClick={record.retry}>Volver a intentar</button>}
    </div>
  )
}
