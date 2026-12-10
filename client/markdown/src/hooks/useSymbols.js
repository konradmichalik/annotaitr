import { useEffect, useState } from 'react'

const NONE = new Map()

/**
 * The changed symbols of the walkthrough's files, by path, fetched once when
 * there are files. Empty while loading, when the server has no parser and when
 * the request fails: the card then simply has no symbol row.
 */
export function useSymbols(enabled) {
  const [symbols, setSymbols] = useState(NONE)
  useEffect(() => {
    if (!enabled) { return undefined }
    let live = true
    fetch('/api/changes/symbols')
      .then((response) => response.json())
      .then((json) => { if (live && json.success && json.data.available) { setSymbols(new Map(Object.entries(json.data.files))) } })
      .catch(() => {})
    return () => { live = false }
  }, [enabled])
  return symbols
}
