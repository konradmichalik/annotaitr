import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectChanges } from '../../../server/changes/git.js'
import { collectSymbols, symbolChanges, symbolLanguage } from '../../../server/changes/symbols.js'

const installed = (() => {
  try { createRequire(import.meta.url).resolve('@vscode/tree-sitter-wasm'); return true } catch { return false }
})()
const parsing = it.skipIf(!installed)

const changes = async (path, oldText, newText) => (await symbolChanges({ oldText, newText, path })).items
const brief = (items) => items.map((i) => [i.change, i.kind, i.parent ? `${i.parent}.${i.name}` : i.name])

describe('symbolLanguage', () => {
  it('knows the languages it parses and nothing else', () => {
    expect(symbolLanguage('a/B.php')).toBe('php')
    expect(symbolLanguage('x.tsx')).toBe('tsx')
    expect(symbolLanguage('x.PY')).toBe('python')
    expect(symbolLanguage('README.md')).toBeNull()
    expect(symbolLanguage('Makefile')).toBeNull()
  })
})

describe('symbolChanges', () => {
  parsing('answers null for a language it does not parse', async () => {
    expect(await symbolChanges({ oldText: 'a', newText: 'b', path: 'notes.md' })).toBeNull()
  })

  parsing('names a method added to a class', async () => {
    const before = '<?php\nclass Cache {\n  public function get() { return 1; }\n}\n'
    const after = '<?php\nclass Cache {\n  public function get() { return 1; }\n  public function key(int $id): string { return "k" . $id; }\n}\n'
    expect(brief(await changes('Cache.php', before, after))).toEqual([['added', 'method', 'Cache.key']])
  })

  parsing('reports a changed body once, on the method and not on its class', async () => {
    const before = 'class A {\n  run() { return 1 }\n  stay() { return 2 }\n}\n'
    const after = 'class A {\n  run() { return 10 }\n  stay() { return 2 }\n}\n'
    const items = await changes('a.js', before, after)
    expect(brief(items)).toEqual([['modified', 'method', 'A.run']])
    expect(items[0]).toMatchObject({ signature: false, side: 'new', line: 2 })
  })

  parsing('flags a changed signature', async () => {
    const items = await changes('a.ts', 'export function f(a: number) { return a }\n', 'export function f(a: number, b = 1) { return a + b }\n')
    expect(items[0]).toMatchObject({ change: 'modified', name: 'f', signature: true })
  })

  parsing('calls a reformatted symbol cosmetic, not modified', async () => {
    const items = await changes('a.js', 'function f(a) { return a + 1 }\n', 'function f(a) {\n  return a + 1\n}\n')
    expect(brief(items)).toEqual([['cosmetic', 'function', 'f']])
  })

  parsing('calls a symbol whose comment changed comments, not cosmetic', async () => {
    const before = 'function f(a) {\n  // keep the cache\n  return a\n}\n'
    expect(brief(await changes('a.js', before, before.replace('keep', 'drop')))).toEqual([['comments', 'function', 'f']])
    expect(brief(await changes('a.js', 'function f(a) { return a }\n', 'function f(a) {\n  // why\n  return a\n}\n'))).toEqual([['comments', 'function', 'f']])
  })

  parsing('does not call a change cosmetic when only the structure differs', async () => {
    const python = await changes('a.py',
      'def f(x):\n    if x:\n        a()\n        b()\n    return 1\n',
      'def f(x):\n    if x:\n        a()\n    b()\n    return 1\n')
    expect(brief(python)).toEqual([['modified', 'function', 'f']])
    const asi = await changes('a.js', 'function f(x) {\n  return x\n}\n', 'function f(x) {\n  return\n  x\n}\n')
    expect(brief(asi)).toEqual([['modified', 'function', 'f']])
  })

  parsing('lists a removed function by its old line', async () => {
    const items = await changes('a.py', 'def keep():\n    return 1\n\ndef gone():\n    return 2\n', 'def keep():\n    return 1\n')
    expect(items).toEqual([expect.objectContaining({ change: 'removed', kind: 'function', name: 'gone', line: 4, side: 'old' })])
  })

  parsing('recognises a rename of a function with the same body', async () => {
    const body = '{ const total = a + b; return total * 2 + a }'
    const items = await changes('a.js', `function oldName(a, b) ${body}\n`, `function newName(a, b) ${body}\n`)
    expect(items).toEqual([expect.objectContaining({ change: 'renamed', name: 'newName', from: { name: 'oldName', parent: null } })])
  })

  parsing('recognises a method moved to another class', async () => {
    const body = '{ const total = a + b; return total * 2 + a }'
    const items = await changes('a.js', `class A { calc(a, b) ${body} }\nclass B {}\n`, `class A {}\nclass B { calc(a, b) ${body} }\n`)
    expect(items).toEqual([expect.objectContaining({ change: 'moved', name: 'calc', parent: 'B', from: { name: 'calc', parent: 'A' } })])
  })

  parsing('does not pair tiny identical bodies as a rename', async () => {
    const items = await changes('a.js', 'function a() { return 1 }\n', 'function b() { return 1 }\n')
    expect(brief(items).sort()).toEqual([['added', 'function', 'b'], ['removed', 'function', 'a']])
  })

  parsing('pairs a method that moved and was edited, and marks it edited', async () => {
    const body = '{ const total = a + b; return total * 2 + a }'
    const edited = '{ const total = a + b; return total * 3 + a }'
    const items = await changes('a.js', `class A { calc(a, b) ${body} }\nclass B {}\n`, `class A {}\nclass B { calc(a, b) ${edited} }\n`)
    expect(items).toEqual([expect.objectContaining({ change: 'moved', name: 'calc', parent: 'B', edited: true, from: { name: 'calc', parent: 'A' } })])
  })

  parsing('pairs a function that was renamed and edited', async () => {
    const items = await changes('a.js',
      'function oldName(a, b) { const total = a + b; return total * 2 + a }\n',
      'function newName(a, b) { const total = a + b; return total * 3 + a }\n')
    expect(items).toEqual([expect.objectContaining({ change: 'renamed', name: 'newName', edited: true, from: { name: 'oldName', parent: null } })])
  })

  parsing('keeps two unrelated symbols apart even when the name matches', async () => {
    const items = await changes('a.js',
      'class A { render(a) { return a.items.map((x) => x.id).join(",") } }\nclass B {}\n',
      'class A {}\nclass B { render(view) { view.mount(document.body); view.focus(); return view.root } }\n')
    expect(brief(items).sort()).toEqual([['added', 'method', 'B.render'], ['removed', 'method', 'A.render']])
  })

  parsing('counts the members of a new class instead of listing them', async () => {
    const items = await changes('A.php', '<?php\n', '<?php\nclass A {\n  public function one() {}\n  public function two() {}\n}\n')
    expect(items).toEqual([expect.objectContaining({ change: 'added', kind: 'class', name: 'A', members: 2 })])
  })

  parsing('finds arrow functions assigned to a constant and type declarations', async () => {
    const items = await changes('a.ts', '', 'export const make = (a: number) => a + 1\nexport interface Shape { w: number }\nexport type Id = string\n')
    expect(brief(items)).toEqual([['added', 'function', 'make'], ['added', 'interface', 'Shape'], ['added', 'type', 'Id']])
  })

  parsing('treats a Go method as a member of its receiver type', async () => {
    const items = await changes('c.go', 'package c\n', 'package c\nfunc (c *Cache) Key() string { return "k" }\n')
    expect(items).toEqual([expect.objectContaining({ change: 'added', kind: 'method', name: 'Key', parent: 'Cache' })])
  })

  parsing('does not list functions nested inside a function body', async () => {
    const items = await changes('a.js', 'function outer() { return 1 }\n', 'function outer() { function inner() { return 2 } return inner() }\n')
    expect(brief(items)).toEqual([['modified', 'function', 'outer']])
  })

  parsing('stops at the item limit and says how many more there are', async () => {
    const many = Array.from({ length: 45 }, (_, i) => `function f${i}() { return ${i} }`).join('\n')
    const result = await symbolChanges({ oldText: '', newText: many, path: 'a.js' })
    expect(result.items).toHaveLength(40)
    expect(result.more).toBe(5)
  })
})

