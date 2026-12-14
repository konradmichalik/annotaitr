import { describe, it, expect } from 'vitest'
import { buildWalkthrough } from '../../../server/changes/walkthrough.js'
import { parseMarkdownToBlocks } from '../../../client/markdown/src/utils/parser.js'
import { groupChangeSections } from '../../../client/markdown/src/utils/changeSections.js'
import { buildFocusSteps, resolveStep, stepOfBlock, touchesStep } from '../../../client/markdown/src/utils/focusSteps.js'

const compared = { branch: 'feature/x', base: 'main', mergeBase: '3e1f0a7aa' }
const two = '@@ -1,2 +1,2 @@ function a()\n x\n-old\n+new\n@@ -20,2 +20,3 @@ function b()\n y\n+added\n z'
const files = [
  { path: 'src/cache.js', status: 'M', added: 2, removed: 1, diff: `${two}\n` },
  { path: 'src/key.js', status: 'A', added: 1, removed: 0, diff: '@@ -0,0 +1 @@\n+export const key = 1\n' },
  { path: 'package-lock.json', status: 'M', added: 120, removed: 80, omitted: 'lock file' }
]

function sectionsFor(explanation) {
  return groupChangeSections(parseMarkdownToBlocks(buildWalkthrough({ explanation, compared, files })))
}

const textOf = (sections, ids) => sections.files.flatMap((f) => f.blocks).filter((b) => ids.has(b.id)).map((b) => b.content)

describe('buildFocusSteps', () => {
  const explanation = {
    files: { 'src/cache.js': 'Keys per workspace.', 'src/key.js': 'New key helper.' },
    hunks: { 'src/cache.js': [{ line: 1, text: 'Swaps the value.' }] },
    groups: [{ title: 'Cache key', why: 'The actual fix.', files: ['src/cache.js', 'src/key.js'] }]
  }

  it('starts with the overview, has one step per hunk in document order and ends with the closing step', () => {
    const steps = buildFocusSteps(sectionsFor(explanation))
    expect(steps.map((s) => [s.kind, s.path ?? null])).toEqual([
      ['overview', null],
      ['hunk', 'src/cache.js'],
      ['hunk', 'src/cache.js'],
      ['hunk', 'src/key.js'],
      ['file', 'package-lock.json'],
      ['closing', null]
    ])
  })

  it('shows the hunk note above its hunk and the file line above a hunk without one', () => {
    const sections = sectionsFor(explanation)
    const [, first, second] = buildFocusSteps(sections)
    expect(textOf(sections, first.blockIds)).toEqual(['Keys per workspace.', 'Swaps the value.', expect.stringContaining('@@ -1,2 +1,2 @@')])
    expect(textOf(sections, second.blockIds)).toEqual(['Keys per workspace.', expect.stringContaining('@@ -20,2 +20,3 @@')])
  })

  it('keeps the file line on the first step of a file when every hunk has its own note', () => {
    const sections = sectionsFor({ ...explanation, hunks: { 'src/cache.js': [{ line: 1, text: 'Swaps the value.' }, { line: 21, text: 'Adds the guard.' }] } })
    const [, first, second] = buildFocusSteps(sections)
    expect(textOf(sections, first.blockIds)).toEqual(['Keys per workspace.', 'Swaps the value.', expect.stringContaining('@@ -1,2 +1,2 @@')])
    expect(textOf(sections, second.blockIds)).toEqual(['Adds the guard.', expect.stringContaining('@@ -20,2 +20,3 @@')])
  })

  it('anchors each step on a block of its own, not on a file line it shares with another step', () => {
    const sections = sectionsFor({ files: explanation.files })
    const [, first, second] = buildFocusSteps(sections)
    const blocks = sections.files.flatMap((f) => f.blocks)
    const contentOf = (id) => blocks.find((b) => b.id === id).content
    expect(contentOf(first.anchor)).toBe('Keys per workspace.')
    expect(contentOf(second.anchor)).toContain('@@ -20,2 +20,3 @@')
  })

  it('marks the first and last step of a file and the first step of a chapter', () => {
    const steps = buildFocusSteps(sectionsFor(explanation))
    expect(steps.slice(1, 5).map((s) => [s.fileFirst, s.fileLast, s.chapterStart])).toEqual([
      [true, false, true],
      [false, true, false],
      [true, true, false],
      [true, true, true]
    ])
    expect(steps[4].chapter).not.toBe(steps[1].chapter)
  })

  it('gives a file without hunks one step with all its blocks', () => {
    const sections = sectionsFor(explanation)
    const lock = buildFocusSteps(sections).find((s) => s.path === 'package-lock.json')
    expect(textOf(sections, lock.blockIds)).toEqual(['The agent did not mention this change.', '+120 −80, not shown: lock file.'])
  })

  it('narrows the steps to the files the filter shows and moves the chapter start along', () => {
    const steps = buildFocusSteps(sectionsFor(explanation), (f) => f.path === 'src/key.js')
    expect(steps.map((s) => s.kind)).toEqual(['overview', 'hunk', 'closing'])
    expect(steps[1].chapterStart).toBe(true)
  })

  it('works without groups', () => {
    const steps = buildFocusSteps(sectionsFor({}))
    expect(steps.filter((s) => s.kind !== 'overview' && s.kind !== 'closing').every((s) => s.chapter === null)).toBe(true)
    expect(steps).toHaveLength(6)
  })
})

