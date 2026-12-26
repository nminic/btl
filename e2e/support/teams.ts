/**
 * WHAT THE CASES OF THE TEAMS MAKE FOR THEMSELVES AND READ BACK (T1, T2 and the team of P4): a team made by the
 * administration's own route, and the public list of teams as a visitor is served it through nginx.
 *
 * <p><b>A team exists on the days of the suite a team may be made on</b> (`A_TEAM_MAY_BE_MADE_ON`, held to the server
 * by `public.e2e.ts`): the day the transfer window is open and, since 22.12.2026, from 1 January to 31 March (PDL P13,
 * „Član bez tima od 1. januara do 31. marta sme i da osnuje nov tim"). PDL, „Prozor za osnivanje tima vezuje oba pozivaoca:
 * i člana, i administraciju kad tim pravi direktno." (26.09.2026). A case that needs one on another day is not made, never
 * reached for by SQL.
 */
import { expect, type Locator } from '@playwright/test'
import { theSuperadmin, type Member } from './league.ts'
import { open, type Visit } from './opening.ts'
import { Person } from './portal.ts'
import { literally } from './reading.ts'
import { notMeasured, type State } from './stack.ts'
import { press, shown } from './visits.ts'
import { words } from './words.ts'

export type PublicTeam = { id: number; slug: string; name: string }

function isTeam(one: unknown): one is PublicTeam {
  return typeof one === 'object' && one !== null && 'id' in one && typeof one.id === 'number' && 'slug' in one && typeof one.slug === 'string' && 'name' in one && typeof one.name === 'string'
}

/** Every team `GET /api/teams` serves to a visitor, through nginx. */
export async function theTeams(state: State): Promise<PublicTeam[]> {
  const read: unknown = await (await fetch(`${state.portal}/api/teams`, { signal: AbortSignal.timeout(30_000) })).json()

  return (Array.isArray(read) ? read : []).filter(isTeam)
}

/** The team of that name a visitor is served, or nothing. */
export const theTeamNamed = async (state: State, name: string) => (await theTeams(state)).find((one) => one.name === name)

/** A country of the codebook's region, as the forms send it (`/api/countries`). */
export async function aCountry(state: State): Promise<string> {
  const read: unknown = (await new Person(state.backend).send('GET', '/api/countries')).json()
  const region: unknown = typeof read === 'object' && read !== null && 'region' in read ? read.region : undefined
  const first: unknown = Array.isArray(region) ? region[0] : undefined
  const code = typeof first === 'object' && first !== null && 'code' in first ? String(first.code) : ''

  if (code === '') {
    throw notMeasured('/api/countries served no country of the region')
  }

  return code
}

/**
 * A TEAM MADE BY THE ADMINISTRATION, with `organizer` as its organizer and so its administrator (`POST /api/teams/direct`,
 * PDL 23.11.2026, „organizator odmah ulazi u tim ... i postaje administrator tima"). The SETTING of a case that needs a
 * team to stand; the flow of a proposal is T1's and goes through the screens.
 */
export async function aTeamOf(state: State, name: string, organizer: Member): Promise<PublicTeam> {
  const made = await theSuperadmin(state).send('POST', '/api/teams/direct', { name, city: 'Beograd', country: await aCountry(state), organizerMemberNumber: organizer.memberNumber })

  if (made.status !== 201) {
    throw notMeasured(`POST /api/teams/direct answered ${made.status}: ${made.text.slice(0, 300)}`)
  }

  const team = await theTeamNamed(state, name)

  if (team === undefined) {
    throw notMeasured(`the team ${name} was made and GET /api/teams does not serve it`)
  }

  return team
}

/**
 * THE CARD OF AN ITEM OF THE QUEUE OF TEAMS, in the window of its item over the screen „Timovi” (phase 3 of it, 21.12.2026: the queue „Novi
 * timovi” is gone; the screen is the superadmin's, and since 26.12.2026 a moderator's who holds `entity:teams`).
 *
 * The row whose text carries `of` is looked up in the table, the action of its kind is pressed („Odobri predlog”, „Odobri izmenu”, „Odobri logo”;
 * the name of a team that waits is the row's own), and the card is the list item of the window, which is the card of the old queue drawn once.
 * Waits for what it opens, so a case that arrives before the answers do waits on them and not on the clock.
 */
export async function theCardOfTheItem(
  visit: Visit,
  portal: string,
  of: string,
  action: 'teamTable.approveProposal' | 'teamTable.approveEdit' | 'teamTable.approveLogo',
): Promise<Locator> {
  await open(visit, `${portal}/sr/administracija/timovi`)

  const row = visit.page.getByRole('row').filter({ hasText: of })

  await expect(row, `the table of teams does not hold ${of} once`).toHaveCount(1)
  await press(row.getByRole('button', { name: new RegExp(`^${literally(words(action))}`) }))

  const window = visit.page.getByRole('dialog', { name: /^(Predlog tima|Izmena tima|Logo tima):/ })

  await shown(window, `the window of ${of} did not open`)

  return window.getByRole('listitem')
}
