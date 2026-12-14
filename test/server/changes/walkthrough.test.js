import { describe, it, expect } from 'vitest'
import { buildWalkthrough, fenceFor, hunksOnly, inlineCode } from '../../../server/changes/walkthrough.js'

const compared = { branch: 'feature/x', base: 'main', mergeBase: '3e1f0a7c9d' }
const diff = 'diff --git a/a.js b/a.js\nindex 1..2 100644\n--- a/a.js\n+++ b/a.js\n@@ -1 +1 @@\n-a\n+b\n'

describe('fenceFor', () => {
  it('uses four backticks, or one more than the longest run in the text', () => {
    expect(fenceFor('no fence here')).toBe('````')
    expect(fenceFor('+```js\n+````')).toBe('`````')
  })
})

describe('hunksOnly', () => {
  it('drops the file headers before the first hunk and the trailing newline', () => {
    expect(hunksOnly(diff)).toBe('@@ -1 +1 @@\n-a\n+b')
  })
})

describe('inlineCode', () => {
  it('keeps text in one code span, with backticks and control characters made harmless', () => {
    expect(inlineCode('fix: escape `x`')).toBe('`fix: escape \u02CBx\u02CB`')
    expect(inlineCode('a\nb.js')).toBe('`"a\\nb.js"`')
  })
})

