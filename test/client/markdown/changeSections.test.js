import { describe, it, expect } from 'vitest'
import { parseMarkdownToBlocks } from '../../../client/markdown/src/utils/parser.js'
import { changesFacts, groupChangeSections, noteCounts } from '../../../client/markdown/src/utils/changeSections.js'

const walkthrough = [
  '# Scope the cache',
  '',
  'Why it changed.',
  '',
  '**Compared:** uncommitted changes on `main` against `HEAD` (`9b2d4c1`), untracked files included. 3 files, +3 −1.',
  '',
  '## `src/a.js`',
  '',
  'Renames a.',
  '',
  '````diff src/a.js',
  '@@ -1 +1,2 @@',
  '-a',
  '+b',
  '+c',
  '````',
  '',
  '## `docs/new.md` (new file)',
  '',
  'The agent did not mention this change.',
  '',
  '````diff docs/new.md',
  '@@ -0,0 +1 @@',
  '+# New',
  '````',
  '',
  '## `package-lock.json`',
  '',
  'The agent did not mention this change.',
  '',
  '+120 −80, not shown: lock file.',
  ''
].join('\n')

describe('groupChangeSections', () => {
  const { overview, files } = groupChangeSections(parseMarkdownToBlocks(walkthrough))

  it('keeps everything before the first file heading as the overview', () => {
    expect(overview.map((b) => b.type)).toEqual(['heading', 'paragraph', 'paragraph'])
  })

  it('gives each file its path, status and counts, without the heading block', () => {
    expect(files.map(({ path, status, added, removed }) => ({ path, status, added, removed }))).toEqual([
      { path: 'src/a.js', status: 'M', added: 2, removed: 1 },
      { path: 'docs/new.md', status: 'A', added: 1, removed: 0 },
      { path: 'package-lock.json', status: 'M', added: 120, removed: 80 }
    ])
    expect(files[0].blocks.map((b) => b.type)).toEqual(['paragraph', 'code'])
  })

  it('tells explained files from the ones the agent did not mention', () => {
    expect(files.map((f) => f.explained)).toEqual([true, false, false])
  })

  it('reads a deleted file from its heading', () => {
    const { files: deleted } = groupChangeSections(parseMarkdownToBlocks('# T\n\n## `gone.txt` (deleted)\n\nWhy.\n'))
    expect(deleted[0]).toMatchObject({ path: 'gone.txt', status: 'D' })
  })
})

describe('groupChangeSections with a quote', () => {
  it('does not read a heading inside a quote as a file', () => {
    const md = '# T\n\n## `a.js`\n\n> ## Quoted\n> - point\n\nWhy.\n'
    const { files } = groupChangeSections(parseMarkdownToBlocks(md))
    expect(files.map((f) => f.path)).toEqual(['a.js'])
    expect(files[0].blocks.map((b) => b.type)).toEqual(['blockquote', 'heading', 'list-item', 'paragraph'])
  })

  it('ignores a diff and the walkthrough markers when they are quoted', () => {
    const md = [
      '# T', '',
      '## `a.js`', '',
      '> ```diff', '> +x', '> -y', '> ```', '>',
      '> The agent did not mention this change.', '>',
      '> +5 −2, not shown: lock file.', '> - note', ''
    ].join('\n')
    const { files } = groupChangeSections(parseMarkdownToBlocks(md))
    expect(files[0]).toMatchObject({ hasDiff: false, added: 0, removed: 0, explained: true })
  })
})

describe('groupChangeSections with a review focus', () => {
  const md = [
    '# T', '',
    '## `a.js`', '', '**Check closely:** Decides who sees what.', '', 'Renames a.', '',
    '## `b.js`', '', 'Plain.', ''
  ].join('\n')
  const { files } = groupChangeSections(parseMarkdownToBlocks(md))

  it('reads the weight and the reason of each file', () => {
    expect(files.map((f) => [f.attention, f.focusWhy])).toEqual([['high', 'Decides who sees what.'], [null, null]])
  })

  it('takes the marker out of the blocks, so only the explanation is left', () => {
    expect(files.map((f) => f.blocks.map((b) => b.content))).toEqual([['Renames a.'], ['Plain.']])
  })

  it('keeps the marker block of a file to check closely, so the reviewer can note on it', () => {
    expect(files[0].focusBlock.content).toBe('**Check closely:** Decides who sees what.')
    expect(files[1].focusBlock).toBeNull()
  })

  it('counts a marker later in the file as text', () => {
    const later = groupChangeSections(parseMarkdownToBlocks('# T\n\n## `a.js`\n\nWhy.\n\n**Check closely:** Late.\n')).files
    expect(later[0].attention).toBeNull()
  })
})

