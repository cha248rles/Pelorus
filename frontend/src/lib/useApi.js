import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Runs an async loader and tracks its result.
 * `deps` work like useEffect's: when they change, the loader runs again.
 * While reloading, the previous data stays on screen (no flash of empty state).
 */
export function useApi(loader, deps = []) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true })
  const latest = useRef(0)

  const run = useCallback(() => {
    const id = ++latest.current
    setState((s) => ({ ...s, loading: true }))
    return Promise.resolve()
      .then(loader)
      .then(
        (data) => { if (id === latest.current) setState({ data, error: null, loading: false }) },
        (error) => { if (id === latest.current) setState((s) => ({ ...s, error, loading: false })) },
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => { run() }, [run])

  return { ...state, reload: run }
}
