import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm, realpath, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decisionNote, parseChangesArgs, prepareExplain, prepareWalkthrough, validateExplanation } from '../../cli/changes.js'

const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }

describe('parseChangesArgs', () => {
  it('reads --base and --explain and passes the rest to the shared parser', () => {
    expect(parseChangesArgs(['--base', 'develop', '--explain', 'e.json', '--origin', 'claude-code'])).toMatchObject({
      base: 'develop', explain: 'e.json', origin: 'claude-code'
    })
  })

  it('passes --session and --new-session on, and rejects them together', () => {
    expect(parseChangesArgs(['--session', '2f8c1a9e04b7'])).toMatchObject({ sessionId: '2f8c1a9e04b7', newSession: false })
    expect(parseChangesArgs(['--new-session'])).toMatchObject({ sessionId: null, newSession: true })
    expect(parseChangesArgs(['--session', '2f8c1a9e04b7', '--new-session']).error).toBe('--session and --new-session cannot be combined')
  })

  it('rejects a missing value, a stray target and an unknown origin', () => {
    expect(parseChangesArgs(['--base']).error).toBe('--base requires a value')
    expect(parseChangesArgs(['README.md']).error).toBe('Unexpected argument: README.md')
    expect(parseChangesArgs(['--origin', 'nope']).error).toContain('Unknown origin "nope"')
  })
})

