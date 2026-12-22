import type { Competitor, LeadingGround, PendingItem, Team } from '../../data/types'

/**
 * THE RULES OF THE SCREEN „TIMOVI” OF THE ADMINISTRATION, PHASE 1, AS FUNCTIONS OF WHAT THE SERVER SERVED.
 *
 * <p>The owner's plan, 19.12.2026 and 20.12.2026 („Timovi: konačan plan administrativnog ekrana”, runda 4): every
 * team is one row, every proposal of a new team that waits is one row as well, and a change of a team's data or a
 * logo that waits is an action in the row of the team it is about, not a row of its own. Read off two answers that
 * already exist: `/api/teams` and the waiting items of `/api/verification` on the queue of teams, each of which names
 * its team by `subjectId` (`VerificationApi`: `coalesce(tp.team_id, v.team_id, …) as subject_id`), measured
 * 20.12.2026; a proposal names none, since there is no team yet.
 */

/** The address of the screen, which it took over from the old „Timovi” in phase 3 (the plan of 20.12.2026). */
export const TEAM_TABLE_PATH = 'administracija/timovi'

/** The address it stood at in phases 1 and 2, kept so that a bookmark made then still leads here. */
export const TEAM_TABLE_PROVISIONAL_PATH = 'administracija/timovi-pregled'

/** The two views (owner, 19.12.2026): „Svi timovi” and „Zahteva akciju”. */
export type Operational = 'all' | 'action'

/** The three kinds of the work list, in the order the plan draws them: „Novi timovi”, „Izmene”, „Logoi”. */
export const TEAM_TASKS = ['proposal', 'edit', 'logo'] as const

export type TeamTaskKind = (typeof TEAM_TASKS)[number]

/** One thing waiting for a decision, with the item it is and the day it was sent. */
export type TeamTask = { kind: TeamTaskKind; item: PendingItem }

/**
 * ONE ROW: a team, or a proposal of a new one. A change or a logo whose team is no longer there (deleted while it
 * waited) is a row of its own as well, so it is not lost from the screen; its window says it cannot be approved
 * and „Odbij” works (the plan, „tim obrisan u međuvremenu”).
 */
export type TeamLine =
  | { sort: 'team'; key: string; team: Team; members: readonly Competitor[]; tasks: TeamTask[] }
  | { sort: 'proposal'; key: string; item: PendingItem; tasks: TeamTask[] }

/** Which kind of the work list a waiting item of the queue of teams is (`VerificationApi`, `kind`). */
export function kindOf(item: PendingItem): TeamTaskKind {
  return item.kind === 'teamEdit' ? 'edit' : item.kind === 'teamLogo' ? 'logo' : 'proposal'
}

/** The order of two waiting items, oldest first: the day sent, then the order they were written in. */
export function byAge(one: PendingItem, other: PendingItem): number {
  return one.date.localeCompare(other.date) || one.id.localeCompare(other.id, undefined, { numeric: true })
}

/**
 * EVERY ROW OF THE SCREEN, unordered: each team with the members `/api/competitors` puts in it and the items that
 * wait about it, and each proposal (or item whose team is gone) as a row of its own.
 */
export function linesOf(
  teams: readonly Team[],
  competitors: readonly Competitor[],
  waiting: readonly PendingItem[],
): TeamLine[] {
  const known = new Set(teams.map((team) => String(team.id)))
  const aboutATeam = (item: PendingItem) => item.subjectId !== '' && known.has(item.subjectId)

  return [
    ...teams.map(
      (team): TeamLine => ({
        sort: 'team',
        key: `team-${String(team.id)}`,
        team,
        members: competitors.filter((one) => one.teamId === team.id),
        tasks: waiting
          .filter((item) => item.subjectId === String(team.id))
          .sort(byAge)
          .map((item) => ({ kind: kindOf(item), item })),
      }),
    ),
    ...waiting
      .filter((item) => !aboutATeam(item))
      .map((item): TeamLine => ({ sort: 'proposal', key: `item-${item.id}`, item, tasks: [{ kind: kindOf(item), item }] })),
  ]
}

/** The name a row is read by: the team's, or the name a proposal asks for. */
export function nameOf(line: TeamLine): string {
  return line.sort === 'team' ? line.team.name : line.item.subject
}

/**
 * „SVI TIMOVI”: the teams by name, and the proposals at the end, the oldest first (owner, 19.12.2026: „Predlog
 * novog tima je red i u „Svi timovi”, na kraju spiska, najstariji prvi”).
 */
export function inTheOrderOfAll(lines: readonly TeamLine[]): TeamLine[] {
  const teams = lines.filter((line) => line.sort === 'team')
  const proposals = lines.filter((line): line is Extract<TeamLine, { sort: 'proposal' }> => line.sort === 'proposal')

  return [
    ...[...teams].sort((one, other) => nameOf(one).localeCompare(nameOf(other), 'sr')),
    ...[...proposals].sort((one, other) => byAge(one.item, other.item)),
  ]
}

/** The oldest task of a row among the kinds chosen, or nothing where the row has none of them. */
function oldestOf(line: TeamLine, chosen: ReadonlySet<TeamTaskKind>): PendingItem | undefined {
  return line.tasks.filter((task) => chosen.has(task.kind)).map((task) => task.item).sort(byAge)[0]
}

/**
 * „ZAHTEVA AKCIJU”: the rows with a task of a kind chosen, the oldest task first whatever its kind (owner, 19.12.2026:
 * „U „Zahteva akciju” najstarija stavka prva, bez obzira na vrstu”), a team with two tasks standing by the oldest of
 * them still waiting (the plan, M01: „tim sa više zahteva stoji po najstarijem preostalom”).
 */
