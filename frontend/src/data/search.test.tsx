import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReferenceDialog } from '../components/markdownEditor/ReferenceDialog'
import { theOneNamedExactly } from '../forms/exactName'
import { matching } from '../forms/matching'
import type { Suggestion } from '../forms/types'
import { search } from '../pages/admin/eventTableList'
import { matches as leagueMatches } from '../pages/admin/leagueTableList'
import { matches as rosterMatches } from '../pages/admin/rosterList'
import { matches as teamMatches } from '../pages/admin/teamTableList'
import { membersOffered } from '../pages/event/memberList'
import { aRace } from '../test/aRace'
import { aRun } from '../test/aRun'
import { at } from '../test/at'
import { aCompetitor } from '../test/theAnswer'
import { renderWithI18n } from '../test/render'
import { setupUser } from '../test/user'
import { countriesByName, holds, placesLike, plainly, SUGGESTIONS, type Place } from './places'

/**
 * THE ONE SEARCH OF THE PORTAL (`holds`, and `placesLike` over the codebook): a word is found without its marks, and
 * đ is found typed as „dj" and as „d". One case for every box that searches, each with a name the old comparison of
 * that box did not find, and each beside a text that must stay unfound.
 */

const SPELLINGS = ['Đorđević', 'djordjevic', 'dordevic', 'ĐORĐE']

describe('what a text holds', () => {
  it.each(SPELLINGS)('finds „Đorđe Đorđević" by „%s"', (typed) => {
    expect(holds('Đorđe Đorđević', typed)).toBe(true)
  })

  it('takes the marks off the other letters, and reads no đ into a plain d', () => {
    expect(holds('Nikola Minić', 'minic')).toBe(true)
    expect(holds('Beč', 'bec')).toBe(true)
    expect(holds('Dakar', 'đak')).toBe(false)
    expect(holds('Djakarta', 'dakarta')).toBe(false)
    expect(holds('Đorđe', 'djordjx')).toBe(false)
    expect(holds('Đorđe', '')).toBe(true)
  })
})

describe('the towns a đ is dropped from', () => {
  const town = (mark: number, name: string, country = 'RS', english?: string): Place =>
    english === undefined ? [mark, name, country] : [mark, name, country, english]
  const DURDEVO = town(1, 'Đurđevo')
  const DALAT = town(2, 'Đà Lạt', 'VN')

  it.each(['đurđevo', 'djurdjevo', 'durdevo'])('finds Đurđevo by „%s"', (typed) => {
    expect(placesLike([DALAT, DURDEVO], typed)).toEqual([DURDEVO])
  })

  it('finds Đà Lạt by „da lat", by the local name and by the English one', () => {
    expect(placesLike([DURDEVO, DALAT], 'da lat')).toEqual([DALAT])
    expect(placesLike([town(3, 'Grad', 'RS', 'Đala')], 'dala')).toHaveLength(1)
  })

  /* The bigger town is the one read with a plain d, and it stands first in the codebook: what was found before keeps
     its place and it takes what room is left. */
  it('stands them after the towns found as before, in the order of the codebook on both sides', () => {
    const plain = [town(10, 'Dubai'), town(11, 'Dublin')]
    const stroked = [town(12, 'Đurevac'), town(13, 'Đulić')]

    expect(placesLike([at(stroked, 0), at(plain, 0), at(stroked, 1), at(plain, 1)], 'du')).toEqual([...plain, ...stroked])
  })

  it.each([
    [SUGGESTIONS, 0],
    [SUGGESTIONS - 1, 1],
    [SUGGESTIONS + 1, 0],
  ])('pushes none of %i towns found as before out of the list', (count, fitted) => {
    const stroked = [town(100, 'Đurevac'), town(101, 'Đulić')]
    const plain = Array.from({ length: count }, (_, index) => town(index, `Dubrava ${String(index)}`))
    const found = placesLike([...stroked, ...plain], 'du')

    expect(found).toHaveLength(SUGGESTIONS)
    expect(found.slice(0, SUGGESTIONS - fitted)).toEqual(plain.slice(0, SUGGESTIONS))
    expect(found.slice(SUGGESTIONS - fitted)).toEqual(stroked.slice(0, fitted))
  })

  /* „Starts with” holds for the second reading too: a đ inside the name is not the start of it. */
  it('reads the plain d only at the start of a name, the local one and the English one', () => {
    const inside = town(20, 'Sveti Đurađ')
    const insideEnglish = town(21, 'Grad', 'RS', 'Sveta Đala')

    expect(placesLike([inside, insideEnglish], 'dura')).toEqual([])
    expect(placesLike([inside, insideEnglish], 'dala')).toEqual([])
    expect(placesLike([inside, insideEnglish], 'sveti dura')).toEqual([inside])
    expect(placesLike([inside, insideEnglish], 'sveta dala')).toEqual([insideEnglish])
  })

  it('recognises no country by the plain d, so a name written by hand is not taken for the other town', () => {
    const byName = countriesByName([town(1, 'Đol', 'HR')])

    expect(byName.has(plainly('dol'))).toBe(false)
    expect([...(byName.get(plainly('đol')) ?? [])]).toEqual(['HR'])
  })
})

