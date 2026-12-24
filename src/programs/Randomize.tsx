import { renderToString } from 'react-dom/server'
import React, { JSX, MouseEventHandler, RefObject, useEffect, useRef, useState } from 'react'

import { interpolateSubtToStringPlain } from './RandomizeLang.js'
import { hasButtons, hasFold, isTyped, Substitution } from './RandomizeLangTypes.js'
import { UserItem, findBans, findCard } from './RandomizeTypes.js'
import { quotaSummary } from './RandomizeQuota.ts'
import { Timer, padRight, timerLength, hm_ms, ms } from './Timers.ts'

import { parseInt } from 'lodash'
import { DeckCursor, Decks, DEFAULT_DECK, deckItems, deckGet } from './Decks.ts'
import { Synth, breakProgress, unlockAudio } from './Synth.tsx'
import { ChordChart } from './ChordChart.tsx'
import { stretchProgression, wholeRange, type BackingRange, type ChordAt } from '../lib/Backing.ts'
import SheetOSMD from './SheetOSMD.tsx'
import TypeField, { Typing } from './Typer.tsx'
import { ErrorBoundary } from 'react-error-boundary'
import {
  Args, Metro, RState, RStateV6, RStateV7, RecalcDeps, TimerCommand,
  defaultBpm, defaultState,
  deckPath, driveFileOf, hasSubdeck, liveSubdeckName, migrateV5, migrateV6, migrateV7, migrateV8, migrateV9, reduceLoadDrive, reduceNotes, reduceOpenPicker, reduceLoadSession, reduceDeleteSession, resolveDecks, reduceRefresh, reduceNewText, itemMetroAccents, itemMetroChords, itemMetroTones, itemSkipped, reduceMetro, reduceMetroClick, reducePopOne, reducePopTo, reduceRecalc, reduceSpawn, reduceCleanSubdeck, reduceEnterSubdeck, reduceAppendToCurrent, reduceTimer, sessionName,
} from './RandomizeState.ts'
import { SpawnMode } from './RandomizeDecks.ts'
import { findNextSubstitution, nextAction, parseNextSteps } from './RandomizeNext.ts'
import { useWipe } from './SwipeHandlers.tsx'
import { CurrentSubdeck, ItemContent, ItemHandlers, ItemList, findCardFromMemory, memoryFromString } from './RandomizeItems.tsx'
import { CardMenu, NotesEditor, NotesPane, ReviewTable } from './CardOverlay.tsx'
import { burstEmojiNotif } from './Burst.tsx'
import { DrivePicker } from './DrivePicker.tsx'
import { DriveFile, fetchFileText } from '../lib/GoogleDrive.ts'
import { deviceReplica, tick } from './Clock.ts'
import { useSync } from './RandomizeSync.ts'
import { signInError, useProfile, useSyncKey } from './Account.ts'
import { signIn, signOut } from '../lib/SyncServer.ts'
import { useSessionParam } from './SessionParam.ts'

// appended to the current card, on a line of its own
const APPEND_KEY_CHOICE = '#br [keyChoice()]'

