import { describe, expect, it } from 'vitest'
import type { Competitor, PendingItem, Team } from '../../data/types'
import { aCompetitor } from '../../test/theAnswer'
import {
  addressWithChoice,
  choiceInAddress,
  countsOf,
  inTheOrderOfAction,
  inTheOrderOfAll,
  kindOf,
  linesOf,
  matches,
  nameOf,
  organizerOf,
  tableColumns,
  TEAM_TASKS,
  type TeamTaskKind,
} from './teamTableList'

/**
 * THE RULES OF THE SCREEN „TIMOVI”, PHASE 1 (owner, 19.12.2026 and 20.12.2026, the plan of round 4): which rows there
 * are, in what order each view draws them, what each number counts, who the column Organizator names and what the
 * search reads. Every axis is set so that two sources of one answer give different answers: the oldest task is never
 * the first written, a proposal is never first by name, the leader is never the seat and never the first member.
 */

function team(id: number, name: string, city: string, leading: Team['leading'] = null): Team {
  return {
    id,
    slug: `tim-${String(id)}`,
    name,
    city,
    country: 'RS',
    bio: '',
    logo: null,
    crop: null,
    smallLogo: null,
    alsoInTheTeam: [],
    leading,
    firstSeason: 2027,
  }
}

function member(memberNumber: string, firstName: string, teamId: number | null): Competitor {
  return { ...aCompetitor, memberNumber, firstName, lastName: 'Probni', teamId, teamSince: 2027 }
}

function item(id: string, date: string, kind: PendingItem['kind'], subjectId: string, subject: string, who = 'Jelena Marković'): PendingItem {
  return {
    id,
    queue: 'teams',
    kind,
    date,
    memberNumber: '000058',
    who,
    subject,
    subjectId,
    body: '',
    picture: '',
    crop: { x: 0.5, y: 0.5, size: 1 },
    photoId: null,
    currentDate: '',
    proposedDate: '',
    rating: { organisation: 0, value: 0, ambience: 0 },
    email: '',
    city: 'Sremski Karlovci',
    country: 'RS',
  }
}

const NIS = team(2, 'Nišavski maraton klub', 'Niš', {
  memberNumber: '000005',
  ground: 'founder',
  nextMemberNumber: '000011',
  nextGround: 'longest',
})
const VARDAR = team(3, 'Vardarski krug', 'Skoplje', {
  memberNumber: '000003',
  ground: 'chosen',
  nextMemberNumber: null,
  nextGround: null,
})
const DUNAV = team(1, 'Dunavski trkači', 'Novi Sad')
const TEAMS = [VARDAR, NIS, DUNAV]

const COMPETITORS = [
  member('000003', 'Aleksandar', 3),
  member('000005', 'Dejan', 2),
  member('000011', 'Vukašin', 2),
  member('000099', 'Niko', null),
]

/* The ids are written in an order that is not the order of their days, so an order by id and an order by day disagree. */
const EDIT = item('40', '2026-12-18', 'teamEdit', '3', 'Vardarski krug')
const LOGO_OF_NIS = item('10', '2026-12-16', 'teamLogo', '2', 'Nišavski maraton klub', 'Dejan Probni')
const PROPOSAL = item('30', '2026-12-17', '', '', 'Fruškogorski vukovi')
const OLDER_PROPOSAL = item('31', '2026-12-15', '', '', 'Avalski vukovi')
const EDIT_OF_NIS = item('5', '2026-12-19', 'teamEdit', '2', 'Nišavski maraton klub')
const ORPHAN = item('7', '2026-12-14', 'teamLogo', '77', 'Obrisan tim')
const WAITING = [EDIT, LOGO_OF_NIS, PROPOSAL, OLDER_PROPOSAL, EDIT_OF_NIS, ORPHAN]

const lines = linesOf(TEAMS, COMPETITORS, WAITING)
const EVERY: ReadonlySet<TeamTaskKind> = new Set(TEAM_TASKS)

