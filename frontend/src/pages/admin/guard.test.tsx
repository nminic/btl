import { act, screen, waitFor, within } from '@testing-library/react'
import { ROUTES } from '../../app/routes'
import devWords from '../../dev/words.sr.json'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { needFor, NEEDS } from './needs'
import { QUEUES } from './queues'
import { RIGHTS } from './rights'

/* What a moderator may actually do, as opposed to what the matrix says he may.
 *
 * The two used to be different things. Every administrative screen was guarded
 * by "is this staff", nothing anywhere read the matrix, and a superadmin could
 * untick all sixteen boxes of a moderator who would then open the price list and
 * change what a membership costs (PDL P21, ADL A8).
 */

const dictionary = sr

function t(key: string, params?: Record<string, string | number>): string {
  return translate(dictionary, 'sr', key, params)
}

/** Every address the router serves under administration, screens and queues
 *  alike. */
const ADMIN_PATHS = [
  ...ROUTES.map((route) => route.path),
  ...QUEUES.map((queue) => queue.path),
].filter((path) => path.startsWith('administracija'))

describe('every administrative address', () => {
  it('says what it asks of whoever opens it', () => {
    /* The reason the door is fitted by the route table and not by the screens:
       fourteen screens each writing their own check is fourteen chances to write
       isStaff and stop there, which is exactly what had happened. A fifteenth
       screen added without an entry here fails this. */
    const unguarded = ADMIN_PATHS.filter((path) => needFor(path) === undefined)

    expect(unguarded).toEqual([])
    expect(ADMIN_PATHS.length).toBeGreaterThan(13)
  })

  it('asks for nothing outside administration, so nothing else is wrapped', () => {
    expect(needFor('kalendar')).toBeUndefined()
    expect(needFor('dukati')).toBeUndefined()
  })

  /* THE ONE BOX NO SCREEN ASKS FOR, BY DECISION AND UNTIL A JOB OF ITS OWN. The screen „Timovi” took over the address of the old
     „Timovi” in phase 3 (the plan of 20.12.2026), and it is the superadmin's alone while the screens are built (owner, 19.12.2026:
     „Pušta se kao Takmičari: faze idu na produkciju, novi ekran vidi samo superadmin dok sve nije gotovo”). The box
     `entity:teams` is therefore ticked and means nothing, as `queue:teams` is asked only by the address that leads on to
     the screen; the owner's decision of 19.12.2026 („posle spajanja svaki moderator dobija pristup strani i na njoj sve
     radnje, zasebnim poslom koji prevodi postojeća prava”) is the job that gives both boxes their meaning again. There is
     no moderator holding either today.

     AND `entity:events`, FOR THE SAME REASON SINCE PHASE 4 OF „DOGAĐAJI” (the plan of 20.12.2026, „Faza 4: prelaz”): the
     screen „Događaji” took over the address of the old „Događaji” and is the superadmin's alone (the plan, „Jedno pravo po
     strani”: „Do tada nove ekrane vidi samo superadmin.”), and `queue:results` and `queue:comments` are asked only by the
     addresses that lead on to it. */
  const ASKED_BY_NOBODY_FOR_NOW = new Set(['entity:teams', 'entity:events'])

  it('leaves no box in the matrix that no screen ever asks for', () => {
    /* Turned round. It used to check that every need names a right the matrix
       carries, and after the rights of the queues and the entities came to be
       built by one pair of functions that both sides call, that could no longer
       go red: the two cannot disagree by construction.
    
       The risk that is left runs the other way. A right can be given to a
       moderator, and ticked, and mean nothing, because no screen asks for it.
       Unticked and unasked-for look the same from the outside, which is what
       made the old direction worth testing and makes this one worth testing
       now. */
    const asked = new Set(
      Object.values(NEEDS)
        .filter((need) => need.of === 'right')
        .map((need) => need.right.key),
    )
    const orphans = RIGHTS.map((right) => right.key).filter((key) => !asked.has(key) && !ASKED_BY_NOBODY_FOR_NOW.has(key))

    expect(orphans).toEqual([])
  })

  it('names a right that exists, wherever it names one', () => {
    /* A need pointing at a key no box in the matrix carries would be a screen
       nobody could ever be given, and it would fail silently: unticked is the
       same shape as unknown.

       Narrower than it was, and the reason is worth knowing. The rights of the
       eight queues and the nine entities are now built by one pair of functions
       that both the matrix and the needs call, so for those the two sides can no
       longer disagree and this cannot go red. What it still catches is a need
       written by hand, and an entity whose right is filtered out of the matrix
       by `superadminOnly` while the need still asks for it, which is a real
       shape and the one that made this test worth writing. */
    const keys = new Set(RIGHTS.map((right) => right.key))
    const wrong = Object.values(NEEDS).filter(
      (need) => need.of === 'right' && !keys.has(need.right.key),
    )

    expect(wrong).toEqual([])
  })
})

