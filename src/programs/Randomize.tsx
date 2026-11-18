import { renderToString } from 'react-dom/server'
import React, { JSX, MouseEventHandler, RefObject, useEffect, useRef, useState } from 'react'

import { interpolateSubtToString, interpolateSubtToStringPlain, renderLineContentWithTags } from './RandomizeLang.js'
import { ContentOrTag, coverLabel, isCutSemi, isHidden, isInline, isLineBreak, isLink, isTyped, linkHref, makeEmptyMemory, maxLen, monospace, RenderLine, Substitution } from './RandomizeLangTypes.js'
import { CardData, UserItem, findCard } from './RandomizeTypes.js'
import { Timer, padRight, timerLength, hm_ms, ms, hoursBetweenNow } from './Timers.ts'

import { mapParse } from '../lib/Map.js'

import { clamp, parseInt } from 'lodash'
import { linearSeekPast } from './LinearSeek.ts'
import { DeckCursor, Decks, DEFAULT_DECK, deckItems, deckGet } from './Decks.ts'
import { Synth, unlockAudio } from './Synth.tsx'
import SheetOSMD from './SheetOSMD.tsx'
import TypeField, { Typing } from './Typer.tsx'
import { ErrorBoundary } from 'react-error-boundary'
import {
  Args, Metro, RState, RStateV6, RStateV7, RecalcDeps, TimerCommand,
  defaultBpm, defaultState,
  deckPath, hasSubdeck, liveSubdeckName, migrateV5, migrateV6, migrateV7, migrateV8, migrateV9, reduceLoadDrive, reduceOpenPicker, reduceLoadSession, reduceDeleteSession, resolveDecks, reduceRefresh, reduceNewText, itemMetroAccents, itemMetroTones, itemSkipped, reduceMetro, reduceMetroClick, reducePopOne, reducePopTo, reduceRecalc, reduceSpawn, reduceCleanSubdeck, reduceEnterSubdeck, reduceInsertItem, reduceTimer,
} from './RandomizeState.ts'
import { SpawnMode, isSpawnable } from './RandomizeDecks.ts'
import { findNextSubstitution, nextAction, parseNextSteps } from './RandomizeNext.ts'
import { useWipe } from './SwipeHandlers.tsx'
import { CardMenu, ReviewTable } from './CardOverlay.tsx'
import { burstEmojiNotif } from './Burst.tsx'
import { DrivePicker } from './DrivePicker.tsx'
import { DriveFile, fetchFileText } from '../lib/GoogleDrive.ts'
import { deviceReplica, tick } from './Clock.ts'
import { useSync } from './RandomizeSync.ts'

function memoryFromString(mem?: string) {
  return (mem && mapParse(mem)) || makeEmptyMemory()
}

function findCardFromMemory(memory?: string, item?: UserItem): CardData | null {
  return findCard(memoryFromString(memory), item?.key || '')
}

// The two one-off insert commands: each evaluates a single DSL line and drops
// the resulting item in right after the cursor. The `Foo: [...]` label is plain
// text; `[...]` interpolates the command's result — the same syntax the editor
// uses.
const INSERT_LETTERS = 'Letters: [letterKeys()]'
// click `mode` to switch the key set; the keys reshuffle on every ⏩
const INSERT_KEYS = 'Keys: [s(`maj min minmaj`)]mode:show-1:inline:nonrotated [keysOf(fields.mode.at(0))]keys:computed'

