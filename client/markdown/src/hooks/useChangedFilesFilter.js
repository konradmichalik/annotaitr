import { useCallback, useState } from 'react'

/**
 * What the changed files tree shows: Changes or All files, the filter text and
 * Only files to check closely. Held above the tree, because focus mode steps
 * through the same files. `isShown` tells whether a changed file passes.
 */
export function useChangedFilesFilter() {
  const [scope, setScope] = useState('changes')
  const [query, setQuery] = useState('')
  const [onlyFocus, setOnlyFocus] = useState(false)
  const isShown = useCallback((file) => {
    if (onlyFocus && file.attention !== 'high') { return false }
    const needle = query.trim().toLowerCase()
    return !needle || file.path.toLowerCase().includes(needle)
  }, [onlyFocus, query])
  const clear = useCallback(() => {
    setQuery('')
    setOnlyFocus(false)
  }, [])
  return { scope, setScope, query, setQuery, onlyFocus, setOnlyFocus, isShown, clear }
}
