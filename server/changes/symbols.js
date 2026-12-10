import { createRequire } from 'node:module'
import { dirname, extname } from 'node:path'
import { readBaseText, readWorkingText } from './git.js'

/**
 * Which declarations changed in a file, found by parsing the old and the new
 * version with tree-sitter and comparing them symbol by symbol: a function or
 * method added, removed, renamed, moved or changed, a class whose header
 * changed. It is derived from git and the code alone, never from the agent.
 * The parser is an optional dependency; without it every call answers null.
 */

const JS_FUNCTIONS = { class_declaration: 'class', function_declaration: 'function', generator_function_declaration: 'function', method_definition: 'method' }
const TS_DECLARATIONS = { ...JS_FUNCTIONS, abstract_class_declaration: 'class', interface_declaration: 'interface', type_alias_declaration: 'type', enum_declaration: 'enum' }

// `declarations` maps a node type to the kind it declares, `containers` are those whose members are listed under them.
const SPECS = {
  javascript: { declarations: JS_FUNCTIONS, containers: ['class_declaration'], valueFunctions: true },
  typescript: { declarations: TS_DECLARATIONS, containers: ['class_declaration', 'abstract_class_declaration'], valueFunctions: true },
  tsx: { declarations: TS_DECLARATIONS, containers: ['class_declaration', 'abstract_class_declaration'], valueFunctions: true },
  php: {
    declarations: { class_declaration: 'class', interface_declaration: 'interface', trait_declaration: 'trait', enum_declaration: 'enum', function_definition: 'function', method_declaration: 'method' },
    containers: ['class_declaration', 'interface_declaration', 'trait_declaration', 'enum_declaration']
  },
  python: { declarations: { class_definition: 'class', function_definition: 'function' }, containers: ['class_definition'] },
  go: { declarations: { function_declaration: 'function', method_declaration: 'method', type_spec: 'type' }, containers: [] },
  java: {
    declarations: { class_declaration: 'class', interface_declaration: 'interface', enum_declaration: 'enum', method_declaration: 'method', constructor_declaration: 'method' },
    containers: ['class_declaration', 'interface_declaration', 'enum_declaration']
  }
}

const EXTENSIONS = {
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'tsx',
  '.php': 'php', '.py': 'python', '.go': 'go', '.java': 'java'
}

const VALUE_FUNCTIONS = new Set(['arrow_function', 'function_expression', 'function'])
const MAX_ITEMS = 40
// Once this much time has gone, the files not yet parsed get no symbol row, so a big change never holds the page back.
const BUDGET_MS = 3000
// A body of fewer tokens matches by accident: `{ return null }` in two places is no rename.
const MIN_BODY_TOKENS = 8

export const symbolLanguage = (path) => EXTENSIONS[extname(path).toLowerCase()] ?? null

let runtime = null

/** The parser runtime and its wasm folder, or null when the optional dependency is not installed. Loaded once. */
function loadRuntime() {
  runtime ??= (async () => {
    try {
      const require = createRequire(import.meta.url)
      const entry = require.resolve('@vscode/tree-sitter-wasm')
      const dir = `${dirname(entry)}/`
      const TS = require(entry)
      await TS.Parser.init({ locateFile: (file) => `${dir}${file}` })
      return { TS, dir, parsers: new Map() }
    } catch {
      return null
    }
  })()
  return runtime
}

async function parserFor(language) {
  const loaded = await loadRuntime()
  if (!loaded) { return null }
  if (!loaded.parsers.has(language)) {
    const parser = new loaded.TS.Parser()
    parser.setLanguage(await loaded.TS.Language.load(`${loaded.dir}tree-sitter-${language}.wasm`))
    loaded.parsers.set(language, parser)
  }
  return loaded.parsers.get(language)
}

/** The code of a node as its tokens without comments, leaving out the subtree with id `skip`. Formatting never changes it. */
function tokens(node, skip = null, out = []) {
  if (node.id === skip) { return out }
  if (node.type.includes('comment')) { return out }
  if (node.childCount === 0) {
    out.push(node.text)
    return out
  }
  for (const child of node.children) { tokens(child, skip, out) }
  return out
}

