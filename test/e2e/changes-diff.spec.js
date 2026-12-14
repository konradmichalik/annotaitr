// test/e2e/changes-diff.spec.js
// `annotaitr changes`: what makes a diff quicker to read: symbols, hunk lines, renames, changed words.
import { execFileSync } from 'node:child_process'
import { mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { startCli } from '../helpers/cli.js'

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }

const hasParser = (() => {
  try { createRequire(import.meta.url).resolve('@vscode/tree-sitter-wasm'); return true } catch { return false }
})()

let counter = 0

/** A repository with one commit, then `change` applied on top, and the walkthrough opened over it. */
async function withWalkthrough({ before, change, explanation = {} }, run) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-diff-e2e-')))
  const explain = join(await realpath(tmpdir()), `annotaitr-diff-explain-${process.pid}-${counter++}.json`)
  const git = (...args) => execFileSync('git', args, { cwd: dir, env: gitEnv })
  const write = (name, text) => writeFile(join(dir, name), text)
  try {
    git('init', '-q', '-b', 'main')
    await before({ write })
    git('add', '.')
    git('commit', '-q', '-m', 'init')
    await change({ write, git, move: (from, to) => rename(join(dir, from), join(dir, to)) })
    await writeFile(explain, JSON.stringify(explanation))
    await run({ dir, explain })
  } finally {
    await rm(dir, { recursive: true, force: true })
    await rm(explain, { force: true })
  }
}

async function open(page, dir, explain, body) {
  const cli = startCli(['changes', '--origin', 'claude-code', '--explain', explain], {}, { cwd: dir })
  try {
    await page.goto(await cli.url)
    await body()
  } finally {
    if (cli.child.exitCode === null) { cli.child.kill() }
  }
}

test('a card lists the symbols that changed and a click goes to their lines', async ({ page }) => {
  test.skip(!hasParser, 'the optional tree-sitter dependency is not installed')
  await withWalkthrough({
    before: ({ write }) => write('cache.js', [
      'export function keep() { return 1 }',
      'export function drop() { return 2 }',
      'export class Cache {',
      '  get(id) { return id }',
      '}',
      ''
    ].join('\n')),
    change: ({ write }) => write('cache.js', [
      'export function keep() { return 10 }',
      'export function fresh() { return 3 }',
      'export class Cache {',
      '  get(id) { return id }',
      '  key(id) { return `k${id}` }',
      '}',
      ''
    ].join('\n'))
  }, async ({ dir, explain }) => {
    await open(page, dir, explain, async () => {
      const card = page.getByRole('region', { name: 'cache.js' })
      const symbols = card.getByRole('list', { name: 'Changed symbols' })
      await expect(symbols.getByRole('button')).toHaveCount(4)
      for (const name of ['Changed function keep', 'Added function fresh', 'Added method key in Cache', 'Removed function drop']) {
        await expect(symbols.getByRole('button', { name })).toBeVisible()
      }

      await symbols.getByRole('button', { name: 'Added function fresh' }).click()
      const focused = card.locator('.diff-line:focus')
      await expect(focused).toContainText('export function fresh()')
      await expect(focused).toHaveClass(/diff-add/)

      await symbols.getByRole('button', { name: 'Removed function drop' }).click()
      await expect(card.locator('.diff-line:focus')).toContainText('export function drop()')
      await expect(card.locator('.diff-line:focus')).toHaveClass(/diff-del/)
    })
  })
})

