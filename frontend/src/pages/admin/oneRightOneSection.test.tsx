import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { arrivedResource, clearResourceCache } from '../../data/client'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import roster from '../../test/mock/roster.json'
import { answeredWith, did, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { ENTITY_FORMS } from './entityForms'
import { RIGHTS } from './rights'

/* Every wait of this file is given half of the time a case has (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * ONE RIGHT OPENS ONE SECTION, WHOLE, AND NOTHING OF ANY OTHER (owner, 26.12.2026: „Moderatori treba da imaju pune pristupe
 * gornjim sekcijama, tako da je potrebno da imaju ukupno 7 kolona sa pravima”).
 *
 * Each of the seven is asked of a moderator THE SERVER names (`GET /api/me`) with that one right and no other, and four
 * things of him: he is led to his section and stays; the strip names it alone; the section draws him what it draws the
 * superadmin, button for button; and he asks the server for nothing that another section's right opens, which would be a
 * 404 in his console on every screen.
 */

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** WHAT EACH SECTION IS, written out and not read off the tables that are asked: its right, its screen, and every address of
    the server that a person with that right alone asks for, from the way in to the drawn section. A request added to a
    screen arrives here as a red case, and whoever adds it says once whose it is. */
const SECTIONS: { right: string; path: string; asks: string[] }[] = [
  {
    right: 'entity:members',
    path: 'administracija/takmicari',
    asks: ['/api/competitors', '/api/frozen-seasons', '/api/me', '/api/roster', '/api/verification'],
  },
  {
    right: 'entity:events',
    path: 'administracija/dogadjaji',
    asks: [
      '/api/comments',
      '/api/competitors',
      '/api/events',
      '/api/frozen-seasons',
      '/api/me',
      '/api/races',
      '/api/results',
      '/api/results/runners',
      '/api/unscored-results',
      '/api/verification',
    ],
  },
  { right: 'entity:teams', path: 'administracija/timovi', asks: ['/api/competitors', '/api/me', '/api/teams', '/api/verification'] },
  {
    right: 'entity:leagues',
    path: 'administracija/lige',
    asks: ['/api/competitors', '/api/events', '/api/leagues', '/api/me', '/api/races'],
  },
  { right: 'entity:sponsors', path: 'administracija/sponzori', asks: ['/api/competitors', '/api/me', '/api/sponsors/all'] },
  { right: 'entity:pages', path: 'administracija/strane', asks: ['/api/competitors', '/api/me', '/api/pages/standing'] },
  { right: 'entity:pricing', path: 'administracija/cenovnik', asks: ['/api/competitors', '/api/me', '/api/pricing/standing'] },
]

/** THE ONE ACT OF A SECTION THAT IS NOT ITS MODERATOR'S: the notes of the administration about a competitor, which the
    administrator alone sees (PDL P21 and 27.12.2026), in the row of „Takmičari”. */
const OF_THE_ADMINISTRATOR = /^BUTTON \| button \| Beleške(?: \(\d+\))?, /

/** THE READS THE SERVER GUARDS, and the rights that open each (`@RightIsNeeded` over its route, and the queue of `VerificationApi`,
    which answers whoever holds a section with a queue). Whoever holds none of them is answered 404, as he is there. */
const GUARDED: Record<string, string[]> = {
  '/api/roster': ['entity:members'],
  '/api/results/runners': ['entity:events'],
  '/api/sponsors/all': ['entity:sponsors'],
  '/api/pages/standing': ['entity:pages'],
  '/api/pricing/standing': ['entity:pricing'],
  '/api/verification': ['entity:members', 'entity:events', 'entity:teams'],
  '/api/moderators': [],
}

/** Asked by the role switch of the development build and by no screen of the portal (`roles/RoleSwitch.tsx`, which the production
    build does not hold), whoever is signed in. */
const OF_THE_SWITCH = '/api/moderators'

/** What the server of a case answered 404, the red line in the console of whoever asked. */
const refused: string[] = []
let server: { asked: Asked[]; stop: () => void } | null = null

beforeEach(() => {
  clearResourceCache()
})

afterEach(() => {
  server?.stop()
  server = null
})

function theServerNames(role: string, rights: readonly string[]): Asked[] {
  server?.stop()
  clearResourceCache()
  refused.length = 0
  server = serverThat((path) => {
    if (path === '/api/me') {
      return json({ role, account: 7, mailLanguage: 'sr', seasonsOpenForAReport: [2027], mayLeave: false, ...(role === 'moderator' ? { rights } : {}) })
    }

    const address = path.split('?')[0] ?? path
    const opening = GUARDED[address]

    if (role === 'superadmin' || opening === undefined || opening.some((one) => rights.includes(one))) {
      return null
    }

    refused.push(address)

    return new Response(null, { status: 404 })
  })

  return server.asked
}

const addresses = (asked: Asked[]) =>
  [...new Set(asked.map((one) => must(one.path.split('?')[0], 'an address')))].filter((one) => one !== OF_THE_SWITCH).sort()
const body = () => must(document.querySelector<HTMLElement>('.adminsection__body'), 'the section')

/** Waits until two readings in a row are the same and the section holds something, so what is compared is a drawn screen. */
async function settled(): Promise<void> {
  let before = ''

  await waitFor(
    async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 120))
      })
      const now = body().innerHTML
      const same = now === before && now.length > 400 && body().querySelector('[aria-busy="true"]') === null

      before = now
      expect(same, 'the section is still being drawn').toBe(true)
    },
    { interval: 10 },
  )
}

