// test/e2e/changes-focus.spec.js
// Focus mode of `annotaitr changes`: one hunk with its note at a time.
import { execFileSync } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { startCli } from '../helpers/cli.js'

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
const filler = Array.from({ length: 30 }, (_, i) => `// line ${i + 1}`)

// `middle` changes a line halfway down cache.js as well, for a third hunk; `hunks` replaces the agent's hunk notes.
async function withRepo(run, { middle = false, hunks = { 'cache.js': [{ line: 1, text: 'The key gains the workspace.' }] } } = {}) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'annotaitr-focus-e2e-')))
  const explain = join(await realpath(tmpdir()), `annotaitr-focus-explain-${process.pid}.json`)
  const git = (...args) => execFileSync('git', args, { cwd: dir, env: gitEnv })
  try {
    git('init', '-q', '-b', 'main')
    await writeFile(join(dir, 'cache.js'), ['const key = page', ...filler, 'export default key', ''].join('\n'))
    await writeFile(join(dir, 'other.js'), 'export const other = 1\n')
    git('add', '.')
    git('commit', '-q', '-m', 'init')
    const changed = middle ? filler.map((line, i) => (i === 15 ? '// line 16, reworded' : line)) : filler
    await writeFile(join(dir, 'cache.js'), ['const key = `${page}_${workspace}`', ...changed, 'export default key', 'export const scoped = true', ''].join('\n'))
    await writeFile(join(dir, 'other.js'), 'export const other = 2\n')
    await writeFile(explain, JSON.stringify({
      title: 'Key the cache per workspace',
      files: { 'cache.js': 'Adds the workspace to the key.', 'other.js': 'Bumps the other value.' },
      hunks,
      groups: [{ title: 'Cache key', why: 'The actual fix.', files: ['cache.js'] }],
      focus: { 'cache.js': 'The key decides which data a user sees.' }
    }))
    await run({ dir, explain })
  } finally {
    await rm(dir, { recursive: true, force: true })
    await rm(explain, { force: true })
  }
}

async function open(page, run, repo) {
  await withRepo(async ({ dir, explain }) => {
    const cli = startCli(['changes', '--origin', 'claude-code', '--explain', explain], {}, { cwd: dir })
    try {
      await page.goto(await cli.url)
      await expect(page.getByRole('region', { name: 'Overview' })).toContainText('Key the cache per workspace')
      await run(cli)
    } finally {
      if (cli.child.exitCode === null) { cli.child.kill() }
    }
  }, repo)
}

const stepCount = (page) => page.locator('.focus-count')

test('hunks the agent groups are one step, with a row that leads to the hunks between and a reference in the document', async ({ page }) => {
  const hunks = { 'cache.js': [{ lines: [1, 33], text: 'Key and export belong together.' }, { line: 17, text: 'A reworded comment.' }] }
  await open(page, async () => {
    const card = page.locator('.change-file[data-path="cache.js"]')
    await expect(card.locator('.change-part-of')).toHaveText('Part of the note at line 1')

    await page.getByRole('group', { name: 'Walkthrough view' }).getByRole('button', { name: 'Focus' }).click()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await expect(card).toContainText('Key and export belong together.')
    await expect(card).toContainText('export const scoped = true')
    await expect(card.getByText('A reworded comment.')).toBeHidden()

    await card.getByRole('button', { name: '1 hunk in step 3' }).click()
    await expect(stepCount(page)).toHaveText('Step 3 of 5')
    await expect(card.getByText('A reworded comment.')).toBeVisible()
    await expect(card.getByText('Key and export belong together.')).toBeHidden()
  }, { middle: true, hunks })
})

test('a reference with a note on it stays readable in the row that leads to the hunks between', async ({ page }) => {
  const hunks = { 'cache.js': [{ lines: [1, 33], text: 'Key and export belong together.' }, { line: 17, text: 'A reworded comment.' }] }
  await open(page, async () => {
    const card = page.locator('.change-file[data-path="cache.js"]')
    const reference = card.locator('.change-part-of p')
    await reference.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const rect = await reference.boundingBox()
    await page.mouse.move(rect.x + 30, rect.y + rect.height / 2)
    await page.mouse.down()
    await page.mouse.move(rect.x + rect.width - 4, rect.y + rect.height / 2, { steps: 4 })
    await page.mouse.up()
    await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Comment' }).click()
    await page.getByRole('dialog', { name: 'Comment on selection' }).getByRole('textbox', { name: 'Comment on selection' }).fill('Which note?')
    await page.keyboard.press('ControlOrMeta+Enter')

    // Focus opens at the step in view, the one the reference belongs to.
    await page.getByRole('group', { name: 'Walkthrough view' }).getByRole('button', { name: 'Focus' }).click()
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await expect(card.getByRole('button', { name: '1 hunk in step 3' })).toBeVisible()
    await expect(card.locator('.change-part-of-text .annotation-highlight')).toBeVisible()
  }, { middle: true, hunks })
})

