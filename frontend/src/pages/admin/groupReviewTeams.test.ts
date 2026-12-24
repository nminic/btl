import { describe, expect, it } from 'vitest'
import type { Competitor, PendingItem, Team } from '../../data/types'
import { must } from '../../test/at'
import { aCompetitor } from '../../test/theAnswer'
import { approvalOfATeamTask, clashesOf, scopeOfTeams, sentTwice, tasksInView, waitingOutside, type TeamReviewTask } from './groupReviewTeams'
import type { TeamLine, TeamTask, TeamTaskKind } from './teamTableList'

/**
 * THE RULES OF THE GROUP REVIEW OF „TIMOVI” (`groupReviewTeams.ts`), over a sample in which the wrong rule answers otherwise: the
 * oldest item is not of the first kind, an item barred is never the only one of its kind, the item asked about is never the first
 * of the review unless the case is about being first, and a third item always stands by that has nothing to do with the two.
 */

const team = (id: number, name: string, leader: string): Team => ({
  id,
  slug: `t-${String(id)}`,
  name,
  city: 'Niš',
  country: 'RS',
  bio: '',
  logo: null,
  crop: null,
  smallLogo: null,
  alsoInTheTeam: [],
  leading: { memberNumber: leader, ground: 'longest', nextMemberNumber: null, nextGround: null },
  firstSeason: 2027,
})

const member = (memberNumber: string, teamId: number | null): Competitor => ({ ...aCompetitor, memberNumber, teamId, teamSince: 2027 })

const TEAMS = [team(1, 'Dunavski trkači', '000001'), team(2, 'Nišavski klub', '000005'), team(3, 'Vardarski krug', '000003')]
const MEMBERS = [member('000001', 1), member('000005', 2), member('000003', 3), member('000004', null), member('000006', null), member('000008', null)]

const item = (id: string, date: string, more: Partial<PendingItem> = {}): PendingItem => ({
  id,
  queue: 'teams',
  kind: '',
  date,
  memberNumber: '000006',
  who: 'Ana',
  subject: 'Novi tim',
  subjectId: '',
  body: '',
  picture: '',
  crop: { x: 0.5, y: 0.5, size: 1 },
  photoId: null,
  currentDate: '',
  proposedDate: '',
  rating: { organisation: 0, value: 0, ambience: 0 },
  email: '',
  city: 'Zaječar',
  country: 'RS',
  ...more,
})

const proposal = (id: string, date: string, memberNumber: string, subject: string): TeamTask => ({ kind: 'proposal', item: item(id, date, { memberNumber, subject }) })
const edit = (id: string, date: string, teamId: number, memberNumber: string, subject: string): TeamTask => ({
  kind: 'edit',
  item: item(id, date, { kind: 'teamEdit', subjectId: String(teamId), memberNumber, subject }),
})
const logo = (id: string, date: string, teamId: number, memberNumber: string, photoId: number | null = 17): TeamTask => ({
  kind: 'logo',
  item: item(id, date, { kind: 'teamLogo', subjectId: String(teamId), memberNumber, photoId }),
})

const fitOf = (tasks: TeamTask[]): readonly TeamReviewTask[] => scopeOfTeams(tasks, TEAMS, MEMBERS).fit
const ids = (tasks: readonly { item: PendingItem }[]) => tasks.map((one) => one.item.id)

