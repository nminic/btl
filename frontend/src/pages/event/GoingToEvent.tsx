import { ProfileLink } from '../profile/ProfileLink'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Portrait } from '../../components/Portrait'
import { clearResourceCache } from '../../data/client'
import { goingTo } from '../../data/going'
import { combinePair, useAttendance, useCompetitors, type ResourceState } from '../../data/useResource'
import type { Attending, Competitor } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { isMember, type Role } from '../../roles/context'
import { isActiveMemberOrAdministration } from '../../roles/activeMemberOrAdministration'
import type { SignedIn } from '../../session/context'
import { askTheServer, type Answer } from '../account/askTheServer'
import { WHEN_SAYING_YOU_ARE_GOING } from '../account/refusals'
import { ServerSaid } from '../account/ServerSaid'
import './GoingToEvent.css'

/**
 * WHO IS GOING TO EACH RACE OF AN EVENT, AND THE SWITCH THAT SAYS SO: the circles stand on the start of the lane of the
 * race and the switch at its end (`StartLanes.tsx`).
 *
 * A stated intention and nothing more (PDL P10, from the beginning): the portal points at the organiser's
 * own entry form and never pretends to be it. What it is for is that two members going to the same race in
 * another town share a car.
 *
 * **BY THE RACE AND NOT BY THE EVENT, SINCE 28.11.2026.** The owner: „Želim da se takmicari prijavljuju
 * ubuduće na nivou trke, a ne događaja" (PDL P6), and, choosing between offered outcomes the same day: the
 * switch „Idem" and who is going stand beside EVERY race, a member may say so on more than one race of one
 * event, and each race is a switch of its own. Until that day this was one section under the table of
 * races, for the whole event.
 *
 * **CIRCLES AND NOT A LIST OF NAMES, SINCE 28.11.2026.** The owner: „Umesto da se kao sada ispisuju imena
 * ljudi koji dolaze na događaj ispod, zelim da se u redu trke pojavljuju kružići sa slikama ili inicijalima
 * članova ko dolazi na tu trku." Chosen the same day: a circle leads to the member's profile (so the
 * envelope beside a name is gone, and a note is written from the profile, `profile/WriteToMember.tsx`); all
 * of them stand, wrapping onto more lines when there are many; a member with no picture, or with a hidden
 * profile, gets his initials, and a hidden profile never its picture.
 *
 * **For active members and the administration, since 03.10.2026.** PDL records the choice as „Najavu dolaska
 * daju i spisak najavljenih vide aktivni članovi (važeća članarina), a spisak vidi i administracija". So a
 * visitor sees nothing here and nothing is asked of the server for him, and neither does anybody signed in
 * whose fee is not standing; a moderator and the superadmin read who is going; and the switch is a member's
 * in good standing, a moderator's included where he races. Asked of
 * `roles/activeMemberOrAdministration.ts`, the one home of that question on the screen.
 *
 * **THE SERVER KEEPS IT, AND THE SCREEN DRAWS ONLY WHAT THE SERVER SAYS** (owner, 03.10.2026: „Mora da se
 * zapamti!"). A press goes to `PUT` or `DELETE /api/attendance/{race}`, and what the switch and the circles
 * show is read back from `GET /api/attendance` once the server has said yes - never the press itself.
 *
 * **Only ahead of the race**, by the race's own day and Belgrade's (`clock/context.ts`): a lane asks this only
 * of a race whose day has not passed. A tab left open across midnight can still be refused in words
 * (`WHEN_SAYING_YOU_ARE_GOING`) until the clock's next look.
 */

/** Whether this reader is shown who is going at all, and so whether anything is asked of the server. */
export function readsWhoIsGoing(role: Role, signedIn: SignedIn | null): boolean {
  return isMember(role) && isActiveMemberOrAdministration(role, signedIn)
}

/** What every lane of one event reads: one answer for all of them, and the way to ask for it again. */
export type Going = {
  state: ResourceState<[Attending[], Competitor[]]>
  /** Said once the server has answered a press with yes, so every lane of the event reads again. */
  changed: () => void
}

