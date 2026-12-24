import React, { JSX } from 'react'

import { interpolateSubtToString, interpolateSubtToStringPlain, renderLineContentWithTags } from './RandomizeLang.js'
import { ContentOrTag, coverLabel, hasButtons, hasFold, isButtons, isCutSemi, isHidden, isInline, isLineBreak, isLink, isSmall, isUnfolded, linkHref, makeEmptyMemory, maxLen, monospace, RenderLine, Substitution } from './RandomizeLangTypes.js'
import { CardData, UserItem, findCard, isStickyIn } from './RandomizeTypes.js'
import { timerLength, hoursBetweenNow } from './Timers.ts'
import { mapParse } from '../lib/Map.js'
import { linearSeekPast } from './LinearSeek.ts'
import { itemSkipped } from './RandomizeState.ts'
import { SpawnMode, isSpawnable } from './RandomizeDecks.ts'
import { useWipe } from './SwipeHandlers.tsx'

export function memoryFromString(mem?: string) {
  return (mem && mapParse(mem)) || makeEmptyMemory()
}

export function findCardFromMemory(memory?: string, item?: UserItem): CardData | null {
  return findCard(memoryFromString(memory), item?.key || '')
}

// What the items can do to the state; Randomize binds them to its reducers.
// A swipe's run returning false was declined, and its icon is withdrawn.
export type ItemHandlers = {
  tag: (subst: Substitution | undefined, key: string) => void,
  select: (index: number) => void,
  reroll: () => void,
  next: () => void,
  spawn: (mode: SpawnMode) => void,
  enter: (item: UserItem) => void,
  clean: (item: UserItem) => void,
  review: () => void,
  reviewFsrs: () => void | false,
  suspend: () => void,
  ban: () => void | false,
  unsticky: () => void,
  notes: () => void,
  surface: () => void,
  bury: () => void,
  toLast: () => void,
  hold: () => void,
  holdTag: (tag: string) => void,
  fold: (folded: boolean) => void,
}

// One item's text, with its tags interpolated; only the current item shows tags.
// A `buttons` tag renders `buttons` in its place. `folded` hides the tags, but for
// line breaks, the buttons and `unfolded` ones, and drops a line break with
// nothing shown after it, up to the next one or the end.
export function ItemContent({ item, isCurrent, onTag, buttons, folded = false }: { item: RenderLine, isCurrent: boolean, onTag: ItemHandlers['tag'], buttons?: JSX.Element, folded?: boolean }): JSX.Element {
  const [contentTags, lookupTag] = renderLineContentWithTags(item)
  const substOf = (ct: ContentOrTag) => ct[0] == 'tag' ? lookupTag.get(ct[1]) as Substitution : undefined
  const breaks = (ct: ContentOrTag) => { const s = substOf(ct); return !!s && isLineBreak(s) }
  const shownFolded = (ct: ContentOrTag) => {
    const s = substOf(ct)
    return s ? isButtons(s) || isUnfolded(s) && !isHidden(s) : ct[1].trim().length > 0
  }
  const emptyLineAfter = (idx: number) => {
    const rest = contentTags.slice(idx + 1)
    const next = rest.findIndex(breaks)
    return !(next === -1 ? rest : rest.slice(0, next)).some(shownFolded)
  }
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

        if (tag && !isCurrent) return null

        // An empty block, not a `<br>`: after a block tag a `<br>` adds a blank line.
        if (tag && isLineBreak(subst!)) return folded && emptyLineAfter(idx) ? null : <div key={idx} />
        if (tag && isButtons(subst!)) return <React.Fragment key={idx}>{buttons}</React.Fragment>
        if (tag && folded && !isUnfolded(subst!)) return null

        // `hide` feeds the sheet/image displays without printing the value.
        if (tag && isHidden(subst!)) return null
        const TagName = string || (subst && isInline(subst)) ? 'span' : 'div'
        const fontFamily = subst && monospace(subst) ? { fontFamily: 'monospace' } : {}
        // `small` takes its size from the `tag-small` class
        const small = tag && isSmall(subst!)
        const fontSize = isCurrent && !small ? string ? '2rem' : '1.5rem' : ''

        // `link` turns each value into its own link; the brackets around them
        // still rotate the field. A covered link shows only its label, linking
        // to the current value.
        const links = tag && isLink(subst!) && subst!.contents.filter(v => v.length > 0)
        const anchor = (href: string | null, text: string, key: number) => <React.Fragment key={key}>
          {key > 0 && ' '}
          {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline" onClick={e => e.stopPropagation()}>{text}</a> : text}
        </React.Fragment>
        const linked = links && (cover !== null
          ? <>[{anchor(links.length > 0 ? linkHref(links[0]) : null, cover, 0)}]</>
          : <>[{links.map((v, i) =>
            anchor(linkHref(v), v.length > maxLen(subst!, 50) ? `${v.slice(0, maxLen(subst!, 50))}...` : v, i)
          )}]</>)

        return (string ? content.length > 0 : interpolate.length > 2) && <TagName key={idx} data-tag={tag ? ct[1] : undefined} onClick={_ => tag && onTag(subst, ct[1])} className={small ? 'tag-small' : undefined} style={{ fontSize, ...fontFamily }} >
          {linked || content}
        </TagName>
      })
    }
  </>
}

