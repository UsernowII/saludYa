import { useEffect, useState } from 'react'

export function useRecord(id, load) {
  const [state, setState] = useState({ id, loading: true })
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let stale = false
    setState({ id, loading: true })
    load(id).then((value) => {
      if (!stale) setState({ id, value })
    }).catch((error) => {
      if (!stale) setState({
        id,
        error: error.response?.data?.error || 'No se pudo cargar la información.',
        missing: [400, 404].includes(error.response?.status),
      })
    })
    return () => { stale = true }
  }, [id, load, revision])

  return {
    ...(state.id === id ? state : { loading: true }),
    retry: () => setRevision((value) => value + 1),
    update: (value) => setState({ id, value }),
  }
}
