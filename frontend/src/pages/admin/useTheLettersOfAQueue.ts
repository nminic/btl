import { useCallback, useEffect, useRef } from 'react'
import { KEY } from './runDecision'
import { hand, isTheQuickSecondPress, theLetterThatCameBefore, windowLeft } from './lettersHand'

/** The letters of a card that decide it, as `PendingQueue` hears them (`KEYED`). */
const DECIDING = new Set([KEY.approve, KEY.refuse, KEY.amend].map((one) => one.toLowerCase()))

/** The keys that move the focus from card to card, and how long after one of them a focus on a card is the hand's own. */
const MOVING = new Set(['tab', 'arrowdown', 'arrowup', 'j', 'k'])
const MOVED_BY_HAND = 100

/** Whether a key was pressed in something that is typed into, where a letter is a letter and is never the hand of a decision. */
function typedInto(at: EventTarget): boolean {
  return at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement
}

/**
 * THE LETTERS OF A WINDOW OVER A QUEUE OF CARDS, AS THE BOX AROUND THE QUEUE LETS THEM THROUGH (owner, 21.12.2026, PDL „Događaji
 * faza 2 (radna lista)”, (d), (e) and (f): „Isto pravilo (držano slovo i brz drugi pritisak) važi i na radnim listama Takmičara
 * i Timova”). A held letter is one press, a letter is heard once the card it is pressed at has been drawn, and a second press of
 * the letter that decided the card before, in the half second after this one was shown, is not counted.
 *
 * <p>Taken in the capture phase of a box that draws nothing of its own, so `PendingQueue`, which every queue shares, never
 * hears what is stopped here and is not touched. **The gate** shuts when the focus reaches a card and opens at the second frame
 * after it (the queue gives the focus to the next card from an effect that may run before the frame that shows it), and the
 * half second is measured from then, never from the first press. **A letter typed into a field is none of this**: the cards of
 * Takmičari and Timovi hold a reason and a correction, and a held „o” there is a letter held, not a decision.
 */
export function useTheLettersOfAQueue() {
  const gate = useRef({ shut: false, first: 0, second: 0, shownAt: 0, before: '', movedAt: Number.NEGATIVE_INFINITY })

  useEffect(() => {
    const own = gate.current
    own.before = theLetterThatCameBefore()
    /* The half second of (e) is measured from the new task appearing (owner, 21.12.2026), which for a window is its being put on the page. */
    own.shownAt = performance.now()

    /* Heard on the document: the Tab that brings the focus into the box is pressed outside it, at the title of the window. */
    const moving = (pressed: KeyboardEvent) => {
      if (MOVING.has(pressed.key.toLowerCase())) {
        own.movedAt = performance.now()
      }
    }

    document.addEventListener('keydown', moving, true)

    return () => {
      document.removeEventListener('keydown', moving, true)
      windowLeft()
      cancelAnimationFrame(own.first)
      cancelAnimationFrame(own.second)
    }
  }, [])

  const onFocusCapture = useCallback((focused: React.FocusEvent<HTMLElement>) => {
    if (!focused.target.matches('li[tabindex]')) {
      return
    }
    const own = gate.current

    /* A focus that a hand moved with Tab or an arrow is no new task and no card nobody has seen: the gate stays open and the half second is not started again (owner, 21.12.2026: the half second is measured only from a new task appearing). */
    if (performance.now() - own.movedAt < MOVED_BY_HAND) {
      return
    }

    cancelAnimationFrame(own.first)
    cancelAnimationFrame(own.second)
    own.shut = true
    own.first = requestAnimationFrame(() => {
      own.second = requestAnimationFrame(() => {
        own.shut = false
        own.shownAt = performance.now()
      })
    })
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

  return { className: 'pending-letters', onFocusCapture, onKeyDownCapture }
}
