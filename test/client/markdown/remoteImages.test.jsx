// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InlineMarkdown } from '../../../client/markdown/src/components/Viewer/InlineMarkdown.jsx'
import { RemoteImagesContext } from '../../../client/markdown/src/components/Viewer/remoteImagesContext.js'
import { sanitizeHTML } from '../../../client/markdown/src/utils/sanitize.js'
import { isRemoteImageSrc, remoteHost } from '../../../client/markdown/src/utils/remoteImages.js'

const render = (text, allowed = false) => renderToStaticMarkup(
  <RemoteImagesContext.Provider value={{ allowed, allow: () => {} }}>
    <InlineMarkdown text={text} />
  </RemoteImagesContext.Provider>
)

describe('isRemoteImageSrc', () => {
  it.each([
    'https://example.com/a.png', 'http://example.com/a.png', '//cdn.example.com/a.png',
    '  https://example.com/a.png', 'HTTPS://example.com/a.png', 'ht\ttps://example.com/a.png',
    '\\\\example.com/a.png', '/\\example.com/a.png', 'https:example.com/a.png', 'https:/example.com/a.png', 'https:\\\\example.com/a.png'
  ])('treats %j as remote', (src) => expect(isRemoteImageSrc(src)).toBe(true))

  it.each([
    'a.png', './a.png', '../a.png', '/a.png', 'data:image/png;base64,AAAA', '#frag', '', 'http:a.png'
  ])('treats %j as local', (src) => expect(isRemoteImageSrc(src)).toBe(false))

  it('names the host', () => {
    expect(remoteHost('https://img.shields.io/badge/a-b.svg')).toBe('img.shields.io')
    expect(remoteHost('//cdn.example.com/a.png')).toBe('cdn.example.com')
  })
})

describe('remote images in Markdown', () => {
  it('does not render an <img> for a remote image, and names the host', () => {
    const html = render('![logo](https://tracker.example.com/p.png?d=secret)')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('tracker.example.com/p.png')
    expect(html).toContain('tracker.example.com')
  })

  it('blocks a remote badge inside a link', () => {
    const html = render('[![build](https://img.shields.io/b.svg)](https://example.com)')
    expect(html).not.toContain('<img')
    expect(html).toContain('href="https://example.com"')
  })

  it('loads a remote image once allowed', () => {
    expect(render('![logo](https://example.com/a.png)', true)).toContain('<img src="https://example.com/a.png"')
  })

  it('does not offer to annotate a held-back image', () => {
    const html = renderToStaticMarkup(
      <RemoteImagesContext.Provider value={{ allowed: false, register: () => () => {} }}>
        <InlineMarkdown text="![a](https://example.com/a.png)" onImageClick={() => {}} />
      </RemoteImagesContext.Provider>
    )
    expect(html).not.toContain('annotatable-image-wrapper')
  })

  it('keeps relative and data images', () => {
    expect(render('![a](a.png)')).toContain('<img src="a.png"')
    expect(render('![a](data:image/png;base64,AAAA)')).toContain('<img src="data:image/png;base64,AAAA"')
  })
})

describe('remote images in raw HTML', () => {
  it.each([
    '<img src="https://example.com/a.png" alt="x">',
    '<img src="//example.com/a.png" alt="x">',
    '<img srcset="https://example.com/a.png 2x" alt="x">',
    '<picture><source srcset="https://example.com/a.png"><img src="a.png" alt="x"></picture>',
    '<video poster="https://example.com/a.png"></video>',
    '<img src="&#104;ttps://example.com/a.png" alt="x">',
    '<img src="\\\\example.com/a.png" alt="x">'
  ])('strips the request from %s', (html) => {
    expect(sanitizeHTML(html)).not.toMatch(/\s(src|srcset|poster)="[^"]*example\.com/)
  })

  it('marks the blocked image with its host', () => {
    expect(sanitizeHTML('<img src="https://example.com/a.png" alt="x">')).toContain('data-remote-host="example.com"')
  })

  it('does not trust a host marker written into the document', () => {
    expect(sanitizeHTML('<span data-remote-host="evil.example">x</span>')).not.toContain('data-remote-host')
    expect(sanitizeHTML('<img src="a.png" data-remote-host="evil.example">')).not.toContain('data-remote-host')
  })

  it('keeps the alt text of a blocked image', () => {
    expect(sanitizeHTML('<img src="https://example.com/a.png" alt="Build status">')).toContain('alt="Build status"')
  })

  it('still reports a blocked srcset on an image that keeps its src', () => {
    expect(sanitizeHTML('<img src="a.png" srcset="https://example.com/a.png 2x" alt="x">')).toContain('data-remote-host="example.com"')
  })

  it('keeps a relative image and lets remote ones through when allowed', () => {
    expect(sanitizeHTML('<img src="a.png" alt="x">')).toContain('src="a.png"')
    expect(sanitizeHTML('<img src="https://example.com/a.png" alt="x">', { allowRemoteImages: true })).toContain('src="https://example.com/a.png"')
  })

  it('does not let the allowed state leak into the next call', () => {
    sanitizeHTML('<img src="https://example.com/a.png">', { allowRemoteImages: true })
    expect(sanitizeHTML('<img src="https://example.com/a.png">')).not.toMatch(/\ssrc=/)
  })
})
