import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { lstat, readdir, rm } from 'node:fs/promises'
import { RETENTION_MS, sessionDir } from './session/store.js'

const OUTPUT_FOLDER = /^annotaitr-/
// Pruned on their own terms, by file and not by folder. ANNOTAITR_SESSION_DIR may rename the
// session folder or nest it, so the folder and the ones above it stay, as the folder's own date does not move.
const holdsSessions = (path) => `${resolve(sessionDir())}${sep}`.startsWith(`${path}${sep}`)
const KEPT = new Set(['annotaitr-sessions', 'annotaitr-attachments'])
const isKept = (name, path) => KEPT.has(name) || holdsSessions(path)

const isOwnFolder = (info) => Boolean(info?.isDirectory()) && (typeof process.getuid !== 'function' || info.uid === process.getuid())

// The folders a decision writes (annotated image and crops, video frames, PDF pages)
// are never read again. os.tmpdir() is not reliably cleaned on macOS, so they go here.
// Best effort: a folder we may not delete must never stop a review.
export async function pruneOutputFolders(now, dir = tmpdir()) {
  const names = await readdir(dir).catch(() => [])
  let removed = 0
  for (const name of names.filter((n) => OUTPUT_FOLDER.test(n))) {
    const path = join(dir, name)
    if (isKept(name, path)) { continue }
    const info = await lstat(path).catch(() => null)
    if (isOwnFolder(info) && now - info.mtimeMs > RETENTION_MS) {
      const gone = await rm(path, { recursive: true, force: true }).then(() => true, () => false)
      if (gone) { removed++ }
    }
  }
  return removed
}
