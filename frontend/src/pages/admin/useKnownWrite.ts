import { useRef, useState } from 'react'
import type { Answer } from '../account/askTheServer'

export type Refusal = Exclude<Answer, { got: 'done' }>

/** What a window says after a write that did not end it. */
export type Told =
  /** The server said no, and why. */
  | { at: 'refused'; answer: Refusal }
  /** No answer came, and the server was asked since: it was not done. */
  | { at: 'notDone' }
  /** No answer came, and the server cannot be asked either. */
  | { at: 'unknown' }

/** An answer after which nobody can say whether the write went through: none at all, or a word of whoever stands before
 *  the portal. */
const isUnclear = (answer: Refusal): boolean => answer.got === 'nothing' || (answer.got === 'wrong' && answer.status >= 500)

/**
 * A WRITE THAT CANNOT BE TAKEN BACK, whose outcome is always the server's word and never a guess of the window (the review
 * of PR 985): an answer that was lost says nothing about what was done, so the server is asked what stands. While that is
 * not known the press asks again and sends nothing.
 *
 * <p>Once an answer was lost, a later refusal is not believed by itself either: the first press may have gone through after
 * the server was asked, and „the draft was changed from elsewhere, so nothing was done” would then be said of his own
 * publication.
 */
export function useKnownWrite<T extends object | true>({
  send,
  read,
  stands,
  onDone,
  onNotDone,
}: {
  send: () => Promise<Answer>
  /** What the answer that it was done carries, or null where it cannot be read. */
  read: (body: unknown) => T | null
  /** Asks the server whether it was done: what stands, `false` where it was not, null where he cannot be asked. */
  stands: () => Promise<T | false | null>
  onDone: (done: T) => void
  /** It was not done, or it is not known: whatever the window is drawn from is asked for again. */
  onNotDone: (answer: Refusal | null) => void
}) {
  const [working, setWorking] = useState(false)
  const [told, setTold] = useState<Told | null>(null)
  const doubted = useRef(false)

  async function press(): Promise<void> {
    setWorking(true)
    setTold(null)

    const answer = told?.at === 'unknown' ? null : await send()
    const said = answer?.got === 'done' ? read(answer.body) : null
    const refusal = answer === null || answer.got === 'done' || isUnclear(answer) ? null : answer

    doubted.current ||= said === null && refusal === null

    const done = said ?? (doubted.current ? await stands() : false)

    setWorking(false)

    if (done !== null && done !== false) {
      onDone(done)

      return
    }

    setTold(done === null ? { at: 'unknown' } : refusal === null ? { at: 'notDone' } : { at: 'refused', answer: refusal })
    onNotDone(refusal)
  }

  return { working, told, press: () => void press() }
}