describe('resolveStep', () => {
  const sections = sectionsFor({})
  const all = buildFocusSteps(sections)
  const onlyLock = buildFocusSteps(sections, (f) => f.path === 'package-lock.json')

  it('keeps the current step when the filter still shows it', () => {
    expect(resolveStep(onlyLock, all, 'package-lock.json#0')).toBe(1)
  })

  it('moves on to the next shown step when the filter hides the current one, else to the closing step', () => {
    expect(resolveStep(onlyLock, all, 'src/cache.js#1')).toBe(1)
    expect(resolveStep(buildFocusSteps(sections, (f) => f.path === 'src/cache.js'), all, 'package-lock.json#0')).toBe(3)
  })

  it('starts at the overview without a step', () => {
    expect(resolveStep(all, all, null)).toBe(0)
  })
})

describe('stepOfBlock', () => {
  it('finds the step that shows a block, the overview for overview blocks', () => {
    const sections = sectionsFor({ hunks: { 'src/cache.js': [{ line: 1, text: 'Swaps the value.' }, { line: 21, text: 'Adds the guard.' }] } })
    const steps = buildFocusSteps(sections)
    const guard = sections.files[0].blocks.find((b) => b.content === 'Adds the guard.')
    expect(stepOfBlock(steps, sections, guard.id)).toBe(2)
    expect(stepOfBlock(steps, sections, sections.overview[0].id)).toBe(0)
    expect(stepOfBlock(steps, sections, 'unknown')).toBe(-1)
  })

  it('finds the first step of a chapter for its title and reason', () => {
    const sections = sectionsFor({ groups: [{ title: 'Key', why: 'The helper.', files: ['src/key.js'] }] })
    const steps = buildFocusSteps(sections)
    const [, rest] = sections.groups
    const keyGroup = sections.groups[0]
    const first = steps.findIndex((s) => s.path === 'src/key.js')
    expect(stepOfBlock(steps, sections, keyGroup.heading.id)).toBe(first)
    expect(stepOfBlock(steps, sections, keyGroup.blocks[0].id)).toBe(first)
    expect(stepOfBlock(steps, sections, rest.heading.id)).toBe(steps.findIndex((s) => s.chapter === rest.heading.id))
  })

  it('finds the first step of a file for its check closely reason', () => {
    const sections = sectionsFor({ focus: { 'src/cache.js': 'Touches every key.' } })
    const steps = buildFocusSteps(sections)
    const { focusBlock } = sections.files[0]
    expect(focusBlock).toBeTruthy()
    expect(stepOfBlock(steps, sections, focusBlock.id)).toBe(steps.findIndex((s) => s.path === 'src/cache.js'))
  })
})

