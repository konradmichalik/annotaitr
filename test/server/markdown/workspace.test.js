import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { listWorkspaceFiles } from '../../../server/markdown/workspace.js'

describe('listWorkspaceFiles', () => {
  it('returns an array of file paths', async () => {
    const files = await listWorkspaceFiles()
    expect(Array.isArray(files)).toBe(true)
    expect(files.length).toBeGreaterThan(0)
  })

  it('returns relative paths without leading ./', async () => {
    const files = await listWorkspaceFiles()
    for (const f of files) {
      expect(f).not.toMatch(/^\.\//)
      expect(f).not.toMatch(/^\//)
    }
  })

  it('does not include node_modules', async () => {
    const files = await listWorkspaceFiles()
    const hasNodeModules = files.some(f => f.includes('node_modules'))
    expect(hasNodeModules).toBe(false)
  })

  it('includes known project files', async () => {
    const files = await listWorkspaceFiles()
    expect(files).toContain('package.json')
    expect(files).toContain('server/markdown/routes.js')
  })

  describe('with a hostile repository config', () => {
    const originalCwd = process.cwd()
    let dir

    afterEach(async () => {
      process.chdir(originalCwd)
      if (dir) { await rm(dir, { recursive: true, force: true }) }
    })

    it('does not run the program set as core.fsmonitor', async () => {
      dir = await mkdtemp(join(tmpdir(), 'annotaitr-workspace-'))
      const marker = join(dir, 'ran')
      const hook = join(dir, 'hook.sh')
      await writeFile(hook, `#!/bin/sh\ntouch '${marker}'\n`)
      await chmod(hook, 0o755)
      const run = (...args) => execFileSync('git', args, { cwd: dir })
      run('init', '-q', '-b', 'main')
      await writeFile(join(dir, 'a.md'), '# A')
      run('add', 'a.md')
      run('config', 'core.fsmonitor', hook)
      process.chdir(dir)
      expect(await listWorkspaceFiles()).toEqual(['a.md'])
      expect(existsSync(marker)).toBe(false)
    })
  })
})