/**
 * THE ONE READ OF WHO IS GOING FOR A WHOLE EVENT, and its revision.
 *
 * One and not one per race: a press on one race changes the answer the others are drawn from too, and two
 * reads of one address with two revisions would be two answers that can disagree on one screen. The cache
 * is dropped and the revision bumped in one breath, because either alone is a half - dropped without the
 * bump nothing re-reads, bumped without the drop the read is handed the very answer that was true before
 * the press (`theInboxHasChanged` gives the same reason for the inbox).
 *
 * <p><b>The reading is a sibling of what is drawn and not its parent.</b> The two lists are asked for only by a
 * reader who is going to be shown them, so the hooks that ask live in a component that is drawn only then;
 * put around the lanes, that component would make them a different tree for a visitor and for a member,
 * and every lane would be drawn anew the moment the server says who is reading. Beside them, the lanes
 * stay the ones they were and only the circles and the switches come and go.
 */
export function WhoIsGoing({
  reads,
  children,
}: {
  /** Whether this reader is shown who is going (`readsWhoIsGoing`). */
  reads: boolean
  children: (going: Going | null) => ReactNode
}) {
  const [read, setRead] = useState<Going | null>(null)

  return (
    <>
      {children(reads ? read : null)}
      {reads && <Read onRead={setRead} />}
    </>
  )
}

function Read({ onRead }: { onRead: (going: Going | null) => void }) {
  const [revision, setRevision] = useState(0)
  const attendance = useAttendance(revision)
  const competitors = useCompetitors()
  /* Kept as one value while neither read changes, so the lanes are told only when there is something new. */
  const state = useMemo(() => combinePair(attendance, competitors), [attendance, competitors])
  const changed = useCallback(() => {
    clearResourceCache('attendance')
    setRevision((was) => was + 1)
  }, [])

  /* Before the paint, so the lanes are drawn in the same frame as the answer. */
  useLayoutEffect(() => {
    onRead({ state, changed })
  }, [state, changed, onRead])

  /* And nothing is left behind for a reader who stops being one (a member signing out in place). */
  useLayoutEffect(() => () => onRead(null), [onRead])

  return null
}

/**
 * WHO IS GOING TO ONE RACE, named and in the order the league lists people.
 *
 * Nobody while the two lists are on their way or cannot be read, which the box of the lanes says once for all of them.
 * A number with no record in the list of members is somebody the server no longer names (his fee has lapsed, owner,
 * 13.09.2026, or he is gone): there is no face, no initials and no profile to draw for him, so he is not drawn.
 */
export function goingToTheRace(going: Going | null, raceId: number, locale: string): Competitor[] {
  if (going === null || going.state.status !== 'ready') {
    return []
  }

  const [attendance, competitors] = going.state.data

  return goingTo(attendance, raceId)
    .map((number) => competitors.find((one) => one.memberNumber === number))
    .filter((who): who is Competitor => who !== undefined)
    .sort((left, right) => left.lastName.localeCompare(right.lastName, locale))
}

/** Whether the server says this member is going to this race. Asked of the answer itself and not of the faces drawn from
 *  it, so a switch is right for a member the list of members has not caught up with. */
export function isGoing(going: Going, raceId: number, me: string | null): boolean {
  return me !== null && going.state.status === 'ready' && goingTo(going.state.data[0], raceId).includes(me)
}

/** The members going to one race, as circles on its start. */
export function GoingFaces({ people, label, me }: { people: Competitor[]; label: string; me: string | null }) {
  const { t } = useI18n()

  if (people.length === 0) {
    return null
  }

  return (
    /* A list of people, so it is read as one, and named by the race for a reader who hears it rather
       than sees which lane it stands in. */
    <ul className="going__faces" aria-label={t('event.goingTo', { race: label })}>
      {people.map((who, place) => {
        const name = `${who.firstName} ${who.lastName}`

        return (
          <li key={who.memberNumber} style={{ '--place': place }}>
            {/* Leads to the profile (owner, 28.11.2026), unless this reader may not open it, and then it
                is the circle and the name said out loud, and no link. The name is the link's own, and the
                circle inside it is decoration (`Portrait`), so the name is read once. `title` is the same
                name for a pointer that rests on it. */}
            <ProfileLink
              competitor={who}
              className={who.memberNumber === me ? 'going__face event-face event-face--me' : 'going__face event-face'}
              title={name}
              label={name}
            >
              <Portrait competitor={facing(who)} />
            </ProfileLink>
          </li>
        )
      })}
    </ul>
  )
}