describe('hunk groups', () => {
  const three = '@@ -1,2 +1,2 @@\n x\n-a\n+A\n@@ -20,2 +20,3 @@\n y\n+b\n z\n@@ -40,2 +41,2 @@\n w\n-c\n+C\n'
  const one = [{ path: 'a.js', status: 'M', added: 3, removed: 2, diff: three }]
  const sectionsOf = (hunks) => groupChangeSections(parseMarkdownToBlocks(buildWalkthrough({
    explanation: { files: { 'a.js': 'File line.' }, hunks: { 'a.js': hunks } }, compared, files: one
  })))
  const hunkStarts = (sections, step) => textOf(sections, step.blockIds).map((t) => (t.startsWith('@@') ? t.match(/^@@ -\d+/gm).join('+') : t))

  it('makes one step of a group whose hunks are not adjacent, with the hunks between in their own step', () => {
    const sections = sectionsOf([{ lines: [1, 41], text: 'A' }, { line: 20, text: 'B' }])
    const steps = buildFocusSteps(sections)
    expect(steps).toHaveLength(4)
    expect(hunkStarts(sections, steps[1])).toEqual(['File line.', 'A', '@@ -1', '**Part of the note at line 1**', '@@ -40'])
    expect(hunkStarts(sections, steps[2])).toEqual(['B', '@@ -20'])
    expect([steps[1].fileFirst, steps[1].fileLast, steps[2].fileFirst, steps[2].fileLast]).toEqual([true, false, false, true])
  })

  it('names the steps that hold the hunks a group skips, at the reference', () => {
    const sections = sectionsOf([{ lines: [1, 41], text: 'A' }, { line: 20, text: 'B' }])
    const steps = buildFocusSteps(sections)
    const reference = sections.files[0].blocks.find((b) => b.content.startsWith('**Part of'))
    expect(steps[1].gaps).toEqual([{ blockId: reference.id, hunks: 1, steps: [2] }])
    expect(steps[2].gaps).toEqual([])
  })

  it('ties a reference to the group by its side, when an old and a new start line are the same number', () => {
    // A group starting with a hunk that only removes lines (old line 5) and another starting at new line 5.
    const tight = '@@ -5,2 +4,0 @@\n-a\n-b\n@@ -8,0 +5,1 @@\n+n\n@@ -40,1 +37,1 @@\n-c\n+C\n'
    const sections = groupChangeSections(parseMarkdownToBlocks(buildWalkthrough({
      explanation: { files: { 'a.js': 'File line.' }, hunks: { 'a.js': [{ lines: [6, 37], text: 'A' }, { line: 5, text: 'B' }] } },
      compared, files: [{ ...one[0], diff: tight }]
    })))
    const steps = buildFocusSteps(sections)
    expect(hunkStarts(sections, steps[1])).toEqual(['File line.', 'A', '@@ -5', '**Part of the note at old line 5**', '@@ -40'])
    expect(hunkStarts(sections, steps[2])).toEqual(['B', '@@ -8'])
  })

  it('lists the steps a gap leads to in step order', () => {
    const five = '@@ -1,1 +1,1 @@\n-a\n+A\n@@ -10,1 +10,1 @@\n-b\n+B\n@@ -20,1 +20,1 @@\n-c\n+C\n@@ -30,1 +30,1 @@\n-d\n+D\n@@ -40,1 +40,1 @@\n-e\n+E\n'
    const sections = groupChangeSections(parseMarkdownToBlocks(buildWalkthrough({
      explanation: { files: { 'a.js': 'File line.' }, hunks: { 'a.js': [{ lines: [1, 30], text: 'X' }, { lines: [10, 40], text: 'A' }, { line: 20, text: 'Y' }] } },
      compared, files: [{ ...one[0], diff: five }]
    })))
    const steps = buildFocusSteps(sections)
    expect(steps[2].gaps.map((g) => g.steps)).toEqual([[1, 3]])
  })

  it('takes the hunks a fallback joined as one step', () => {
    const sections = sectionsOf([{ line: 20, text: 'B' }])
    const steps = buildFocusSteps(sections)
    expect(steps.map((s) => s.kind)).toEqual(['overview', 'hunk', 'hunk', 'closing'])
    expect(hunkStarts(sections, steps[1])).toEqual(['File line.', 'B', '@@ -1+@@ -20'])
    expect(hunkStarts(sections, steps[2])).toEqual(['File line.', '@@ -40'])
  })

  it('knows the old and new lines a step shows, for the symbols it touches', () => {
    const sections = sectionsOf([{ lines: [1, 41], text: 'A' }, { line: 20, text: 'B' }])
    const [, group, single] = buildFocusSteps(sections)
    expect([...group.lines.new].sort((a, b) => a - b)).toEqual([1, 2, 41, 42])
    expect([...group.lines.old].sort((a, b) => a - b)).toEqual([1, 2, 40, 41])
    expect([...single.lines.new]).toEqual([20, 21, 22])
    expect(touchesStep(group, { side: 'new', line: 30, end: 45 })).toBe(true)
    expect(touchesStep(group, { side: 'new', line: 10, end: 19 })).toBe(false)
    expect(touchesStep(single, { side: 'old', line: 21, end: 21 })).toBe(true)
    expect(touchesStep({ kind: 'overview' }, { side: 'new', line: 1, end: 1 })).toBe(false)
  })
})