test('focus mode steps from the overview through every hunk to the closing step and back', async ({ page }) => {
  await open(page, async () => {
    const view = page.getByRole('group', { name: 'Walkthrough view' })
    await view.getByRole('button', { name: 'Focus' }).click()
    await expect(stepCount(page)).toHaveText('Step 1 of 5')
    await expect(page.locator('.focus-bar [role="status"]')).toHaveText('Focus mode, step 1 of 5, Overview')
    await expect(page.getByRole('region', { name: 'Overview' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'cache.js' })).toBeHidden()

    await page.keyboard.press('ArrowRight')
    const card = page.getByRole('region', { name: 'cache.js' })
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await expect(page.getByRole('region', { name: 'Overview' })).toBeHidden()
    await expect(page.getByRole('region', { name: 'Cache key' })).toContainText('The actual fix.')
    await expect(card).toContainText('Adds the workspace to the key.', { useInnerText: true })
    await expect(card).toContainText('The key gains the workspace.', { useInnerText: true })
    await expect(card).not.toContainText('scoped', { useInnerText: true })

    // J and K go on from the file of the step, not from the last file picked in the tree.
    await page.keyboard.press('j')
    await expect(stepCount(page)).toHaveText('Step 4 of 5')
    await page.keyboard.press('k')
    await expect(stepCount(page)).toHaveText('Step 2 of 5')

    await page.keyboard.press('ArrowRight')
    await expect(card).toContainText('Adds the workspace to the key.', { useInnerText: true })
    await expect(card).toContainText('scoped', { useInnerText: true })
    await expect(card).not.toContainText('The key gains the workspace.', { useInnerText: true })
    await expect(page.getByRole('region', { name: 'Cache key' }).locator('.change-group-header')).toBeHidden()

    await page.keyboard.press('r')
    await expect(stepCount(page)).toHaveText('Step 4 of 5')
    await expect(page.getByRole('region', { name: 'other.js' })).toBeVisible()
    await expect(card).toBeHidden()

    // Next is disabled on the closing step, so the keyboard stays in the step bar.
    const steps = page.getByRole('toolbar', { name: 'Steps' })
    await steps.getByRole('button', { name: 'Next', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(steps.getByRole('button', { name: 'Previous' })).toBeFocused()
    const closing = page.getByRole('region', { name: 'End of the walkthrough' })
    await expect(closing).toContainText('Files reviewed1 of 2')
    await expect(page.locator('.changed-files-nav [aria-current]')).toHaveCount(0)
    // K on the closing step goes back to the last file, not to the overview.
    await page.keyboard.press('k')
    await expect(stepCount(page)).toHaveText('Step 4 of 5')
    await steps.getByRole('button', { name: 'Next', exact: true }).click()
    await closing.getByRole('button', { name: 'other.js' }).click()
    await expect(stepCount(page)).toHaveText('Step 4 of 5')

    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('f')
    await expect(view.getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Overview' })).toBeVisible()
    await expect(card).toBeInViewport()
  })
})

test('the choice of focus mode opens the next walkthrough, and the filter narrows its steps', async ({ page }) => {
  await open(page, async () => {
    await page.keyboard.press('f')
    await expect(stepCount(page)).toHaveText('Step 1 of 5')
  })
  await open(page, async () => {
    await expect(stepCount(page)).toHaveText('Step 1 of 5')
    await page.getByRole('button', { name: /Only files to check closely/ }).click()
    await expect(stepCount(page)).toHaveText('Step 1 of 4')
    await page.getByRole('navigation', { name: 'Changed files' }).getByRole('button', { name: /^cache\.js/ }).click()
    await expect(stepCount(page)).toHaveText('Step 2 of 4')

    await page.getByRole('button', { name: 'All files' }).click()
    await expect(page.getByRole('group', { name: 'Walkthrough view' }).getByRole('button', { name: 'Focus' })).toBeDisabled()
  })
})

test('a note written in focus mode goes out like one from the document, and its card opens its step', async ({ page }) => {
  await open(page, async (cli) => {
    await page.keyboard.press('f')
    await page.keyboard.press('ArrowRight')
    const card = page.getByRole('region', { name: 'cache.js' })
    const added = card.locator('.diff-add').first()
    await added.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const rect = await added.boundingBox()
    await page.mouse.move(rect.x + 90, rect.y + rect.height / 2)
    await page.mouse.down()
    await page.mouse.move(rect.x + 200, rect.y + rect.height / 2, { steps: 4 })
    await page.mouse.up()
    // Arrows belong to the selection while one is open.
    await expect(page.getByRole('toolbar', { name: 'Selection' })).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Comment' }).click()
    await page.getByRole('dialog', { name: 'Comment on selection' }).getByRole('textbox', { name: 'Comment on selection' }).fill('Name the workspace')
    await page.keyboard.press('ControlOrMeta+Enter')

    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(stepCount(page)).toHaveText('Step 4 of 5')
    await page.locator('.note-card-select').first().click()
    await expect(stepCount(page)).toHaveText('Step 2 of 5')

    // Editing it from the source view returns to the preview on its step.
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.getByRole('button', { name: 'Source', exact: true }).click()
    await page.getByRole('button', { name: 'Edit annotation' }).first().click()
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await page.keyboard.press('Escape')

    // A note in a file the filter hides clears the filter to open its step.
    await page.getByRole('searchbox', { name: 'Filter changed files' }).fill('other')
    await expect(stepCount(page)).toHaveText('Step 2 of 3')
    await expect(page.locator('.focus-bar [role="status"]')).toHaveText('Step 2 of 3, other.js')
    // K skips the files the filter hides.
    await page.getByRole('searchbox', { name: 'Filter changed files' }).blur()
    await page.keyboard.press('k')
    await expect(stepCount(page)).toHaveText('Step 1 of 3')
    await page.keyboard.press('ArrowRight')
    await page.locator('.note-card-select').first().click()
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await expect(page.getByRole('searchbox', { name: 'Filter changed files' })).toHaveValue('')

    await page.getByRole('button', { name: /^Send feedback/ }).first().click()
    expect(await cli.exited).toBe(0)
    expect(cli.stdout()).toMatch(/## 1\. Text \(new Line 1 in cache\.js\) \[#[0-9a-f]{8}\]/)
    expect(cli.stdout()).toContain('> Name the workspace')
  })
})

test('in focus mode the search finds only what the step shows', async ({ page }) => {
  await open(page, async () => {
    await page.keyboard.press('f')
    await page.keyboard.press('ArrowRight')
    await expect(stepCount(page)).toHaveText('Step 2 of 5')
    await page.keyboard.press('ControlOrMeta+f')
    const search = page.getByLabel('Search in document')
    const count = page.locator('.search-count')
    // The count shows the last search until the next one ran, so a found query goes between the misses.
    await search.fill('workspace')
    await expect(count).toHaveText(/^1 of \d+$/)
    await search.fill('Bumps the other')
    await expect(count).toHaveText('No results')
    await search.fill('workspace')
    await expect(count).toHaveText(/^1 of \d+$/)
    await search.fill('scoped')
    await expect(count).toHaveText('No results')
  })
})

test('locating a note of the last round opens its step', async ({ page }) => {
  const sessions = await mkdtemp(join(tmpdir(), 'annotaitr-focus-sessions-'))
  const env = { ANNOTAITR_SESSION_DIR: join(sessions, 'store') }
  try {
    await withRepo(async ({ dir, explain }) => {
      const args = ['changes', '--origin', 'claude-code', '--explain', explain]
      const first = startCli(args, env, { cwd: dir })
      await page.goto(await first.url)
      await expect(page.getByRole('region', { name: 'Overview' })).toContainText('Key the cache per workspace')
      await page.keyboard.press('f')
      await page.getByRole('navigation', { name: 'Changed files' }).getByRole('button', { name: /^other\.js/ }).click()
      await expect(stepCount(page)).toHaveText('Step 4 of 5')
      const added = page.getByRole('region', { name: 'other.js' }).locator('.diff-add').first()
      await added.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const rect = await added.boundingBox()
      await page.mouse.move(rect.x + 90, rect.y + rect.height / 2)
      await page.mouse.down()
      await page.mouse.move(rect.x + 200, rect.y + rect.height / 2, { steps: 4 })
      await page.mouse.up()
      await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Comment' }).click()
      await page.getByRole('dialog', { name: 'Comment on selection' }).getByRole('textbox', { name: 'Comment on selection' }).fill('Why two')
      await page.keyboard.press('ControlOrMeta+Enter')
      await page.getByRole('button', { name: /^Send feedback/ }).first().click()
      await first.exited

      const second = startCli(args, env, { cwd: dir })
      try {
        await page.goto(await second.url)
        await expect(stepCount(page)).toHaveText('Step 1 of 5')
        await page.getByRole('region', { name: /Round 1 replies/ }).locator('button', { hasText: 'Why two' }).first().click()
        await expect(stepCount(page)).toHaveText('Step 4 of 5')
      } finally {
        if (second.child.exitCode === null) { second.child.kill() }
      }
    })
  } finally {
    await rm(sessions, { recursive: true, force: true })
  }
})
