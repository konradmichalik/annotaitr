// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g
// A host no document can name, so a URL that resolves to it was relative to the page.
const LOCAL_BASE = 'http://annotaitr.invalid/'

function resolved(src) {
  try {
    return new URL(src.replace(CONTROL_CHARS, '').trim(), LOCAL_BASE)
  } catch {
    return null
  }
}

/**
 * An image URL that makes the browser contact another host. It is resolved
 * the way the browser does, so `\\host/x`, `/\host/x` and `https:host/x` count
 * as well as `https://host/x` and `//host/x`.
 */
export function isRemoteImageSrc(src) {
  if (typeof src !== 'string') { return false }
  const url = resolved(src)
  return url !== null && /^https?:$/.test(url.protocol) && url.hostname !== new URL(LOCAL_BASE).hostname
}

/** Whether any candidate of a `srcset` is remote. */
export function hasRemoteCandidate(srcset) {
  return typeof srcset === 'string' && srcset.split(',').some((candidate) => isRemoteImageSrc(candidate.trim().split(/\s+/)[0]))
}

export function remoteHost(src) {
  return resolved(src)?.hostname ?? ''
}