describe('noteCounts', () => {
  it('counts reviewer notes on the overview and per file, not agent notes or general comments', () => {
    const sections = groupChangeSections(parseMarkdownToBlocks(walkthrough))
    const diffBlock = sections.files[0].blocks.find((b) => b.type === 'code')
    const annotations = [
      { blockId: sections.overview[1].id, type: 'COMMENT' },
      { blockId: diffBlock.id, type: 'COMMENT' },
      { blockId: diffBlock.id, type: 'DELETION' },
      { blockId: diffBlock.id, type: 'NOTES' },
      { blockId: '', type: 'COMMENT', targetType: 'global' }
    ]
    const counts = noteCounts(sections, annotations)
    expect(counts.overview).toBe(1)
    expect([...counts.byPath]).toEqual([['src/a.js', 2]])
  })

  it('counts notes in the Read view of a file for its path', () => {
    const sections = groupChangeSections(parseMarkdownToBlocks(walkthrough))
    const annotations = [
      { blockId: 'read:docs/new.md:block-0', type: 'COMMENT' },
      { blockId: 'read:docs/new.md:block-2', type: 'DELETION' },
      { blockId: 'read:docs/gone.md:block-0', type: 'COMMENT' }
    ]
    expect([...noteCounts(sections, annotations).byPath]).toEqual([['docs/new.md', 2]])
  })
})

describe('groupChangeSections with groups', () => {
  const grouped = [
    '# Title', '', 'Summary.', '',
    '# Core', '', 'The heart of it.', '',
    '## `src/a.js`', '', 'Renames a.', '',
    '# Everything else', '',
    '## `docs/b.md`', '', 'Docs.', ''
  ].join('\n')
  const { overview, groups, files } = groupChangeSections(parseMarkdownToBlocks(grouped))

  it('keeps the first heading and its text as the overview', () => {
    expect(overview.map((b) => b.content)).toEqual(['Title', 'Summary.'])
  })

  it('collects the files under each group, with the group reason', () => {
    expect(groups.map((g) => [g.title, g.blocks.map((b) => b.content), g.files.map((f) => f.path)])).toEqual([
      ['Core', ['The heart of it.'], ['src/a.js']],
      ['Everything else', [], ['docs/b.md']]
    ])
    expect(files.map((f) => f.path)).toEqual(['src/a.js', 'docs/b.md'])
  })
})

describe('changesFacts', () => {
  it('sums the files and lines for the header', () => {
    expect(changesFacts([{ added: 20, removed: 5 }, { added: 6, removed: 2 }])).toBe('2 files · +26 \u22127')
    expect(changesFacts([{ added: 1, removed: 0 }])).toBe('1 file · +1 \u22120')
  })
})

describe('groupChangeSections with a file before the first group', () => {
  it('keeps that file as ungrouped, so it cannot drop out of view', () => {
    const md = ['# Title', '', '## `loose.js`', '', 'Why.', '', '# Core', '', '## `a.js`', ''].join('\n')
    const { ungrouped, groups } = groupChangeSections(parseMarkdownToBlocks(md))
    expect(ungrouped.map((f) => f.path)).toEqual(['loose.js'])
    expect(groups[0].files.map((f) => f.path)).toEqual(['a.js'])
  })
})

describe('a renamed file', () => {
  const sections = (extra) => groupChangeSections(parseMarkdownToBlocks([
    '# T', '', 'Why.', '',
    '## `src/New.js` (renamed from `src/Old.js`)', '', 'Moved.', '', ...extra
  ].join('\n')))

  it('reads the status R and the old path from the heading', () => {
    const [file] = sections(['+0 −0, not shown: content unchanged.']).files
    expect(file).toMatchObject({ path: 'src/New.js', status: 'R', from: 'src/Old.js', added: 0, removed: 0, hasDiff: false })
  })

  it('counts the hunks of an edited rename', () => {
    const [file] = sections(['````diff src/New.js', '@@ -1 +1 @@', '-a', '+b', '````']).files
    expect(file).toMatchObject({ status: 'R', from: 'src/Old.js', added: 1, removed: 1, hasDiff: true })
  })

  it('leaves from empty for other files', () => {
    expect(groupChangeSections(parseMarkdownToBlocks(walkthrough)).files.every((f) => f.from === null)).toBe(true)
  })
})
