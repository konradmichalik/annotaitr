/**
 * Express bootstrap shared by both annotator modes: pre-built single-file
 * client bundle, health check, heartbeat-based disconnect detection, and the
 * approve/feedback decision promise. Mode-specific state and API routes are
 * supplied by the caller via `mountRoutes`; this module owns none of it.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import express from 'express'
import { config } from './config.js'
import { pruneOutputFolders } from './outputFolders.js'
import { createAgentLanguageRouter } from './agentLanguageRoute.js'

const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])
const WILDCARD_HOSTS = new Set(['0.0.0.0', '::'])

/**
 * Whether a request's Host header names this server. A web page the user
 * has open elsewhere can point a hostname it controls at 127.0.0.1 (DNS
 * rebinding) and then talk to the annotator as same-origin, reading the
 * target and submitting a decision. Its Host header still carries that
 * foreign name, so only loopback names and the bind host are let through.
 * Binding to every interface is an explicit opt-in to network access, so
 * there the name is not checked. Hosts of the configured public origins
 * (ANNOTAITR_PUBLIC_ORIGINS) are the other explicit opt-in.
 */
export function isAllowedHost(hostHeader, port, bindHost, publicOrigins = []) {
  if (WILDCARD_HOSTS.has(bindHost)) { return true }
  const match = hostHeader?.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/)
  if (!match) { return false }
  const name = match[1].toLowerCase()
  // A browser leaves the port out for HTTP's default port 80 (RFC 9110).
  if (Number(match[2] ?? 80) === port) {
    const bindName = bindHost.includes(':') ? `[${bindHost}]` : bindHost
    if (LOOPBACK_NAMES.has(name) || name === bindName.toLowerCase()) { return true }
  }
  return publicOrigins.some((origin) => hostMatchesOrigin(name, match[2], origin))
}

function hostMatchesOrigin(name, hostPort, origin) {
  const url = new URL(origin)
  const defaultPort = url.protocol === 'https:' ? 443 : 80
  return name === url.hostname && Number(hostPort ?? defaultPort) === Number(url.port || defaultPort)
}

