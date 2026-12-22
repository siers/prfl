// The `next` tag: a substitution that drives the item forward off the metronome.
//
// `[4f 4f 4f 4r n]next` is a rotating programme of steps. Each entry is a count
// and an action: `4f` = "in four clicks, press ⏩"; a bare `n` is `1n`. Every
// metronome click spends one click of the head entry; when the head is
// exhausted its action fires and the entry rotates to the back of the list,
// refilled. The actions are the two re-roll buttons the card already has, so
// the programme works one item — it never moves the cursor.
//
// The spent clicks ride along in the rendered value, so the card shows how far
// into the current step it is: `4f 4r` -> `3:1f 4r` -> `2:2f 4r` -> `1:3f 4r`
// -> `0:4f 4r`, and that last click fires and rotates to `4r 4f`.
//
// A programme rotates forever unless it ends in `s`, the halt: `[4f 4r s]next`
// steps twice, then parks for good on the `s` and stops driving the item. This
// is the sequence's terminus — without it there is no end.
//
// `∞` for a count makes a step that never ends: `∞f` fires ⏩ on every click
// and stays at the head, so nothing after it is reached until the `next` field
// is rotated by hand. `[s(`s ∞f`)]next:nonrotated` is a switch: parked on the
// halt until a click on the tag brings `∞f` up, and back off with the next.
//
// The steps may arrive one per value or several to a value: `[`4f 4r`]next` and
// `[s(`4f 4r`)]next` are the same programme, since parseNextSteps splits on
// whitespace. Stepping rewrites the field one token per value regardless.

import { Substitution } from './RandomizeLangTypes'

export const NEXT_TAG = 'next'

// 'f' is ⏩ — each field rotates to its next value; 'r' is 🔄 — the fields are
// re-rolled fresh; 'n' lets the clicks pass without touching the item. 's' is
// the terminus: reaching it halts the programme (see stepNext).
export type NextAction = 'f' | 'r' | 'n' | 's'

export type NextStep = {
  total: number,   // clicks the step lasts; Infinity for `∞`
  spent: number,   // clicks already spent on it, 0 <= spent <= total
  action: NextAction,
}

// `4f` — four clicks, none spent. `1:3f` — one left of the four, three spent:
// the halves are remaining and spent, so the step's length is their sum, and
// the written `4f` stays readable as the countdown eats into it.
//
// The count is optional and defaults to one, so a bare `f` is `1f` — it fires
// on the very next click. Only the count may be dropped: `:3f` has no reading.
const STEP_PATTERN = /^(?:(\d+):)?(\d*)([frns])$/

// `∞f`: a step with no end, which keeps no count of what it has spent.
const ENDLESS_PATTERN = /^∞([frns])$/

export function parseNextStep(s: string): NextStep | null {
  const endless = s.trim().match(ENDLESS_PATTERN)
  if (endless) return { total: Infinity, spent: 0, action: endless[1] as NextAction }

  const m = s.trim().match(STEP_PATTERN)
  if (!m) return null

  const count = m[2] === '' ? 1 : parseInt(m[2], 10)
  if (m[1] !== undefined && m[2] === '') return null // `:3f` — a spent half with nothing spent

  const spent = m[1] === undefined ? 0 : count
  const remaining = m[1] === undefined ? count : parseInt(m[1], 10)

  const total = spent + remaining
  if (total <= 0) return null

  return { total, spent, action: m[3] as NextAction }
}

// `3:1f` — remaining before the colon, spent after it. A step nothing has been
// spent on drops the prefix, so an untouched programme reads as it was written.
// A one-click step drops the count entirely: it fires on the click that reaches
// it, so there is never a countdown to show. That holds for a parked `s` too —
// it reads back unspent and fires its halt again on each click, which is
// harmless.
export function renderNextStep(s: NextStep): string {
  if (s.total === Infinity) return `∞${s.action}`
  if (s.total === 1) return s.action
  return s.spent === 0 ? `${s.total}${s.action}` : `${s.total - s.spent}:${s.spent}${s.action}`
}

// A value may hold several steps — `[`1n 4f 4f`]next` is one string, and a
// command is free to return whole phrases rather than one token per element —
// so each value is split on whitespace before parsing. Unparseable tokens are
// dropped, which keeps a stray word from taking the programme down with it.
export function parseNextSteps(contents: string[]): NextStep[] {
  return contents.flatMap(c => c.trim().split(/\s+/).flatMap(token => {
    const step = parseNextStep(token)
    return step ? [step] : []
  }))
}

export function renderNextSteps(steps: NextStep[]): string[] {
  return steps.map(renderNextStep)
}

// One metronome click. The head step takes the click; if that spends it, its
// action fires and the step rotates to the back with its clicks given back.
// A step is never left sitting at spent == total, so the fire is on the click
// that reaches the count, not the one after it.
//
// `s` is the exception, and the only way a programme ever stops: it is the
// terminus, so once its clicks are spent it stays at the head, fully spent,
// swallowing every further click without firing. `0:4s` is what a halted
// programme looks like. The metronome keeps clicking and the rest of the card
// is untouched — only the parameter-stepping stops. Rotating the `next` field
// through the UI (⏩ on the tag itself) moves the spent `s` to the back and the
// programme picks up where it left off.
export function stepNext(steps: NextStep[]): [NextStep[], NextAction | null] {
  if (steps.length === 0) return [steps, null]

  const [head, ...rest] = steps
  if (isHalted(head)) return [steps, null]
  if (head.total === Infinity) return [steps, head.action]

  const spent = head.spent + 1

  if (spent < head.total) return [[{ ...head, spent }, ...rest], null]

  if (head.action === 's') return [[{ ...head, spent }, ...rest], 's']

  return [[...rest, { ...head, spent: 0 }], head.action]
}

// A spent `s` sitting at the head — the programme has reached its terminus.
export function isHalted(step: NextStep | undefined): boolean {
  return step?.action === 's' && step.spent >= step.total
}

export function nextStepsHalted(steps: NextStep[]): boolean {
  return isHalted(steps[0])
}

export function findNextSubstitution(substitutions: Substitution[] | undefined): Substitution | undefined {
  return (substitutions || []).find(s => s.tag === NEXT_TAG)
}

// The action this click will fire, read off the state the click belongs to: the
// head step is finished when one more click would exhaust it. Lets a caller
// that has only the rendered item (not the reducer's result) act on the beat.
export function nextStepsAction(steps: NextStep[]): NextAction | null {
  const head = steps[0]
  if (isHalted(head)) return null // parked at the terminus: clicks fire nothing
  if (head?.total === Infinity) return head.action
  return head && head.spent + 1 >= head.total ? head.action : null
}

export function nextAction(item: { source?: { substitutions?: Substitution[] } | null } | undefined): NextAction | null {
  const subst = findNextSubstitution(item?.source?.substitutions)
  return subst ? nextStepsAction(parseNextSteps(subst.contents)) : null
}
