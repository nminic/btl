import { Link } from 'react-router'
import { Unreadable } from '../../components/Unreadable'
import { combinePair, settled, useCompetitors, type FailedRead } from '../../data/useResource'
import { useEditions, type Edition } from '../../data/servedEditions'
import { goingTo } from '../../data/going'
import type { BtlEvent, Race } from '../../data/types'
import { formatDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import type { Going } from './GoingToEvent'
import { columnApart, LoyaltyClub } from './LoyaltyClub'
import { hasAPast, runningsShown, takesTheWholePage, type Band } from './loyalty'
import { PastVisits } from './PastVisits'
import type { Readers } from './RunnerFace'
import { useBand } from './useBand'

/** Where the two boxes stand: beside the others in a pair, or under them over the whole page. Asked at both places, and
 *  they are drawn at one. */
export type Place = 'pair' | 'under'

/**
 * „KLUB LOJALNOSTI" AND „ISTORIJSKA POSETA", side by side in a pair while the runnings fit in half of the page, and one
 * under the other over the whole of it once they do not (owner, 26.12.2026). In the pair the columns come second, and
 * over the whole page too.
 */
export function PastCards({
  place,
  runnings,
  here,
  readers,
  band,
  going,
}: {
  place: Place
  runnings: readonly Edition[]
  here: number
  readers: Readers
  band: Band
  going?: { edition: Edition; members: ReadonlySet<string> }
}) {
  if (!hasAPast(runnings)) {
    return null
  }

  const shown = runningsShown(runnings, going === undefined ? here : 0)
  const whole = takesTheWholePage(shown.length + (columnApart(shown, going?.edition) === undefined ? 0 : 1), band)

  if (whole !== (place === 'under')) {
    return null
  }

  return (
    <>
      <LoyaltyClub shown={shown} here={here} whole={whole} readers={readers} band={band} going={going} />
      <PastVisits shown={shown} here={here} whole={whole} band={band} />
    </>
  )
}

/** The runnings could not be read: said where they would stand, and the rest of the page is drawn without them. */
export function PastUnreadable({ failed }: { failed: FailedRead }) {
  const { t } = useI18n()

  return (
    <div className="profile__card">
      <Unreadable
        said={t('event.after.unreadable')}
        named={t('event.after.visits.title')}
        reading={failed.reading}
        onRetry={failed.readAgain}
      />
    </div>
  )
}

/** The way to the running before this one, where there is no club whose years would lead there (owner, 01.01.2027:
 *  „Kreni sa vezama između trka"). */
function PreviousEdition({ edition }: { edition: Edition }) {
  const { locale, t } = useI18n()

  return (
    <p className="event-page__note">
      {t('event.after.previous')}{' '}
      <Link to={`/${locale}/kalendar/${edition.slug}`}>{formatDate(edition.date, locale)}</Link>
    </p>
  )
}

/**
 * THE SAME TWO BOXES BEFORE THE RACE AND ON ITS DAYS, where the page reads nothing of the results itself. Nothing at all
 * until they are read: the page is whole without them, and a box held open for them would be a hole that sometimes closes.
 * Where the race has one running with results behind it and so no boxes, one line under the others leads to it, if no
 * running between it and this one stands without results.
 *
 * @param going who is going, where this reader is shown them (`GoingToEvent.tsx`): the column stands once somebody is
 */
export function EarlierRunnings({
  event,
  races,
  place,
  going,
}: {
  event: BtlEvent
  races: readonly Race[]
  place: Place
  going: Going | null
}) {
  const { memberNumber } = useSession()
  const band = useBand()
  const state = combinePair(settled(useEditions(event.slug)), useCompetitors())

  if (state.status !== 'ready') {
    return null
  }

  const [editions, competitors] = state.data

  if (editions.status === 'error') {
    return place === 'pair' ? <PastUnreadable failed={editions} /> : null
  }

  const ran = editions.data.filter((one) => one.date <= event.date && (one.id !== event.id || one.results.length > 0))

  if (!hasAPast(ran)) {
    const others = ran.filter((one) => one.id !== event.id)
    const only = others.find((one) => one.results.length > 0)
    /* „Previous edition" is not said of a running that a newer one stands after, with results or without, run or still
       ahead (owner, 01.01.2027: „Kreni", on never skipping such a running). */
    const previous = only !== undefined && others.every((one) => one.date <= only.date)

    return place === 'under' && previous ? <PreviousEdition edition={only} /> : null
  }

  const itself = editions.data.find((one) => one.id === event.id)
  const attendance = going?.state.status === 'ready' ? going.state.data[0] : []
  const members = new Set(
    races.filter((race) => race.eventId === event.id).flatMap((race) => goingTo(attendance, race.id)),
  )

  return (
    <PastCards
      place={place}
      runnings={ran}
      here={event.id}
      readers={{ people: new Map(competitors.map((one) => [one.memberNumber, one])), me: memberNumber }}
      band={band}
      going={members.size === 0 || itself === undefined ? undefined : { edition: itself, members }}
    />
  )
}
