import express from 'express'
import { extname, join } from 'node:path'
import { isPathInside } from './file.js'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.apng', '.bmp', '.ico', '.svg'])

function decodedPath(req) {
  try {
    return decodeURIComponent(req.path)
  } catch {
    return null
  }
}

/**
 * Serve only the images a reviewed document can reference relatively: image
 * extensions, no dot-directories, nothing that resolves outside `dir`. An SVG
 * opened directly is sandboxed so a script in it cannot run on this origin.
 */
export function imageStatic(dir) {
  const files = express.static(dir, {
    dotfiles: 'ignore',
    index: false,
    redirect: false,
    setHeaders(res) {
      res.set('X-Content-Type-Options', 'nosniff')
      res.set('Content-Security-Policy', 'sandbox')
    }
  })

  return async (req, res, next) => {
    const path = decodedPath(req)
    if (!path || !IMAGE_EXTENSIONS.has(extname(path).toLowerCase())) { return next() }
    if (path.split('/').some((segment) => segment.startsWith('.'))) { return next() }
    try {
      if (!(await isPathInside(dir, join(dir, path)))) { return next() }
    } catch {
      return next()
    }
    files(req, res, next)
  }
}