/** Every control of the section, by its name, its kind and whether it can be pressed. */
const controls = () =>
  [...body().querySelectorAll('a, button, input, select, textarea')].map((one) =>
    [one.tagName, one.getAttribute('type'), one.getAttribute('aria-label') ?? one.textContent, one.hasAttribute('disabled')].join(' | '),
  )

describe('one right', () => {
  it('has one row here for each there is, and each opens another screen of the strip', () => {
    expect(SECTIONS.map((one) => one.right)).toEqual(RIGHTS.map((one) => one.key))
    expect(SECTIONS.map((one) => one.path)).toEqual(ENTITY_FORMS.map((one) => one.path).filter((path) => !['administracija/posete', 'administracija/moderatori'].includes(path)))
  })

  it.each(SECTIONS)('$right leads into its own section, whole, and asks for nothing of another', async ({ right, path, asks }) => {
    const asked = theServerNames('moderator', [right])
    const { router } = renderAt('/sr/administracija')

    await waitFor(() => expect(router.state.location.pathname).toBe(`/sr/${path}`))
    await settled()

    const strip = within(must(document.querySelector<HTMLElement>('nav.adminsection__sector'), 'the strip')).getAllByRole('link')

    expect(strip.map((one) => one.getAttribute('href'))).toEqual([`/sr/${path}`])
    expect(addresses(asked)).toEqual(asks)
    expect(refused.filter((one) => one !== OF_THE_SWITCH)).toEqual([])

    const his = controls()
    const where = `${router.state.location.pathname}${router.state.location.search}`

    cleanup()
    theServerNames('superadmin', [])
    renderAt(where)
    await waitFor(() => expect(document.querySelectorAll('nav.adminsection__sector a')).toHaveLength(9))
    await settled()

    expect(his.length).toBeGreaterThan(0)
    expect(his.filter((one) => OF_THE_ADMINISTRATOR.test(one))).toEqual([])
    expect(controls().filter((one) => !OF_THE_ADMINISTRATOR.test(one))).toEqual(his)
  }, SLOW * 2)
})

/**
 * TWO PEOPLE AT ONE WINDOW, WITHOUT A RELOAD BETWEEN THEM. The list of „Takmičari” is one answer to everybody who may read it
 * since 26.12.2026, so it is no longer among the names the server answers by reader (`session/theCachesFollowTheReader.ts`). The
 * second person here holds „Lige” and no more, or is a member who opens the card of his own data, which draws the superadmin the
 * row of that list: nothing of it may be drawn to either on any screen, and it may not wait for them in the memory of the visit.
 */
