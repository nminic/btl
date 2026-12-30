import { useCallback, useContext } from 'react'
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router'

/**
 * What a screen shows after it has sent something, and what lies under it when the reader
 * presses the browser's own way back.
 *
 * **Why this exists at all.** Owner, 05.09.2026: „Back na pregledaču uvek treba da radi
 * tako da kad bi vratilo na formu koja je bila popunjena pa poslata, da se preskoči i vrati
 * još na smisleni nivo nazad. Primera radi Nazad sa potvrde poslatog rezultata treba da
 * vodi na formu Moji rezultati, a ne na formu za slanje rezultata." The four screens that
 * confirm a sending drew that confirmation in place, so the address under it was the form
 * itself, filled in and already sent. Pressing back offered a member the chance to send it
 * a second time.
 *
 * **How the level gets underneath.** The entry the form stands on is replaced by the
 * confirmation at once, that entry is then replaced by the level, and the confirmation is
 * pushed on top of it. More than one step, because there is no way to insert an entry beneath
 * the one you are standing on: the browser only ever replaces where you are or moves you
 * somewhere new.
 *
 * **Why the steps after the first wait for one another.** The router moves to a screen only
 * once that screen's piece is loaded (`app/screens.tsx`), and a second navigation started
 * before then calls the first one off. Both used to be started in one breath, so for a level
 * the reader had not opened yet the level was never written and the confirmation was pushed on
 * top of the form: back led to the form, empty (measured 30.12.2026, 3 times of 3).
 *
 * **What the reader sees meanwhile is the confirmation.** The first step is to the address he
 * is on, whose screen is there, so the form is gone before the level is asked for and cannot be
 * sent a second time; the router then keeps the confirmation drawn until the level is loaded.
 * The level itself is never drawn: the step off it follows in the same turn as its arrival,
 * before React has drawn anything.
 *
 * **Why what was sent travels in the address rather than in the screen.** The second step
 * is a navigation, so the screen is drawn again from nothing and any answer it was holding
 * in itself would be gone with it. The router carries a piece of state with a location,
 * which is exactly as long-lived as the entry it belongs to, so the confirmation lives and
 * dies with the entry a reader can go back from.
 */
/** Whether this entry is the confirmation of something sent, and what was sent. */
export function useSent(): unknown {
  const { state } = useLocation()

  /* **One question, not three.** What the router hands back is whatever was put there,
     and this portal does not assert types over values it did not make (ADL A14), so it is
     read with `Reflect.get`. Asked as „is it an object, and does it have this in it", two
     of those three questions have no living answer of their own: nothing on this portal
     puts anything but this in a location's state. `Object` makes a wrapper of whatever is
     not one, and a wrapper has no `sent` in it either, so the same answer comes back
     without a branch nobody can reach. */
  return state === null ? undefined : Reflect.get(Object(state), 'sent')
}

/** The name of the mark on the step that writes the level under a confirmation. */
const UNDERNEATH = 'underneathASending'

/**
 * The address of the confirmation, where a navigation is the one that writes the level under it,
 * and nothing for any other; read off the state of the navigation.
 *
 * Asked by the reload after a deploy (`app/staleChunks.ts`): the reader is not on his way to that
 * level, he is standing on the confirmation, so a piece found missing there writes the two entries
 * and reads the page again on the confirmation.
 */
export function confirmationOver(state: unknown): string | undefined {
  const over: unknown = Reflect.get(Object(state), UNDERNEATH)

  return typeof over === 'string' ? over : undefined
}

/**
 * Says that something has been sent, putting `level` under the confirmation.
 *
 * `level` is the address a reader should land on when they press back, named per screen in
 * `btl-produkt/PDL.md`: the list of one's own results for a result, the event for a
 * comment, the list of teams for a proposal, the team itself for a change to one.
 */
export function useSend(): (level: string, sent: unknown) => void {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  /* The router itself, and only to be read: after a wait, what the screen that called has in
     hand is where the reader was, and it may be gone altogether. */
  const data = useContext(UNSAFE_DataRouterContext)

  return useCallback(
    (level: string, sent: unknown) => {
      const here = `${pathname}${search}`
      /* A new object for every sending, so that arriving is told apart by identity. */
      const underneath = { [UNDERNEATH]: here }

      void navigate(here, { replace: true, state: { sent } })
      void Promise.resolve(navigate(level, { replace: true, state: underneath })).then(() => {
        /* Only where that step is where the reader now stands. Somebody who pressed back or a
           link while the level was on its way called it off, and is left where he went. A level
           whose piece failed to load is still arrived at, and the confirmation goes on top.
           A router with no data router (some cases draw a screen in one) loads nothing, so
           there is nothing that could have called the step off. */
        if (data === null || data.router.state.location.state === underneath) {
          void navigate(here, { state: { sent } })
        }
      })
    },
    [navigate, pathname, search, data],
  )
}