/** A member as his circle is drawn on the page of an event: a hidden profile never shows its picture here, whoever reads
 *  (owner, 28.11.2026: „skriven profil nikad sliku"), so the circle is handed none and draws the initials. */
export function facing(who: Competitor): Competitor {
  return who.profileHidden ? { ...who, photo: null } : who
}

/**
 * THE SWITCH THAT SAYS A MEMBER IS GOING, and what the server answered to it.
 *
 * It is handed out as two pieces because the lane stands them in two places: the switch at the end of the lane, and what
 * is said about it under the whole lane.
 */
export function useGoingSwitch({
  raceId,
  label,
  going,
  me,
}: {
  raceId: number
  /** How the race is said where it has to be told from the other races of the event (`data/raceLabel.ts`). */
  label: string
  going: Going | null
  me: string | null
}): { button: ReactNode; said: ReactNode } {
  const { t } = useI18n()
  /** While a press is out, which is what the line under the lane says. */
  const [saying, setSaying] = useState(false)
  /** What the server answered a press, where it answered anything but yes. */
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  /** A second press while the first is still out is not sent: the two would cross on the way, and the verb
   *  of the second would be chosen from an answer the first is about to make untrue. A ref and not state,
   *  because a ref is read and written in the same tick and a redraw cannot land between two presses that
   *  arrive before one answer does. */
  const outstanding = useRef(false)

  /* Nothing to say for a race he has already run: his result on it is in. */
  if (
    going === null ||
    going.state.status !== 'ready' ||
    going.state.data[0].some((one) => one.raceId === raceId && one.memberNumber === me && one.resultEntered)
  ) {
    return { button: null, said: null }
  }

  const { changed } = going
  const iAmGoing = isGoing(going, raceId, me)

  /**
   * Says it to the server, and lets the circles say what came of it. The verb is the served answer's: on
   * it, the press takes the name off; off it, the press puts it on. Nothing on the screen moves until the
   * server has answered, and then only through the answer read again.
   */
  async function say(): Promise<void> {
    if (outstanding.current) {
      return
    }

    outstanding.current = true
    setSaying(true)
    setRefusal(null)

    const answer = await askTheServer(`/api/attendance/${String(raceId)}`, {}, iAmGoing ? 'DELETE' : 'PUT')

    outstanding.current = false
    setSaying(false)

    if (answer.got === 'done') {
      changed()

      return
    }

    setRefusal(answer)
  }

  return {
    /* A switch, not a press: pressing it again takes the name off (owner, 11.08.2026). `aria-pressed`
       says which of the two it is in, and the sheet draws a tick on it and fills it with gold. The word on it
       is the owner's, „Idem" (28.11.2026); out loud it names the race as well, because every race of the event
       has one and „Idem" said four times is one control said four times (WCAG 2.2 SC 2.4.6). The name begins
       with the visible word (SC 2.5.3). */
    button: (
      <button
        type="button"
        className="button button--secondary button--compact going__switch"
        aria-pressed={iAmGoing}
        aria-label={t('event.goingOnRace', { race: label })}
        onClick={() => {
          void say()
        }}
      >
        {t('event.goingOn')}
      </button>
    ),
    said:
      saying || refusal !== null ? (
        <div className="going__said">
          {saying && <p role="status">{t('event.commentSending')}</p>}
          {refusal !== null && <ServerSaid answer={refusal} refusals={WHEN_SAYING_YOU_ARE_GOING} />}
        </div>
      ) : null,
  }
}