describe('what goes into the review', () => {
  it('goes kind by kind in the order of the filter, the oldest first within a kind, whatever the age between kinds', () => {
    const tasks = [
      logo('l2', '2026-12-05', 1, '000001'),
      logo('l1', '2026-12-01', 2, '000005'),
      edit('e1', '2026-12-02', 3, '000003', 'Vardarski krug Skoplje'),
      proposal('p2', '2026-12-09', '000004', 'Timočka družina'),
      proposal('p1', '2026-12-08', '000006', 'Zapadni trkači'),
    ]

    expect(ids(fitOf(tasks))).toEqual(['p1', 'p2', 'e1', 'l1', 'l2'])
  })

  it('bars what the window of one item would not let through, each with the sentence that window says', () => {
    const { fit, barred } = scopeOfTeams(
      [
        proposal('taken', '2026-12-01', '000004', 'dunavski TRKAČI'),
        proposal('has', '2026-12-02', '000001', 'Drugi tim'),
        proposal('good', '2026-12-03', '000006', 'Zapadni trkači'),
        edit('gone', '2026-12-01', 99, '000003', 'Nema ga'),
        edit('notHis', '2026-12-02', 3, '000005', 'Vardarski krug'),
        edit('takenToo', '2026-12-03', 2, '000005', 'Dunavski trkači'),
        logo('goneLogo', '2026-12-01', 99, '000003'),
        logo('notHisLogo', '2026-12-02', 1, '000005'),
        logo('noPicture', '2026-12-03', 2, '000005', null),
      ],
      TEAMS,
      MEMBERS,
    )

    expect(ids(fit)).toEqual(['good'])
    expect(barred.map(({ task, why }) => [task.item.id, why])).toEqual([
      ['taken', 'verification.teamTaken'],
      ['has', 'verification.teamMemberHasTeam'],
      ['gone', 'verification.teamGone'],
      ['notHis', 'verification.teamNotYours'],
      ['takenToo', 'verification.teamTaken'],
      ['goneLogo', 'verification.teamGone'],
      ['notHisLogo', 'verification.teamLogoNotYours'],
      ['noPicture', 'groupReview.barredWhy.pictureFailed'],
    ])
  })

  it('takes of the rows the search keeps only the tasks of the kinds chosen, and none of a row it does not keep', () => {
    const lines: TeamLine[] = [
      { sort: 'team', key: 'a', team: must(TEAMS[1], 'team 2'), members: [], tasks: [edit('e', '2026-12-02', 2, '000005', 'Nišavski klub'), logo('l', '2026-12-01', 2, '000005')] },
      { sort: 'team', key: 'b', team: must(TEAMS[0], 'team 1'), members: [], tasks: [logo('other', '2026-12-03', 1, '000001')] },
    ]
    const inView = (term: string, ...kinds: TeamTaskKind[]) => ids(tasksInView(lines, MEMBERS, term, new Set(kinds)))

    expect(inView('', 'edit', 'logo')).toEqual(['e', 'l', 'other'])
    expect(inView('', 'logo')).toEqual(['l', 'other'])
    expect(inView('niša', 'logo')).toEqual(['l'])
    expect(inView('')).toEqual([])
  })
})