/**
 * The code of a node as a tree, comments left out and the subtree with id
 * `skip` too. Unlike the token list it changes when only the structure does: a
 * statement dedented out of a Python block, or `return x` split by a line break
 * into `return` and `x`.
 */
function structure(node, skip = null) {
  if (node.id === skip || node.type.includes('comment')) { return '' }
  if (node.childCount === 0) { return node.text }
  return `(${node.type} ${node.children.map((child) => structure(child, skip)).filter(Boolean).join(' ')})`
}

/** The comments inside a node, whitespace collapsed, so a changed comment is told from a reflowed one. */
function commentsOf(node, out = []) {
  if (node.type.includes('comment')) {
    out.push(node.text.replace(/\s+/g, ' ').trim())
  } else {
    for (const child of node.children) { commentsOf(child, out) }
  }
  return out
}

function declarationOf(node, spec) {
  if (spec.declarations[node.type]) {
    return { kind: spec.declarations[node.type], nameNode: node.childForFieldName('name'), bodyNode: node.childForFieldName('body') }
  }
  if (spec.valueFunctions && node.type === 'variable_declarator') {
    const value = node.childForFieldName('value')
    if (value && VALUE_FUNCTIONS.has(value.type)) {
      return { kind: 'function', nameNode: node.childForFieldName('name'), bodyNode: value.childForFieldName('body') }
    }
  }
  return null
}

function goReceiver(node) {
  return /(\w+)\s*\)\s*$/.exec(node.childForFieldName('receiver')?.text ?? '')?.[1] ?? null
}

function symbolOf(node, spec, parent, declaration) {
  const { nameNode, bodyNode } = declaration
  const container = spec.containers.includes(node.type)
  const kind = declaration.kind === 'function' && parent && node.type !== 'variable_declarator' ? 'method' : declaration.kind
  const owner = node.type === 'method_declaration' && spec === SPECS.go ? goReceiver(node) : parent
  const symbol = {
    kind,
    name: nameNode.text,
    parent: owner,
    container,
    start: node.startPosition.row + 1,
    end: node.endPosition.row + 1,
    header: structure(node, bodyNode?.id ?? null)
  }
  if (!container) {
    symbol.body = bodyNode ? structure(bodyNode) : ''
    symbol.bodyLength = bodyNode ? tokens(bodyNode).length : 0
    symbol.raw = node.text
    symbol.comments = commentsOf(node).join('\n')
    symbol.shape = structure(node, nameNode.id)
    symbol.shapeTokens = tokens(node, nameNode.id)
  }
  return symbol
}

/** Every declaration of a file with the container it sits in. A function's own body is not searched, so nested helpers stay out. */
function collect(node, spec, parent, found) {
  for (const child of node.namedChildren) {
    const declaration = declarationOf(child, spec)
    if (!declaration?.nameNode) {
      collect(child, spec, parent, found)
      continue
    }
    const symbol = symbolOf(child, spec, parent, declaration)
    found.push(symbol)
    if (symbol.container) { collect(child, spec, parent ? `${parent}.${symbol.name}` : symbol.name, found) }
  }
  return found
}

/** Gives each symbol a key that is unique in its file, so overloads and repeated names still pair up in order. */
function keyed(symbols) {
  const seen = new Map()
  return symbols.map((symbol) => {
    const base = `${symbol.parent ?? ''}::${symbol.name}`
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return { ...symbol, key: count === 1 ? base : `${base}#${count}`, path: symbol.parent ? `${symbol.parent}.${symbol.name}` : symbol.name }
  })
}

async function symbolsOf(text, language) {
  if (text === '') { return [] }
  const parser = await parserFor(language)
  if (!parser) { return null }
  const tree = parser.parse(text)
  if (!tree) { return null }
  try {
    return keyed(collect(tree.rootNode, SPECS[language], null, []))
  } finally {
    tree.delete()
  }
}

