import DOMPurify from 'dompurify'
import { hasRemoteCandidate, isRemoteImageSrc, remoteHost } from './remoteImages.js'

const HTML_CONFIG = {
  USE_PROFILES: { html: true },
  FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'onsubmit', 'onreset', 'onchange', 'oninput'],
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
}

const SVG_CONFIG = {
  USE_PROFILES: { svg: true },
  FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
}

// Attributes that make the browser fetch a URL as soon as the element exists.
const FETCHING_ATTRS = ['src', 'srcset', 'poster', 'background']

let blockRemote = false

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (!blockRemote || !node.getAttribute) { return }
  // Only a blocked image carries the marker; one written into the document is not trusted.
  node.removeAttribute('data-remote-host')
  let host = null
  for (const name of FETCHING_ATTRS) {
    const value = node.getAttribute(name)
    const remote = name === 'srcset' ? hasRemoteCandidate(value) : isRemoteImageSrc(value)
    if (!remote) { continue }
    host ??= remoteHost(name === 'srcset' ? value.split(',')[0].trim().split(/\s+/)[0] : value)
    node.removeAttribute(name)
  }
  if (host === null) { return }
  node.setAttribute('data-remote-host', host || 'unknown host')
  if (node.tagName === 'IMG' && !node.hasAttribute('src') && !node.getAttribute('alt')) {
    node.setAttribute('alt', `Remote image blocked (${host || 'unknown host'})`)
  }
})

/**
 * Remote images are not loaded unless `allowRemoteImages` is set: a blocked
 * `<img>` stays in place, marked with `data-remote-host`, so the viewer can
 * offer to load it.
 */
export function sanitizeHTML(dirty, { allowRemoteImages = false } = {}) {
  blockRemote = !allowRemoteImages
  try {
    return DOMPurify.sanitize(dirty, HTML_CONFIG)
  } finally {
    blockRemote = false
  }
}

export function sanitizeSVG(dirty) {
  return DOMPurify.sanitize(dirty, SVG_CONFIG)
}