describe('collectSymbols', () => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
  const run = (dir, ...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' })

  parsing('skips the files after the time budget and counts them', async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-budget-')))
    try {
      run(dir, 'init', '-q', '-b', 'main')
      await writeFile(join(dir, 'a.js'), 'function a() { return 1 }\n')
      await writeFile(join(dir, 'b.js'), 'function b() { return 1 }\n')
      run(dir, 'add', '.')
      run(dir, 'commit', '-q', '-m', 'init')
      await writeFile(join(dir, 'a.js'), 'function a() { return 2 }\n')
      await writeFile(join(dir, 'b.js'), 'function b() { return 2 }\n')
      const mergeBase = run(dir, 'rev-parse', 'HEAD').trim()
      const files = await collectChanges(dir, mergeBase)
      let now = 0
      const clock = () => { now += 100; return now }
      const result = await collectSymbols(dir, mergeBase, files, { budgetMs: 150, clock })
      expect(Object.keys(result.files)).toEqual(['a.js'])
      expect(result.skipped).toBe(1)
      expect((await collectSymbols(dir, mergeBase, files)).skipped).toBe(0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  parsing('reads the old version from the merge base and the new one from the working tree', async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-symbols-')))
    try {
      run(dir, 'init', '-q', '-b', 'main')
      const body = '{ const total = a + b; return total * 2 + a }'
      await writeFile(join(dir, 'a.js'), 'function keep() { return 1 }\nfunction gone() { return 2 }\n')
      await writeFile(join(dir, 'old.js'), `function calc(a, b) ${body}\n`)
      await writeFile(join(dir, 'notes.md'), '# n\n')
      run(dir, 'add', '.')
      run(dir, 'commit', '-q', '-m', 'init')
      await writeFile(join(dir, 'a.js'), 'function keep() { return 1 }\nfunction fresh() { return 3 }\n')
      run(dir, 'mv', 'old.js', 'new.js')
      await writeFile(join(dir, 'notes.md'), '# changed\n')
      const mergeBase = run(dir, 'rev-parse', 'HEAD').trim()
      const files = await collectChanges(dir, mergeBase)
      const { available, files: result } = await collectSymbols(dir, mergeBase, files)
      expect(available).toBe(true)
      expect(Object.keys(result).sort()).toEqual(['a.js'])
      expect(result['a.js'].items.map((i) => [i.change, i.name])).toEqual([['added', 'fresh'], ['removed', 'gone']])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
