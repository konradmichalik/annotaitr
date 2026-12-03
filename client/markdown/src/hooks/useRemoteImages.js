import { useCallback, useMemo, useState } from 'react'

/**
 * The state behind the remote-image notice. Images on other hosts load when
 * the setting says so or once the reviewer allowed them for this document
 * (`documentKey`). Held-back images register their host, so the notice can
 * name where they point.
 */
export function useRemoteImages(documentKey, alwaysLoad) {
  const [allowedFor, setAllowedFor] = useState(() => new Set())
  const [held, setHeld] = useState(() => new Map())
  const allowed = alwaysLoad || allowedFor.has(documentKey)

  const register = useCallback((host) => {
    setHeld((prev) => new Map(prev).set(host, (prev.get(host) ?? 0) + 1))
    return () => setHeld((prev) => {
      const next = new Map(prev)
      const count = (next.get(host) ?? 1) - 1
      if (count > 0) { next.set(host, count) } else { next.delete(host) }
      return next
    })
  }, [])

  const allow = useCallback(() => setAllowedFor((prev) => new Set(prev).add(documentKey)), [documentKey])
  const context = useMemo(() => ({ allowed, register }), [allowed, register])
  return { context, hosts: allowed ? [] : [...held.keys()], allow }
}