function Randomize(controls: any): JSX.Element {
  const { setState, advanceRef } = controls

  const [switcherOpen, setSwitcherOpen] = useState(false)
  // Clicking the sheet swaps the whole UI for the slim sheet view.
  const [sheetFocus, setSheetFocus] = useState(false)
  // Bumped by 🔄 so the typer starts over even when the re-roll keeps its text.
  const [typerRound, setTyperRound] = useState(0)
  // A long press opens the card menu; its reviews open the current card's
  // review table beside the items.
  const [menuOpen, setMenuOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)

  const state: RState = controls.state || defaultState // this is no longer possibly any, so there are a lot of question marks still scattered around
  const stateVersion = state && state.version || 0

  useEffect(() => {
    if (!controls.state) { setState((_: any) => defaultState); return }
    const at = tick({ replica: deviceReplica(), last: 0 })
    if (stateVersion == 5) setState((s: Parameters<typeof migrateV5>[0]) => migrateV9(migrateV8(migrateV7(migrateV6(migrateV5(s)))), at))
    else if (stateVersion == 6) setState((s: RStateV6) => migrateV9(migrateV8(migrateV7(migrateV6(s))), at))
    else if (stateVersion == 7) setState((s: RStateV7) => migrateV9(migrateV8(migrateV7(s)), at))
    else if (stateVersion == 8) setState((s: RState) => migrateV9(migrateV8(s), at))
    else if (stateVersion == 9) setState((s: RState) => migrateV9(s, at))
  }, [controls.state, stateVersion])

  useSync(controls.state, setState)

  // Memoized: fresh items every render would restart the synth's tone loop.
  const decks: Decks<UserItem> = React.useMemo(() => resolveDecks(state), [state?.session?.items, state?.session?.lines])

  const current: DeckCursor = state?.session?.current || [DEFAULT_DECK, 0]
  // The cursor's deck flattened out, plus the in-deck index — the rest of the
  // render code still works against a single flat list.
  const items: UserItem[] = deckItems(decks, current[0])
  const currentIndex: number = current[1]

  const cursorStack = state.session?.cursorStack
  const globalTimer = (cursorStack?.length != 0 ? deckGet(decks, cursorStack?.at(-1))?.timer : undefined) || state.session?.totalTimer
  const localTimer = deckGet(decks, current)?.timer
  const localTimerRef: RefObject<HTMLDivElement> = useRef<HTMLDivElement>(document.createElement("div"))
  const totalTimerRef: RefObject<HTMLDivElement> = useRef<HTMLDivElement>(document.createElement("div"))

  const inExecution: boolean = state?.execute === true
  const inPlanning: boolean = state?.execute !== true

  const hideDone = state?.hideDone !== false

  function renderTimerToRef(ref: RefObject<HTMLDivElement>, timer: Timer | undefined, type: 'local' | 'global') {
    ref.current && (ref.current.innerHTML = renderToString(timerContent(timer, type)))
  }

  function itemSeekExcluded(item: UserItem): boolean {
    return hideDone && itemSkipped(item)
  }

  useEffect(() => {
    if (state?.execute !== true) return () => { }
    const id = setInterval(() => { renderTimerToRef(totalTimerRef, globalTimer, 'global'); renderTimerToRef(localTimerRef, localTimer, 'local') }, 45.33)
    return () => clearInterval(id)
  }, [items, current[0], current[1], globalTimer, state?.execute])

  advanceRef.current = (advance: string | boolean, _event: any) => {
    const advanceDelta =
      advance == 'next'
        ? 1
        : advance == 'prev'
          ? -1 :
          advance ? 1 : 0

    if (advanceDelta == 0) return

    // if (Math.abs(advanceDelta) == 1 && current + 1 == items.length) recalc({ eval: true })
    if (Math.abs(advanceDelta) == 1) recalc({ advance: ['seek', advanceDelta] })
  }

  useEffect(() => {
    if (state?.session?.text && items.length == 0) recalc({ eval: true })
  }, [])

  useEffect(() => {
    if (state === null || items.length == 0) return () => { }
    if (inPlanning && localTimer?.kind !== 'stopped') modifyTimer('stop')
  }, [items.length && items || null, current[0], current[1], inExecution])

  // Thin wrappers over the pure reducers in RandomizeState: bind setState and
  // inject the bits the reducers need (bpm, now). All the actual state logic —
  // and its tests — live in that module.
  function depsOf(s: RState | undefined): RecalcDeps {
    return { hideDone: s?.hideDone, bpm: s?.metro?.bpm || defaultBpm, now: Date.now() }
  }

  function recalc(a: Args) {
    setState((s: RState | undefined) => reduceRecalc(s, a, depsOf(s)))
  }

  function modifyTimer(commandIn: TimerCommand, target: null | 'local' = null) {
    setState((s: RState | undefined) => reduceTimer(s, commandIn, target, Date.now()))
  }

  function toggleCountTotal() {
    setState((s: RState | undefined) => s && { ...s, countTotal: !s.countTotal })
  }

  function spawn(mode: SpawnMode) {
    setState((s: RState | undefined) => reduceSpawn(s, mode, Date.now()))
  }

  function popOut() {
    setState((s: RState | undefined) => reducePopOne(s, Date.now()))
  }

  function cleanSubdeck(item: UserItem) {
    setState((s: RState | undefined) => reduceCleanSubdeck(s, item))
  }

  function enterSubdeck(item: UserItem) {
    setState((s: RState | undefined) => reduceEnterSubdeck(s, item, Date.now()))
  }

  function insertItem(dsl: string) {
    setState((s: RState | undefined) => reduceInsertItem(s, dsl, Date.now()))
  }

  function metroClick() {
    setState((s: RState | undefined) => reduceMetroClick(s)[0])

    const action = nextAction(items[currentIndex])
    if (action === 'f') recalc({ item: { regenerate: 'next' } })
    if (action === 'r') reroll()
  }

  function reroll() {
    setTyperRound(r => r + 1)
    recalc({ item: { regenerate: 'new' } })
  }

  function newText(text: string) {
    setState((s: RState | undefined) => reduceNewText(s, text, depsOf(s)))
  }

  function openPicker() {
    setState((s: RState | undefined) => reduceOpenPicker(s, depsOf(s)))
  }

  // The picker's buttons: covered tags named after what they do, carrying the
  // session's key as their value.
  function sessionAction(action: string, key: string): boolean {
    if (action === 'load') setState((s: RState | undefined) => reduceLoadSession(s, key, Date.now()))
    else if (action === 'delete') confirm(`delete session ${key}?`) && setState((s: RState | undefined) => reduceDeleteSession(s, key, depsOf(s)))
    else return false
    return true
  }

  // The `?load=` path leaves the timer stopped on purpose: it waits for user's
  // input to unblock audio.
  function loadFromDrive(text: string, file: DriveFile, autoLoad?: boolean) {
    setState((s: RState | undefined) => reduceLoadDrive(s, text, file, depsOf(s), autoLoad))
  }

  // Reload the items without resetting progress: from Drive when the text came
  // from there, else from the editor.
  async function refreshItems() {
    try {
      const file = state?.driveFile
      const text = file ? await fetchFileText(file.id, file.mimeType) : state?.session?.text || ''
      setState((s: RState | undefined) => reduceRefresh(s, text, Date.now()))
    } catch (e) {
      alert(`reload failed: ${e instanceof Error ? e.message : e}`)
    }
  }

  function popToLevel(level: number) {
    setState((s: RState | undefined) => reducePopTo(s, level, Date.now()))
  }

  // UI

  function timerContent(timer: Timer | undefined, type: 'local' | 'global'): string {
    const format: (a: number) => string = type == 'local' ? ms : hm_ms
    const formatted = (timer: Timer) => padRight(format(timerLength(timer, Date.now())), 10, ' ')
    return (timer && (formatted(timer))) || ''
  }

  function planningControlButtons(): JSX.Element {
    return <>
      { /* <a className="pr-3 select-none" style={state?.nextMemory ? {} : { opacity: '50%' }} onClick={() => recalc({ save: true })}>💾</a> */}
      <a className="pr-3 select-none" onClick={() => recalc({ eval: true, })}>🔄</a>
      <a className="pr-3 select-none" title={state?.driveFile ? `reload ${state.driveFile.name}, keeping progress` : 'reload items, keeping progress'} onClick={() => refreshItems()}>♻️</a>
      <a className="pr-3 select-none" onClick={() => confirm('delete?') && (recalc({ eval: true, contents: '', execute: false }), setState((s: RState | undefined) => s && { ...s, driveFile: undefined }))}>❌{/* right now this breaks history of textarea */}</a>
      <DrivePicker
        onLoad={(text, file) => loadFromDrive(text, file)}
        onAutoLoad={(text, file) => loadFromDrive(text, file, true)}
        onImages={images => setState((s: RState | undefined) => s && { ...s, images })}
      />

      <span className="pr-3">
        {items.length ? <>{items.length} items</> : <></>}
      </span>
    </>
  }

  function executionControlButtons(): JSX.Element {
    const nested = (state?.session?.cursorStack?.length || 0) > 0
    return <>
      <a className="pr-3 select-none" style={{ opacity: hideDone ? '0.5' : '1' }} onClick={() => recalc({ hideDone: !hideDone, })}>👁️</a>
      <a className="pr-3 microbreak-button select-none" onClick={e => microBreakTransparencyControl(e)}>🅱️</a>
      <a className="pr-3 metro-button select-none" onClick={_ => metroState({ opened: !metro.opened })}>🥁</a>
      <a className="pr-3" onClick={event => advanceRef.current('prev', event)}>⬅️</a>
      <a className="pr-3" onClick={event => advanceRef.current('next', event)}>➡️</a>
      {nested && <a className="pr-3 select-none" title="leave deck, go back" onClick={_ => popOut()}>🔙</a>}
    </>
  }

  // The whole stored `programState`: what `localStorage.setItem('programState', …)` takes back.
  function copyState() {
    navigator.clipboard.writeText(localStorage.getItem('programState') || '')
      .then(() => burstEmojiNotif('📋'), e => { console.warn('copy failed', e); burstEmojiNotif('❌') })
  }

  // Program switcher, ported from the old App sidebar. Its toggle and panel are
  // position:fixed, so it renders at the top of the element. The panel hosts the
  // one-off insert commands.
  function programSwitcher(): JSX.Element {
    return <>
      <a className="sidebar-toggle select-none" title="switch program" onClick={_ => setSwitcherOpen(o => !o)}>{switcherOpen ? '✕' : '☰'}</a>
      <div className={`sidebar ${switcherOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-item select-none" title="pick a session" onClick={_ => { openPicker(); setSwitcherOpen(false) }}>🗂️ sessions</div>
        <div className="sidebar-item select-none" title="insert letters item after cursor" onClick={_ => { insertItem(INSERT_LETTERS); setSwitcherOpen(false) }}>🔤 letters</div>
        <div className="sidebar-item select-none" title="insert keys item after cursor" onClick={_ => { insertItem(INSERT_KEYS); setSwitcherOpen(false) }}>🎹 keys</div>
        <div className="sidebar-item select-none" title="copy the stored state, as localStorage holds it" onClick={_ => { copyState(); setSwitcherOpen(false) }}>📋 copy state</div>
        <div className="sidebar-version select-none" title="build version">{__BUILD_HASH__}</div>
      </div>
    </>
  }

  // Breadcrumb of the deck path; each crumb but the last pops back to its level.
  function breadcrumb(): JSX.Element | null {
    const path = deckPath(state)
    if (path.length <= 1) return null // top level — nothing to show
    return <div className="w-full px-3 pt-1 text-xs text-center text-black select-none">
      {path.map((deck: string, i) => {
        const isLast = i === path.length - 1
        return <span key={i}>
          {i > 0 && <span className="px-1">▸</span>}
          <span className={isLast ? '' : 'cursor-pointer'} onClick={_ => !isLast && popToLevel(i)}>{deck}</span>
        </span>
      })}
    </div>
  }

  function editor(): JSX.Element {
    const lines = items.map(rl => rl.contents).join('\n')

    return <div className={"w-full flex flex-row selection:red text-sm flex-grow"}>
      <div className="grow p-[10px]">
        <textarea className="block w-full h-full p-[5px] border" cols={130} onChange={e => newText(e.target.value)} value={state?.session?.text}></textarea>
      </div>

      <div className="grow p-[10px]">
        <textarea className="block w-full h-full p-[5px] border font-mono" cols={130} value={lines} readOnly></textarea>
      </div>
    </div>
  }

  function itemStyle(item: UserItem, index: number): React.CSSProperties {
    const card = findCardFromMemory(state.memory, item)
    const color =
      index == currentIndex ? undefined
        : item.done && hoursBetweenNow(card?.reviewed) > 12 ? 'red'
          : item.done ? '#4caf50'
            : timerLength(item.timer || null, Date.now()) >= 180 ? 'orange'
              : '#bbb'
    return {
      ...(color && { color })
    }
  }

  function renderContentWithTags(item: RenderLine, isCurrent: boolean) {
    const [contentTags, lookupTag] = renderLineContentWithTags(item)
    return <>
      {
        contentTags.map((ct: ContentOrTag, idx: number) => {
          const tag = ct[0] == 'tag'
          const string = ct[0] == 'string'

          const subst = tag ? (lookupTag.get(ct[1]) as Substitution) : undefined
          const cutSemi = subst ? isCutSemi(subst) : false
          const interpolate = tag && interpolateSubtToString(subst!.contents, cutSemi, maxLen(subst!, 50)) || ''
          const cover = subst ? coverLabel(subst) : null

          const content = string ? ct[1] : cover !== null ? `[${cover}]` : interpolate
          const recalcF = () => recalc({ item: { 'regenerate': 'next', 'regenerateKey': ct[1] } })
          const clickTag = () => (state.session?.picker && subst?.tag && sessionAction(subst.tag, String(subst.contents[0]))) || recalcF()

          if (tag && !isCurrent) return null

          // An empty block, not a `<br>`: after a block tag a `<br>` adds a blank line.
          if (tag && isLineBreak(subst!)) return <div key={idx} />

          // `hide` feeds the sheet/image displays without printing the value.
          if (tag && isHidden(subst!)) return null
          const TagName = string || (subst && isInline(subst)) ? 'span' : 'div'
          const fontFamily = subst && monospace(subst) ? { fontFamily: 'monospace' } : {}
          const fontSize = isCurrent ? string ? '2rem' : '1.5rem' : ''

          // `link` turns each value into its own link; the brackets around them
          // still rotate the field. Covered fields keep their label.
          const links = tag && cover === null && isLink(subst!) && subst!.contents.filter(v => v.length > 0)
          const linked = links && <>[{links.map((v, i) => {
            const href = linkHref(v)
            const text = v.length > maxLen(subst!, 50) ? `${v.slice(0, maxLen(subst!, 50))}...` : v
            return <React.Fragment key={i}>
              {i > 0 && ' '}
              {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline" onClick={e => e.stopPropagation()}>{text}</a> : text}
            </React.Fragment>
          })}]</>

          return (string ? content.length > 0 : interpolate.length > 2) && <TagName key={idx} onClick={_ => tag && clickTag()} style={{ fontSize, ...fontFamily }} >
            {linked || content}
          </TagName>
        })
      }
    </>
  }

  function itemRender(): JSX.Element {
    const shownItems: [UserItem, number][] = [-1, 0, 1].flatMap(delta => {
      const found = linearSeekPast(items, currentIndex, delta, itemSeekExcluded, 0, Math.abs(delta))
        .slice(0, delta == 0 ? 1 : Math.abs(delta * 2))
        .map(idx => [items[idx], idx] satisfies [UserItem, number])

      return delta == -1 ? found.reverse() : found
    })

    items.length > 0 && shownItems.length == 0 && shownItems.push([items[currentIndex], currentIndex])

    return <>
      {shownItems.map(([item, index]) => {
        const isCurrent = index == currentIndex
        const showReeval = isCurrent && (items[currentIndex]?.source?.interpols?.length || 0) > 0
        const deckName = isCurrent ? liveSubdeckName(state, item) : null
        // Hidden or empty tags leave nothing on screen to spawn a subdeck from.
        const visibleTags = (item.source?.substitutions || []).some(s => !isHidden(s) && interpolateSubtToStringPlain(s.contents).length > 0)
        const showEnter = isCurrent && hasSubdeck(state, item)
        const showSpawn = isCurrent && visibleTags && isSpawnable(item) && !deckName
        const showCheckmark = isCurrent && itemSeekExcluded(item)

        let wipeHandlers = useWipe({
          E: [{ icon: '✅', run: itemReview }, { icon: '🧠', run: itemReviewFsrs }],
          W: [{ icon: '📚', run: itemSuspend }, { icon: '🚫', run: itemBan }],
          N: { icon: '🌟', run: itemSurface },
          S: [{ icon: '✘', run: itemBury }, { icon: '🔚', run: itemToLast }],
        }, { onHold: () => setMenuOpen(true) })
        wipeHandlers.style = { ...wipeHandlers.style, ...itemStyle(item, index) }

        return <div key={index} className={`w-full text-center text-wrap rendered-item ${isCurrent ? 'current-item' : ''}`} onClick={_ => recalc({ advance: ['set', index] })} {...wipeHandlers}>
          {
            showCheckmark ? <>✅</> : <>
              {renderContentWithTags(item, isCurrent)}
              {showReeval && <a className="pl-3 select-none" onClick={reroll}>🔄</a>}
              {showReeval && <a className="pl-3 select-none" onClick={() => recalc({ item: { regenerate: 'next' } })}>⏩</a>}
              {showSpawn && <a className="pl-3 select-none" title="spawn zipped deck" onClick={e => { e.stopPropagation(); spawn('zip') }}>⛓️</a>}
              {showSpawn && <a className="pl-3 select-none" title="spawn cartesian deck" onClick={e => { e.stopPropagation(); spawn('cartesian') }}>🧬</a>}
              {showEnter && <a className="pl-3 select-none" title="enter subdeck" onClick={e => { e.stopPropagation(); enterSubdeck(item) }}>📂</a>}
              {deckName && <a className="pl-3 select-none" title="clean this subdeck" onClick={e => { e.stopPropagation(); cleanSubdeck(item) }}>🧹</a>}
            </>
          }
        </div>
      })}
    </>
  }

  function microBreakTransparencyControl(e: React.MouseEvent<HTMLAnchorElement>) {
    const breakMin = 10000
    const breakMax = 15000

    const elem = e.currentTarget
    const animKey = `${parseInt(elem.dataset.animationKey || '0') + 1}`
    elem.dataset.animationKey = animKey
    const timeout = 50

    const nextFrame = (key: string, start: number) => {
      const now = Date.now()
      const progress = clamp((now - start - breakMin) / (breakMax - breakMin), 0, 1)
      const opacity = Math.pow(progress, 1.6) // ease-in

      if (!(elem.dataset.animationKey == key && opacity < 1)) return metroState({ volume: 0 })

      elem.style.opacity = `${Math.round(opacity * 100)}%`

      // const cutoff = breakMin / breakMax
      const volume = -100 * (1 - progress)
      metroState({ volume: volume })

      setTimeout(() => nextFrame(key, start), timeout)
    }
    setTimeout(() => nextFrame(animKey, Date.now()), timeout)
  }

  function metroState(diff: Metro) {
    setState((sIn: RState | undefined) => {
      const next = reduceMetro(sIn, diff)
      return diff.timer ? reduceTimer(next, diff.timer, null, Date.now()) : next
    })
  }

  function itemReview() {
    recalc({ item: { reviewed: true, done: true, bury: false } })
  }

  // A key has no swipe to burst the ✅ on, so it bursts here. A finished
  // typing passage also records its speed and typing time on the card.
  function itemReviewBurst(typing: Typing | null = null) {
    burstEmojiNotif('✅')
    recalc({ item: { reviewed: true, done: true, bury: false, ...(typing && { typing }) } })
  }

  // A review that also opts the card into FSRS scheduling. Only the opt-in
  // asks first; once on FSRS it's just a review.
  function itemReviewFsrs() {
    if (!findCardFromMemory(state.memory, items[currentIndex])?.fsrs && !confirm('advance this card to FSRS?')) return false
    recalc({ item: { reviewed: true, done: true, bury: false, fsrs: true } })
  }

  function itemBury() {
    recalc({ item: { reviewed: false, done: false, bury: true } })
  }

  function itemSuspend() {
    recalc({ item: { reviewed: false, done: true, bury: false } })
  }

  function itemBan() {
    if (!confirm('ban this card?')) return false
    recalc({ item: { done: true, ban: true } })
  }

  function itemToLast() {
    recalc({ item: { last: true } })
  }

  function itemSurface() {
    recalc({ item: { unreview: true, done: false, ban: false } })
  }

  function reviewStats(): JSX.Element {
    // probably unit-tests use these
    const timerControls = <>
      <span onClick={() => { unlockAudio(); modifyTimer(localTimer?.running ? 'stop' : 'start') }} className="pb-3 px-2 select-none">{localTimer?.running ? '⏸️' : '▶️'}</span>
      <span onClick={() => modifyTimer('restart', 'local')} className="pb-3 px-2 select-none">🔄</span>
      <span onClick={() => modifyTimer('subtract-and-restart')} className="pb-3 px-2 select-none">⏪</span>
    </>

    // unit-tests still use these
    const reviewControls = <>
      <a className="pr-4 select-none" onClick={() => itemReview()}>✅</a>
      <a className="pr-4 select-none" onClick={() => itemBury()}>✘</a>
      <a className="pr-4 select-none" onClick={() => itemSuspend()}>📚</a>
      <a className="pr-4 select-none" onClick={() => itemSurface()}>🌟</a>
    </>

    const currentMap = items.flatMap((i, ith) => itemSkipped(i) ? [] : [ith]).map((ith, jth) => [ith, jth])
    const shownItemNr = Object.fromEntries(currentMap)[currentIndex]
    const currentItemNr = 1 + (hideDone ? shownItemNr : currentIndex)
    const undoneCount = currentMap.length

    const countTotal = state?.countTotal === true
    const denominator = countTotal ? items.length : undoneCount
    const itemCounter = <span className="cursor-pointer select-none" onClick={toggleCountTotal} title={countTotal ? 'total items' : 'remaining items'}>
      {currentItemNr || '-'}/{denominator}
    </span>

    let timerLock: number | undefined
    // Any registered swipe clears the lock, so mouseup doesn't also toggle the timer.
    const unlocked = (f: () => void = () => { }) => ({ run: () => { timerLock = undefined; f() } })
    const timerWipe = useWipe({
      W: unlocked(() => modifyTimer('subtract-and-restart')),
      N: unlocked(() => modifyTimer('restart', 'local')),
      E: unlocked(),
      S: unlocked(),
    })
    const localTimerMouseUp: MouseEventHandler<HTMLDivElement> = (_) => {
      if (timerLock != undefined) { unlockAudio(); modifyTimer(localTimer?.running ? 'stop' : 'start') }
    }

    return <div className="w-full pb-2 text-center font-mono">
      <div className="flex flex-row justify-center pt-2">
        <div className="px-4 w-[7em] text-[#888]" ref={totalTimerRef}></div>
        <div className="px-2 w-[7em] text-center" {...timerWipe} onMouseDown={_ => { timerLock = Math.random() }} onMouseUp={localTimerMouseUp} ref={localTimerRef}></div>
        <div className="px-4 w-[7em] text-[#888] text-right">{itemCounter}</div>
      </div>

      {/* streamlined away */}
      <div className="flex flex-row justify-center pt-2 hidden">
        <div className="text-left px-5 hidden">{reviewControls}</div>
        <div className="text-right px-5 hidden">{timerControls}</div>
      </div>
    </div>
  }

  const metro: Metro = state?.metro || { opened: true, bpm: defaultBpm }
  const metroBpm: number = metro.bpm || defaultBpm

  // Memoized on the item, not the parsed array: a fresh array every render
  // would restart the synth's tone loop each time anything else changed.
  const metroTones = React.useMemo(
    () => itemMetroTones(items[currentIndex]),
    [items[currentIndex]]
  )
  // Same reason: a fresh array would restart the bar on every render.
  const metroAccents = React.useMemo(
    () => itemMetroAccents(items[currentIndex]),
    [items[currentIndex]]
  )

  const ticking = !!globalTimer?.running
  const metroPower = !!(ticking && metro.power)
  const driven = parseNextSteps(findNextSubstitution(items[currentIndex]?.source?.substitutions)?.contents || []).length > 0
  const audible = ticking && (metroPower || metroTones.length > 0)

  const delinearize = (n: number, low: number, high: number) => (1 - Math.sqrt(1 - (n / 1000))) * (high - low) + low
  const linearize = (n: number, low: number, high: number) => (1 - Math.pow(1 - (n - low) / (high - low), 2)) * 1000

  function metroUI() {
    return <div className="w-full top-0 left-0 p-3 shrink-0 font-mono">
      <div className="text-center">
        <div className="leading-[0]"><input type="range" className="w-[80%]" value={linearize(metroBpm, 20, 500)} onChange={e => metroState({ bpm: delinearize(parseInt(e.target.value), 20, 500) })} min={1} max={1000} /></div>
        <div>
          <span className="p-[1px]" onClick={_ => metroState({ bpm: metroBpm - 1 })}>-1</span>
          <span className="p-[1px]" onClick={_ => metroState({ bpm: metroBpm - 5 })}>-5</span>
          <span className="p-[1px]" onClick={_ => metroState({ bpm: metroBpm * 0.5 })}>÷2</span>
          <span className="p-[1px]" onClick={_ => metroState({ bpm: metroBpm * 0.333333 })}>÷3</span>
          <span
            className="p-[2px] inline-block text-center w-[4em]"
            onClick={_ => { unlockAudio(); metroState({ power: ticking ? !metro.power : true, timer: ticking ? undefined : 'start' }) }}
            style={{ color: metroPower ? '#000' : '#aaa' }}
          >
            @{state?.metro?.bpm}
          </span>
          <span className="p-[2px]" onClick={_ => metroState({ bpm: metroBpm * 3 })}>3×</span>
          <span className="p-[2px]" onClick={_ => metroState({ bpm: metroBpm * 2 })}>2×</span>
          <span className="p-[2px]" onClick={_ => metroState({ bpm: metroBpm + 5 })}>5+</span>
          <span className="p-[2px]" onClick={_ => metroState({ bpm: metroBpm + 1 })}>1+</span>
        </div>
      </div>
    </div>
  }

  // Image block, sibling of sheetDisplay in the flex container. Every
  // substitution whose tag contains "image" (e.g. image, image1, image2)
  // contributes one image: take the first value in its contents list and
  // substring-match it against the loaded image filenames. Tags are sorted by
  // name so image1/image2/... display in a stable order.
  function imageDisplay(tags: Substitution[]) {
    const images = state?.images || []
    const matches = tags
      .filter((t): t is Substitution & { tag: string } => !!t.tag && t.tag.includes('image'))
      .sort((a, b) => a.tag.localeCompare(b.tag))
      .flatMap(t => {
        const needle = t.contents[0]
        if (!needle) return []
        const hit = images.find(([filename]) => filename.includes(needle))
        return hit ? [hit] : []
      })

    if (matches.length === 0) return null

    return <div className="flex flex-col items-center grow min-h-0">
      {matches.map(([filename, url], i) =>
        <img key={i} src={url} alt={filename} title={filename} className="flex-1 min-h-0 max-w-full object-contain" />
      )}
    </div>
  }

  // Typer block, sibling of sheetDisplay and sized like it: the first `type`-flagged field becomes
  // the passage. Keyed by the text and 🔄's round, so a re-roll always starts
  // the passage afresh. Typing starts the card's timer; Enter accepts the card
  // like ✅.
  function typeDisplay(tags: Substitution[]) {
    const typed = tags.find(isTyped)
    if (!typed) return null
    const text = interpolateSubtToStringPlain(typed.contents)
    const onStart = () => { if (!localTimer?.running) modifyTimer('start') }
    return <div className="flex flex-col justify-center grow min-h-0">
      <TypeField key={`${typerRound}:${text}`} text={text} onStart={onStart} onEnter={itemReviewBurst} />
    </div>
  }

  // `scale` picks a built-in generator, `sheet` carries serialized notation.
  function sheetDisplay(tags: Substitution[]) {
    const tagged = tags.filter(t => t.tag)
    if (!tagged.some(t => t.tag == 'sheet' || t.tag == 'scale')) return null

    // A `scale` param is a single word; `sheet` notation is the whole value.
    // `tones` is the metro's, not the engraver's — it must not land in params.
    const params = Object.fromEntries(tagged.filter(t => t.tag != 'tones').map(t => {
      const plain = interpolateSubtToStringPlain(t.contents)
      return [t.tag, t.tag == 'sheet' ? plain : plain.split(' ')[0]]
    }))

    return <div className="flex flex-col font-mono items-center grow min-h-0 overflow-y-auto cursor-pointer" onClick={_ => setSheetFocus(f => !f)}>
      <div className="w-full">
        <ErrorBoundary fallback={<>sheet rendering crash</>}>
          <SheetOSMD params={params} />
        </ErrorBoundary>
      </div>
    </div>
  }

  function slimUI(): JSX.Element {
    const item = items[currentIndex]
    return <div className="w-[100dvw] flex-grow flex flex-col select-none">
      <div className="w-full shrink-0 pt-2 text-center text-wrap rendered-item current-item">
        {item && renderContentWithTags(item, true)}
        <a className="pl-3" onClick={reroll}>🔄</a>
        <a className="pl-3" onClick={() => recalc({ item: { regenerate: 'next' } })}>⏩</a>
      </div>

      {sheetDisplay(item?.source?.substitutions || [])}
    </div>
  }

  function fullUI(): JSX.Element {
    return <>
      {inExecution && programSwitcher()}

      <div className="w-full" style={{ padding: "10px 0 0 10px" }}>
        <a className="pr-3 select-none" onClick={() => { unlockAudio(); recalc({ execute: !inExecution }); !inExecution && modifyTimer('start') }}>{state?.execute ? '↩️' : '▶️'}</a>
        {inPlanning && planningControlButtons()}
        {inExecution && executionControlButtons()}
      </div>

      {inPlanning && editor()}

      {inExecution &&
        <div className={"w-[100dvw] flex-grow flex flex-col"}>
          {reviewStats()}
          {breadcrumb()}

          <ErrorBoundary fallback={<>item render crash</>}>
            <div className="relative w-full flex flex-col flex-grow min-h-0 select-none">
              <div className="flex-1 content-center">
                {itemRender()}
              </div>

              {tableOpen && <ReviewTable card={findCardFromMemory(state.memory, items[currentIndex])} onClose={() => setTableOpen(false)} />}

              {sheetDisplay(items[currentIndex]?.source?.substitutions || [])}

              {imageDisplay(items[currentIndex]?.source?.substitutions || [])}

              {typeDisplay(items[currentIndex]?.source?.substitutions || [])}

              {metro.opened && metroUI()}
            </div>
          </ErrorBoundary>
        </div>
      }
    </>
  }

  return (
    <>
      {inExecution && sheetFocus ? slimUI() : fullUI()}
      {menuOpen && <CardMenu onReviews={() => { setTableOpen(true); setMenuOpen(false) }} onClose={() => setMenuOpen(false)} />}
      {audible && <Synth bpm={metroBpm} volume={metro.volume || 0} tones={metroTones} accents={metroAccents} click={metroPower} onClick={driven && metroPower ? metroClick : undefined} />}
    </>
  )
}

export default Randomize

// gen_tracker_id() { pwgen 4 1 | tr -d '\n' | tr 'a-z' 'A-Z' | xclip; }

// TODO: ad-hoc scheduling: interval practice: with the CardOverlay menu, add a button to set it on a schedule that jumps to that task temporarily
// TODO: navi: make items that are pointers to items inside of decks (VL › Major)

// =====================

// TODO: state: make a zod of the state, so we have explicit structures to show what the state is made out of
// TODO: ToneLib: minor keys, redo altered key acceptance test with the correct roots (should be enabled through ModalKeys and string repr.)
// TODO: subdecks: allow just a list of RenderLines in the tag to spawn a subdeck
// TODO: blocks: code for decorating the tasks
// TODO: keys: add bangs + errors to make sure that the pointers reference (7RZH)
// TODO: parametrization: allow multiple tag output [Tag] from a single tag
// TODO: utils: combinatorial/sampling syntax with distribution control (for shuffled distinct unions)
//              e.g. (GDAE)*2 (GD DA AE)*2 (G/D D/G D/A A/D A/E E/A)
//              e.g. [GDAE [GD AE] perm2([GD DA AE])] equal probability within the same level of brackets

// TODO: scheduling: queue: pick after every card, because otherwise suspending inside of a zipScheduleBlocks is weird
// TODO: subdecks: blocks should take variables
// TODO: subdecks: key prefixes should be shown in the ui
// TODO: open: subdecks: if subdecks were a function, you couldn't update existing items any more. impact? (A: only top level items matter, everything dynamic has to be refreshed)
// TODO: scheduling: scheduleBlocks: inline if there's just a single card

// ======================

// TODO: scales: shifting patterns depending on the specific scale (which mode, which finger starts on, shift length can be 6, 7 or 8)
// TODO: parametrization: some params should not be taken into account when generating subdecks (through tags or UI clicks or subsets)

// TODO: execution: hide nonreviewed (timeout?), make them scrollable
// TODO: execution: missing items after latest seek changes
// TODO: execution: swipe actions on the item to hide the stack
// TODO: execution: param rotations take stuff out (what to do in case there are multiple params, then it's slightly weird)

// TODO: swipe: add diagonal directions to make it more cancellable, + more minimal distance
// TODO: review: accumulate review time in card
// TODO: review: mark cards as in poor execution capability
// TODO: execution: track reviews/freshness, leverage for scheduling
// TODO: review: hierarchical dropping (droping respects items with an equal or -1 drop count)

// TODO: metro: subdecks should use the bpm from the top card, if it's not defined yet
// TODO: metro: subdecks should be able to start fresh metro times

// ---

// TODO: paramtrz: use the scheduler in interpolations mode (fw button = review)
// TODO: paramtrz: spawning params: column subsets, subset per column
// TODO: paramtrz: sample hyperspace (pretty unlikely to be done, requires order of items, are the tails sown together?)
// TODO: review: conundrum: if you zip cards, you don't generate the full space, you can't problematic cards bump in front of the queue

// TODO: paramtrz: either hierarchical or multiple keys

// TODO: content: anki flashcards for all interval pairs between strings or within a string (q: two notes, a: how many semitones apart if projected on to the same string)
// TODO: blocks: syntax to enforce tags on all itesm

// TODO: backlog: state: use a CRDT-storage server
// TODO: backlog: state: check if I can read anki database locally
// TODO: backlog: metronome: power status is false on start unless permissions are correct
// TODO: backlog: metronome: tap to get rhythm
// TODO: backlog: interpret: make sure that eval gets a new scope, not window, so it could be wiped between rerandomization (comlink)
// TODO: backlog: scheduling: give "gas" to tasks, so they get temporarily bumped (solved by "bury" button and dynamic scheduling by date)

// TODO: closed: execution: rerandomizeable blocks (can't imagine a way to achieve this, but try thinking of a good usecase first)
// TODO: closed: how to balance random exposition with integration cards (subdecks may help) (a: just use interpolations as exposition starting points, problem solved)
