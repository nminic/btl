import { useCallback, useRef } from 'react'
import { KEY } from './runDecision'
import { hand, isTheQuickSecondPress, putTheLetterDown, theLetterThatCameBefore, windowLeft } from './lettersHand'

/**
 * The letters of a card that decide it, as `PendingQueue` hears them (`KEYED`). S is not one of them, though PDL „Događaji faza 2
 * (radna lista)”, (d), names it among the letters of a window: on a card S only gives the focus to the circle over the picture
 * (`PendingQueue`, `onCardKey`, `KEY.picture`) and the letters that follow are typed into the circle, so a held S never decides
 * a second card and has nothing to be counted as a press of (read, not measured: no card of the mock has a picture).
 */
const DECIDING = new Set([KEY.approve, KEY.refuse, KEY.amend].map((one) => one.toLowerCase()))

/** Whether a key was pressed in something that is typed into, where a letter is a letter and is never the hand of a decision. */
function typedInto(at: EventTarget): boolean {
  return at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement
}

type Gate = { shut: boolean; first: number; second: number; shownAt: number; before: string; cards: Set<Element> }

/** The cards of a box, which are the items of the queue it draws. */
function cardsOf(box: HTMLElement): Set<Element> {
  return new Set(box.querySelectorAll('li[tabindex]'))
}

function theSame(one: Set<Element>, other: Set<Element>): boolean {
  return one.size === other.size && [...one].every((card) => other.has(card))
}

/** A new item has appeared: nothing is heard until the second frame after it, and the half second is counted from there. */
function appears(own: Gate): void {
  cancelAnimationFrame(own.first)
  cancelAnimationFrame(own.second)
  own.shut = true
  own.first = requestAnimationFrame(() => {
    own.second = requestAnimationFrame(() => {
      own.shut = false
      own.shownAt = performance.now()
    })
  })
}

/**
 * THE LETTERS OF A WINDOW OVER A QUEUE OF CARDS, AS THE BOX AROUND THE QUEUE LETS THEM THROUGH (owner, 21.12.2026, PDL „Događaji
 * faza 2 (radna lista)”, (d), (e), (f) and (g)). A held letter is one press, a letter is heard once the card it is pressed at has
 * been drawn, and a second press of the letter that decided the card before, in the half second after this one was shown, is
 * not counted.
 *
 * <p>**WHAT SHOWS A NEW ITEM IS THE LIST OF CARDS CHANGING, never the focus** (owner, (g): „Pola sekunde iz (e) meri se samo od
 * pojave nove stavke; pomeranje fokusa po kartici koja je već na ekranu (strelica, Tab, klik) ne pokreće čekanje, pa brzo „Tab, O”
 * odmah radi”): the window is a new item when it is put on the page, and the card of the next item is one when a card has
 * left or arrived. The gate, which hears nothing before the second frame after that, and the half second are both counted from
 * there, so a hand that walks over cards already on the page (an arrow, Tab, a click) meets neither. The reviewers of PRs 951
 * and 952 measured the older rule, which counted from every focus: „↓ O” faster than half a second was swallowed, and so was
 * „Tab, O”, which in „Timovi” is the only way to a card.
 *
 * <p>**Nobody asks who moved the focus, and nothing asks the clock.** The first form of this rule asked the focus („is it a hand's?”) and
 * the second asked a window of 100 ms after a key; the reviewer of PR 952 measured both wrong (`rec-952.md`, `rec-952-k2.md`, V1 and
 * V2): a card the code focused 64 ms after an arrow was taken for one the hand had walked to, and a click was not heard at all. What
 * is asked now is the list itself, which has no clock: the item in turn is new when a card has left or arrived. Not each card from
 * its own first drawing, because the next card of a window of Takmičari is on the page from the moment the window opens and is
 * still the item nobody has seen when the one before it is decided.
 *
 * <p>**A pointer put down is a hand that has left the keys** (the S1 of the same reviews): a task decided with a click leaves no
 * letter in the hand, so the first O at the next one is a first press.
 *
 * <p>Taken in the capture phase of a box that draws nothing of its own, so `PendingQueue`, which every queue shares, never
 * hears what is stopped here and is not touched. **A letter typed into a field is none of this**: the cards of Takmičari and
 * Timovi hold a reason and a correction, and a held „o” there is a letter held, not a decision.
 */
export function useTheLettersOfAQueue() {
  const gate = useRef<Gate>({ shut: true, first: 0, second: 0, shownAt: 0, before: '', cards: new Set() })

  /* A ref that cleans up after itself (React 19): the box is the window's own, so it is put on the page with a new item. */
  const ref = useCallback((box: HTMLDivElement | null) => {
    const own = gate.current

    if (box === null) {
      return
    }

    own.before = theLetterThatCameBefore()
    own.cards = cardsOf(box)
    appears(own)

    const watch = new MutationObserver(() => {
      const now = cardsOf(box)

      if (!theSame(now, own.cards)) {
        own.cards = now
        appears(own)
      }
    })

    watch.observe(box, { childList: true, subtree: true })

    return () => {
      watch.disconnect()
      windowLeft()
      cancelAnimationFrame(own.first)
      cancelAnimationFrame(own.second)
    }
  }, [])

  const onPointerDownCapture = useCallback(() => {
    gate.current.before = ''
    putTheLetterDown()
  }, [])

  const onKeyDownCapture = useCallback((pressed: React.KeyboardEvent<HTMLElement>) => {
    const own = gate.current
    const letter = pressed.key.toLowerCase()

    if (!DECIDING.has(letter) || pressed.altKey || pressed.ctrlKey || pressed.metaKey || typedInto(pressed.target)) {
      return
    }

    if (pressed.repeat || own.shut || isTheQuickSecondPress(letter, own.before, own.shownAt)) {
      pressed.preventDefault()
      pressed.stopPropagation()

      return
    }

    own.before = letter
    hand.letter = letter
  }, [])

  return { className: 'pending-letters', ref, onPointerDownCapture, onKeyDownCapture }
}