function refusalHint(header, value) {
  const shown = String(value ?? '').slice(0, 200)
  return `The ${header} "${shown}" is not one this server answers on. Behind a reverse proxy or tunnel, list its origin in ANNOTAITR_PUBLIC_ORIGINS.`
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const OWN_PAGE_FETCH_SITES = new Set(['same-origin', 'none'])

/**
 * Whether a state-changing request comes from the annotator's own page.
 * Browsers mark cross-site requests with Sec-Fetch-Site and Origin, which a
 * page cannot forge. Non-browser clients send neither. The Origin check is
 * the fallback for browsers without Fetch Metadata.
 */
export function isAllowedWrite(method, headers, publicOrigins = []) {
  if (SAFE_METHODS.has(method)) { return true }
  const fetchSite = headers['sec-fetch-site']
  if (fetchSite && !OWN_PAGE_FETCH_SITES.has(fetchSite)) { return false }
  const origin = headers.origin
  if (!origin) { return true }
  try {
    const url = new URL(origin)
    return publicOrigins.includes(url.origin) || (url.protocol === 'http:' && url.host === headers.host)
  } catch {
    return false
  }
}

/**
 * Bind to the first free port in `candidates`. The listen error must be
 * observed. Without a handler an occupied port leaves the promise pending
 * and the CLI hangs instead of reporting the conflict.
 */
async function listenOnFirstFreePort(app, candidates, host) {
  let lastError
  for (const candidate of candidates) {
    try {
      return await new Promise((resolve, reject) => {
        const s = app.listen(candidate, host, () => resolve(s))
        s.once('error', reject)
      })
    } catch (error) {
      if (error.code !== 'EADDRINUSE') { throw error }
      lastError = error
    }
  }
  if (candidates.length === 1) { throw lastError }
  throw new Error(`No free port in ${candidates[0]}-${candidates.at(-1)} on ${host}`)
}

/**
 * @param {Object} options
 * @param {string} [options.bundleDir] - directory holding the built client's index.html
 *   (falls back to serving the directory as static files in dev, when unbuilt).
 *   Ignored when `htmlContent` is given.
 * @param {string} [options.htmlContent] - pre-loaded HTML to serve at `/` directly,
 *   instead of reading `bundleDir`. Used by apps/opencode, which bundles its own
 *   copy of the client HTML alongside the plugin rather than shipping client/dist.
 * @param {string[]} [options.staticHandlers] - extra middleware that serves static assets
 *   (markdown mode serves each annotated file's directory plus cwd, for relative
 *   images; image mode needs none)
 * @param {(app: import('express').Express, ctx: { safeResolve: Function }) => void} options.mountRoutes
 *   mounts the mode-specific API router; receives `safeResolve` to resolve the
 *   decision promise exactly once
 * @param {Function} [options.onReady] - (url, port) => void
 */
export async function startAnnotatorServer({ bundleDir, htmlContent = null, staticHandlers = [], mountRoutes, onReady = null }) {
  let preloadedHtml = htmlContent
  if (!preloadedHtml) {
    const distIndex = join(bundleDir, 'index.html')
    preloadedHtml = existsSync(distIndex) ? readFileSync(distIndex, 'utf-8') : null
  }

  pruneOutputFolders(Date.now())

  const app = express()
  // No CORS: the client is always served from this same origin, and any
  // cross-origin access would let other pages read the target or submit.
  app.use((req, res, next) => {
    if (isAllowedHost(req.headers.host, req.socket.localPort, config.host, config.publicOrigins)) { return next() }
    res.status(403).json({ success: false, error: 'Forbidden host', hint: refusalHint('Host', req.headers.host) })
  })
  app.use((req, res, next) => {
    if (isAllowedWrite(req.method, req.headers, config.publicOrigins)) { return next() }
    res.status(403).json({ success: false, error: 'Forbidden origin', hint: refusalHint('Origin', req.headers.origin) })
  })
  app.use(express.json({ limit: config.jsonLimit }))

  if (preloadedHtml) {
    app.get('/', (_req, res) => { res.type('html').send(preloadedHtml) })
  } else {
    // Fallback: serve from disk (dev mode without a built index.html)
    app.use(express.static(bundleDir))
  }

  for (const handler of staticHandlers) { app.use(handler) }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  // Client heartbeat — detect browser tab close
  let lastHeartbeat = 0
  let heartbeatReceived = false
  app.post('/api/heartbeat', (_req, res) => {
    lastHeartbeat = Date.now()
    heartbeatReceived = true
    res.json({ status: 'ok' })
  })

  // Decision promise with guard against double resolution
  let resolveDecision
  let decided = false
  const decisionPromise = new Promise((resolve) => {
    resolveDecision = resolve
  })
  function safeResolve(value) {
    if (decided) { return }
    decided = true
    resolveDecision(value)
  }

  app.use(createAgentLanguageRouter())
  mountRoutes(app, { safeResolve })

  // Start server — port 0 lets the OS assign a free port instantly; an
  // explicit ANNOTAITR_PORT may name a single port or a range to walk.
  const candidates = config.portExplicit ? config.ports : [0]
  const server = await listenOnFirstFreePort(app, candidates, config.host)

  const port = server.address().port
  // Match the URL host to the actual bind host to avoid IPv4/IPv6 resolution
  // mismatches (e.g. 'localhost' resolving to ::1 when we only listen on 127.0.0.1).
  const urlHost = config.host === '::1' ? '[::1]' : config.host
  const url = `http://${urlHost}:${port}`

  if (config.publicOrigins.length > 0) {
    process.stderr.write(`Accepting public origins: ${config.publicOrigins.join(', ')}\n`)
  }

  if (onReady) {
    onReady(url, port)
  }

  // Heartbeat monitor — resolve as disconnected if client goes silent
  const heartbeatInterval = setInterval(() => {
    if (heartbeatReceived && Date.now() - lastHeartbeat > config.heartbeatTimeoutMs) {
      clearInterval(heartbeatInterval)
      safeResolve({ disconnected: true })
    }
  }, 5000)
  heartbeatInterval.unref()

  function stop() {
    clearInterval(heartbeatInterval)
    server.close()
  }

  return {
    port,
    url,
    waitForDecision: () => decisionPromise,
    stop,
  }
}
