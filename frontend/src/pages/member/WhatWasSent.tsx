import { Link } from 'react-router'
import { raceKind } from '../../data/raceKind'
import type { RaceKind } from '../../data/types'
import type { FormValues } from '../../forms/types'
import { formatDistance, formatDuration, formatList } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { RaceLine, type NamedRace } from '../event/RaceLine'

const PROOFS = ['link', 'photo', 'comment'] as const

/**
 * WHAT THE CONFIRMATION SHOWS OF WHAT WAS SENT (owner, 30.12.2026, over the draft): the race, the time and the kinds of
 * proof, so whoever sent it sees at once that he sent the right one, and can still correct it.
 *
 * <p><b>Plain data and nothing else</b>, because it travels in the entry of the browser's history (`pages/sent.ts`) and is
 * read back after a refresh, and after a new release over an entry the old one wrote. So it is read by name and each part is
 * asked for: an entry that carries none of it is still the confirmation it was.
 */
export type SentRace = {
  /** The number the server gave what was sent, or null where it said none. */
  id: number | null
  name: string
  date: string
  kind: RaceKind
  distanceKm: number
  seconds: number
  proof: string[]
}

/** Which of the three stand in the boxes of the form. */
export function proofIn(values: FormValues): string[] {
  return PROOFS.filter((one) => String(values[one]).trim() !== '')
}

export function whatIsSent(
  race: Pick<NamedRace, 'name' | 'date' | 'kind' | 'distanceKm'>,
  seconds: number,
  proof: string[],
  body: unknown,
): SentRace {
  const id: unknown = Reflect.get(Object(body), 'id')

  return {
    id: typeof id === 'number' ? id : null,
    name: race.name,
    date: race.date,
    kind: raceKind(race.kind),
    distanceKm: race.distanceKm,
    seconds,
    proof,
  }
}

const read = (sent: unknown, part: keyof SentRace): unknown => Reflect.get(Object(sent), part)

/** The race that was sent, on one line, with what was run and what proves it. Nothing for an entry that does not say. */
export function WhatWasSent({ sent }: { sent: unknown }) {
  const { locale, t } = useI18n()
  const name = read(sent, 'name')
  const proof = read(sent, 'proof')

  if (typeof name !== 'string' || !Array.isArray(proof)) {
    return null
  }

  const kind = raceKind(String(read(sent, 'kind')))
  const distanceKm = Number(read(sent, 'distanceKm'))
  const seconds = Number(read(sent, 'seconds'))
  const far = formatDistance(distanceKm, locale, 2, 0)
  const long = formatDuration(seconds)

  return (
    <RaceLine
      race={{ name, date: String(read(sent, 'date')), kind, distanceKm, limitSeconds: seconds }}
      figure={kind === 'time' ? far : kind === 'free' ? `${far} · ${long}` : long}
      below={t('newResult.proofGiven', {
        proof: formatList(PROOFS.filter((one) => proof.includes(one)).map((one) => t(`newResult.proofOf.${one}`)), locale),
      })}
    />
  )
}

/** The way back to what was just sent, while it waits (owner, 30.12.2026). Nothing where the server gave it no number. */
export function ChangeWhatWasSent({ sent }: { sent: unknown }) {
  const { locale, t } = useI18n()
  const id = read(sent, 'id')

  return typeof id === 'number' ? (
    <Link className="button button--secondary" to={`/${locale}/rezultat/novi?izmena=${id}`}>
      {t('newResult.changeTheSent')}
    </Link>
  ) : null
}
