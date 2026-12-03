import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { buildMarkdownServer } from '../../../server/markdown/adapter.js'

describe('static files in markdown mode', () => {
  let root, outside, server

  const get = (path) => fetch(`${server.url}${path}`)

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'annotaitr-static-'))
    outside = await mkdtemp(join(tmpdir(), 'annotaitr-outside-'))
    await mkdir(join(root, '.git'))
    await mkdir(join(root, 'sub'))
    await writeFile(join(root, 'plan.md'), '# Plan\n\n![pic](pic.png)')
    await writeFile(join(root, 'pic.png'), 'png')
    await writeFile(join(root, 'sub', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    await writeFile(join(root, 'auth.json'), '{"token":"x"}')
    await writeFile(join(root, '.git', 'config'), '[core]')
    await mkdir(join(root, '.assets'))
    await writeFile(join(root, '.assets', 'hidden.png'), 'png')
    await writeFile(join(outside, 'secret.png'), 'png')
    await writeFile(join(outside, 'secret.txt'), 'secret')
    await symlink(join(outside, 'secret.png'), join(root, 'leak.png'))
    await symlink(join(outside, 'secret.txt'), join(root, 'sub', 'pw.txt'))
    server = await buildMarkdownServer({ filePaths: [join(root, 'plan.md')] })
  })

  afterAll(async () => {
    server?.stop()
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  })

  it('serves a relative image', async () => {
    const res = await get('/pic.png')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('png')
  })

  it.each([
    ['a file inside a dot-directory', '/.git/config'],
    ['an image inside a dot-directory', '/.assets/hidden.png'],
    ['a file that is not an image', '/auth.json'],
    ['a Markdown file', '/plan.md'],
    ['a symlinked file outside the project', '/sub/pw.txt'],
    ['a symlinked image outside the project', '/leak.png'],
    ['a path that climbs out of the directory', '/%2e%2e/secret.png']
  ])('answers 404 for %s', async (_name, path) => {
    expect((await get(path)).status).toBe(404)
  })

  it('sandboxes an SVG so it cannot run script on the annotator origin', async () => {
    const res = await get('/sub/logo.svg')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-security-policy')).toBe('sandbox')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})