describe('a moderator without the right for a screen', () => {
  it('is sent to the front page, and told nothing at all', async () => {
    /* It used to be a sentence naming the right to go and ask for. That was the
       right answer while the navigation named every screen whether or not you
       could open it; it names only the ones you can now, so the sentence would
       be the only thing on the portal telling a moderator that a room exists he
       was never given (owner, 30.07.2026). */
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['queue:results']))

    await expectFrontPage()
    expect(screen.queryByRole('table', { name: t('admin.pricing') })).not.toBeInTheDocument()
  })

  it('is never offered it in the navigation either, which is the point', async () => {
    /* The door and the navigation ask the same question of the same table
       (needs.ts), so a screen cannot be named in one and refused by the other. */
    /* A record and not a queue: no queue is a row of the strip since phase 5d of „Takmičari”, and the three screens that took
       their work are the superadmin's alone until the rights are carried over by page. */
    renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues']))

    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

    expect(nav.getByRole('link', { name: 'Lige' })).toBeVisible()
    expect(nav.queryByRole('link', { name: t('admin.pricing') })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: /^Takmičari/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: 'Moderatori' })).not.toBeInTheDocument()
  })

  it('is turned away from a queue it may not decide, by the same door', async () => {
    renderAt(
      '/sr/administracija/verifikacija/slike',
      'moderator',
      null,
      moderatorWith(['queue:comments']),
    )

    await expectFrontPage()
  })

  it('goes to the front page rather than an empty section, holding no queue at all', async () => {
    /* The old address of the section leads to „Takmičari” since phase 5d of that screen. Somebody who may work in no
       queue has no business being told the section was there (owner, 30.07.2026). */
    renderAt('/sr/administracija/verifikacija', 'moderator', null, moderatorWith(['entity:teams']))

    await expectFrontPage()
  })

  it('gets in where the right is his', async () => {
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['entity:pricing']))

    expect(
      await screen.findByRole('heading', { level: 1, name: t('admin.pricing') }),
    ).toBeVisible()
  })

  it('is kept out of moderators even holding every right there is', async () => {
    renderAt(
      '/sr/administracija/moderatori',
      'moderator',
      null,
      moderatorWith(RIGHTS.map((r) => r.key)),
    )

    /* Holding every right there is changes nothing here. Assigning rights is not
       a right, it is the one thing the two roles do not share (PDL P21), which
       is why there is no box for it to hold. */
    await expectFrontPage()
  })
})

describe('the superadmin', () => {
  it('opens every administrative address without holding a single box', async () => {
    for (const path of ['administracija/cenovnik', 'administracija/moderatori']) {
      const view = renderAt(`/sr/${path}`, 'superadmin')

      expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent(
        t('admin.rightMissing'),
      )

      view.unmount()
    }
  })
})

describe('a competitor', () => {
  it('is sent to the front page, with no sign that administration is there', async () => {
    renderAt('/sr/administracija/cenovnik', 'competitor')

    await expectFrontPage()
    expect(screen.queryByRole('navigation', { name: 'Odeljak Podaci' })).not.toBeInTheDocument()
  })
})

describe('the role switch', () => {
  it('becomes one named moderator rather than the word moderator', async () => {
    const user = setupUser()
    renderAt('/sr/administracija/cenovnik', 'superadmin')

    /* Four moderators, each with a different set, so the only way to see what a
       limited one runs into is to become one of them. Until this existed, the
       matrix had nobody to belong to. */
    const chooser = await screen.findByLabelText(devWords.role.label)
    // By initials, so the widest choice does not push the rest of the header
    // onto a second line (owner, 30.07.2026).
    expect(within(chooser).getByRole('option', { name: 'N. V.' })).toBeInTheDocument()

    // Nenad may decide results and nothing else, so the price list closes.
    await user.selectOptions(chooser, 'moderator:2')

    await expectFrontPage()
  })

  it('carries a tick taken away in the matrix through to the screen behind it', async () => {
    /* SINCE B106 THE BOX WRITES TO `PUT /api/moderators/{id}` AND NOT TO THE SESSION
       DIRECTLY, so this case needs a server that answers it - the default disc reader
       has no file for a write. What it hands back only has to echo the set this screen
       asked for (`ModeratorWriteApi.Ticked` does the same, read back rather than
       trusted), because what this case measures is not the route - `AdminModerators.test.tsx`
       measures that - but that a CONFIRMED tick reaches `useMay()` through `session.rights`
       (`AdminModerators.tsx`'s own class comment says why: the switch below reads its own
       moderators once and never again, so nothing but that session write lets it see the
       change in this same visit). */
    const server = serverThat((path, init) => {
      const changed = /^\/api\/moderators\/(\d+)$/.exec(path)

      if (changed === null || init?.method !== 'PUT') {
        return null
      }

      const sent: { rights?: unknown } =
        typeof init.body === 'string' ? JSON.parse(init.body) : {}

      return new Response(JSON.stringify({ id: Number(changed[1]), rights: sent.rights ?? [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

    /* The whole of B1 in one walk: the superadmin unticks a box, becomes that
       moderator, and finds the screen shut. Before, the box was remembered and
       read by nothing at all. */
    const matrix = within(await screen.findByRole('table', { name: t('rights.title') }))
    const box = matrix.getByRole('checkbox', { name: 'Jelena Radulović, uređivanje cenovnika' })

    await user.click(box)
    /* The tick is not this screen's confirmation to draw until the route answers,
       so the switch below must wait for the same thing a reader watching the box
       would: it unticking. */
    await waitFor(() => expect(box).not.toBeChecked())

    await user.selectOptions(screen.getByLabelText(devWords.role.label), 'moderator:1')

    /* The screen she was standing on is the one entity no moderator ever opens,
       so becoming her takes her off it and onto the front page. In again at a record
       she may open, and not through the menu: the menu opens the first queue with work,
       and the screens that took the queues are the superadmin's alone until the rights
       are carried over by page (phase 5d of „Takmičari”, 21.12.2026). */
    await expectFrontPage()
    await act(() => router.navigate('/sr/administracija/lige'))

    /* And the price list has left the sector beside her. Before the matrix was
       enforced the box was remembered and read by nothing at all; before this it
       was read by the door alone, so the screen was named and then refused. */
    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

    expect(nav.queryByRole('link', { name: t('admin.pricing') })).not.toBeInTheDocument()
    expect(nav.getByRole('link', { name: t('admin.leagues') })).toBeVisible()

    server.stop()
  })
})