const item = (change, symbol, side, extra = {}) => ({
  change, kind: symbol.kind, name: symbol.name, parent: symbol.parent, line: symbol.start, end: symbol.end, side, ...extra
})

function changedMembers(oldSymbols, newSymbols) {
  const before = new Map(oldSymbols.map((s) => [s.key, s]))
  const after = new Set(newSymbols.map((s) => s.key))
  const changes = []
  for (const symbol of newSymbols) {
    const old = before.get(symbol.key)
    if (!old) { changes.push({ added: symbol }); continue }
    if (symbol.container) {
      if (symbol.header !== old.header) { changes.push({ change: item('modified', symbol, 'new', { signature: true }) }) }
    } else if (symbol.header !== old.header || symbol.body !== old.body) {
      changes.push({ change: item('modified', symbol, 'new', { signature: symbol.header !== old.header }) })
    } else if (symbol.raw !== old.raw) {
      changes.push({ change: item(symbol.comments === old.comments ? 'cosmetic' : 'comments', symbol, 'new') })
    }
  }
  const removed = oldSymbols.filter((s) => !after.has(s.key))
  return { changes, added: changes.filter((c) => c.added).map((c) => c.added), removed }
}

/** An added and a removed symbol with the same code apart from the name are one symbol renamed, or one moved to another container. */
function pairMoves(added, removed) {
  const free = new Map()
  for (const symbol of removed.filter((s) => !s.container && s.bodyLength >= MIN_BODY_TOKENS)) {
    free.set(symbol.shape, [...(free.get(symbol.shape) ?? []), symbol])
  }
  const pairs = []
  for (const symbol of added.filter((s) => !s.container)) {
    const [match, ...rest] = free.get(symbol.shape) ?? []
    if (!match || symbol.bodyLength < MIN_BODY_TOKENS) { continue }
    free.set(symbol.shape, rest)
    pairs.push({ from: match, to: symbol })
  }
  return pairs
}

// Beyond this many candidate pairs the similarity pass is skipped: a change that large has no use for it.
const MAX_SIMILARITY_PAIRS = 2500
// Two bodies that share less than this of their tokens are two symbols, not one edited.
const MIN_SIMILARITY = 0.6

function countTokens(list) {
  const counts = new Map()
  for (const token of list) { counts.set(token, (counts.get(token) ?? 0) + 1) }
  return counts
}

/** How much of two token lists they share, from 0 to 1: the overlap over the union, counting repeats. */
function similarity(a, b) {
  let shared = 0
  let total = 0
  for (const token of new Set([...a.keys(), ...b.keys()])) {
    shared += Math.min(a.get(token) ?? 0, b.get(token) ?? 0)
    total += Math.max(a.get(token) ?? 0, b.get(token) ?? 0)
  }
  return total === 0 ? 0 : shared / total
}

/**
 * Of the symbols left unpaired, a removed and an added one of the same kind
 * with mostly the same code are one symbol moved or renamed and edited. They
 * also need the same name (moved) or the same container (renamed), so two
 * unrelated methods that look alike stay apart. Best matches first.
 */
function pairEdited(added, removed) {
  const from = removed.filter((s) => !s.container && s.bodyLength >= MIN_BODY_TOKENS)
  const to = added.filter((s) => !s.container && s.bodyLength >= MIN_BODY_TOKENS)
  if (from.length * to.length > MAX_SIMILARITY_PAIRS) { return [] }
  const counts = new Map([...from, ...to].map((s) => [s, countTokens(s.shapeTokens)]))
  const candidates = []
  for (const target of to) {
    for (const source of from) {
      if (source.kind !== target.kind || (source.name !== target.name && source.parent !== target.parent)) { continue }
      const score = similarity(counts.get(source), counts.get(target))
      if (score >= MIN_SIMILARITY) { candidates.push({ from: source, to: target, score }) }
    }
  }
  const usedFrom = new Set()
  const usedTo = new Set()
  return candidates.sort((a, b) => b.score - a.score).filter((pair) => {
    if (usedFrom.has(pair.from) || usedTo.has(pair.to)) { return false }
    usedFrom.add(pair.from)
    usedTo.add(pair.to)
    return true
  }).map(({ from: source, to: target }) => ({ from: source, to: target, edited: true }))
}

