import { CSSProperties, MouseEventHandler, PointerEventHandler } from "react"
import { burstEmojiNotif } from "./Burst.tsx"

const MAX_DIST = 350
const MIN_DIST = 30
const HOLD_MS = 500
// How far a mouse may move before a press stops counting as a hold. A mouse
// stays still, so a drag that starts slowly is still a drag; a finger wobbles,
// so touch keeps `minDist`.
const MOUSE_HOLD_SLOP = 4

export type SwipeDirection = "N" | "S" | "E" | "W"

function directionOf(dx: number, dy: number): SwipeDirection {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "E" : "W"
  return dy > 0 ? "S" : "N" // screen y grows downward
}

type Point = { x: number; y: number }

// The unfinished gesture of each pointer, ended by that pointer's next press.
// A mouse released outside the browser before the drag reaches `minDist` sends
// no pointerup, and its window listeners would otherwise take the next drag
// anywhere on the page for their own, with their own card's steps.
const ongoing = new Map<number, () => void>()

// `run` returning false means it was declined (e.g. a confirm) — its icon is withdrawn.
export type WipeStep = { icon?: string; run: (e: PointerEvent) => void | false }
export type WipeSteps = WipeStep | [near: WipeStep, far: WipeStep]
export type WipeMap = Partial<Record<SwipeDirection, WipeSteps>>

export type WipeHandlers = {
  style: CSSProperties
  onPointerDown: PointerEventHandler<HTMLElement>
  onContextMenu?: MouseEventHandler<HTMLElement>
}

export type UseWipeOptions = {
  maxDist?: number
  minDist?: number
  // A press held `holdMs` without dragging past `minDist`; gets where the press began.
  onHold?: (target: EventTarget) => void
  holdMs?: number
}

/**
 * Returns a props object to spread onto an element. A short directional drag
 * (press → release) runs the step mapped to its dominant cardinal direction.
 * A direction maps to one step spanning `minDist`..`maxDist`, or to a
 * `[near, far]` pair splitting that range at its midpoint. Drags past
 * `maxDist` are aborted mid-drag (with a ❌ burst); shorter than `minDist`
 * are taps. A step's icon bursts as soon as the drag would register it.
 * Holding still for `holdMs` runs `onHold` instead, ending the gesture: the
 * release neither swipes nor clicks.
 *
 *   const bind = useWipe({ E: { icon: "✅", run: review }, W: [near, far] })
 *   <p {...bind}>text</p>
 *
 * Spreading sets `style` wholesale — merge after the spread if the element
 * needs its own: `<p {...bind} style={{ ...bind.style, color: "red" }}>`.
 */
export function useWipe(
  steps: WipeMap,
  { maxDist = MAX_DIST, minDist = MIN_DIST, onHold, holdMs = HOLD_MS }: UseWipeOptions = {},
): WipeHandlers {
  const splitDist = (minDist + maxDist) / 2

  function stepAt(dx: number, dy: number): WipeStep | undefined {
    const s = steps[directionOf(dx, dy)]
    if (!Array.isArray(s)) return s
    return Math.hypot(dx, dy) < splitDist ? s[0] : s[1]
  }

  // The whole gesture lives in this one handler's closure — start point and
  // capture flag are plain locals, scoped to a single press→release. Nothing
  // needs to survive a rerender, so no ref is required.
  function onPointerDown(e: React.PointerEvent<HTMLElement>) {
    const el = e.currentTarget
    const pointerId = e.pointerId
    const pressed = e.target
    const from: Point = { x: e.clientX, y: e.clientY }
    const holdSlop = e.pointerType === "mouse" ? MOUSE_HOLD_SLOP : minDist
    ongoing.get(pointerId)?.()
    let captured = false
    let pending: WipeStep | undefined // step whose icon last burst
    let unburst: (() => void) | undefined
    let held = false
    const holdTimer = onHold && setTimeout(() => {
      held = true
      window.removeEventListener("pointermove", onMove)
      onHold(pressed)
    }, holdMs)

    function onMove(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return
      const dx = ev.clientX - from.x
      const dy = ev.clientY - from.y
      const dist = Math.hypot(dx, dy)
      if (dist >= holdSlop) clearTimeout(holdTimer)
      if (dist < minDist) return
      if (!captured) {
        // Real drag now: capture (suppresses the synthetic click) and own it.
        captured = true
        el.setPointerCapture(pointerId)
      }
      if (dist > maxDist) {
        // Too far — abort now, mid-drag, so the ❌ shows while still swiping.
        cleanup()
        burstEmojiNotif("❌")
        return
      }
      const step = stepAt(dx, dy)
      if (step === pending) return
      pending = step
      unburst = step?.icon ? burstEmojiNotif(step.icon) : undefined
    }

    function onUp(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return
      cleanup()
      // A hold's release would click the item: swallow that click. It
      // follows the pointerup before any timeout, so the swallower can't
      // outlive it and eat a later tap.
      if (held) {
        const swallow = (c: MouseEvent) => c.stopPropagation()
        el.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => el.removeEventListener("click", swallow, { capture: true }))
        return
      }
      // Never dragged → a tap. Native click flows through untouched.
      if (!captured) return
      if (stepAt(ev.clientX - from.x, ev.clientY - from.y)?.run(ev) === false) unburst?.()
    }

    function onCancel(ev: PointerEvent) {
      if (ev.pointerId === pointerId) cleanup()
    }

    function cleanup() {
      if (ongoing.get(pointerId) === cleanup) ongoing.delete(pointerId)
      clearTimeout(holdTimer)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
    }

    // On the window, not the element: a mouse, unlike a finger, isn't captured
    // to where it was pressed, so a vertical drag would leave a short row
    // before `minDist` and the element would stop hearing it, release included.
    ongoing.set(pointerId, cleanup)
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
  }

  return {
    // No touch callout, so a long press reaches `onHold` on iOS too.
    style: { touchAction: "none", userSelect: "none", WebkitTouchCallout: "none" },
    onPointerDown,
    // A long press would open the context menu on Android.
    ...(onHold && { onContextMenu: (e: React.MouseEvent<HTMLElement>) => e.preventDefault() }),
  }
}