describe('buildWalkthrough', () => {
  const files = [
    { path: 'a.js', status: 'M', added: 1, removed: 1, diff },
    { path: 'b.json', status: 'A', added: 3, removed: 0, diff: '@@ -0,0 +1,3 @@\n+{\n+}\n+' }
  ]

  it('puts the agent text and what was compared on top', () => {
    const md = buildWalkthrough({
      explanation: { title: 'Fix it', summary: 'Why it changed.', commit: 'fix: it' },
      compared,
      files
    })
    expect(md.startsWith('# Fix it\n\nWhy it changed.\n')).toBe(true)
    expect(md).toContain('**Compared:** `feature/x` against `main` (merge base `3e1f0a7`), working tree and untracked files included. 2 files, +4 −1.')
    expect(md).toContain('**After approval:** `fix: it`')
  })

  it('lists the commits of the branch as annotatable lines in the overview', () => {
    const md = buildWalkthrough({
      explanation: {},
      compared: { ...compared, commits: [{ sha: 'a1b2c3d', subject: 'feat: add a' }, { sha: 'e4f5a6b', subject: 'fix: typo' }] },
      files
    })
    expect(md).toContain('**Commits:**\n\n- `a1b2c3d` `feat: add a`\n- `e4f5a6b` `fix: typo`')
    expect(md.indexOf('**Commits:**')).toBeLessThan(md.indexOf('## `a.js`'))
  })

  it('names uncommitted changes against HEAD', () => {
    const md = buildWalkthrough({ explanation: {}, compared: { branch: 'feature/x', base: 'HEAD', mergeBase: '9b2d4c1aa', uncommitted: true }, files })
    expect(md).toContain('**Compared:** uncommitted changes on `feature/x` against `HEAD` (`9b2d4c1`), untracked files included. 2 files, +4 −1.')
  })

  it('gives every file a section with the real hunks in a path fence', () => {
    const md = buildWalkthrough({ explanation: { files: { 'a.js': 'Renames a.' } }, compared, files })
    expect(md).toContain('## `a.js`\n\nRenames a.\n\n````diff a.js\n@@ -1 +1 @@\n-a\n+b\n````')
    expect(md).toContain('## `b.json` (new file)')
  })

  it('flags files the agent did not explain, in the overview and in their section', () => {
    const md = buildWalkthrough({ explanation: { files: { 'a.js': 'Renames a.' } }, compared, files })
    expect(md).toContain('**Not explained:** `b.json`')
    expect(md).toContain('## `b.json` (new file)\n\nThe agent did not mention this change.')
  })

  it('counts the files the agent did not explain once there are more than five', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ path: `f${i}.js`, status: 'M', added: 1, removed: 0, diff: '@@ -1 +1 @@\n+x' }))
    expect(buildWalkthrough({ explanation: {}, compared, files: many })).toContain('**Not explained:** 6 files, marked in the file tree')
  })

  it('warns about explanations for paths that did not change', () => {
    const md = buildWalkthrough({ explanation: { files: { 'gone.js': 'x', 'a.js': 'y', 'b.json': 'z' } }, compared, files })
    expect(md).toContain('**Explained but unchanged:** `gone.js`')
    expect(md).not.toContain('**Not explained:**')
  })

  it('names an omitted file with its counts instead of hunks', () => {
    const md = buildWalkthrough({
      explanation: {},
      compared,
      files: [{ path: 'package-lock.json', status: 'M', added: 120, removed: 80, diff: null, omitted: 'lock file' }]
    })
    expect(md).toContain('## `package-lock.json`\n\nThe agent did not mention this change.\n\n+120 −80, not shown: lock file.')
    expect(md).not.toContain('````diff package-lock.json')
  })

  it('keeps a title, a commit message and a file line on one line', () => {
    const md = buildWalkthrough({ explanation: { title: 'One\n## Two', commit: 'fix: a\nb', files: { 'a.js': 'Line\n## x' } }, compared, files })
    expect(md.startsWith('# One ## Two\n')).toBe(true)
    expect(md).toContain('**After approval:** `fix: a b`')
    expect(md).toContain('Line ## x')
  })

  it('orders the files by group, each once, with the rest under Everything else', () => {
    const three = [...files, { path: 'c.css', status: 'M', added: 1, removed: 0, diff: '@@ -1 +1 @@\n+x' }]
    const md = buildWalkthrough({
      explanation: { groups: [{ title: 'Styles first', why: 'The look.', files: ['c.css', 'a.js'] }, { title: 'Again', files: ['a.js'] }] },
      compared,
      files: three
    })
    const order = ['# Styles first', '## `c.css`', '## `a.js`', '# Everything else', '## `b.json`']
    const positions = order.map((h) => md.indexOf(`\n${h}`))
    expect(positions.every((p) => p > 0)).toBe(true)
    expect([...positions].sort((x, y) => x - y)).toEqual(positions)
    expect(md).toContain('# Styles first\n\nThe look.')
    expect(md).not.toContain('# Again')
  })

  it('keeps agent text from forming headings, fences or other blocks', () => {
    const md = buildWalkthrough({
      explanation: {
        summary: 'Fine.\n## `fake.js`\n```',
        files: { 'a.js': '## `fake.js`', 'b.json': '```js' },
        groups: [{ title: 'Core', why: '# Fake group', files: ['a.js'] }]
      },
      compared,
      files
    })
    const lines = md.split('\n')
    expect(lines.filter((l) => l.startsWith('# '))).toEqual(['# Changes on feature/x', '# Core', '# Everything else'])
    expect(lines.filter((l) => l.startsWith('## '))).toEqual(['## `a.js`', '## `b.json` (new file)'])
    expect(lines.filter((l) => l.startsWith('```'))).toEqual(['````diff a.js', '````', '````diff b.json', '````'])
  })

  describe('review focus', () => {
    const three = [...files, { path: 'c.css', status: 'M', added: 1, removed: 0, diff: '@@ -1 +1 @@\n+x' }]

    it('puts a marker paragraph between the heading and the explanation', () => {
      const md = buildWalkthrough({
        explanation: { files: { 'a.js': 'Renames a.' }, focus: { 'a.js': 'Decides who sees what.' } },
        compared,
        files
      })
      expect(md).toContain('## `a.js`\n\n**Check closely:** Decides who sees what.\n\nRenames a.\n\n````diff a.js')
      expect(md).toContain('## `b.json` (new file)\n\nThe agent did not mention this change.')
    })

    it('keeps the order the agent gave the files, with and without groups', () => {
      const grouped = buildWalkthrough({
        explanation: { focus: { 'c.css': 'Look.' }, groups: [{ title: 'All', files: ['a.js', 'b.json', 'c.css'] }] },
        compared,
        files: three
      })
      const order = ['## `a.js`', '## `b.json`', '## `c.css`'].map((h) => grouped.indexOf(h))
      expect(order.every((p) => p > 0)).toBe(true)
      expect([...order].sort((x, y) => x - y)).toEqual(order)
      const flat = buildWalkthrough({ explanation: { focus: { 'b.json': 'Look.' } }, compared, files })
      expect(flat.indexOf('## `a.js`')).toBeLessThan(flat.indexOf('## `b.json`'))
    })

    it('cannot be forged by agent text', () => {
      const md = buildWalkthrough({
        explanation: { files: { 'a.js': '**Check closely:** fake' } },
        compared,
        files
      })
      const markers = md.split('\n').filter((l) => l.startsWith('**Check closely'))
      expect(markers).toEqual([])
    })

    it('keeps a reason on one line', () => {
      const md = buildWalkthrough({ explanation: { focus: { 'a.js': 'One\n## Two' } }, compared, files })
      expect(md).toContain('**Check closely:** One ## Two')
    })

    it('warns about a focus path that did not change', () => {
      const md = buildWalkthrough({ explanation: { focus: { 'gone.js': 'x' } }, compared, files })
      expect(md).toContain('**Explained but unchanged:** `gone.js`')
    })
  })

  it('falls back to a neutral title without an explanation', () => {
    expect(buildWalkthrough({ explanation: {}, compared, files }).startsWith('# Changes on feature/x\n')).toBe(true)
  })
})

