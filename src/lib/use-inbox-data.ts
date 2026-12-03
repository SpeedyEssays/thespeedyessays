import { useEffect, useReducer, useState } from 'react'
import { handlePortalSessionError } from './portal-toasts'

export function useInboxData<T>(load: () => Promise<T>, interval = 10_000, enabled = true) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState(false)
  const [revision, refresh] = useReducer((value: number) => value + 1, 0)

  const [loadedRevision, setLoadedRevision] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let active = true
    let timer: ReturnType<typeof setTimeout>

    async function poll() {
      try {
        if (!document.hidden) {
          const rows = await load()
          if (active) {
            setData(rows)
            setError(false)
          }
        }
      } catch (error) {
        if (active && !handlePortalSessionError(error)) setError(true)
      } finally {
        if (active) {
          setLoadedRevision(revision)
          timer = setTimeout(poll, interval)
        }
      }
    }

    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [load, interval, revision, enabled])

  return { data, error, refresh, refreshing: enabled && loadedRevision !== revision }
}