function Randomize(controls: any): JSX.Element {
  const { setState, advanceRef } = controls

  // Opened on coming back from a failed sign-in, to say why.
  const [switcherOpen, setSwitcherOpen] = useState(!!signInError)
  const signedIn = !!useSyncKey()
  const profile = useProfile()
  // Clicking the sheet, or the chart's ⛶, swaps the whole UI for the slim view.
  const [sheetFocus, setSheetFocus] = useState(false)
  // The item's panels are the sheet, the chord chart and the images below the
  // items list. 🎯 narrows the list to the current item, leaving them the room.
  const [currentOnly, setCurrentOnly] = useState(false)
  // Bumped by 🔄 so the typer starts over even when the re-roll keeps its text.
  const [typerRound, setTyperRound] = useState(0)
  // A long press opens the card menu; its reviews open the current card's
  // review table beside the items.
  const [menuOpen, setMenuOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  // The current card's notes: the menu's notes opens the editor, in place of
  // the items and their panels, on the card it was opened on; ✏️ opens them
  // in a pane under the items.
  const [notesOpen, setNotesOpen] = useState<{ edit: string } | 'pane' | null>(null)
  // When the running microbreak began, null outside one.
  const [breakStart, setBreakStart] = useState<number | null>(null)
  const breakKey = useRef(0)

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

  // After the eval above, which would start the session it opens over.
  useSessionParam(state, setState)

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

  function appendToCurrent(dsl: string) {
    setState((s: RState | undefined) => reduceAppendToCurrent(s, dsl))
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

  const driveFile = driveFileOf(state)
  // Named after a Drive file that isn't known: nothing to reload from.
  const canRefresh = !!driveFile || !sessionName(state)

  // Reload the items without resetting progress: from Drive when the text came
  // from there, else from the editor.
  async function refreshItems() {
    if (!canRefresh) return
    try {
      const file = driveFile
      const text = file ? await fetchFileText(file.id, file.mimeType) : state?.session?.text || ''
      // The session may have been switched during the download.
      setState((s: RState | undefined) => s && driveFileOf(s)?.id !== file?.id ? s : reduceRefresh(s, text, Date.now()))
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
      { /* <a className="pr-[0.6075rem] select-none" style={state?.nextMemory ? {} : { opacity: '50%' }} onClick={() => recalc({ save: true })}>💾</a> */}
      <a className="pr-[0.6075rem] select-none" onClick={() => recalc({ eval: true, })}>🔄</a>
      <a className="pr-[0.6075rem] select-none" style={{ opacity: canRefresh ? '1' : '0.5' }} title={driveFile ? `reload ${driveFile.name}, keeping progress` : canRefresh ? 'reload items, keeping progress' : 'no Drive file known for this session: load it with 📁'} onClick={() => refreshItems()}>♻️</a>
      <a className="pr-[0.6075rem] select-none" onClick={() => confirm('delete?') && (recalc({ eval: true, contents: '', execute: false }), setState((s: RState | undefined) => s && { ...s, driveFile: undefined }))}>❌{/* right now this breaks history of textarea */}</a>
      <DrivePicker
        onLoad={(text, file) => loadFromDrive(text, file)}
        onAutoLoad={(text, file) => loadFromDrive(text, file, true)}
        onImages={images => setState((s: RState | undefined) => s && { ...s, images })}
      />

      <span className="pr-[0.6075rem]">
        {items.length ? <>{items.length} items</> : <></>}
      </span>
    </>
  }

  function executionControlButtons(): JSX.Element {
    const nested = (state?.session?.cursorStack?.length || 0) > 0
    return <>
      <a className="pr-[0.6075rem] select-none" style={{ opacity: hideDone ? '0.5' : '1' }} onClick={() => recalc({ hideDone: !hideDone, })}>👁️</a>
      <a className="pr-[0.6075rem] metro-button select-none" onClick={_ => metroState({ opened: !metro.opened })}>🥁</a>
      {nested && <a className="pr-[0.6075rem] select-none" title="leave deck, go back" onClick={_ => popOut()}>🔙</a>}
    </>
  }

  // Centred in the control row, between the left buttons and an empty right side.
  function executionCenterButtons(): JSX.Element {
    return <div className="flex gap-[0.6075rem]">
      <a className="select-none" title="only the current item, more room for the panels" style={{ opacity: currentOnly ? '1' : '0.5' }} onClick={() => setCurrentOnly(c => !c)}>🎯</a>
      <a onClick={event => advanceRef.current('prev', event)}>⬅️</a>
      <a onClick={event => advanceRef.current('next', event)}>➡️</a>
      <a className="microbreak-button select-none" onClick={e => microBreakTransparencyControl(e)}>🅱️</a>
    </div>
  }

  // The whole stored `programState`: what `localStorage.setItem('programState', …)` takes back.
  function copyState() {
    navigator.clipboard.writeText(localStorage.getItem('programState') || '')
      .then(() => burstEmojiNotif('📋'), e => { console.warn('copy failed', e); burstEmojiNotif('❌') })
  }

  // The sidebar, ported from the old App program switcher: the profile, and the
  // one-off commands. Its toggle and panel are position:fixed, so it renders at
  // the top of the element.
  // The sidebar's toggle, at the toolbar's right end: the profile's picture (or
  // initial), 👤 when signed out. It stays above the open sidebar so it closes it too.
  function sidebarToggle(): JSX.Element {
    const close = <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
      <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
    return <a className="sidebar-toggle select-none justify-self-end" title={profile?.name || (signedIn ? 'signed in' : 'signed out')} onClick={_ => setSwitcherOpen(o => !o)}>
      {switcherOpen ? close : avatar()}
    </a>
  }

  function avatar(): JSX.Element {
    if (profile?.picture) return <img className="avatar" src={profile.picture} referrerPolicy="no-referrer" alt="" />
    if (signedIn) return <span className="avatar avatar-initial">{(profile?.name || '?').slice(0, 1)}</span>
    return <span>👤</span>
  }

  // Signed out, the cards stay on this device; signed in, they sync with the
  // account's other devices (a dev server's with its dev space).
  function profileItems(): JSX.Element {
    const error = signInError && <div className="sidebar-note sidebar-error">{signInError}</div>
    if (!signedIn) return <>
      <div className="sidebar-item select-none" title="sync cards across devices, read Google Drive" onClick={signIn}>🔑 sign in with Google</div>
      <div className="sidebar-note">cards stay on this device</div>
      {error}
    </>
    return <>
      <div className="sidebar-profile">{avatar()}<span className="truncate">{profile?.name || 'signed in'}</span>{profile?.dev && <span className="sidebar-dev">dev</span>}</div>
      <div className="sidebar-item select-none" title="stop syncing on this device" onClick={_ => signOut()}>🚪 sign out</div>
    </>
  }

  function programSwitcher(): JSX.Element {
    return <>
      <div className={`sidebar ${switcherOpen ? 'sidebar-open' : ''}`}>
        {profileItems()}
        <div className="sidebar-rule" />
        <div className="sidebar-item select-none" title="pick a session" onClick={_ => { openPicker(); setSwitcherOpen(false) }}>🗂️ sessions</div>
        <div className="sidebar-item select-none" title="add a key choice to the current card" onClick={_ => { appendToCurrent(APPEND_KEY_CHOICE); setSwitcherOpen(false) }}>🔁 key choice</div>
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

  const currentItem: UserItem | undefined = items[currentIndex]
  const currentSubdeck: CurrentSubdeck = {
    live: currentItem ? liveSubdeckName(state, currentItem) : null,
    enterable: !!currentItem && hasSubdeck(state, currentItem),
  }

  const itemHandlers: ItemHandlers = {
    tag: (subst, key) => { (state.session?.picker && subst?.tag && sessionAction(subst.tag, String(subst.contents[0]))) || recalc({ item: { 'regenerate': 'next', 'regenerateKey': key } }) },
    select: index => recalc({ advance: ['set', index] }),
    reroll,
    next: () => recalc({ item: { regenerate: 'next' } }),
    spawn,
    enter: enterSubdeck,
    clean: cleanSubdeck,
    review: itemReview,
    reviewFsrs: itemReviewFsrs,
    suspend: itemSuspend,
    ban: itemBan,
    unsticky: () => recalc({ item: { sticky: false } }),
    notes: () => setNotesOpen(open => open === 'pane' ? null : 'pane'),
    fold: folded => recalc({ item: { fold: folded } }),
    surface: itemSurface,
    bury: itemBury,
    toLast: itemToLast,
    hold: () => setMenuOpen(true),
    holdTag: tag => recalc({ item: { regenerate: 'field', regenerateKey: tag } }),
  }

  // Starts a microbreak: the Synth silences all its sound from `breakStart`, this
  // only fades 🅱️ back in alongside. A new break supersedes a running one.
  // With the timer running, it also turns the metronome on, so the click fades
  // back in at the break's end.
  function microBreakTransparencyControl(e: React.MouseEvent<HTMLAnchorElement>) {
    const elem = e.currentTarget
    const key = ++breakKey.current
    const start = Date.now()
    setBreakStart(start)
    if (ticking && !metro.power) { unlockAudio(); metroState({ power: true }) }

    const frame = () => {
      if (breakKey.current !== key) return
      const progress = breakProgress(start, Date.now())
      if (progress >= 1) { elem.style.opacity = ''; setBreakStart(null); return }
      elem.style.opacity = `${Math.round(Math.pow(progress, 1.6) * 100)}%` // ease-in
      setTimeout(frame, 50)
    }
    frame()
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
  // typing passage also records its speed, typing time and accuracy on the card.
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

  // Shift+Enter in the typer: a suspend that keeps a finished passage's speed
  // on its unaccepted review.
  function itemSuspendBurst(typing: Typing | null) {
    burstEmojiNotif('📚')
    recalc({ item: { reviewed: false, done: true, bury: false, ...(typing && { typing }) } })
  }

  // On a banned card the same swipe unbans it, in place and not done.
  function itemBan() {
    if (findCardFromMemory(state.memory, items[currentIndex])?.banned) {
      if (!confirm('unban this card?')) return false
      recalc({ item: { done: false, ban: false } })
      return
    }
    if (!confirm('ban this card?')) return false
    recalc({ item: { done: true, ban: true } })
  }

  function itemToLast() {
    recalc({ item: { last: true } })
  }

  function itemSurface() {
    recalc({ item: { unreview: true, done: false, ban: false } })
  }

  // 🌟 without the move to top.
  function itemUndone() {
    recalc({ item: { unreview: true, done: false, ban: false, inPlace: true } })
  }

  // Records the card's time as a review and starts its timer over, so a later
  // ✅ doesn't count the same time again. The card stays as it is.
  function commitTime() {
    recalc({ item: { commitTime: true } })
    modifyTimer('restart', 'local')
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
    // The global timer outlives an eval, so ↑ takes the previous text's time off it.
    const globalTimerWipe = useWipe({ N: { icon: '🔄', run: () => modifyTimer('restart-global') } })
    const localTimerMouseUp: MouseEventHandler<HTMLDivElement> = (_) => {
      if (timerLock != undefined) { unlockAudio(); modifyTimer(localTimer?.running ? 'stop' : 'start') }
    }

    return <div className="w-full pb-2 text-center font-mono">
      {/* At most 21em wide; narrower, the outer two sit as close to the edges as the toolbar's icons. */}
      <div className="grid grid-cols-[1fr_7em_1fr] max-w-[calc(21em+20px)] mx-auto px-[10px] pt-2">
        <div className="text-left text-[#888]" {...globalTimerWipe} ref={totalTimerRef}></div>
        <div className="text-center" {...timerWipe} onMouseDown={_ => { timerLock = Math.random() }} onMouseUp={localTimerMouseUp} ref={localTimerRef}></div>
        <div className="text-right text-[#888]">{itemCounter}</div>
      </div>

      {/* streamlined away */}
      <div className="flex flex-row justify-center pt-2 hidden">
        <div className="text-left px-5 hidden">{reviewControls}</div>
        <div className="text-right px-5 hidden">{timerControls}</div>
      </div>
    </div>
  }

  const metro: Metro = state?.metro || { opened: true, bpm: defaultBpm }
  const ticking = !!globalTimer?.running
  const metroBpm: number = metro.bpm || defaultBpm

  // Memoized on the item, not the parsed array: a fresh array every render
  // would restart the synth's tone loop each time anything else changed.
  const metroTones = React.useMemo(
    () => itemMetroTones(items[currentIndex]),
    [items[currentIndex]]
  )
  // Same reason: a fresh progression would restart the band. Keyed on the
  // progression's text and the card, not the item object, which the timer
  // rebuilds on every start and stop: that would switch the backing off.
  const chordsKey = `${currentIndex} ${JSON.stringify((items[currentIndex]?.source?.substitutions || []).find(s => s.tag === 'chords')?.contents ?? null)}`
  const writtenChords = React.useMemo(() => itemMetroChords(items[currentIndex]), [chordsKey])
  // The chart's 2x: every chord twice as long, on the chart as in the backing. Kept
  // across items, like a tempo.
  const [chordsDoubled, setChordsDoubled] = React.useState(false)
  // The chart's 🙈: only the chord sounding is shown. Kept across items too.
  const [chordsHidden, setChordsHidden] = React.useState(false)
  const metroChords = React.useMemo(
    () => writtenChords && chordsDoubled ? stretchProgression(writtenChords, 2) : writtenChords,
    [writtenChords, chordsDoubled])
  // The chord the backing track is on, for the chart; cleared when the item changes.
  const [chordAt, setChordAt] = React.useState<ChordAt | null>(null)
  // The chart's play/pause: off by default, and off again on every new item.
  const [backingOn, setBackingOn] = React.useState(false)
  // What of the chart it plays, as picked on the chart.
  const [backingRange, setBackingRange] = React.useState<BackingRange>(wholeRange)
  // The chart's 🔒 lets a picked loop out: the backing plays on past it, through the
  // whole, without restarting. There is no way back but picking again, so any new
  // range locks again.
  const [loopReleased, setLoopReleased] = React.useState(false)
  React.useEffect(() => { setLoopReleased(false) }, [backingRange])
  // New chords on the same card, as when holding `keys`, play on from their top.
  // Reset while rendering, not in an effect: the Synth's own effects run before this
  // component's, and would look the old range up in the new chords, maybe past their end.
  const [rangedChords, setRangedChords] = React.useState(writtenChords)
  if (rangedChords !== writtenChords) {
    setRangedChords(writtenChords)
    setChordAt(null)
    setBackingRange(wholeRange)
  }
  React.useEffect(() => { setBackingOn(false) }, [items[currentIndex]?.key])
  // 2x keeps the backing playing; a picked chord or loop no longer points at the same chords.
  const toggleDoubled = () => {
    setChordAt(null)
    setBackingRange(wholeRange)
    setChordsDoubled(d => !d)
  }
  // Starting the backing starts a stopped timer too, as nothing sounds without it.
  // ⏸️ keeps the chord it is on, and ▶️ goes on from that chord's start; before a
  // pause ▶️ plays from the top, or from the picked chord or the loop's top. A
  // released loop pauses as the whole does.
  const toggleBacking = () => {
    unlockAudio()
    if (backingOn) {
      const at = chordAt
      if (at) setBackingRange(range => range.kind === 'loop' && !loopReleased ? { ...range, start: at } : { kind: 'from', start: at })
      else if (loopReleased) setBackingRange(wholeRange)
      setBackingOn(false)
      return
    }
    if (!ticking) modifyTimer('start')
    setBackingOn(true)
  }
  // ⏹️ stops and forgets the pause: the next ▶️ plays from the top, a loop from its top.
  const stopBacking = () => {
    setChordAt(null)
    setBackingOn(false)
    setBackingRange(range => range.kind === 'loop' && !loopReleased ? { kind: 'loop', span: range.span } : wholeRange)
  }
  const pickBacking = (range: BackingRange) => {
    unlockAudio()
    setChordAt(null)
    if (!ticking) modifyTimer('start')
    setBackingRange(range)
    setBackingOn(true)
  }
  const backingChords = backingOn ? metroChords : null
  // Same reason: a fresh array would restart the bar on every render.
  const metroAccents = React.useMemo(
    () => itemMetroAccents(items[currentIndex]),
    [items[currentIndex]]
  )

  const metroPower = !!(ticking && metro.power)
  const driven = parseNextSteps(findNextSubstitution(items[currentIndex]?.source?.substitutions)?.contents || []).length > 0
  // Nothing sounds while the timer is stopped, the backing included.
  const audible = ticking && (metroPower || metroTones.length > 0 || backingChords !== null)

  const delinearize = (n: number, low: number, high: number) => (1 - Math.sqrt(1 - (n / 1000))) * (high - low) + low
  const linearize = (n: number, low: number, high: number) => (1 - Math.pow(1 - (n - low) / (high - low), 2)) * 1000

  function metroUI() {
    // mt-auto keeps it at the bottom when nothing above grows, e.g. 🎯 with no panels.
    return <div className="w-full top-0 left-0 p-3 mt-auto shrink-0 font-mono">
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

  // Chord chart, sibling of sheetPanel: the item's `chords` progression with a
  // start/stop for its backing track, the chord it is on highlighted while it plays.
  function chartPanel() {
    if (!metroChords) return null
    return <ChordChart progression={metroChords} at={chordAt} playing={backingOn} onToggle={toggleBacking} onStop={stopBacking}
      range={loopReleased ? wholeRange : backingRange} onPick={pickBacking}
      loop={backingRange.kind === 'loop' ? (loopReleased ? 'released' : 'locked') : null} onRelease={() => setLoopReleased(true)}
      onFocus={() => setSheetFocus(f => !f)} doubled={chordsDoubled} onDouble={toggleDoubled}
      hidden={chordsHidden} onHide={() => setChordsHidden(h => !h)} fill={sheetFocus} />
  }

  // Image block, sibling of sheetPanel in the flex container. Every
  // substitution whose tag contains "image" (e.g. image, image1, image2)
  // contributes one image: take the first value in its contents list and
  // substring-match it against the loaded image filenames. Tags are sorted by
  // name so image1/image2/... display in a stable order.
  function imagePanel(tags: Substitution[]) {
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

  // Typer block, sibling of sheetPanel and sized like it: the first `type`-flagged field becomes
  // the passage. Keyed by the text and 🔄's round, so a re-roll always starts
  // the passage afresh. Typing starts the card's timer; Enter accepts the card
  // like ✅, Shift+Enter leaves it unaccepted like 📚.
  function typeDisplay(tags: Substitution[]) {
    const typed = tags.find(isTyped)
    if (!typed) return null
    const text = interpolateSubtToStringPlain(typed.contents)
    const onStart = () => { if (!localTimer?.running) modifyTimer('start') }
    return <div className="flex flex-col justify-center grow min-h-0">
      <TypeField key={`${typerRound}:${text}`} text={text} onStart={onStart} onEnter={itemReviewBurst} onShiftEnter={itemSuspendBurst} />
    </div>
  }

  // A `sheet` tag carries serialized notation; nothing else is engraved.
  function sheetPanel(tags: Substitution[]) {
    const tag = tags.find(t => t.tag == 'sheet')
    if (!tag) return null
    const sheet = interpolateSubtToStringPlain(tag.contents)

    return <div className="flex flex-col font-mono items-center grow min-h-0 overflow-y-auto cursor-pointer" onClick={_ => setSheetFocus(f => !f)}>
      <div className="w-full">
        <ErrorBoundary fallback={<>sheet rendering crash</>}>
          <SheetOSMD sheet={sheet} />
        </ErrorBoundary>
      </div>
    </div>
  }

  function slimUI(): JSX.Element {
    const item = items[currentIndex]
    const buttons = <>
      <a className="pl-3" onClick={reroll}>🔄</a>
      <a className="pl-3" onClick={() => recalc({ item: { regenerate: 'next' } })}>⏩</a>
    </>
    return <div className="w-[100dvw] flex-grow min-h-0 flex flex-col select-none">
      <div className="w-full shrink-0 pt-2 text-center text-wrap rendered-item current-item">
        {item && <ItemContent item={item} isCurrent={true} onTag={itemHandlers.tag} buttons={buttons} folded={hasFold(item) && !!item.folded} />}
        {!(item && hasButtons(item)) && buttons}
      </div>

      {sheetPanel(item?.source?.substitutions || [])}

      {chartPanel()}
    </div>
  }

  const notesEditing = typeof notesOpen === 'object' && notesOpen ? notesOpen.edit : null
  const notesShown = notesOpen === 'pane' ? findCardFromMemory(state.memory, currentItem)?.notes : undefined

  // Keyed by the card, so opening another card's notes starts from its text.
  function notesEditor(key: string): JSX.Element {
    return <NotesEditor key={key}
      notes={findCard(memoryFromString(state.memory), key)?.notes ?? ''}
      onSave={text => { setState((s: RState) => reduceNotes(s, key, text)); setNotesOpen(text ? 'pane' : null) }}
      onClose={() => setNotesOpen(null)} />
  }

  // The current item between its neighbours, with its panels under it.
  function itemSpace(): JSX.Element {
    return <div className={`relative w-full flex flex-col flex-grow min-h-0 select-none ${tableOpen || notesShown ? 'overflow-y-auto' : ''}`}>
      <div className={currentOnly ? 'shrink-0' : 'flex-1 content-center'}>
        <ItemList items={items} currentIndex={currentIndex} memory={state.memory} session={sessionName(state)} subdeck={currentSubdeck} hideDone={hideDone} currentOnly={currentOnly} on={itemHandlers} />
      </div>

      {tableOpen && <ReviewTable
        card={findCardFromMemory(state.memory, items[currentIndex])}
        bans={findBans(memoryFromString(state.memory), items[currentIndex]?.key || '')}
        quota={quotaSummary(items[currentIndex] ?? null, findCardFromMemory(state.memory, items[currentIndex]), Date.now())}
        onClose={() => setTableOpen(false)} />}

      {notesShown && <NotesPane notes={notesShown} onEdit={() => currentItem?.key && setNotesOpen({ edit: currentItem.key })} onClose={() => setNotesOpen(null)} />}

      {sheetPanel(items[currentIndex]?.source?.substitutions || [])}

      {chartPanel()}

      {imagePanel(items[currentIndex]?.source?.substitutions || [])}

      {typeDisplay(items[currentIndex]?.source?.substitutions || [])}

      {metro.opened && metroUI()}
    </div>
  }

  function fullUI(): JSX.Element {
    return <>
      {inExecution && programSwitcher()}

      <div className={`toolbar w-full ${inExecution ? 'grid grid-cols-[1fr_auto_1fr]' : ''}`} style={{ padding: "10px 10px 0 10px" }}>
        <div>
          <a className="pr-[0.6075rem] select-none" onClick={() => { unlockAudio(); recalc({ execute: !inExecution }); !inExecution && modifyTimer('start') }}>{state?.execute ? '↩️' : '▶️'}</a>
          {inPlanning && planningControlButtons()}
          {inExecution && executionControlButtons()}
        </div>
        {inExecution && executionCenterButtons()}
        {inExecution && sidebarToggle()}
      </div>

      {inPlanning && editor()}

      {inExecution &&
        <div className={"w-[100dvw] flex-grow min-h-0 flex flex-col"}>
          {reviewStats()}
          {breadcrumb()}

          <ErrorBoundary fallback={<>item render crash</>}>
            {notesEditing ? notesEditor(notesEditing) : itemSpace()}
          </ErrorBoundary>
        </div>
      }
    </>
  }

  return (
    <>
      {inExecution && sheetFocus ? slimUI() : fullUI()}
      {menuOpen && <CardMenu onReviews={() => { setTableOpen(true); setMenuOpen(false) }} onNotes={() => { currentItem?.key && setNotesOpen({ edit: currentItem.key }); setMenuOpen(false) }} onUndone={() => { itemUndone(); setMenuOpen(false) }} onCommitTime={() => { commitTime(); setMenuOpen(false) }} onSticky={currentItem?.generated ? undefined : () => { recalc({ item: { sticky: true } }); setMenuOpen(false) }} onClose={() => setMenuOpen(false)} />}
      {audible && <Synth bpm={metroBpm} breakStart={breakStart} tones={metroTones} chords={backingChords} range={backingRange} loopReleased={loopReleased} onChord={setChordAt} accents={metroAccents} click={metroPower} onClick={driven && metroPower ? metroClick : undefined} />}
    </>
  )
}

export default Randomize

// gen_tracker_id() { pwgen 4 1 | tr -d '\n' | tr 'a-z' 'A-Z' | xclip; }

// TODO: the distances for the touch-and-swipe handlers are improportional on phone/desktop and with that, so are the proportions for near/far swipe
// TODO: Clock.ts has imperative operations
// TODO: has Lattice.ts been tested for CRDT rules?
// TODO: is the typeclass implementation of Lattice.ts good?
// TODO: timers could have ids and subdeck items could inherit the parent review ids in addition to their own

// TODO: scheduling: flag to switch to a task on time interval basis (Learn Faster, Perform Better strategy)
// TODO: execution: view with one item
// TODO: keys: validate items that are pointers
// TODO: subdecks: allow just a list of RenderLines in the tag to spawn a subdeck
// TODO: subdecks: blocks should take variables

// TODO: navi: make items that are pointers to items inside of decks (VL › Major)
// TODO: scheduling: give "gas" to tasks, so they get temporarily bumped (solved by "bury" button and dynamic scheduling by date)
//        - reasoning: adding something into the plan once only is easier than moving and then cancelling it

// TODO: sticky cards: jump to a card every five minnutes
// TODO: morning review: make cards sticky for the next morning (new CRDTable field) (problem: subdeck review keys are)
// TODO: sanity: a rendered list should have all fields renderable, all subdecks openable recursively (apart from parametrizations)

// ---

// TODO: paramtrz: subdecks: key prefixes should be shown in the ui
// TODO: paramtrz: use the scheduler in interpolations mode (fw button = review)
// TODO: paramtrz: spawning params: column subsets, subset per column
// TODO: paramtrz: sample hyperspace (pretty unlikely to be done, requires order of items, are the tails sown together?)
// TODO: paramtrz: either hierarchical or multiple keys
// TODO: review: mark cards as in poor execution capability (reviews array kinda does/enables this)
// TODO: scheduling: conundrum: if you zip cards, you don't generate the full space, you can't problematic cards bump in front of the queue
// TODO: scheduling: queue: pick after every card, because otherwise suspending inside of a zipScheduleBlocks is weird
// TODO: scheduling: scheduleBlocks: inline if there's just a single card

// TODO: backlog: state: check if I can read anki database locally
// TODO: backlog: metronome: power status is false on start unless permissions are correct
// TODO: backlog: metronome: tap to get rhythm
// TODO: backlog: interpret: make sure that eval gets a new scope, not window, so it could be wiped between rerandomization (comlink)

// TODO: backlog: metro: subdecks should use the bpm from the top card, if it's not defined yet
// TODO: backlog: metro: subdecks should be able to start fresh metro times

// TODO: closed: how to balance random exposition with integration cards (subdecks, hardest first or sections in interpolations)