/** Members of an added or removed container are counted on it instead of listed one by one. */
function collapse(symbols) {
  const containers = symbols.filter((s) => s.container)
  const under = (symbol, container) => symbol.parent === container.path || symbol.parent?.startsWith(`${container.path}.`)
  const rest = symbols.filter((s) => !containers.some((c) => c !== s && under(s, c)))
  return rest.map((s) => (s.container ? { symbol: s, members: symbols.filter((m) => m !== s && under(m, s)).length } : { symbol: s, members: 0 }))
}

/**
 * The symbols that differ between two versions of a file, as `{ items, more }`,
 * new-file order first and removed symbols after. Null when the language is
 * not supported or the parser is not installed.
 */
export async function symbolChanges({ oldText, newText, path }) {
  const language = symbolLanguage(path)
  if (!language) { return null }
  const [oldSymbols, newSymbols] = [await symbolsOf(oldText, language), await symbolsOf(newText, language)]
  if (!oldSymbols || !newSymbols) { return null }
  const { changes, added, removed } = changedMembers(oldSymbols, newSymbols)
  const exact = pairMoves(added, removed)
  const exactTo = new Set(exact.map((p) => p.to))
  const exactFrom = new Set(exact.map((p) => p.from))
  const pairs = [...exact, ...pairEdited(added.filter((s) => !exactTo.has(s)), removed.filter((s) => !exactFrom.has(s)))]
  const movedTo = new Set(pairs.map((p) => p.to))
  const movedFrom = new Set(pairs.map((p) => p.from))
  const items = [
    ...changes.filter((c) => c.change).map((c) => c.change),
    ...pairs.map(({ from, to, edited }) => item(from.name === to.name ? 'moved' : 'renamed', to, 'new', { from: { name: from.name, parent: from.parent }, ...(edited ? { edited: true } : {}) })),
    ...collapse(added.filter((s) => !movedTo.has(s))).map(({ symbol, members }) => item('added', symbol, 'new', members > 0 ? { members } : {}))
  ].sort((a, b) => a.line - b.line)
  const gone = collapse(removed.filter((s) => !movedFrom.has(s))).map(({ symbol, members }) => item('removed', symbol, 'old', members > 0 ? { members } : {}))
  const all = [...items, ...gone.sort((a, b) => a.line - b.line)]
  return { items: all.slice(0, MAX_ITEMS), more: Math.max(0, all.length - MAX_ITEMS) }
}

/**
 * The symbol changes of every file of a walkthrough whose hunks are shown, by
 * path. `available` is false when the parser is not installed, so the page can
 * leave the feature out without an error. After `budgetMs` the remaining files
 * are skipped, counted in `skipped`; a parse that has begun is not interrupted.
 */
export async function collectSymbols(root, mergeBase, files, { budgetMs = BUDGET_MS, clock = () => performance.now() } = {}) {
  if (!await loadRuntime()) { return { available: false, files: {}, skipped: 0 } }
  const result = {}
  const started = clock()
  let skipped = 0
  for (const file of files) {
    if (file.omitted || !symbolLanguage(file.path)) { continue }
    if (clock() - started > budgetMs) { skipped += 1; continue }
    try {
      const oldText = file.status === 'A' ? '' : await readBaseText(root, mergeBase, file.from ?? file.path)
      const newText = file.status === 'D' ? '' : await readWorkingText(root, file.path)
      if (oldText === null || newText === null) { continue }
      const changes = await symbolChanges({ oldText, newText, path: file.path })
      if (changes && changes.items.length > 0) { result[file.path] = changes }
    } catch {
      // One file that does not parse must not take the others with it.
    }
  }
  return { available: true, files: result, skipped }
}