describe('the rows of the screen „Timovi”', () => {
  it('is one row per team and per proposal, and a change or a logo is a task in the row of its team', () => {
    expect(lines.map(nameOf)).toEqual([
      'Vardarski krug',
      'Nišavski maraton klub',
      'Dunavski trkači',
      'Fruškogorski vukovi',
      'Avalski vukovi',
      'Obrisan tim',
    ])
    const nis = lines.find((one) => nameOf(one) === 'Nišavski maraton klub')

    expect(nis?.tasks.map((one) => one.item.id)).toEqual(['10', '5'])
    expect(nis?.sort === 'team' ? nis.members.map((one) => one.memberNumber) : null).toEqual(['000005', '000011'])
  })

  it('reads the kind of an item off the kind the queue answers', () => {
    expect([EDIT, LOGO_OF_NIS, PROPOSAL].map(kindOf)).toEqual(['edit', 'logo', 'proposal'])
  })

  it('draws „Svi timovi” by name, and the proposals at the end, the oldest first', () => {
    expect(inTheOrderOfAll(lines).map(nameOf)).toEqual([
      'Dunavski trkači',
      'Nišavski maraton klub',
      'Vardarski krug',
      'Obrisan tim',
      'Avalski vukovi',
      'Fruškogorski vukovi',
    ])
  })

  it('draws „Zahteva akciju” by the oldest task whatever its kind, a team by the oldest of its own', () => {
    expect(inTheOrderOfAction(lines, EVERY).map(nameOf)).toEqual([
      'Obrisan tim',
      'Avalski vukovi',
      'Nišavski maraton klub',
      'Fruškogorski vukovi',
      'Vardarski krug',
    ])
  })

  it('stands a team by the oldest task of the kinds chosen, and leaves out a row with none of them', () => {
    expect(inTheOrderOfAction(lines, new Set<TeamTaskKind>(['edit'])).map(nameOf)).toEqual([
      'Vardarski krug',
      'Nišavski maraton klub',
    ])
    expect(inTheOrderOfAction(lines, new Set<TeamTaskKind>(['logo'])).map(nameOf)).toEqual([
      'Obrisan tim',
      'Nišavski maraton klub',
    ])
  })

  it('breaks a tie of one day by the order the items were written in, as numbers', () => {
    const one = item('9', '2026-12-17', '', '', 'Prvi')
    const two = item('10', '2026-12-17', '', '', 'Drugi')

    expect(inTheOrderOfAction(linesOf([], [], [two, one]), EVERY).map(nameOf)).toEqual(['Prvi', 'Drugi'])
  })

  it('counts rows and not items, a proposal in „Svi timovi” too', () => {
    expect(countsOf(lines)).toEqual({ all: 6, action: 5, kinds: { proposal: 2, edit: 2, logo: 2 } })
  })
})

describe('the column Organizator and the search', () => {
  it('names who leads by the server, with the ground, and the proposer of a proposal', () => {
    expect(lines.map((one) => organizerOf(one, COMPETITORS))).toEqual([
      { name: 'Aleksandar Probni', memberNumber: '000003', ground: 'chosen' },
      { name: 'Dejan Probni', memberNumber: '000005', ground: 'founder' },
      null,
      { name: 'Jelena Marković', memberNumber: '000058', ground: 'proposes' },
      { name: 'Jelena Marković', memberNumber: '000058', ground: 'proposes' },
      { name: 'Jelena Marković', memberNumber: '000058', ground: 'proposes' },
    ])
  })

  it('names nobody for a proposal with no sender, and the number for a leader the list does not hold', () => {
    const nobody = { ...PROPOSAL, memberNumber: '' }
    const unknown = team(9, 'Nepoznat', 'Beograd', { memberNumber: '000777', ground: 'longest', nextMemberNumber: null, nextGround: null })

    expect(linesOf([unknown], [], [nobody]).map((one) => organizerOf(one, []))).toEqual([
      { name: '000777', memberNumber: '000777', ground: 'longest' },
      null,
    ])
  })

  it('finds by the name of the team, its town and its organizer, and by nothing else', () => {
    const found = (term: string) => lines.filter((one) => matches(one, COMPETITORS, term)).map(nameOf)

    expect(found('  ')).toHaveLength(6)
    expect(found('vardar')).toEqual(['Vardarski krug'])
    expect(found('NIŠ')).toEqual(['Nišavski maraton klub'])
    expect(found('karlovci')).toEqual(['Fruškogorski vukovi', 'Avalski vukovi', 'Obrisan tim'])
    expect(found('aleksandar')).toEqual(['Vardarski krug'])
    expect(found('000005')).toEqual([])
  })
})

describe('the choice in the address', () => {
  it('writes the view and the kinds, and every kind as no kind at all', () => {
    const chosen = addressWithChoice(new URLSearchParams('x=1'), 'action', new Set<TeamTaskKind>(['logo', 'proposal']))

    expect(chosen.toString()).toBe('x=1&prikaz=akcija&vrsta=novi%2Clogoi')
    expect(choiceInAddress(chosen)).toEqual({ operational: 'action', kinds: new Set(['proposal', 'logo']) })
    expect(addressWithChoice(chosen, 'all', EVERY).toString()).toBe('x=1&prikaz=svi')
    expect(choiceInAddress(new URLSearchParams('prikaz=nesto'))).toEqual({ operational: null, kinds: null })
  })
})

describe('the columns', () => {
  it('are the six of the plan, and fill the whole table', () => {
    const columns = tableColumns()

    expect(columns.map((one) => one.key)).toEqual(['team', 'place', 'organizer', 'members', 'profile', 'actions'])
    expect(columns.reduce((sum, one) => sum + one.width, 0)).toBeCloseTo(100)
  })
})