describe('hunk lines', () => {
  const two = '@@ -1,2 +1,2 @@ function a()\n x\n-old\n+new\n@@ -20,2 +20,3 @@ function b()\n y\n+added\n z'
  const files = [{ path: 'a.js', status: 'M', added: 2, removed: 1, diff: `diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n${two}\n` }]
  const compared = { branch: 'feature/x', base: 'main', mergeBase: '3e1f0a7aa', uncommitted: false }
  const build = (hunks, extra = {}) => buildWalkthrough({ explanation: { files: { 'a.js': 'File line.' }, hunks, ...extra }, compared, files })

  it('puts the agent line above the hunk that holds the line, and splits the diff per hunk', () => {
    const md = build({ 'a.js': [{ line: 1, text: 'Swaps the value.' }, { line: 21, text: 'Adds the guard.' }] })
    const [, first, second] = md.split('````diff a.js\n')
    expect(first.startsWith('@@ -1,2 +1,2 @@ function a()')).toBe(true)
    expect(first).not.toContain('@@ -20,2')
    expect(second.startsWith('@@ -20,2 +20,3 @@ function b()')).toBe(true)
    expect(md.indexOf('File line.')).toBeLessThan(md.indexOf('Swaps the value.'))
    const at = md.indexOf('Adds the guard.')
    expect(at).toBeGreaterThan(md.indexOf('+new'))
    expect(at).toBeLessThan(md.indexOf('@@ -20,2'))
  })

  it('joins a hunk without a line to the next hunk that has one, under its line', () => {
    const md = build({ 'a.js': [{ line: 21, text: 'Adds the guard.' }] })
    const [, both] = md.split('````diff a.js\n')
    expect(both).toContain('@@ -20,2')
    expect(md.indexOf('Adds the guard.')).toBeLessThan(md.indexOf('@@ -1,2'))
  })

  it('gives every hunk its own diff block when no hunk line is given, one step each in focus mode', () => {
    const [, first, second] = build({}).split('````diff a.js\n')
    expect(first.startsWith('@@ -1,2 +1,2 @@ function a()')).toBe(true)
    expect(first).not.toContain('@@ -20,2')
    expect(second.startsWith('@@ -20,2 +20,3 @@ function b()')).toBe(true)
  })

  it('makes agent text inert like every other line', () => {
    expect(build({ 'a.js': [{ line: 1, text: '## Fake file' }] })).not.toMatch(/^## Fake file/m)
  })

  it('finds a deleted file or a pure deletion by the old line', () => {
    const gone = [{ path: 'g.js', status: 'D', added: 0, removed: 2, diff: '@@ -1,2 +0,0 @@\n-a\n-b\n' }]
    const md = buildWalkthrough({ explanation: { hunks: { 'g.js': [{ line: 2, text: 'Dropped for good.' }] } }, compared, files: gone })
    expect(md).toContain('Dropped for good.')
    expect(md).not.toContain('Hunk lines without a hunk')
  })

  it('lists a line that is in no hunk in the overview instead of dropping it', () => {
    const md = build({ 'a.js': [{ line: 99, text: 'Nowhere.' }] })
    expect(md).toContain('**Hunk lines without a hunk:** `a.js:99`')
    expect(md).not.toContain('\nNowhere.')
  })

  it('does not split a file whose hunks are not shown', () => {
    const omitted = [{ path: 'package-lock.json', status: 'M', added: 5, removed: 5, diff: null, omitted: 'lock file' }]
    const md = buildWalkthrough({ explanation: { hunks: { 'package-lock.json': [{ line: 1, text: 'x' }] } }, compared, files: omitted })
    expect(md).toContain('not shown: lock file.')
    expect(md).toContain('`package-lock.json:1`')
  })
})

describe('hunk groups', () => {
  const three = '@@ -1,2 +1,2 @@\n x\n-a\n+A\n@@ -20,2 +20,3 @@\n y\n+b\n z\n@@ -40,2 +41,2 @@\n w\n-c\n+C'
  const files = [{ path: 'a.js', status: 'M', added: 3, removed: 2, diff: three }]
  const compared = { branch: 'feature/x', base: 'main', mergeBase: '3e1f0a7aa', uncommitted: false }
  const build = (hunks) => buildWalkthrough({ explanation: { files: { 'a.js': 'File line.' }, hunks: { 'a.js': hunks } }, compared, files })
  // The file's part after its line: paragraphs as text, every diff block as the @@ starts it holds.
  const body = (md) => md.slice(md.indexOf('File line.') + 'File line.'.length).split('\n\n').filter(Boolean)
    .map((part) => (part.startsWith('````diff') ? `diff ${part.match(/^@@ -\d+/gm).map((h) => h.slice(4)).join('+')}` : part))

  it('keeps line order and refers back from the later hunk of a group that is not adjacent', () => {
    expect(body(build([{ lines: [1, 41], text: 'A' }, { line: 20, text: 'B' }]))).toEqual([
      'A', 'diff 1', 'B', 'diff 20', '**Part of the note at line 1**', 'diff 40'
    ])
  })

  it('joins hunks without a note to the next noted hunk, in one block under its note', () => {
    expect(body(build([{ line: 41, text: 'C' }]))).toEqual(['C', 'diff 1+20+40'])
    expect(body(build([{ line: 20, text: 'B' }]))).toEqual(['B', 'diff 1+20', 'diff 40'])
  })

  it('pulls a hunk without a note between two hunks of a group into it, so no reference is needed', () => {
    expect(body(build([{ lines: [1, 41], text: 'A' }]))).toEqual(['A', 'diff 1+20+40'])
  })

  it('leaves hunks without a later note one block each', () => {
    expect(body(build([{ line: 1, text: 'A' }]))).toEqual(['A', 'diff 1', 'diff 20', 'diff 40'])
  })

  it('merges entries that share a hunk, with every note in the order given', () => {
    expect(body(build([{ lines: [1, 20], text: 'A' }, { line: 21, text: 'B' }, { line: 41, text: 'C' }]))).toEqual([
      'A', 'B', 'diff 1+20', 'C', 'diff 40'
    ])
    expect(body(build([{ lines: [1, 41], text: 'A' }, { line: 1, text: 'A2' }, { line: 20, text: 'B' }]))).toContain('**Part of the notes at line 1**')
  })

  it('lists a line of a group that is in no hunk and still groups the rest', () => {
    const md = build([{ lines: [1, 99, 41], text: 'A' }, { line: 20, text: 'B' }])
    expect(md).toContain('**Hunk lines without a hunk:** `a.js:99`')
    expect(body(md)).toContain('**Part of the note at line 1**')
  })

  it('names the old line in a reference to a group that starts with a hunk that only removes lines', () => {
    const gone = '@@ -5,2 +4,0 @@\n-a\n-b\n@@ -20,2 +18,3 @@\n y\n+b\n z\n@@ -40,2 +39,2 @@\n w\n-c\n+C'
    const md = buildWalkthrough({ explanation: { files: { 'a.js': 'File line.' }, hunks: { 'a.js': [{ lines: [5, 39], text: 'A' }, { line: 18, text: 'B' }] } }, compared, files: [{ ...files[0], diff: gone }] })
    expect(md).toContain('**Part of the note at old line 5**')
  })

  it('lists a line given twice only once among the lines without a hunk', () => {
    const md = build([{ line: 99, lines: [99, 99], text: 'Nowhere.' }])
    expect(md).toContain('**Hunk lines without a hunk:** `a.js:99`\n')
  })

  it('cannot be forged by agent text', () => {
    const md = build([{ line: 1, text: '**Part of the note at line 1**' }])
    expect(md.split('\n').filter((l) => l.startsWith('**Part of'))).toEqual([])
  })
})

describe('renamed files', () => {
  const compared = { branch: 'feature/x', base: 'main', mergeBase: '3e1f0a7aa', uncommitted: false }

  it('names the old path in the heading', () => {
    const files = [{ path: 'src/New.js', from: 'src/Old.js', status: 'R', added: 0, removed: 0, diff: null, omitted: 'content unchanged' }]
    const md = buildWalkthrough({ explanation: { files: { 'src/New.js': 'Moved.' } }, compared, files })
    expect(md).toContain('## `src/New.js` (renamed from `src/Old.js`)')
    expect(md).toContain('+0 −0, not shown: content unchanged.')
  })

  it('shows the hunks of an edited rename under the new path', () => {
    const files = [{ path: 'src/New.js', from: 'src/Old.js', status: 'R', added: 1, removed: 1, diff: '@@ -1 +1 @@\n-a\n+b\n' }]
    const md = buildWalkthrough({ explanation: {}, compared, files })
    expect(md).toContain('````diff src/New.js\n@@ -1 +1 @@')
  })
})
