import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { pruneOutputFolders } from '../../../server/core/outputFolders.js'
import { RETENTION_MS } from '../../../server/core/session/store.js'

describe('pruneOutputFolders', () => {
  const now = Date.now()
  const old = new Date(now - RETENTION_MS - 60_000)
  let root, elsewhere

  const folder = async (name, date) => {
    const path = join(root, name)
    await mkdir(path)
    await writeFile(join(path, 'out.png'), 'png')
    await utimes(path, date, date)
    return path
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'annotaitr-prune-root-'))
    elsewhere = await mkdtemp(join(tmpdir(), 'annotaitr-prune-target-'))
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(root, { recursive: true, force: true })
    await rm(elsewhere, { recursive: true, force: true })
  })

  it('removes annotaitr folders older than the retention and keeps newer ones', async () => {
    const stale = await folder('annotaitr-AbC123', old)
    const frames = await folder('annotaitr-frames-xYz789', old)
    const fresh = await folder('annotaitr-QrS456', new Date(now - 60_000))
    expect(await pruneOutputFolders(now, root)).toBe(2)
    expect(existsSync(stale)).toBe(false)
    expect(existsSync(frames)).toBe(false)
    expect(existsSync(fresh)).toBe(true)
  })

  it('leaves the session and attachment folders to their own pruning', async () => {
    const sessions = await folder('annotaitr-sessions', old)
    const attachments = await folder('annotaitr-attachments', old)
    expect(await pruneOutputFolders(now, root)).toBe(0)
    expect(existsSync(sessions)).toBe(true)
    expect(existsSync(attachments)).toBe(true)
  })

  it('leaves a session folder renamed through ANNOTAITR_SESSION_DIR alone', async () => {
    const renamed = await folder('annotaitr-mine', old)
    vi.stubEnv('ANNOTAITR_SESSION_DIR', renamed)
    expect(await pruneOutputFolders(now, root)).toBe(0)
    expect(existsSync(renamed)).toBe(true)
  })

  it('leaves the folder above a nested ANNOTAITR_SESSION_DIR alone', async () => {
    const parent = await folder('annotaitr-state', old)
    await mkdir(join(parent, 'sessions'))
    vi.stubEnv('ANNOTAITR_SESSION_DIR', join(parent, 'sessions'))
    expect(await pruneOutputFolders(now, root)).toBe(0)
    expect(existsSync(join(parent, 'sessions'))).toBe(true)
  })

  it('ignores other names, plain files and symbolic links', async () => {
    const other = await folder('other-AbC123', old)
    const file = join(root, 'annotaitr-file')
    await writeFile(file, 'x')
    await utimes(file, old, old)
    await writeFile(join(elsewhere, 'keep.txt'), 'keep')
    await symlink(elsewhere, join(root, 'annotaitr-link'))
    expect(await pruneOutputFolders(now, root)).toBe(0)
    expect(existsSync(other)).toBe(true)
    expect(existsSync(file)).toBe(true)
    expect(existsSync(join(elsewhere, 'keep.txt'))).toBe(true)
  })

  it('answers 0 for a folder that cannot be read', async () => {
    expect(await pruneOutputFolders(now, join(root, 'missing'))).toBe(0)
  })
})
