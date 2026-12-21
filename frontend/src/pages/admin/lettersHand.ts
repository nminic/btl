/**
 * HOW LONG AFTER A NEW TASK IS DRAWN A SECOND PRESS OF THE SAME LETTER IS STILL THE HAND THAT DECIDED THE TASK BEFORE IT,
 * in milliseconds (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (e): „Brz drugi pritisak istog slova u prvih
 * 500 ms posle prikaza nove stavke se ne računa, kao `SECOND_PRESS_WITHIN` u `Prompt`, pa slučajni dupli pritisak ne odluči
 * stavku koja nije viđena”). The same half a second as `SECOND_PRESS_WITHIN` of `Prompt`, and measured as it is there: from
 * the moment the new task is shown (the second frame after it was put on the page), never from the first press.
 */
export const SECOND_PRESS_WITHIN = 500

/**
 * How long after a window goes away a window put on the page is the one that came on to it: the next task of the runs is a
 * window of its own, and measured in jsdom it stands 27 to 35 ms after the one before it went, in a commit of its own.
 * Longer than any frame, shorter than a hand that opens a window of its own.
 */
export const HANDED_OVER_WITHIN = 300

/** The letter that decided the last task and when its window went away, which the window that comes on to it reads. */
export const hand = { letter: '', leftAt: Number.NEGATIVE_INFINITY }

/** The letter of the task decided just before this window was put on the page, or none when this window was opened on its own. */
export function theLetterThatCameBefore(): string {
  return performance.now() - hand.leftAt < HANDED_OVER_WITHIN ? hand.letter : ''
}

/** Said when a window goes away, so the one that comes on to it reads the letter that decided its task. */
export function windowLeft(): void {
  hand.leftAt = performance.now()
}

/** A second press of the letter that decided the task before, in the half second after this one was shown, is not counted. */
export function isTheQuickSecondPress(letter: string, before: string, shownAt: number): boolean {
  return letter === before && performance.now() - shownAt < SECOND_PRESS_WITHIN
}

/**
 * A pointer was put down in the window: nothing is held on the keyboard any more (owner, 21.12.2026, PDL „Događaji faza 2
 * (radna lista)”, (g), and the S1 of the reviews of PRs 951 and 952): a task decided with a click leaves no letter in the hand,
 * so the first O at the next task is a first press and is not swallowed as the second of an O that was never pressed.
 */
export function putTheLetterDown(): void {
  hand.letter = ''
}

/** For a case that must start with no hand behind it. */
export function forgetTheHand(): void {
  hand.letter = ''
  hand.leftAt = Number.NEGATIVE_INFINITY
}
