import { Evals, isMainHeader, Header, Line, BlockHeaders, Item, Block, Parsed, Context, Memory, markerAt, Marker, header, interpolate, explode, line, block, RenderLine, renderLineSep, EvaluationResult, EvaluationContext, LineKeyPattern, isPointer, interpolableLine, RenderLineSchema, renderLine1, errorLine, Interpolate, InterpolateSubstT, Substitution, Explode, toInterpolateSubst, rotateInterpolateSubst, substitution, ContentOrTag, toGeneratedTags, GeneratedTag, subMarkerAt, InterpolableLine, isFrozen, isComputed, depsOf, isNonrotated, isStable, showCount, isLineBreak, BlockOrder, orderField, orderShuffles } from './RandomizeLangTypes'
import { shuffleMinDistance, shuffleMinDistanceIndexed } from '../lib/Random.js'
import { times, intersperse } from '../lib/Array'
import { mapCopy } from '../lib/Map'
import _ from 'lodash'
import murmur from 'murmurhash3js'
import { randomizeLangUtils } from './RandomizeLangUtils'
import * as Utils from './RandomizeLangUtils'
import type { ImageEntry } from '../lib/PrflAssets'

// Extra, host-supplied bits the high-level evaluators thread down into the DSL
// context (e.g. the images globbed by `glob`). Each entry lands in the context
// map under its key, so utilities in RandomizeLangUtils can read them.
export type AdditionalContext = {
  images?: ImageEntry[],
  session?: string, // the session's name: `stickies()` shows the cards stickied in it
  setShownWpm?: (factor: number | (() => number)) => void, // `shownWpm()` scales the typing field's shown WPM
}

// lib

// `where` names the card the command belongs to, so a failure can be traced
// back to its source line.
function executeInContext<A>(context: Object, f: string, where: string): A | { kind: 'error', contents: string } | null {
  const keys = Object.keys(context)
  const values = Object.values(context)
  try {
    const code = f.toString()
    const body = code.match(/;$/) ? code : `return ${f.toString()};`
    const fn = new Function(...keys, body)
    return fn(...values)
  } catch (e) {
    console.error(`in ${where}\n  command: ${f}\n`, e)
    return { kind: 'error', contents: `error: ${e?.toString()}` }
  }
}

function pipe<A>(a: A, ...fns: ((a: A) => A)[]): A {
  return fns.reduce((a, f) => f(a), a)
}

function isStringArray(value: any): value is string[] {
  if (!Array.isArray(value)) return false;
  for (const item of value) {
    if (typeof item !== 'string') return false;
  }
  return true;
}

function isArrayStringArray(value: any): value is string[][] {
  if (!Array.isArray(value)) return false;
  if (!value.every(value => Array.isArray(value))) return false;
  for (const array of value) {
    for (const item of array) {
      if (typeof item !== 'string') return false;
    }
  }
  return true;
}

// abac => ab ac
export const initSequences = <A>(lines: A[], finder: (_: A) => boolean): A[][] => {
  const groups = []

  do {
    const found = _.findIndex(lines.slice(1), finder)

    const index = found !== -1 ? found + 1 : lines.length
    groups.push(lines.slice(0, index))
    lines = lines.slice(index)

    if (found == -1) break
  } while (true)

  return groups
}

// parser

function replaceMatchesMarker(line: string, regex: RegExp, marker: (n: number) => Marker): [string, [Marker, string][]] {
  const groups: [string, string][] = []

  let count = 0

  const template = line.replaceAll(regex, match => {
    count += 1
    const thisMarker = marker(count)
    groups.push([thisMarker, match])
    return thisMarker
  })

  return [template, groups]
}

// `#tag` (at a word start) is shorthand for `[]tag`: a tag with no value.
// `#scheduled`, `#shuffled`, `#unscheduled`, `#unscheduleNew`, `#byReviews` and
// `#typingSchedule` are shorthand for an `order` field, the named value first —
// see BlockOrder. All but `#shuffled` and `#unscheduled` leave out `shuffled`. Only the current value shows, unless a `show` flag says otherwise.
const OrderShorthands: Record<string, string> = {
  scheduled: 's(`scheduled unscheduled`)',
  shuffled: 's(`shuffled unscheduled scheduled`)',
  unscheduled: 's(`unscheduled scheduled shuffled`)',
  unscheduleNew: 's(`unscheduleNew scheduled unscheduled`)',
  byReviews: 's(`byReviews scheduled unscheduled`)',
  typingSchedule: 's(`typingSchedule scheduled unscheduled`)',
}

// Markers count on from `markersUsed`, so the evals can join a line that has
// that many already.
function extractEvals(l: string, markersUsed = 0): [string, Evals] {
  const [template, matches] = replaceMatchesMarker(l, /\{(?:[^}\\]|\\.)+\}|\[(?:[^\]\\]|\\.)+\]([^\] ]+)?|(?<=^|\s)#[^\s\[\]{}]+/gi, n => markerAt(n + markersUsed))

  const evals: Evals = matches.map(([marker, m], idx) => {
    if (m[0] == '#') {
      const [tagName, ...flags] = m.slice(1).split(':')
      const order = OrderShorthands[tagName]
      if (order) return interpolate(order, marker, 'order', flags.some(f => f.startsWith('show')) ? flags : [...flags, 'show-1'])
      return interpolate('', marker, tagName || `tag${idx + 1}`, flags.length > 0 ? flags : null)
    }
    if (m[0] == '[') {
      const tag = m.match(/[^\] ]+$/i)
      const tags = tag && tag[0].split(':')
      const tagName: string | undefined = tags && tags[0] && tags[0].length > 0 && tags[0] || undefined
      return interpolate(m.match(/^\[(.*)\][^\] ]*$/)![1].replace(/\\([\[\]])/g, '$1'), marker, tagName || `tag${idx + 1}`, tags && tags.length > 1 ? tags.slice(1) : null)
    }
    if (m[0] == '{') return explode(m.slice(1, m.length - 1).replace(/\\([\{\}])/g, '$1'), marker)
    return interpolate('unlikely', '', null, null)
  })

  return [template, evals]
}

