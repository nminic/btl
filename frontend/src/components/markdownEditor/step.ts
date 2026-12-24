import { closeHistory } from 'prosemirror-history'
import { Plugin, type Command, type Transaction } from 'prosemirror-state'

/*
 * WHAT ONE UNDO TAKES BACK.
 *
 * The history makes one step of the changes that touch each other and come within half a second. That is right for the
 * letters of a word and wrong for what a window or a button did: Backspace right after „Upiši u tekst" and then an undo
 * brought back the table from before the window, and what was written in it was lost to the redo too (review of PR 977,
 * round 6, S1). So such a change is a step of its own, apart from what came before it and from what comes after it.
 *
 * Bold, italic and a link taken off need nothing of this: they move no letter, so they touch no change beside them.
 */

const OWN_STEP = 'ownStep'

/** The change as a step of its own. */
export function ownStep(tr: Transaction): Transaction {
  return closeHistory(tr).setMeta(OWN_STEP, true)
}

/** The command, with whatever it does done as a step of its own. */
export function asOwnStep(command: Command): Command {
  return (state, dispatch, view) => command(state, dispatch && ((tr) => dispatch(ownStep(tr))), view)
}

/** Ends such a step where it is made: `closeHistory` parts a change only from the ones before it. */
export function endingOwnSteps(): Plugin {
  return new Plugin({
    appendTransaction: (made, _, state) => (made.some((tr) => tr.getMeta(OWN_STEP) === true) ? closeHistory(state.tr) : null),
  })
}
