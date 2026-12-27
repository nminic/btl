import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { useToday } from '../../clock/useClock'
import { membersGoingByEvent, plannedBy } from '../../data/going'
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
type WhoGoes = {
  /** How many different members are going to each event, by the event's key. */
  counts: ReadonlyMap<number, number>
  /**
   * The races the reader himself said he is going to and has not run yet, and their events (owner, 27.12.2026, the approved
   * draft of the calendar: „a trka na koju ideš ima plav okvir i kvačicu"). The same rows the number is counted from and
   * the same reading his profile has of them (`plannedBy`), so nothing more is asked of the server.
   */
  races: ReadonlySet<number>
  events: ReadonlySet<number>
}

const NOBODY: WhoGoes = { counts: new Map(), races: new Set(), events: new Set() }

const Going = createContext<WhoGoes>(NOBODY)

/**
 * <p><b>The counting is a sibling of the calendar and not its parent</b>, the shape `event/GoingToEvent.tsx`'s
 * `WhoIsGoing` has and for its reason: put around the calendar, the component that asks would make the calendar a
 * different tree for a visitor and for a member, and the whole month would be drawn anew the moment the server says
 * who is reading.
 */
export function MembersGoing({ children }: { children: ReactNode }) {
  const { signedIn, memberNumber } = useSession()
  const counts = isActiveMember(signedIn)
  const [counted, setCounted] = useState<WhoGoes>(NOBODY)

  return (
    <Going.Provider value={counts ? counted : NOBODY}>
      {children}
      {counts && <Counted reader={String(memberNumber)} onCounted={setCounted} />}
    </Going.Provider>
  )
}

function Counted({ reader, onCounted }: { reader: string; onCounted: (counts: WhoGoes) => void }) {
  const attendance = useAttendance()
  const races = useRaces()
  const today = useToday()

  /* A count laid over a tile and not a list: while the two are read, or if either cannot be, the tiles are the
     tiles every other reader sees, and the calendar itself says its own failure (`Resource` on the screen). */
  const counts = useMemo(() => {
    if (attendance.status !== 'ready' || races.status !== 'ready') {
      return NOBODY
    }

    const his = plannedBy(attendance.data, races.data, reader, today)

    return {
      counts: membersGoingByEvent(attendance.data, races.data),
      races: new Set(his.map((race) => race.id)),
      events: new Set(his.map((race) => race.eventId)),
    }
  }, [attendance, races, reader, today])

  /* Before the paint, so the numbers are drawn in the same frame as the answer. */
  useLayoutEffect(() => {
    onCounted(counts)
  }, [counts, onCounted])

  return null
}

/** How many different members are going to this event, or zero for an event nobody is going to. */
export function useMembersGoing(eventId: number): number {
  return useContext(Going).counts.get(eventId) ?? 0
}

/** Who is going to what, for a screen that asks about a whole month at once. */
export function useWhoGoes(): WhoGoes {
  return useContext(Going)
}