describe('a person without „Takmičari” who signs in after the superadmin, in the same window', () => {
  /* A town, a number and a phone that stand in the list of „Takmičari” and in no other answer of the server. */
  const ONLY_THERE = ['Skrivengrad', '7654321', '+381 60 999 8877']
  const THE_MEMBER = must(roster.competitors.find((one) => one.memberNumber === '000019'), 'a member with something to do on the list')
  const LIST = {
    ...roster,
    competitors: [
      { ...THE_MEMBER, city: 'Skrivengrad', balance: 7654321, phone: '+381 60 999 8877' },
      ...roster.competitors.filter((one) => one !== THE_MEMBER),
    ],
  }
  const HIS_CARD = `/sr/takmicar/${THE_MEMBER.memberNumber}/podaci`
  const drawnOfTheList = () => ONLY_THERE.filter((one) => document.body.innerHTML.replace(/[\s.]/g, '').includes(one.replace(/[\s.]/g, '')))

  it.each([
    {
      name: 'a moderator of the leagues',
      second: { role: 'moderator', rights: ['entity:leagues'] },
      walks: ['/sr/administracija/lige', '/sr/administracija/takmicari', HIS_CARD, `/sr/takmicar/${THE_MEMBER.memberNumber}`, '/sr/administracija'],
      endsAt: '/sr/administracija/lige',
      reads: '/api/leagues',
    },
    {
      name: 'the member himself',
      second: { role: 'competitor', member: { memberNumber: THE_MEMBER.memberNumber } },
      walks: ['/sr/administracija/takmicari', `/sr/takmicar/${THE_MEMBER.memberNumber}`, HIS_CARD],
      endsAt: '/sr/moji-podaci',
      reads: '/api/me/photo',
    },
  ])('$name is drawn nothing of that list, is not answered it, and it is not kept from before him', async ({ second, walks, endsAt, reads }) => {
    let who: 'superadmin' | 'second' | null = 'superadmin'

    refused.length = 0
    server = serverThat((path) => {
      switch (path) {
        case '/api/me':
          return who === null
            ? answeredWith(401)
            : json({ account: who === 'second' ? 7 : 1, mailLanguage: 'sr', seasonsOpenForAReport: [2027], mayLeave: false, ...(who === 'second' ? second : { role: who }) })
        case '/api/sign-in':
          who = 'second'

          return did()
        case '/api/sign-out':
          who = null

          return did()
        case '/api/roster':
          if (who === 'superadmin') {
            return json(LIST)
          }
          refused.push(path)

          return answeredWith(404)
        default:
          return null
      }
    })

    const user = setupUser()
    const { router } = renderAt('/sr/administracija/takmicari')
    const go = (to: string) => act(async () => void (await router.navigate(to)))

    /* THE FIRST PERSON IS DRAWN IT, on the list and on the card of the member, so the words looked for are ones the screens draw. */
    await waitFor(() => expect(drawnOfTheList()).toContain('Skrivengrad'))
    await go(HIS_CARD)
    await waitFor(() => expect(drawnOfTheList()).toContain('7654321'))
    expect(arrivedResource('roster')).toBeDefined()

    await user.click(await screen.findByRole('button', { name: 'Otvori nalog' }))
    await user.click(screen.getByRole('button', { name: 'Odjavi se' }))
    await screen.findByRole('link', { name: 'Prijavi se' })
    expect(arrivedResource('roster')).toBeUndefined()

    await go('/sr/prijava')
    await user.type(await screen.findByLabelText('Adresa elektronske pošte'), 'moderator@primer.rs')
    await user.type(screen.getByLabelText('Lozinka'), 'ovo-je-probna-lozinka-123')
    await user.click(screen.getByRole('button', { name: 'Prijavi se' }))
    await screen.findByRole('button', { name: 'Otvori nalog' })

    const asked = must(server, 'the server').asked
    const before = asked.length

    for (const to of walks) {
      await go(to)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 400))
      })
      expect(drawnOfTheList(), to).toEqual([])
    }

    /* He did look at screens of his own, and none of them asked for the list. */
    expect(router.state.location.pathname).toBe(endsAt)
    expect(asked.slice(before).map((one) => one.path)).toContain(reads)
    expect(asked.slice(before).map((one) => one.path)).not.toContain('/api/roster')
    expect(refused).toEqual([])
    expect(arrivedResource('roster')).toBeUndefined()
  }, SLOW * 2)
})
