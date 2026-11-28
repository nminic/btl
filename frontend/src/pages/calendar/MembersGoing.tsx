import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { membersGoingByEvent } from '../../data/going'
import { useAttendance, useRaces } from '../../data/useResource'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'

/**
 * HOW MANY MEMBERS ARE GOING TO EACH EVENT, for the small number before the dots of a tile on the calendar.
 *
 * Owner, 28.11.2026 (PDL P6, „Najava dolaska ide na nivo TRKE"): „Na kalendaru hoću da se pre tačaka ispisuje
 * sitnim brojem koliko BTL članova se prijavilo da ide na taj događaj". Chosen the same day between offered
 * outcomes: the number is seen by ACTIVE MEMBERS ONLY (against the recommendation „svi, samo broj"), and not by
 * the administration as such, which reads who is going on the event page but is not shown the number; it counts
 * DIFFERENT members going to any race of the event (`data/going.ts`); and where nobody is going nothing stands.
 *
 * A context and not a property handed through the month, the week and the day, because the tile is drawn from
 * three screens and four depths and the number is the same answer for all of them. Whoever is not an active
 * member is handed nothing and nothing is asked of the server for him; the session says who that is
 * (`roles/activeMemberOrAdministration.ts`, the one home of the fact).
 */
const Going = createContext<ReadonlyMap<number, number>>(new Map())

export function MembersGoing({ children }: { children: ReactNode }) {
  const { signedIn } = useSession()

  return isActiveMember(signedIn) ? <Counted>{children}</Counted> : children
}

function Counted({ children }: { children: ReactNode }) {
  const attendance = useAttendance()
  const races = useRaces()

  /* A count laid over a tile and not a list: while the two are read, or if either cannot be, the tiles are the
     tiles every other reader sees, and the calendar itself says its own failure (`Resource` on the screen). */
  const counts = useMemo(
    () =>
      attendance.status === 'ready' && races.status === 'ready'
        ? membersGoingByEvent(attendance.data, races.data)
        : new Map<number, number>(),
    [attendance, races],
  )

  return <Going.Provider value={counts}>{children}</Going.Provider>
}

/** How many different members are going to this event, or zero for an event nobody is going to. */
export function useMembersGoing(eventId: number): number {
  return useContext(Going).get(eventId) ?? 0
}