describe('(a) two of which only one can pass', () => {
  const HIS_FIRST = proposal('p1', '2026-12-01', '000004', 'Timočka družina')
  const NOT_IN_IT = proposal('p2', '2026-12-02', '000006', 'Zapadni trkači')
  const HIS_SECOND = proposal('p3', '2026-12-03', '000004', 'Moravski maratonci')
  const SAME_NAME = proposal('p4', '2026-12-04', '000008', 'timocka DRUŽINA')
  const CHANGE_TO_IT = edit('e1', '2026-12-01', 2, '000005', 'Timočka Družina')
  const KEEPS_ITS_NAME = edit('e2', '2026-12-02', 3, '000003', 'Vardarski Krug')
  const LOGO = logo('l1', '2026-12-01', 1, '000001')
  const fit = fitOf([LOGO, KEEPS_ITS_NAME, CHANGE_TO_IT, SAME_NAME, HIS_SECOND, NOT_IN_IT, HIS_FIRST])
  const told = (id: string, among = fit) =>
    clashesOf(must(among.find((one) => one.item.id === id), id), among, [], TEAMS).map(({ on, others, first }) => [on, ids(others), first.item.id])

  it('names the other proposal of the same member, and whoever asks for the same name, a change of a name among them', () => {
    expect(ids(fit)).toEqual(['p1', 'p2', 'p3', 'p4', 'e1', 'e2', 'l1'])
    expect(told('p1')).toEqual([
      ['member', ['p3'], 'p1'],
      ['name', ['p4', 'e1'], 'p1'],
    ])
    expect(told('p3')).toEqual([['member', ['p1'], 'p1']])
    expect(told('p4')).toEqual([['name', ['p1', 'e1'], 'p1']])
    expect(told('e1')).toEqual([['name', ['p1', 'p4'], 'p1']])
  })

  it('says nothing of an item nobody stands in the way of, a change that keeps its name and a logo among them', () => {
    expect(told('p2')).toEqual([])
    expect(told('e2')).toEqual([])
    expect(told('l1')).toEqual([])
  })

  it('takes a member’s change and his logo beside his proposal for no clash of his, since only founding is once', () => {
    const both: TeamReviewTask[] = [
      { kind: 'proposal', item: { ...NOT_IN_IT.item, memberNumber: '000005' } },
      { kind: 'edit', item: edit('e9', '2026-12-01', 2, '000005', 'Nišavski klub nov').item, team: must(TEAMS[1], 'team 2') },
      { kind: 'logo', item: logo('l9', '2026-12-01', 2, '000005', 24).item, team: must(TEAMS[1], 'team 2'), photoId: 24 },
    ]

    expect(told('p2', both)).toEqual([])
    expect(told('e9', both)).toEqual([])
    expect(told('l9', both)).toEqual([])
  })

  it('takes a logo for no request of a name, so it meets no change that keeps the name (review of PR 967, N1)', () => {
    const both: TeamReviewTask[] = [
      { kind: 'edit', item: edit('e8', '2026-12-01', 2, '000005', 'Nišavski maraton klub').item, team: must(TEAMS[1], 'team 2') },
      { kind: 'logo', item: { ...logo('l8', '2026-12-01', 2, '000005', 25).item, subject: 'Nišavski maraton klub' }, team: must(TEAMS[1], 'team 2'), photoId: 25 },
    ]

    expect(both[0]?.item.subject).toBe(both[1]?.item.subject)
    expect(told('e8', both)).toEqual([])
    expect(told('l8', both)).toEqual([])
  })

  it('names the first of those that stay in the review and not of the ones barred from it', () => {
    const barredFirst = proposal('p0', '2026-11-01', '000001', 'Timočka družina')

    expect(told('p4', fitOf([barredFirst, SAME_NAME, HIS_FIRST]))).toEqual([['name', ['p1'], 'p1']])
  })
})

describe('(a) the first of a clash is the first of those in it, not of the review', () => {
  it('names the older of the two where an item that meets nobody is older than both', () => {
    const OLDEST = proposal('p0', '2026-11-01', '000008', 'Zapadni trkači')
    const HIS = proposal('p1', '2026-12-01', '000004', 'Timočka družina')
    const HIS_NEXT = proposal('p3', '2026-12-03', '000004', 'Moravski maratonci')
    const fit = fitOf([HIS_NEXT, HIS, OLDEST])

    expect(ids(fit)).toEqual(['p0', 'p1', 'p3'])
    expect(clashesOf(must(fit[2], 'p3'), fit, [], TEAMS).map(({ first }) => first.item.id)).toEqual(['p1'])
  })
})