describe('validateExplanation', () => {
  it('keeps the known fields', () => {
    expect(validateExplanation({ title: 'T', commit: 'fix: x', files: { 'a.js': 'why' }, extra: 1 })).toEqual({
      explanation: { title: 'T', summary: undefined, commit: 'fix: x', files: { 'a.js': 'why' }, groups: [], focus: {}, hunks: {} }
    })
  })

  it('keeps groups of files with a title and an optional reason', () => {
    expect(validateExplanation({ groups: [{ title: 'Core', files: ['a.js'] }] }).explanation.groups).toEqual([{ title: 'Core', why: undefined, files: ['a.js'] }])
    expect(validateExplanation({ groups: [{ files: ['a.js'] }] }).error).toBe('every group needs a "title" and a "files" list of paths')
    expect(validateExplanation({ groups: [{ title: '  ', files: ['a.js'] }] }).error).toBe('every group needs a "title" and a "files" list of paths')
  })

  it('keeps the files to check closely with a reason', () => {
    const { explanation } = validateExplanation({ focus: { 'a.js': 'Decides who sees what.' } })
    expect(explanation.focus).toEqual({ 'a.js': 'Decides who sees what.' })
  })

  it('rejects a focus without a reason', () => {
    expect(validateExplanation({ focus: { 'a.js': '  ' } }).error).toBe('"focus" must map each path to the reason to check it closely')
    expect(validateExplanation({ focus: ['a.js'] }).error).toBe('"focus" must map each path to the reason to check it closely')
  })

  it('keeps one line per hunk, found by a line of the new file', () => {
    const { explanation } = validateExplanation({ hunks: { 'a.js': [{ line: 12, text: 'Guards the empty case.', extra: 1 }] } })
    expect(explanation.hunks).toEqual({ 'a.js': [{ line: 12, text: 'Guards the empty case.' }] })
  })

  it('keeps several lines that make one group of hunks, alone or next to a single line', () => {
    const { explanation } = validateExplanation({ hunks: { 'a.js': [{ lines: [3, 42], text: 'One thought.' }, { line: 7, lines: [9], text: 'Both.' }] } })
    expect(explanation.hunks).toEqual({ 'a.js': [{ lines: [3, 42], text: 'One thought.' }, { line: 7, lines: [9], text: 'Both.' }] })
  })

  it('rejects a hunk entry without a positive line number or text', () => {
    const message = '"hunks" must map each path to a list of { "line": number or "lines": [numbers], "text": string }'
    expect(validateExplanation({ hunks: { 'a.js': [{ line: 0, text: 'x' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ line: 1.5, text: 'x' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ line: 3, text: ' ' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': { line: 3, text: 'x' } } }).error).toBe(message)
    expect(validateExplanation({ hunks: [] }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ text: 'x' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ lines: [], text: 'x' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ lines: [3, 0], text: 'x' }] } }).error).toBe(message)
    expect(validateExplanation({ hunks: { 'a.js': [{ lines: 3, text: 'x' }] } }).error).toBe(message)
  })

  it('rejects wrong shapes with a message the agent can act on', () => {
    expect(validateExplanation([]).error).toBe('the explanation must be a JSON object')
    expect(validateExplanation({ title: 3 }).error).toBe('"title" must be a string')
    expect(validateExplanation({ files: { 'a.js': ['x'] } }).error).toBe('"files" must map each path to one line of text')
  })
})

describe('prepareWalkthrough', () => {
  let dir

  beforeAll(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-changes-cli-')))
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env })
    await writeFile(join(dir, 'a.js'), 'one\n')
    execFileSync('git', ['add', '.'], { cwd: dir, env })
    execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir, env })
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('says so when nothing changed, without writing a walkthrough', async () => {
    expect(await prepareWalkthrough({ cwd: dir })).toEqual({ output: 'NO CHANGES: nothing uncommitted on main.\n' })
  })

  it('writes the walkthrough with the explanation into the git directory', async () => {
    await writeFile(join(dir, 'a.js'), 'two\n')
    await writeFile(join(dir, 'explain.json'), JSON.stringify({ title: 'Rename', files: { 'a.js': 'Says two.' } }))
    const { path } = await prepareWalkthrough({ cwd: dir, explain: join(dir, 'explain.json') })
    expect(path).toBe(join(dir, '.git', 'annotaitr', 'changes.md'))
    const md = await readFile(path, 'utf-8')
    expect(md).toContain('# Rename')
    expect(md).toContain('## `a.js`\n\nSays two.\n\n````diff a.js\n@@ -1 +1 @@\n-one\n+two\n````')
    expect(md).toContain('**Not explained:** `explain.json`')
  })

  it('compares the whole branch with --base and lists its commits', async () => {
    execFileSync('git', ['switch', '-q', '-c', 'feature/x'], { cwd: dir, env })
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'feat: on the branch'], { cwd: dir, env })
    const { path } = await prepareWalkthrough({ cwd: dir, base: 'main' })
    const md = await readFile(path, 'utf-8')
    expect(md).toContain('against `main` (merge base')
    expect(md).toMatch(/\*\*Commits:\*\*\n\n- `[0-9a-f]{7,}` `feat: on the branch`/)
  })

  it('reports an unknown base', async () => {
    expect((await prepareWalkthrough({ cwd: dir, base: 'nope' })).error).toContain('Unknown base "nope"')
  })

  it('adds nothing to the decision when the changes stayed as they were shown', async () => {
    await writeFile(join(dir, 'a.js'), 'three\n')
    const prepared = await prepareWalkthrough({ cwd: dir })
    expect(await decisionNote(prepared)).toBe('')
  })

  it('warns when the changes moved while the review was open', async () => {
    await writeFile(join(dir, 'a.js'), 'four\n')
    const prepared = await prepareWalkthrough({ cwd: dir })
    await writeFile(join(dir, 'a.js'), 'five\n')
    expect(await decisionNote(prepared)).toMatch(/^CHANGED DURING REVIEW: /)
  })

  it('tells the agent about explained paths that are not part of the changes', async () => {
    await writeFile(join(dir, 'explain.json'), JSON.stringify({ files: { 'gone.js': 'x', 'a.js': 'y' }, groups: [{ title: 'G', files: ['gone.js'] }] }))
    const prepared = await prepareWalkthrough({ cwd: dir, explain: join(dir, 'explain.json') })
    expect(await decisionNote(prepared)).toContain('NOTE: the explanation names paths that are not part of these changes: gone.js.')
  })

  it('reports a broken explanation file', async () => {
    await writeFile(join(dir, 'bad.json'), '{')
    expect((await prepareWalkthrough({ cwd: dir, explain: join(dir, 'bad.json') })).error).toMatch(/^--explain: /)
  })

  it('reports a directory outside a repository', async () => {
    expect((await prepareWalkthrough({ cwd: tmpdir() })).error).toBe('Not inside a git repository')
  })
})

describe('changes --prepare', () => {
  let dir

  beforeAll(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-prepare-')))
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env })
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('is a flag of its own', () => {
    expect(parseChangesArgs(['--prepare'])).toMatchObject({ prepare: true })
    expect(parseChangesArgs([])).toMatchObject({ prepare: false })
  })

  it('prints only the explain path without a language and creates its directory', async () => {
    const { output } = await prepareExplain({ cwd: dir, env: { XDG_CONFIG_HOME: dir, APPDATA: dir } })
    expect(output).toBe(`${join(dir, '.git', 'annotaitr', 'explain.json')}\n`)
    expect((await stat(join(dir, '.git', 'annotaitr'))).isDirectory()).toBe(true)
  })

  it('adds the language line when a language is set', async () => {
    const { output } = await prepareExplain({ cwd: dir, env: { ANNOTAITR_LANGUAGE: 'German' } })
    expect(output.split('\n')).toEqual([join(dir, '.git', 'annotaitr', 'explain.json'), 'Write the explanation in German.', ''])
  })

  it('fails outside a repository like changes does', async () => {
    expect((await prepareExplain({ cwd: tmpdir(), env: {} })).error).toBe('Not inside a git repository')
  })
})
