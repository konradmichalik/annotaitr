import { useContext, useEffect, useMemo, useRef } from 'react'
import { sanitizeHTML } from '../../utils/sanitize.js'
import { RemoteImagesContext } from './remoteImagesContext.js'

/** Sanitized HTML from the document. Remote images it holds back are registered with the viewer. */
export function SanitizedHtml({ html, as: Tag = 'div', ...props }) {
  const ref = useRef(null)
  const { allowed, register } = useContext(RemoteImagesContext)
  const clean = useMemo(() => sanitizeHTML(html, { allowRemoteImages: allowed }), [html, allowed])

  useEffect(() => {
    const hosts = [...ref.current.querySelectorAll('[data-remote-host]')].map((img) => img.dataset.remoteHost)
    const releases = hosts.map(register)
    return () => releases.forEach((release) => release())
  }, [clean, register])

  return <Tag ref={ref} dangerouslySetInnerHTML={{ __html: clean }} {...props} />
}