test('an agent line for a hunk sits above that hunk and a line in no hunk is listed in the overview', async ({ page }) => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`)
  await withWalkthrough({
    before: ({ write }) => write('long.txt', lines.join('\n') + '\n'),
    change: ({ write }) => write('long.txt', lines.map((l) => (l === 'line 2' || l === 'line 28' ? `${l} changed` : l)).join('\n') + '\n'),
    explanation: {
      files: { 'long.txt': 'Two edits.' },
      hunks: { 'long.txt': [{ line: 2, text: 'The first edit explained.' }, { line: 28, text: 'The second edit explained.' }, { line: 999, text: 'Nowhere.' }] }
    }
  }, async ({ dir, explain }) => {
    await open(page, dir, explain, async () => {
      const card = page.getByRole('region', { name: 'long.txt' })
      await expect(card.locator('.block-diff-wrapper')).toHaveCount(2)
      const note = card.locator('.change-why', { hasText: 'The second edit explained.' })
      await expect(note).toBeVisible()
      await expect(card.locator('.change-why', { hasText: 'Nowhere.' })).toHaveCount(0)

      const [first, second] = await card.locator('.block-diff-wrapper').all()
      const [firstBox, noteBox, secondBox] = await Promise.all([first.boundingBox(), note.boundingBox(), second.boundingBox()])
      expect(noteBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height - 1)
      expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(secondBox.y + 1)

      await expect(page.getByRole('region', { name: 'Overview' })).toContainText('Hunk lines without a hunk: long.txt:999')
    })
  })
})

test('renamed files are one card with status R, a pure rename shows no hunks', async ({ page }) => {
  const body = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n') + '\n'
  await withWalkthrough({
    before: async ({ write }) => {
      await write('old-name.txt', body)
      await write('plain.txt', body + 'plain\n')
    },
    change: async ({ write, git, move }) => {
      git('mv', 'old-name.txt', 'new-name.txt')
      await write('new-name.txt', body.replace('line 3', 'line THREE'))
      await move('plain.txt', 'moved-plain.txt')
    }
  }, async ({ dir, explain }) => {
    await open(page, dir, explain, async () => {
      const tree = page.getByRole('navigation', { name: 'Changed files' })
      const edited = page.getByRole('region', { name: 'new-name.txt' })
      await expect(edited).toContainText('renamed from old-name.txt')
      await expect(edited.locator('.diff-add')).toContainText('line THREE')
      await expect(tree.getByRole('button', { name: /^new-name\.txt, .*renamed/ })).toBeVisible()

      const pure = page.getByRole('region', { name: 'moved-plain.txt' })
      await expect(pure).toContainText('renamed from plain.txt')
      await expect(pure).toContainText('not shown: content unchanged')
      await expect(pure.locator('.diff-line')).toHaveCount(0)

      await expect(tree.getByRole('button', { name: /^plain\.txt/ })).toHaveCount(0)
      await expect(tree.getByRole('button', { name: /^old-name\.txt/ })).toHaveCount(0)
    })
  })
})

test('a changed line marks only the words that changed, in syntax colours, under a hunk header naming the function', async ({ page }) => {
  await withWalkthrough({
    before: ({ write }) => write('calc.js', [
      'function calc(price, tax) {',
      '  const a = 1',
      '  const b = 2',
      '  const c = 3',
      '  const d = 4',
      '  const total = price + tax',
      '  return total',
      '}',
      ''
    ].join('\n')),
    change: ({ write }) => write('calc.js', [
      'function calc(price, tax) {',
      '  const a = 1',
      '  const b = 2',
      '  const c = 3',
      '  const d = 4',
      '  const total = price + fee',
      '  return total',
      '}',
      ''
    ].join('\n'))
  }, async ({ dir, explain }) => {
    await open(page, dir, explain, async () => {
      const card = page.getByRole('region', { name: 'calc.js' })
      await expect(card.locator('.diff-word-del')).toHaveText('tax')
      await expect(card.locator('.diff-word-add')).toHaveText('fee')
      await expect(card.locator('.diff-del .syntax-keyword')).toHaveText('const')
      await expect(card.locator('.diff-hunk-context')).toContainText('function calc(price, tax)')
      // The line is still the diff's own text, so a selection quotes it as git wrote it.
      await expect(card.locator('.diff-add')).toHaveText('+  const total = price + fee')
    })
  })
})