// The rest of a header is an item line — key, description, `[]` and `{}` —
// minus the `Nx` multiplier.
function parseHeader(lineRaw: string): Header | null {
  const headerMatch = lineRaw.match(/^-([-=])- *(.*?) *$/)
  if (!headerMatch) return null
  const rest = headerMatch[2]
  return header(headerMatch[1] == '-', rest ? line(...extractEvals(rest), 1) : null)
}

function parseLine(lineRaw: string): Item[] {
  const inline = lineRaw.match(InlineBlockPattern)
  if (inline) {
    const [, item, key, rest] = inline
    return [...parseLine(item), ...parseLine(`${key}::${rest}`)]
  }

  const parsedHeader = parseHeader(lineRaw)

  if (lineRaw.match(/^#/)) {
    return []
  } else if (parsedHeader) {
    return [parsedHeader]
  } else {
    const timesMatch = lineRaw.match(/^(\d+)x /)
    const times = timesMatch ? parseInt(timesMatch[0], 10) : 1
    const lineRawUntimed = lineRaw.replace(/^\d+x /, '')

    const keyList = lineRawUntimed.match(KeyListPattern)
    if (keyList) {
      const [, relocation = '', keys] = keyList
      const entries = [...keys.matchAll(KeyEntryPattern)].map(m => [m[1], m[2]?.trim() ?? ''] satisfies [string, string])
      const tagsAfterSuffix = entries.some(([key, tags]) => /[:*]$/.test(key) && tags !== '')
      if (!tagsAfterSuffix && (entries.length > 1 || /[*+]$/.test(keys) || entries[0][1] !== ''))
        return entries.map(([key, tags]) => keyLine(relocation, key, tags, times))
    }

    const [contents, evals] = extractEvals(lineRawUntimed)
    return [line(contents, evals, times)]
  }
}

// `A, B:, C` — a line of nothing but keys is one line per key, each pointing at
// its card. A `name::` prefix and a multiplier apply to every key. `name*`
// stands for the block `name`'s lines, ordered as its subdeck would be, and
// `prefix@name*` for them prefixed, as `scheduleBlocks('prefix@name')` would.
// `name+` is the item `name`, kept only while its block yields a line: the
// block is evaluated to find out, and the item dropped when it yields none.
// Unlike `*`, a `+` key takes tags, as a bare key does.
// `prefix@name`, without the `*`, is one item whose subdeck is that prefixed
// block (see blockRef). A key without a `:` can carry tags — `Scales3 [`1h/3days`]quota, Arps3` — which
// ride on its pointer and leave the key alone. Anything else after a key
// (`Scales: slow, legato`) keeps the line whole.
const KeyTag = String.raw`(?:\[(?:[^\]\\]|\\.)+\][^\], ]*|#[^\s\[\]{},]+)`
const KeyName = String.raw`(?:[a-zA-Z0-9\-#]+@[a-zA-Z0-9\-#]+[*+]?|[a-zA-Z0-9\-#]+[:*+]?)`
const KeyEntry = String.raw`${KeyName}(?: +${KeyTag})*`
// Each entry: its key, then its tags.
const KeyEntryPattern = new RegExp(String.raw`(?:^|, *)(${KeyName})((?: +${KeyTag})*)`, 'g')
const KeyListPattern = new RegExp(String.raw`^([a-zA-Z0-9\-#]*::)?(${KeyEntry}(?: *, *${KeyEntry})*) *$`)

// `Item < rest` is an item with its block inline: the line `Item`, and `rest`
// moved into the block `Item` as `Item::rest` would be — so
// `Piece < P@piece*, P-head` lists Piece and makes its subdeck in one line.
// Item takes a multiplier and tags, as in a key list: `Item [`1h/week`]quota < …`.
const InlineBlockPattern = new RegExp(String.raw`^((?:\d+x )?([a-zA-Z0-9\-#]+)(?: +${KeyTag})*) +< +(.*)$`)

function keyLine(relocation: string, key: string, tags: string, times: number): Line {
  const deck = key.match(/^(?:(.*)@)?(.*)\*$/)
  if (deck) return line(...extractEvals(`${relocation}{blockDeck('${deck[2]}'${deck[1] ? `, '${deck[1]}'` : ''})}`), times)
  const kept = key.match(/^(.*)\+$/)
  if (kept) {
    const gate = `{blockLines('${blockRef(kept[1])[0]}').length ? Array.of('') : Array.of()}`
    return { ...line(...extractEvals(`${relocation}${gate}${kept[1]}${tags === '' ? '' : ` ${tags}`}`), times), key: kept[1] }
  }
  if (tags === '') return line(`${relocation}${key}`, [], times)
  return { ...line(...extractEvals(`${relocation}${key} ${tags}`), times), key }
}

function parseBlock(items: Item[]): Block {
  if (items[0] && items[0].kind == 'header') {
    return block(items[0], items)
  } else {
    return block(header(true, null), items)
  }
}

export function parseContents(text: string): Parsed {
  const lines = text.split('\n').filter(x => !x.match(/^ *$/))
  const parsed = lines.flatMap(parseLine)
  return relocateLines(initSequences(parsed, i => i.kind! == 'header').map(parseBlock))
}

// `name::rest`, or `::rest` for a definition.
const RelocatePattern = /^([a-zA-Z0-9\-#]*)::(.*)$/

// A header's name as written, before evaluation: the line key, else the first
// word — the rule evalHeader applies after it.
function writtenHeaderName(h: Header): string | null {
  if (!h.line) return null
  const contents = h.line.contents
  return contents.match(LineKeyPattern)?.[1] ?? contents.match(/^[^ ]*/)![0]
}

// `name::rest` moves the line `rest` to the end of the first block whose header
// is written `name`. Names are matched as written, so a header whose name is
// only known after evaluation can't be targeted. Without a written block, the
// lines make a `-=- name` block of their own, placed first so that every block
// can call it. `::rest`, with no name, goes to no block: it's a definition.
function relocateLines(blocks: Block[]): Parsed {
  const names = blocks.map(b => writtenHeaderName(b.header))
  const moved: Item[][] = blocks.map(_ => [])
  const implicit = new Map<string, Item[]>()
  const definitions: Line[] = []

  const kept = blocks.map(b => b.items.filter(item => {
    const m = item.kind == 'line' && item.contents.match(RelocatePattern)
    if (!m) return true

    const relocated = { ...item, contents: m[2] } satisfies Line
    const target = names.indexOf(m[1])
    if (m[1] == '') definitions.push(relocated)
    else if (target != -1) moved[target].push(relocated)
    else implicit.set(m[1], [...(implicit.get(m[1]) || []), relocated])
    return false
  }))

  const created = [...implicit].map(([name, items]) => {
    const h = header(false, line(name, [], 1))
    return block(h, [h, ...items])
  })
  return {
    blocks: [...created, ...blocks.map((b, i) => block(b.header, kept[i].concat(moved[i])))],
    definitions,
  }
}

// An item key `prefix@name` points at the block `name`, its lines prefixed
// `prefix-` as `scheduleBlocks('prefix@name')` prefixes them; any other key
// points at the block it names, unprefixed. Returns [name, prefix].
export function blockRef(key: string): [string, string | null] {
  const m = key.match(/^([^@]+)@(.+)$/)
  return m ? [m[2], m[1]] : [key, null]
}

// The names of the named blocks — the keys an item can instantiate a subdeck
// from — read off the headers evaluated with the root deck.
export function blockNames(headers: BlockHeaders): Set<string> {
  return new Set(headers.flatMap(h => h?.key || []))
}

// evaluators

export function interpolateSubtToStringPlain(subst: InterpolateSubstT): string {
  try {
    return subst.join(' ')
  } catch (e) {
    return `exc: ${e}`
  }
}

export function interpolateSubtToString(subst: InterpolateSubstT, cutSemi = false, maxLen = 50): string {
  const cut = cutSemi ? subst.map(s => s.split(';')[0]) : subst
  const out = interpolateSubtToStringPlain(cut)

  return `[${out.length > maxLen ? `${out.slice(0, maxLen)}...` : out}]`
}

function substituteInterpolate(line: RenderLine, marker: string, subst: InterpolateSubstT): RenderLine {
  return { ...line, contents: line.contents.replace(marker, interpolateSubtToString(subst)) }
}

// Replace a multi-tag source's marker with its generated tags' sub-markers,
// space-separated, so each one renders in place like a `[]` of its own.
function expandGroup(contents: string, marker: string, group: Substitution[]): string {
  return contents.replace(marker, group.map(s => s.marker).join(' '))
}

// The template a line renders from: `source.contents` with each multi-tag
// source's marker expanded into its generated tags' sub-markers.
function templateContents(source: InterpolableLine): string {
  const origins = _.uniq((source.substitutions || []).flatMap(s => s.origin === undefined ? [] : [s.origin]))
  return origins.reduce((c, o) => expandGroup(c, o, (source.substitutions || []).filter(s => s.origin === o)), source.contents)
}

// A re-run keeps the tags the source generated before: the ones it returns
// again take the new values and flags, a `deleted` one goes, and the rest stay
// as they were, after the tag they came after. The returned tags take the
// source's order, a new name with a fresh sub-marker, so a tag the source
// brings back shows where the source puts it.
function mergeGeneratedTags(marker: string, prior: Substitution[], generated: GeneratedTag[]): Substitution[] {
  const priorByTag = new Map(prior.map(p => [p.tag, p]))
  const used = new Set(prior.map(p => p.marker))
  let next = prior.length
  const fresh = () => {
    while (used.has(subMarkerAt(marker, next))) next++
    return subMarkerAt(marker, next++)
  }
  const returned = generated.filter(g => !g.deleted).map(g =>
    substitution(g.contents, priorByTag.get(g.tag)?.marker ?? fresh(), g.tag, g.tags, marker))
  const mentioned = new Set(generated.map(g => g.tag))
  return prior.reduce<Substitution[]>((group, p, i) => {
    if (mentioned.has(p.tag ?? '')) return group
    const after = group.findIndex(s => s.tag === prior[i - 1]?.tag)
    return [...group.slice(0, after + 1), p, ...group.slice(after + 1)]
  }, returned)
}

function substituteGroup(line: RenderLine, marker: string, group: Substitution[]): RenderLine {
  return group.reduce((l, s) => substituteInterpolate(l, s.marker, s.contents), { ...line, contents: expandGroup(line.contents, marker, group) })
}

function isRenderLines(subst: any): RenderLine[] | undefined {
  return RenderLineSchema.array().safeParse(subst).data
}

function substituteExplode(line: RenderLine, marker: string, subst: any): RenderLine[] {
  const renderLines = isRenderLines(subst)

  if (renderLines) {
    // NOTE: products of render lines not supported because of this line
    return renderLines // .map(r => line.replace(marker, `${r.contents}`))
  }

  if (isStringArray(subst)) {
    return (subst as string[]).map(r => renderLine1(line.contents.replace(marker, `${r}`)))
  }

  if (isArrayStringArray(subst)) {
    return (subst.map(c => c.join(' '))).map(r => renderLine1(line.contents.replace(marker, `[${r}]`)))
  }

  if (subst === undefined) return []

  else return [errorLine(`explode requires string[], got ${JSON.stringify(subst)}`)]
}

// The card a command belongs to, for error messages: its source line, prefixed
// with its key (the `Nr` hash, as evalItem assigns it) unless the line has a
// `Key:` prefix of its own.
function cardOrigin(contents: string, key: string | null = null): string {
  return LineKeyPattern.test(contents) ? contents : `${key ?? hashKey(contents)}: ${contents}`
}

// `own` is the tag and flags written on the command's own `[]`, for a
// multi-tag source to name and flag its tags by.
function executeCommand(command: string, context: Context, where: string, extra: Record<string, any> = {}, own: Pick<Interpolate, 'tag' | 'tags'> = { tag: null, tags: null }): any {
  const memory = context.get('memory') as Memory
  const additionalContext = {
    memory,
    evalItem: context.get('evalItem'),
  }
  // `rootMotions()` & co. get this line's `fields` and `rotating`, and the `[]`'s own tag.
  const ctx: Utils.FieldSourceContext = { fields: extra.fields ?? {}, rotating: extra.rotating ?? false, tag: own.tag, tags: own.tags ?? [] }
  const sources = _.mapValues(Utils.fieldSources, (f: (ctx: Utils.FieldSourceContext, ...args: any[]) => GeneratedTag[]) =>
    (...args: any[]) => f(ctx, ...args))
  const fullContext = { ...Utils, ...randomizeLangUtils(context, memory), ...additionalContext, ...sources, ...extra }

  return executeInContext(fullContext, command, where)
}

// The substitutions resolved so far, exposed to a command under `fields` as
// tag -> chosen values, so an interpolation can read the values its siblings
// settled on (e.g. `fields.root` -> ['C']). Covers every substitution with a
// tag — frozen, default, and any `computed` fields resolved in an earlier pass.
// `frozen` is kept as a back-compat alias for the same map.
function fieldsContext(substitutions: Substitution[]): Record<string, InterpolateSubstT> {
  return Object.fromEntries(
    substitutions.filter(s => s.tag).map(s => [s.tag as string, s.contents]),
  )
}

// Interpolations resolve in tiers so that later ones can read earlier ones via
// `fields`: `freeze` first (pass -Inf, reused across re-eval), then default
// (pass 0, textual order), then `computed` last (pass 1, reads everything). The
// order is stable within each tier, so it stays textual where it always was.
function orderInterpolates(is: Interpolate[]): Interpolate[] {
  const tier = (i: Interpolate) => isFrozen(i) ? 0 : isComputed(i) ? 2 : 1
  return _.sortBy(is, tier)
}

function evalInterpolate(
  lss: [RenderLine, Substitution[]],
  i: Interpolate,
  context: Context,
  frozen: Substitution[],
  where: string,
): [RenderLine, Substitution[]] {
  const [l, ss] = lss

  // A frozen interpolation is not re-evaluated: reuse its prior substitution
  // (matched by marker), or the tags it generated, instead of executing the
  // command again.
  const priorFrozen = isFrozen(i) ? frozen.find(s => s.marker === i.marker) : undefined
  const priorGroup = frozen.filter(s => s.origin === i.marker)

  if (l.source) return [l, ss]
  if (isFrozen(i) && priorGroup.length > 0) return [substituteGroup(l, i.marker, priorGroup), ss.concat(priorGroup)]

  let subst: InterpolateSubstT
  if (priorFrozen) {
    subst = priorFrozen.contents
  } else {
    // Any interpolation can read the fields resolved so far: the prior frozen
    // ones (kept across re-eval) plus everything resolved earlier this pass.
    // `computed` fields, evaluated last, thus see every default/frozen field.
    const fields = fieldsContext([...frozen, ...ss])
    const extra = { fields, frozen: fields, rotating: false }
    const substOut: any = executeCommand(i.command, context, where, extra, i)
    if (substOut?.kind === 'error') return [errorLine(`error: failed to compile: ${substOut}`), ss]

    // Several tags: an empty result falls through to an empty tag named by the source.
    const generated = toGeneratedTags(substOut)
    if (generated && (generated.length > 0 || priorGroup.length > 0)) {
      const group = mergeGeneratedTags(i.marker, priorGroup, generated)
      return [substituteGroup(l, i.marker, group), ss.concat(group)]
    }
    subst = generated ? [''] : toInterpolateSubst(substOut)
  }

  return [substituteInterpolate(l, i.marker, subst), ss.concat([substitution(subst, i.marker, i.tag, i.tags)])]
}

function evalInterpolates(
  line: RenderLine,
  is: Interpolate[],
  context: Context,
  frozen: Substitution[] = [],
): RenderLine {
  const where = cardOrigin(line.contents, line.key)
  const [interpolated, substitutions] =
    orderInterpolates(is).reduce<[RenderLine, Substitution[]]>((lss, i) => evalInterpolate(lss, i, context, frozen, where), [line, []])

  return {
    ...interpolated,
    // The stored substitutions follow the resolution order, not textual order;
    // rendering already targets markers so the visible line is unaffected, and
    // this lets rotation re-derive `computed` fields after their sources.
    source: is.length > 0 ? interpolableLine(line.contents, is, substitutions) : null
  }
}

// Every item has a key: a line without a `Key:` prefix gets `Nr` and 6 hex
// digits of its hash.
export function hashKey(contents: string): string {
  return `Nr${murmur.x86.hash32(contents).toString(16).padStart(8, '0').slice(0, 6)}`
}

function evalItem(item: Item, context: Context): RenderLine[] {
  if (item.kind == 'header') return []
  if (item.kind == 'line') {
    const thisLine = item
    const [is, es]: [Interpolate[], Explode[]] = _.partition(thisLine.evals, e => e.kind == 'interpolate')

    return pipe(
      times(thisLine.times).map(_ => renderLine1(thisLine.contents)),
      lines => es.reduce((lines, e) => lines.flatMap(l => {
        const subst: any = executeCommand(e.command, context, cardOrigin(thisLine.contents))
        if (subst?.kind === 'error') return [errorLine(`error: failed to compile: ${subst?.contents}}`)]

        return substituteExplode(l, e.marker, subst)
      }), lines),
      // The fallback key hashes the line before its `[]` are rolled, so a
      // re-roll keeps it. Its text holds only markers for the `[]`, so their
      // expressions go in too (not their tags). Lines a block explode yields keep their own.
      // Copies of one text (`3x`, an explode repeating a value) are separate
      // items, so each copy after the first hashes its copy number in too.
      lines => {
        const written = (contents: string) => [contents, ...is.map(i => i.command)].join('\n')
        const copies = new Map<string, number>()
        return lines.map(line => {
          if (line.source) return line

          const text = is.length ? written(line.contents) : line.contents
          const copy = copies.get(text) ?? 0
          copies.set(text, copy + 1)
          return { ...evalInterpolates(line, is, context), key: hashKey(copy ? `${text}\n${copy}` : text) }
        })
      },
      // A spawned card keeps its key: its text starts with its parent's.
      lines => lines.map(line => {
        if (line.generated) return line
        const key = line.contents.match(LineKeyPattern)
        return { ...line, key: thisLine.key ?? (key ? key[1] : line.key) }
      }),
    )
  }

  return []
}

// A header evaluates like an item line, keeping only the first line an explode
// yields; none drops the block. Without a `Key:` prefix, the first word is the
// key — not the item's `Nr` hash.
function evalHeader(h: Header, context: Context): RenderLine | null {
  if (!h.line) return null
  const [first] = evalItem(h.line, context)
  if (!first) return null
  return { ...first, key: first.contents.match(LineKeyPattern)?.[1] ?? first.contents.match(/^[^ ]*/)![0] }
}

function evalBlock(block: Block, context: Context, shuffle: boolean): RenderLine[] {
  const items = shuffle ? shuffleMinDistance(block.items, 1) : block.items

  const lines: [number, RenderLine][] = items.flatMap((item, index) => {
    return evalItem(item, context).map<[number, RenderLine]>(l => [index, l])
  })

  return shuffle ? shuffleMinDistanceIndexed(lines, 1) : lines.map(([_i, l]) => l)
}

function initContext(memory: Memory, additionalContext: AdditionalContext = {}): Map<string, any> {
  const ic = new Map<string, any>([
    ['memory', memory],
    ['evalItem', (i: Item) => evalItem(i, ic)],
  ])

  for (const [key, value] of Object.entries(additionalContext)) ic.set(key, value)

  return ic
}

// Evaluates the main blocks in file order, registering each named block as a
// callable in the context as it is reached. Headers are evaluated as they are
// reached too, unless `headers` from an earlier evaluation are given — those
// are used as-is, so the block names never change after the first evaluation.
// `orderOf` can override a named block's order (see evalBlockDeck). With
// `recall`, `remember(…)` reuses the values in memory rather than rolling them.
function evalContentsContext(text: string, oldMemory: Memory, additionalContext: AdditionalContext, headers?: BlockHeaders, orderOf: (name: string) => BlockOrder | null = () => null, recall = false): [...EvaluationContext, Line[], Line[]] {
  const { blocks, definitions } = parseContents(text)
  const blockStickies = blocks.filter(b => !isMainHeader(b.header)).flatMap(b => b.items.filter(isStickyLine))
  const memory: Memory = mapCopy(oldMemory)

  const evaluationInit: EvaluationContext = [[], initContext(memory, additionalContext), []]
  evaluationInit[1].set('recall', recall)
  evaluationInit[1].set('cardLine', cardLineIndex([...blocks.flatMap(b => b.items), ...definitions]))
  const evaluated = blocks.reduce(([mainBlocks, context, evaluatedHeaders], b, index) => {
    if (isMainHeader(b.header)) {
      mainBlocks.push(evalBlock(b, context, b.header.shuffle))
      evaluatedHeaders.push(null)
    } else {
      const h = headers ? headers[index] ?? null : evalHeader(b.header, context)
      evaluatedHeaders.push(h)
      if (h?.key) {
        const key = h.key
        const order = () => orderOf(key) ?? orderField(h)
        context.set(key, () => evalBlock(b, context, orderShuffles(order(), b.header)))
        context.set(`order-${key}`, order)
      }
    }

    return [mainBlocks, context, evaluatedHeaders] satisfies EvaluationContext
  }, evaluationInit)
  return [...evaluated, definitions, blockStickies]
}

// The written line of each card the text holds, by its key, read before any
// evaluation so that `stickies()` can evaluate a card wherever it is written.
// The first line per key wins; a line that only points at a card (`Key:`) is
// none. A key only evaluation makes (an explode in it, an `Nr` hash) isn't here.
function cardLineIndex(items: Item[]): (key: string) => Line | undefined {
  const index = new Map<string, Line>()
  for (const item of items) {
    if (item.kind != 'line') continue
    const key = item.key ?? item.contents.match(LineKeyPattern)?.[1]
    if (key && !isPointer(item.contents, key) && !index.has(key)) index.set(key, item)
  }
  return key => index.get(key)
}

function isStickyLine(item: Item): item is Line {
  return item.kind == 'line' && item.evals.some(e => e.kind == 'interpolate' && e.tag == 'sticky')
}

// The deck an item keyed `name` instantiates from the block it points at
// (see blockRef). The
// trailing separator mirrors the `Key/zip` shape spawned decks use, so it's
// found through the same prefix match (see liveSubdeckName).
export function blockDeckName(name: string): string {
  return `${name}/`
}

// The items of the subdeck instantiated for the item keyed `key` from the
// block it points at (see blockRef), ordered as `scheduleBlocks(key)` would, unless its order says otherwise. The whole text is
// re-evaluated first so the block sees every block and global a call from the text would — which means
// globals assigned randomly are re-rolled, not the ones the root deck saw,
// unless they're `remember(…)`ed: those are read back from `oldMemory`. The
// headers are not: `headers` are the ones evaluated with the root deck.
// `order`, from the pointing item's `order` field, overrides the block's own.
export function evalBlockDeck(text: string, key: string, headers: BlockHeaders, oldMemory: Memory = new Map(), additionalContext: AdditionalContext = {}, order: BlockOrder | null = null): RenderLine[] {
  const [name, prefix] = blockRef(key)
  const [_mainBlocks, context] = evalContentsContext(text, oldMemory, additionalContext, headers, n => n === name ? order : null, true)
  if (!blockNames(headers).has(name) || typeof context.get(name) !== 'function') return []

  return randomizeLangUtils(context, context.get('memory') as Memory).blockDeck(name, prefix)
}

// The definitions (`::Key: …`) are evaluated after every block, in written
// order, so they see the globals as the blocks left them. The `#sticky` lines
// of the named blocks come last, the same way: lines no main block may reach,
// evaluated only so that they can be stickied.
export function evalContentsMem(text: string, oldMemory: Memory = new Map(), additionalContext: AdditionalContext = {}): [EvaluationResult, Memory, BlockHeaders, RenderLine[], RenderLine[]] {
  const [mainBlocks, context, headers, definitions, blockStickies] = evalContentsContext(text, oldMemory, additionalContext)
  const evaluatedDefinitions = definitions.flatMap(d => evalItem(d, context))

  return [
    intersperse(mainBlocks.filter(b => b.length > 0), [renderLineSep()]).flat(),
    context.get('memory') as Memory,
    headers,
    evaluatedDefinitions,
    blockStickies.flatMap(l => evalItem(l, context)),
  ]
}

export function evalContents(text: string, additionalContext: AdditionalContext = {}): RenderLine[] {
  return evalContentsMem(text, new Map(), additionalContext)[0]
}

// Schedule-sort items the way the todo program does: least-recently-reviewed
// first (read from `memory`'s cards), with the early-bias random pick on top.
// Used to (re-)order spawned subdecks so the best-next surfaces even if you pop
// out before finishing.
export function scheduleItems<A extends RenderLine>(items: A[], memory: Memory = new Map()): A[] {
  return randomizeLangUtils(initContext(memory), memory).pickTasksStateless(items)
}

export function evalContentsS(text: string): string[] {
  return evalContentsMem(text)[0].map(rl => rl.contents)
}

export function evalRenderLine(l: RenderLine, mem: Memory = new Map(), additionalContext: AdditionalContext = {}): RenderLine {
  if (!l.source) return l

  return {
    ...l,
    ...evalInterpolates({ ...l, contents: l?.source?.contents, source: null }, l?.source.interpols, initContext(mem, additionalContext), l.source.substitutions || [])
  }
}

export function rotateInterpolableLine(l_: RenderLine, tag: string | null = null, mem: Memory = new Map()): RenderLine {
  const l = structuredClone(l_)

  if (l?.source?.substitutions && l?.source?.substitutions.length > 0) {
    const rotated = (l.source.substitutions || []).map(s =>
      // A tag click rotates exactly that field, even a `nonrotated` or `computed`
      // one — those flags only hold it still against the whole-line ⏩.
      (tag ? tag == s.tag : !isComputed(s) && !isNonrotated(s))
        ? { ...s, contents: rotateInterpolateSubst(s.contents) }
        : s
    )

    // rotation shifts the clone's lists in place, so the input still holds the old values
    return refreshComputedSubstitutions(l, l.source, l_.source!.substitutions!, rotated, mem, tag)
  } else return l
}

// Runs the command of a `[]` again during a rotation, against the current
// non-computed `fields` and with `rotating` set. Returns its raw output, or
// null if the command is missing or errors — the caller then keeps the old
// values.
function rerunForRotation(interpol: Interpolate | undefined, fields: Record<string, InterpolateSubstT>, context: Context, where: string): unknown {
  return rerunCommand(interpol, fields, context, where, true)
}

function rerunCommand(interpol: Interpolate | undefined, fields: Record<string, InterpolateSubstT>, context: Context, where: string, rotating: boolean): unknown {
  if (interpol === undefined) return null
  const out: any = executeCommand(interpol.command, context, where, { fields, frozen: fields, rotating }, interpol)
  return out?.kind === 'error' ? null : out
}

// Re-derive each `computed` field against the given values, then re-render.
// They re-derive in the stored (resolution) order, each seeing in `fields` the
// computed fields re-derived before it, as in the first evaluation.
// - A plain `computed` field re-runs the command kept on its interpol
//   (matched by marker).
// - A `computed` tag generated by a multi-tag source re-runs that source
//   (matched by origin), once per source however many computed tags it has.
//   Each such tag takes the value the source now returns under its name; a
//   name the source no longer returns keeps its old value. The source's
//   non-computed tags keep their rotated values, unless they have `deps-` flags.
// A field with `deps-` flags re-derives only when a field it names changed from
// `previous` or was itself re-derived; `deps-random` always re-derives. One left
// alone keeps its values, and later fields read those.
// A tag from a multi-tag source that is not `computed` but has `deps-` flags is
// regenerated the same way — it takes the source's new values and flags when a
// field it names changed — and otherwise keeps the values its rotation gave it.
// A clicked `computed` field (`clicked`) keeps the values its click rotated it
// to, and counts as changed for the fields depending on it.
function refreshComputedSubstitutions(l: RenderLine, source: NonNullable<RenderLine['source']>, previous: Substitution[], substitutions: Substitution[], mem: Memory, clicked: string | null = null): RenderLine {
  const context = initContext(mem)
  const byMarker = new Map((source.interpols || []).map(i => [i.marker, i]))
  const fields = fieldsContext(substitutions.filter(o => !isComputed(o)))
  const where = cardOrigin(source.contents, l.key)

  // origin marker -> tag name -> the values the re-run source gave it. A
  // source re-runs once, against the fields as they stand at its first tag.
  const regenerated = new Map<string, GeneratedTag[]>()
  const regenerate = (origin: string): GeneratedTag[] => {
    if (!regenerated.has(origin)) regenerated.set(origin, toGeneratedTags(rerunForRotation(byMarker.get(origin), { ...fields }, context, where)) || [])
    return regenerated.get(origin)!
  }

  const rederive = (s: Substitution): Substitution => {
    if (s.origin !== undefined) {
      const g = regenerate(s.origin).find(g => g.tag === s.tag && !g.deleted)
      return g ? { ...s, contents: g.contents, tags: g.tags } : s
    }
    const out = rerunForRotation(byMarker.get(s.marker), { ...fields }, context, where)
    return out === null ? s : { ...s, contents: toInterpolateSubst(out) }
  }

  const changed = new Set(substitutions
    .filter((s, i) => s.tag && (!isComputed(s) || s.tag === clicked) && !_.isEqual(s.contents, previous[i]?.contents))
    .map(s => s.tag))
  const stale = (s: Substitution) => {
    const deps = depsOf(s)
    return deps.length === 0 || deps.some(d => d === 'random' || changed.has(d))
  }

  const rederived = substitutions.map(s => {
    const fromSource = s.origin !== undefined && depsOf(s).length > 0
    if (!isComputed(s) && !fromSource) return s
    const next = stale(s) && s.tag !== clicked ? rederive(s) : s
    if (next.tag) fields[next.tag] = next.contents
    if (next.tag && next !== s) changed.add(next.tag)
    return next
  })

  // A source that re-ran also adds and deletes its tags, as on a re-eval; the
  // tags it had keep the values they have now.
  const newSubst = rederived.flatMap((s, i) => {
    if (s.origin === undefined || !regenerated.has(s.origin)) return [s]
    if (rederived.findIndex(o => o.origin === s.origin) !== i) return []
    const group = rederived.filter(o => o.origin === s.origin)
    return mergeGeneratedTags(s.origin, group, regenerated.get(s.origin)!).map(m => group.find(o => o.tag === m.tag) ?? m)
  })

  const resubst = newSubst.reduce<RenderLine>((l, s) =>
    substituteInterpolate(l, s.marker, s.contents), { ...l, contents: templateContents({ ...source, substitutions: newSubst }) }
  )

  return { ...resubst, source: { ...source, substitutions: newSubst } }
}

// Overwrite the front value of the substitution with `tag`, re-deriving the
// `computed` fields that may read it. The overwritten value is lost.
export function setSubstitutionHead(l_: RenderLine, tag: string, value: string, mem: Memory = new Map()): RenderLine {
  const l = structuredClone(l_)
  if (!l.source?.substitutions?.some(s => s.tag === tag)) return l

  const substitutions = l.source.substitutions.map(s =>
    s.tag === tag ? { ...s, contents: [value, ...s.contents.slice(1)] } : s
  )
  return refreshComputedSubstitutions(l, l.source, l.source.substitutions, substitutions, mem)
}

// Roll the field with `tag` afresh, keeping every other field, and re-derive
// the fields that depend on it as a rotation does. A `freeze` field is kept.
// - A plain `[]` runs its command again, against the other fields.
// - A tag from a multi-tag source re-runs that source as a rotation, with the
//   tag left out of `fields`: the source keeps the tags it is handed and rolls
//   the missing one. Only that tag takes the new values.
export function rerollSubstitution(l_: RenderLine, tag: string, mem: Memory = new Map()): RenderLine {
  const l = structuredClone(l_)
  const target = l.source?.substitutions?.find(s => s.tag === tag)
  if (!l.source?.substitutions || !target || isFrozen(target)) return l

  const context = initContext(mem)
  const where = cardOrigin(l.source.contents, l.key)
  const byMarker = new Map((l.source.interpols || []).map(i => [i.marker, i]))
  const others = fieldsContext(l.source.substitutions.filter(s => s.tag !== tag))

  const roll = (): Substitution => {
    if (target.origin !== undefined) {
      const g = toGeneratedTags(rerunForRotation(byMarker.get(target.origin), others, context, where))?.find(g => g.tag === tag && !g.deleted)
      return g ? { ...target, contents: g.contents, tags: g.tags } : target
    }
    const out = rerunCommand(byMarker.get(target.marker), others, context, where, false)
    return out === null ? target : { ...target, contents: toInterpolateSubst(out) }
  }
  const rolled = roll()

  const substitutions = l.source.substitutions.map(s => s === target ? rolled : s)
  return refreshComputedSubstitutions(l, l.source, l.source.substitutions, substitutions, mem)
}

export function emptiedInterpolations(l_: RenderLine): RenderLine {
  const l = structuredClone(l_)

  if (!l.source?.substitutions) return l
  return (l.source.substitutions || []).reduce<RenderLine>(
    (l, s) => substituteInterpolate(l, s.marker, s.contents.length === 1 ? s.contents : ['-']),
    { ...l, contents: templateContents(l.source) },
  )
}

export function collapseToValues(l_: RenderLine, values: string[]): RenderLine {
  const l = structuredClone(l_)

  if (!l.source?.substitutions) return l
  // `values` line up with the non-`stable` substitutions only; a stable one
  // keeps its whole option list.
  let i = 0
  const newSubst = (l.source.substitutions || []).map(s =>
    isStable(s) ? s : ({ ...s, contents: [values[i++] ?? '-'] })
  )

  const resubst = newSubst.reduce<RenderLine>(
    (l, s) => substituteInterpolate(l, s.marker, s.contents),
    { ...l, contents: templateContents(l.source) },
  )

  return { ...resubst, source: { ...l.source, interpols: [], substitutions: newSubst } }
}

export function extractTagFunctions(tags: string[] | null): Map<string, string[]> {
  return new Map((tags || []).flatMap(t => {
    const [fn, ...args] = t.split('-')
    return fn ? [[fn, args] satisfies [string, string[]]] : []
  }))
}

export function renderLineContentWithTags(l: RenderLine): [ContentOrTag[], Map<String, Substitution>] {
  const byMarker: Map<string, Substitution> = new Map((l.source?.substitutions || []).map(s => [s.marker || '', s]))
  const byTag: Map<string, Substitution> = new Map((l.source?.substitutions || []).map(s => {
    return [s.tag || '', {
      ...s,
      contents: s.contents.slice(0, showCount(s)),
    }]
  }))

  const markers = (l.source?.substitutions || []).map(s => s.marker || "")
  const allTagsRegex = new RegExp(markers.join('|'), 'g')

  const c = (l.source?.contents ? templateContents(l.source) : l.contents) || ""
  const replaces = markers.length == 0 ? c : c.replaceAll(allTagsRegex, tag => `||##${byMarker.get(tag)?.tag}||`)
  const cwt: ContentOrTag[] = replaces.split('||').flatMap(s =>
    s == '' ? [] : [s.match(/^##/) ? ['tag', s.slice(2)] : ['string', s]]
  )

  return [cwt, byTag]
}

export function setSubstitutionContents(l_: RenderLine, marker: string, contents: InterpolateSubstT): RenderLine {
  const l = structuredClone(l_)
  if (!l.source?.substitutions) return l

  const newSubst = l.source.substitutions.map(s => s.marker === marker ? { ...s, contents } : s)

  const resubst = newSubst.reduce<RenderLine>(
    (l, s) => substituteInterpolate(l, s.marker, s.contents),
    { ...l, contents: templateContents(l.source) },
  )

  return { ...resubst, source: { ...l.source, substitutions: newSubst } }
}

// Append the `[]`s of `dsl` to the line, evaluated against its fields, leaving
// its own values as they are. 🔄 and ⏩ treat them as the line's own; a refresh
// from the text drops them. Does nothing when the line already has a tag that
// `dsl` would add, line breaks aside, so a second append is a no-op.
export function appendInterpolations(l: RenderLine, dsl: string, mem: Memory = new Map()): RenderLine {
  const source = l.source ?? interpolableLine(l.contents, [], [])
  const used = Math.max(0, ...[...source.contents.matchAll(/!!(\d+)!!/g)].map(m => Number(m[1])))
  const [template, evals] = extractEvals(dsl, used)
  const interpols = evals.flatMap(e => e.kind === 'interpolate' ? [e] : [])
  const appended = evalInterpolates({ ...l, contents: template, source: null }, interpols, initContext(mem), source.substitutions || [])
  const own = new Set((source.substitutions || []).map(s => s.tag))
  if (!appended.source || appended.source.substitutions!.some(s => own.has(s.tag) && !isLineBreak(s))) return l

  return {
    ...l,
    contents: `${l.contents} ${appended.contents}`,
    source: interpolableLine(`${source.contents} ${template}`, [...source.interpols, ...interpols], [...source.substitutions || [], ...appended.source.substitutions!]),
  }
}