// The current item's subdeck: the live deck it spawned, if any, and whether
// there's one to enter.
export type CurrentSubdeck = { live: string | null, enterable: boolean }

// The current item between its neighbours, done ones skipped when hidden;
// with `currentOnly`, the current item alone.
export function ItemList({ items, currentIndex, memory, session, subdeck, hideDone, currentOnly, on }: { items: UserItem[], currentIndex: number, memory: string | undefined, session: string, subdeck: CurrentSubdeck, hideDone: boolean, currentOnly: boolean, on: ItemHandlers }): JSX.Element {
  function itemSeekExcluded(item: UserItem): boolean {
    return hideDone && itemSkipped(item)
  }

  function itemStyle(item: UserItem, index: number): React.CSSProperties {
    const card = findCardFromMemory(memory, item)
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

  // A hold on the current item's field re-rolls that field; anywhere else, it opens the menu.
  function holdOn(target: EventTarget, isCurrent: boolean) {
    const tag = isCurrent && target instanceof Element ? target.closest('[data-tag]')?.getAttribute('data-tag') : null
    if (tag) on.holdTag(tag)
    else on.hold()
  }

  const shownItems: [UserItem, number][] = (currentOnly ? [0] : [-1, 0, 1]).flatMap(delta => {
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
      const deckName = isCurrent ? subdeck.live : null
      // Hidden or empty tags leave nothing on screen to spawn a subdeck from.
      const visibleTags = (item.source?.substitutions || []).some(s => !isHidden(s) && interpolateSubtToStringPlain(s.contents).length > 0)
      const showEnter = isCurrent && subdeck.enterable
      const showSpawn = isCurrent && visibleTags && isSpawnable(item) && !deckName
      const showCheckmark = isCurrent && itemSeekExcluded(item)
      const card = isCurrent ? findCardFromMemory(memory, item) : null
      const sticky = isCurrent && isStickyIn(card, session)
      const noted = isCurrent && !!card?.notes
      const foldable = isCurrent && hasFold(item)
      const folded = foldable && !!item.folded

      let wipeHandlers = useWipe({
        E: [{ icon: '✅', run: on.review }, { icon: '🧠', run: on.reviewFsrs }],
        W: [{ icon: '📚', run: on.suspend }, { icon: '🚫', run: on.ban }],
        N: { icon: '🌟', run: on.surface },
        S: [{ icon: '✘', run: on.bury }, { icon: '🔚', run: on.toLast }],
      }, { onHold: target => holdOn(target, isCurrent) })
      wipeHandlers.style = { ...wipeHandlers.style, ...itemStyle(item, index) }

      const buttons = <>
        {showReeval && <a className="pl-3 select-none" onClick={on.reroll}>🔄</a>}
        {showReeval && <a className="pl-3 select-none" onClick={on.next}>⏩</a>}
        {showSpawn && <a className="pl-3 select-none" title="spawn zipped deck" onClick={e => { e.stopPropagation(); on.spawn('zip') }}>⛓️</a>}
        {showSpawn && <a className="pl-3 select-none" title="spawn cartesian deck" onClick={e => { e.stopPropagation(); on.spawn('cartesian') }}>🧬</a>}
        {showEnter && <a className="pl-3 select-none" title="enter subdeck" onClick={e => { e.stopPropagation(); on.enter(item) }}>📂</a>}
        {deckName && <a className="pl-3 select-none" title="clean this subdeck" onClick={e => { e.stopPropagation(); on.clean(item) }}>🧹</a>}
        {foldable && <a className="pl-3 select-none" title={folded ? 'show the params' : 'hide the params'} onClick={e => { e.stopPropagation(); on.fold(!folded) }}>{folded ? '🔽' : '🔼'}</a>}
        {noted && <a className="pl-3 select-none" title="the card's notes" onClick={e => { e.stopPropagation(); on.notes() }}>✏️</a>}
        {sticky && <a className="pl-3 select-none" title="erase the sticky" onClick={e => { e.stopPropagation(); on.unsticky() }}><img src="eraser.webp" alt="erase" className="inline-block h-[1.1em] w-[1.1em] object-contain align-[-0.125em]" /></a>}
      </>

      return <div key={index} className={`w-full text-center text-wrap rendered-item ${isCurrent ? 'current-item' : ''}`} onClick={_ => on.select(index)} {...wipeHandlers}>
        {
          showCheckmark ? <>✅</> : <>
            <ItemContent item={item} isCurrent={isCurrent} onTag={on.tag} buttons={buttons} folded={folded} />
            {!hasButtons(item) && buttons}
          </>
        }
      </div>
    })}
  </>
}