describe('(d) what waits outside of the review', () => {
  const SEEN = proposal('p1', '2026-12-05', '000004', 'Timočka družina')
  const ALSO_SEEN = proposal('p2', '2026-12-06', '000006', 'Zapadni trkači')
  const HIS_HIDDEN = proposal('p3', '2026-12-01', '000004', 'Moravski maratonci')
  const NAMED_HIDDEN = proposal('p4', '2026-12-02', '000008', 'timocka DRUŽINA')
  const CHANGE_HIDDEN = edit('e1', '2026-12-03', 2, '000005', 'Timočka Družina')
  const ALL = [SEEN, ALSO_SEEN, HIS_HIDDEN, NAMED_HIDDEN, CHANGE_HIDDEN]
  const toldOf = (inReview: TeamTask[], all: TeamTask[], id = 'p1') => {
    const fit = fitOf(inReview)
    const outside = waitingOutside(all, new Set(inReview.map((one) => one.item.id)))

    return clashesOf(must(fit.find((one) => one.item.id === id), id), fit, outside, TEAMS).map((clash) => [clash.on, ids(clash.others), ids(clash.outside)])
  }

  it('meets a change that keeps its team’s name with no proposal for that name, from either side (review of PR 979, S1)', () => {
    /* The name of team 2 in other letters, without its caron: the same address. */
    const KEEPS = edit('e5', '2026-12-04', 2, '000005', 'nisavski KLUB')
    const LEFT_OVER = proposal('p9', '2026-12-01', '000009', 'Nišavski klub')

    expect(toldOf([SEEN, KEEPS], [SEEN, KEEPS, LEFT_OVER], 'e5')).toEqual([])

    /* And from the side of the proposal, held by the rule alone: a review bars one whose name a team has. */
    const left: TeamReviewTask = { kind: 'proposal', item: LEFT_OVER.item }

    expect(clashesOf(left, [left], [KEEPS], TEAMS)).toEqual([])
    /* A change whose team the list no longer has is held to the name it asks for. */
    expect(clashesOf(left, [left], [edit('e6', '2026-12-04', 99, '000005', 'Nišavski klub')], TEAMS)).toHaveLength(1)
  })

  it('names the hidden proposal of the same member, and whoever hidden asks for the same name, a change of a name among them', () => {
    expect(toldOf([SEEN, ALSO_SEEN], ALL)).toEqual([
      ['member', [], ['p3']],
      ['name', [], ['p4', 'e1']],
    ])
    expect(toldOf([SEEN, ALSO_SEEN], ALL, 'p2')).toEqual([])
  })

  it('tells of one in the review and one outside of it on one ground, each in its own place', () => {
    expect(toldOf([SEEN, NAMED_HIDDEN], ALL)).toEqual([
      ['member', [], ['p3']],
      ['name', ['p4'], ['e1']],
    ])
  })

  it('counts nothing that the review holds as outside of it, barred or not', () => {
    expect(ids(waitingOutside(ALL, new Set(ALL.map((one) => one.item.id))))).toEqual([])
  })

  it('counts a hidden item that could not pass as it stands, since it can once it is corrected (review of PR 971, S1)', () => {
    /* A name already taken and a proposal with no place: each is barred today and each is mended in its own window. */
    const takenName = proposal('p5', '2026-12-01', '000004', 'Dunavski trkači')
    const noPlace = proposal('p6', '2026-12-02', '000004', 'Zapadni kurjaci')
    const barred = { ...noPlace, item: { ...noPlace.item, city: '' } }

    expect(scopeOfTeams([takenName, barred], TEAMS, MEMBERS).fit).toEqual([])
    expect(toldOf([SEEN], [SEEN, takenName, barred])).toEqual([['member', [], ['p5', 'p6']]])
  })
})

describe('the approval an item sends', () => {
  it('is what the member asked for, seen as it is sent, and a logo by its key and its circle', () => {
    const crop = { x: 0.25, y: 0.75, size: 0.5 }
    const [asked, picture] = fitOf([
      { kind: 'edit', item: { ...edit('e1', '2026-12-01', 2, '000005', 'Nov naziv').item, body: 'Reči', link: 'https://a.example' } },
      { kind: 'logo', item: { ...logo('l1', '2026-12-01', 1, '000001', 23).item, crop } },
    ])
    const team = { name: 'Nov naziv', city: 'Zaječar', country: 'RS', bio: 'Reči', link: 'https://a.example' }

    expect(approvalOfATeamTask(must(asked, 'the change'))).toEqual({ approved: true, reason: '', team, seenTeam: team })
    expect(approvalOfATeamTask(must(picture, 'the logo'))).toEqual({ approved: true, reason: '', seenPhotoId: 23, seenCrop: crop })
  })
})

describe('the proposals a member sent twice under one name', () => {
  it('are those two and nobody else’s: not another of his names, not another member’s same name, not a change', () => {
    const tasks: TeamTask[] = [
      { kind: 'proposal', item: item('1', '2026-12-01', { subject: 'Timočani' }) },
      { kind: 'proposal', item: item('2', '2026-12-02', { subject: 'Moravci' }) },
      { kind: 'proposal', item: item('3', '2026-12-03', { subject: 'Timočani', memberNumber: '000008' }) },
      { kind: 'edit', item: item('4', '2026-12-04', { subject: 'Moravci' }) },
      { kind: 'proposal', item: item('5', '2026-12-05', { subject: 'Timočani' }) },
    ]

    expect([...sentTwice(tasks)].sort()).toEqual(['1', '5'])
  })
})