const offer = (id: string, value: string): Suggestion => ({ id, value, said: value, fills: {} })

describe('every box that searches', () => {
  const offers = [offer('1', 'Mirko Mirkić'), offer('2', 'Đorđe Minić')]
  const ids = (found: readonly Suggestion[]) => found.map((one) => one.id)

  it.each(['minic', 'dorde', 'djordje'])('the box of a name offers „Đorđe Minić" for „%s"', (typed) => {
    expect(ids(matching(typed, offers))).toEqual(['2'])
    expect(ids(membersOffered(typed, offers))).toEqual(['2'])
  })

  /* Named exactly is still letter for letter: „minic" names nobody, so it narrows and does not offer everybody. */
  it('keeps an exact name exact', () => {
    expect(ids(membersOffered('Đorđe Minić', offers))).toEqual(['1', '2'])
    expect(ids(membersOffered('Dorde Minic', offers))).toEqual(['2'])
  })

  /* The pair differs by the marks over č, ć, š and ž alone; đ reads as „dj" and so tells nothing here. */
  it('compares an exact name with its marks', () => {
    const marked = [offer('1', 'Ćuk Šešić'), offer('2', 'Žika Čačić')]

    expect(theOneNamedExactly(marked, 'cuk sesic')).toBeUndefined()
    expect(theOneNamedExactly(marked, 'zika cacic')).toBeUndefined()
    expect(theOneNamedExactly(marked, 'žika čačić')?.id).toBe('2')
    expect(ids(membersOffered('Cuk Sesic', marked))).toEqual(['1'])
  })

  /* Events come newest first. The three newest hold „car" only without their marks; more than enough older ones
     hold it as typed. */
  it.each([
    [9, ['old0', 'old1', 'old2', 'old3', 'old4', 'old5', 'old6', 'old7']],
    [8, ['old0', 'old1', 'old2', 'old3', 'old4', 'old5', 'old6', 'old7']],
    [6, ['new0', 'new1', 'old0', 'old1', 'old2', 'old3', 'old4', 'old5']],
    [0, ['new0', 'new1', 'new2']],
  ])('gives the eight places to %i names holding the letters as typed, and the rest to the others', (count, expected) => {
    const marked = ['new0', 'new1', 'new2'].map((id) => offer(id, `Dunavske čarolije ${id}`))
    const asTyped = Array.from({ length: count }, (_, index) => offer(`old${String(index)}`, `Carska bara ${String(index)}`))

    expect(ids(matching('car', [...marked, ...asTyped]))).toEqual(expected)
  })

  /* The order stays the one handed in, also where one found only without its marks gets in between. */
  it('draws the eight in the order handed in', () => {
    const list = [offer('a', 'Carska bara'), offer('b', 'Čarolije'), offer('c', 'Stari car')]

    expect(ids(matching('car', list))).toEqual(['a', 'b', 'c'])
  })

  it('offers nothing beside more than eight editions of the name typed', () => {
    const editions = Array.from({ length: 10 }, (_, index) => offer(String(index), 'Carska bara'))
    const others = [offer('x', 'Carska bara zimi'), offer('y', 'Carska bara leti')]

    expect(ids(matching('carska bara', [...others, ...editions]))).toEqual(editions.map((one) => one.id))
  })

  it.each(['minic', 'dorde'])('the roster finds a member by „%s"', (typed) => {
    const row = { competitorId: 1, firstName: 'Đorđe', lastName: 'Minić', gender: 'M' as const, categories: [], tasks: [] }

    expect(rosterMatches(row, typed)).toBe(true)
    expect(rosterMatches({ ...row, firstName: 'Ana', lastName: 'Perić' }, typed)).toBe(false)
  })

  it.each(['backa', 'dordevic', 'durdevo'])('the table of the teams finds a team by „%s"', (typed) => {
    const line = {
      sort: 'team' as const,
      team: {
        id: 1,
        slug: 'tim',
        name: 'Bačka',
        city: 'Đurđevo',
        country: 'RS',
        bio: '',
        logo: null,
        crop: null,
        smallLogo: null,
        alsoInTheTeam: [],
        leading: { memberNumber: '000001', ground: 'founder' as const, nextMemberNumber: null, nextGround: null },
        firstSeason: 2027,
      },
      key: 'team-1',
      members: [],
      tasks: [],
    }
    const competitors = [{ ...aCompetitor, memberNumber: '000001', firstName: 'Ana', lastName: 'Đorđević' }]

    expect(teamMatches(line, competitors, typed)).toBe(true)
    expect(teamMatches(line, competitors, 'zrenjanin')).toBe(false)
  })

  it.each(['sumadijska', 'dacka', 'djacka'])('the table of the leagues finds a league by „%s"', (typed) => {
    const league = {
      id: 1,
      slug: 'liga',
      name: 'Šumadijska đačka liga',
      season: 2027,
      rules: '',
      prizes: '',
      raceIds: [],
      eventIds: [],
      logo: null,
      crop: null,
      smallLogo: null,
      highlightsEvents: false,
      frozen: false,
    }

    expect(leagueMatches(league, typed)).toBe(true)
    expect(leagueMatches({ ...league, name: 'Zimska liga' }, typed)).toBe(false)
  })

  it('the table of the events finds an event and a member by the plain d', () => {
    const event = {
      id: 1,
      slug: 'e',
      name: 'Đurđevdanska trka',
      date: '2027-05-06',
      city: 'Niš',
      country: 'RS',
      kind: 'race' as const,
      featured: false,
      highlighted: false,
      description: '',
      link: '',
      startTime: '',
      startsAt: '',
      copiedFrom: null,
    }

    expect(search([event], [], [], [], 'durdevdan')?.events).toEqual(new Set([1]))

    const run = { ...aRun({ memberNumber: '000007', raceId: 11 }) }
    const runners = [{ memberNumber: '000007', firstName: 'Đorđe', lastName: 'Minić' }]

    const races = [aRace({ id: 11, eventId: 1 })]

    expect(search([event], races, [run], runners, 'dorde')?.events).toEqual(new Set([1]))
    expect(search([event], races, [run], runners, 'relja')?.events).toEqual(new Set())
  })

  it.each(['dacka', 'djacka'])('the box of a reference finds an article by „%s"', async (typed) => {
    const user = setupUser()

    renderWithI18n(
      <ReferenceDialog
        references={{
          kind: 'article',
          targets: [
            { key: 'a', number: 1, kind: 'article', title: 'Cena', within: '' },
            { key: 'b', number: 2, kind: 'article', title: 'Đačka članarina', within: '' },
          ],
        }}
        chosen={undefined}
        full={null}
        onChoose={vi.fn()}
        onClose={vi.fn()}
      />,
      'sr',
    )
    await user.type(screen.getByRole('textbox'), typed)

    expect(screen.getAllByRole('listitem').map((one) => one.textContent)).toEqual(['2. Đačka članarina '])
  })
})
