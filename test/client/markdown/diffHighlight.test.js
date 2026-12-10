import { describe, it, expect } from 'vitest'
import { languageForPath, splitPieces, syntaxPieces, wordMarksByLine, wordRanges } from '../../../client/markdown/src/utils/diffHighlight.js'
import { parseDiffLines } from '../../../client/markdown/src/utils/diffLines.js'

const slice = (text, ranges) => ranges.map(([start, end]) => text.slice(start, end))

describe('languageForPath', () => {
  it('maps extensions to highlight.js languages and returns null for unknown ones', () => {
    expect(languageForPath('src/App.jsx')).toBe('javascript')
    expect(languageForPath('a/b/Foo.php')).toBe('php')
    expect(languageForPath('README.md')).toBe('markdown')
    expect(languageForPath('data.unknownext')).toBeNull()
    expect(languageForPath('Makefile')).toBeNull()
    expect(languageForPath(undefined)).toBeNull()
  })
})

describe('syntaxPieces', () => {
  it('keeps the code text exactly and classes keywords, strings and comments', () => {
    const code = 'const a = "x" // note'
    const pieces = syntaxPieces(code, 'javascript')
    expect(pieces.map((p) => p.text).join('')).toBe(code)
    expect(pieces.find((p) => p.text === 'const').syntax).toBe('syntax-keyword')
    expect(pieces.find((p) => p.text === '"x"').syntax).toBe('syntax-string')
    expect(pieces.find((p) => p.text.includes('note')).syntax).toBe('syntax-comment')
  })

  it('decodes entities back to the source characters', () => {
    expect(syntaxPieces('a < b && c', 'javascript').map((p) => p.text).join('')).toBe('a < b && c')
  })

  it('returns one plain piece without a language', () => {
    expect(syntaxPieces('x', null)).toEqual([{ text: 'x', syntax: null }])
  })
})

describe('wordRanges', () => {
  it('marks only the words that changed on each side', () => {
    const oldCode = 'return total + tax'
    const newCode = 'return total + fee'
    const ranges = wordRanges(oldCode, newCode)
    expect(slice(oldCode, ranges.old)).toEqual(['tax'])
    expect(slice(newCode, ranges.new)).toEqual(['fee'])
  })

  it('marks nothing for lines that share too little', () => {
    expect(wordRanges('alpha beta gamma', 'zzz')).toBeNull()
  })

  it('skips very long lines', () => {
    const long = Array.from({ length: 300 }, (_, i) => `w${i}`).join(' ')
    expect(wordRanges(long, `${long} x`)).toBeNull()
  })
})

describe('wordMarksByLine', () => {
  it('pairs the removed and added lines of a run in order', () => {
    const lines = parseDiffLines('@@ -1,2 +1,2 @@\n-let a = 1\n-let b = 2\n+let a = 10\n+let b = 20')
    const marks = wordMarksByLine(lines)
    expect([...marks.keys()].sort()).toEqual([1, 2, 3, 4])
    expect(slice('let a = 1', marks.get(1))).toEqual(['1'])
    expect(slice('let b = 20', marks.get(4))).toEqual(['20'])
  })

  it('leaves unpaired added lines alone', () => {
    const lines = parseDiffLines('@@ -1 +1,2 @@\n-let a = 1\n+let a = 2\n+let c = 3')
    expect([...wordMarksByLine(lines).keys()]).toEqual([1, 2])
  })
})

describe('splitPieces', () => {
  it('splits syntax pieces at the edges of changed ranges and keeps the text', () => {
    const pieces = [{ text: 'const ', syntax: 'syntax-keyword' }, { text: 'abc', syntax: null }]
    const result = splitPieces(pieces, [[4, 8]])
    expect(result.map((p) => p.text).join('')).toBe('const abc')
    expect(result.filter((p) => p.word).map((p) => p.text).join('')).toBe('t ab')
    expect(result[0]).toEqual({ text: 'cons', syntax: 'syntax-keyword', word: false })
  })

  it('marks nothing without ranges', () => {
    expect(splitPieces([{ text: 'a', syntax: null }], [])).toEqual([{ text: 'a', syntax: null, word: false }])
  })
})