export function inTheOrderOfAction(lines: readonly TeamLine[], chosen: ReadonlySet<TeamTaskKind>): TeamLine[] {
  return lines
    .map((line) => ({ line, oldest: oldestOf(line, chosen) }))
    .filter((one): one is { line: TeamLine; oldest: PendingItem } => one.oldest !== undefined)
    .sort((one, other) => byAge(one.oldest, other.oldest))
    .map(({ line }) => line)
}

/**
 * THE NUMBERS BESIDE THE VIEWS AND THE KINDS. Rows and not items (the plan: „Broj je broj redova, ne stavki: tim sa
 * izmenom i logom na čekanju broji se jednom”); a proposal is counted in „Svi timovi” (owner, 19.12.2026).
 */
export function countsOf(lines: readonly TeamLine[]): { all: number; action: number; kinds: Record<TeamTaskKind, number> } {
  const kinds: Record<TeamTaskKind, number> = { proposal: 0, edit: 0, logo: 0 }

  for (const line of lines) {
    for (const kind of new Set(line.tasks.map((task) => task.kind))) {
      kinds[kind] += 1
    }
  }

  return { all: lines.length, action: lines.filter((line) => line.tasks.length > 0).length, kinds }
}

/** Who leads a row and on what ground, as the server answered it, or the one who proposes it. */
export type Organizer = { name: string; memberNumber: string; ground: LeadingGround | 'proposes' } | null

/** The name of a member by number, off the list of competitors, or the number where the list does not have him. */
export function nameOfMember(competitors: readonly Competitor[], memberNumber: string): string {
  const one = competitors.find((each) => each.memberNumber === memberNumber)

  return one === undefined ? memberNumber : `${one.firstName} ${one.lastName}`
}

/**
 * THE COLUMN ORGANIZATOR: who really leads the team by the one rule the server keeps (owner, 20.12.2026, R2), read
 * off `leading` and never worked out here; the proposer of a proposal, „predlaže”.
 */
export function organizerOf(line: TeamLine, competitors: readonly Competitor[]): Organizer {
  if (line.sort === 'proposal') {
    return line.item.memberNumber === ''
      ? null
      : { name: line.item.who, memberNumber: line.item.memberNumber, ground: 'proposes' }
  }

  const leading = line.team.leading

  return leading === undefined || leading === null
    ? null
    : { name: nameOfMember(competitors, leading.memberNumber), memberNumber: leading.memberNumber, ground: leading.ground }
}

/**
 * THE SEARCH: the name of the team, its town and its organizer, and nothing else (owner, 19.12.2026: „Samo pretraga
 * po nazivu tima, mestu i organizatoru, bez panela „Filteri””).
 */
export function matches(line: TeamLine, competitors: readonly Competitor[], term: string): boolean {
  const asked = term.trim().toLocaleLowerCase('sr')

  if (asked === '') {
    return true
  }

  const organizer = organizerOf(line, competitors)
  const town = line.sort === 'team' ? line.team.city : line.item.city

  return [nameOf(line), town, organizer?.name ?? ''].some((one) => one.toLocaleLowerCase('sr').includes(asked))
}

export const OPERATIONAL_PARAM = 'prikaz'
export const KINDS_PARAM = 'vrsta'

const OPERATIONAL_IN_ADDRESS = { all: 'svi', action: 'akcija' } satisfies Record<Operational, string>
const KIND_IN_ADDRESS = { proposal: 'novi', edit: 'izmene', logo: 'logoi' } satisfies Record<TeamTaskKind, string>

/** What the address says of the choice, or nothing where it says nothing (the shape of `rosterList.ts`). */
export function choiceInAddress(params: URLSearchParams): {
  operational: Operational | null
  kinds: ReadonlySet<TeamTaskKind> | null
} {
  const said = params.get(OPERATIONAL_PARAM)
  const kinds = params.get(KINDS_PARAM)

  return {
    operational: said === OPERATIONAL_IN_ADDRESS.all ? 'all' : said === OPERATIONAL_IN_ADDRESS.action ? 'action' : null,
    kinds:
      kinds === null ? null : new Set(TEAM_TASKS.filter((kind) => kinds.split(',').includes(KIND_IN_ADDRESS[kind]))),
  }
}

/** The address with this choice written into it, every kind being written as no kind at all. */
export function addressWithChoice(
  params: URLSearchParams,
  operational: Operational,
  kinds: ReadonlySet<TeamTaskKind>,
): URLSearchParams {
  const next = new URLSearchParams(params)

  next.set(OPERATIONAL_PARAM, OPERATIONAL_IN_ADDRESS[operational])

  if (TEAM_TASKS.every((kind) => kinds.has(kind))) {
    next.delete(KINDS_PARAM)
  } else {
    next.set(KINDS_PARAM, TEAM_TASKS.filter((kind) => kinds.has(kind)).map((kind) => KIND_IN_ADDRESS[kind]).join(','))
  }

  return next
}

/** The widths of the six columns, in parts of the table (the plan: „pet sa podacima i Akcije”). */
export const COLUMN_WIDTHS = {
  team: 26,
  place: 15,
  organizer: 20,
  members: 13,
  profile: 15,
  actions: 11,
} as const

export type TeamColumn = keyof typeof COLUMN_WIDTHS

export const COLUMNS: readonly TeamColumn[] = ['team', 'place', 'organizer', 'members', 'profile', 'actions']

/** The six columns with their widths as percentages of the table. */
export function tableColumns(): { key: TeamColumn; width: number }[] {
  const whole = COLUMNS.reduce((sum, column) => sum + COLUMN_WIDTHS[column], 0)

  return COLUMNS.map((key) => ({ key, width: (COLUMN_WIDTHS[key] / whole) * 100 }))
}
