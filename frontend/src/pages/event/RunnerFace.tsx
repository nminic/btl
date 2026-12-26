import type { ReactNode } from 'react'
import { Portrait } from '../../components/Portrait'
import type { Competitor, WhoRanIt } from '../../data/types'
import { ProfileLink } from '../profile/ProfileLink'
import { facing } from './GoingToEvent'

/** The members the portal lists, by number, and the number of whoever is reading. */
export type Readers = { people: Map<string, Competitor>; me: string | null }

/**
 * THE FACE OF WHOEVER RAN: his picture where the list of competitors gives this reader one, and his initials otherwise,
 * which is also what a member whose fee has run out has, who is on no list but is named by his result (PDL P11,
 * 03.10.2026), and what a hidden profile has for every reader (`facing`). The reader's own is gold and is said nothing
 * else about (owner, 26.12.2026: „Nemoj da piše Ti, nego isti šablon kao za ostale učesnike").
 */
export function RunnerFace({
  runner,
  memberNumber,
  readers,
}: {
  runner: WhoRanIt | null
  memberNumber: string | null
  readers: Readers
}) {
  const listed = memberNumber === null ? undefined : readers.people.get(memberNumber)
  const unlisted = runner === null ? undefined : { ...runner, photo: null, crop: null, smallPhoto: null }
  const mine = memberNumber !== null && memberNumber === readers.me

  return (
    <span className={mine ? 'ran-face ran-face--me' : 'ran-face'}>
      <Portrait competitor={listed === undefined ? unlisted : facing(listed)} />
    </span>
  )
}

/** His name, leading to his profile where he has one the portal lists, and as words where he does not. */
export function RunnerName({
  memberNumber,
  readers,
  children,
}: {
  memberNumber: string | null
  readers: Readers
  children: ReactNode
}) {
  const listed = memberNumber === null ? undefined : readers.people.get(memberNumber)

  return listed === undefined ? children : <ProfileLink competitor={listed}>{children}</ProfileLink>
}

export function nameOf(runner: { firstName: string; lastName: string }): string {
  return `${runner.firstName} ${runner.lastName}`
}

/** „Nikola M.", under a circle, where the whole name has no room. */
export function shortNameOf(runner: { firstName: string; lastName: string }): string {
  return `${runner.firstName} ${runner.lastName.slice(0, 1)}.`
}
