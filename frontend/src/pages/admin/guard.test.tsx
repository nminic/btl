import { act, screen, waitFor, within } from '@testing-library/react'
import { ROUTES } from '../../app/routes'
import { DETAILS } from '../../app/screens'
import devWords from '../../dev/words.sr.json'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { needFor, NEEDS } from './needs'
import { RIGHTS } from './rights'

/* What a moderator may actually do, as opposed to what his boxes say he may.
 *
 * The two used to be different things. Every administrative screen was guarded
 * by "is this staff", nothing anywhere read the boxes, and a superadmin could
 * untick every box of a moderator who would then open the price list and
 * change what a membership costs (PDL P21, ADL A8).
 */

const dictionary = sr

function t(key: string, params?: Record<string, string | number>): string {
  return translate(dictionary, 'sr', key, params)
}

/** Every address the router serves under administration, off both tables it is built from. */
const ADMIN_PATHS = [...ROUTES.map((route) => route.path), ...DETAILS.map((one) => one.path)].filter((path) =>
  path.startsWith('administracija'),
)

describe('every administrative address', () => {
  it('says what it asks of whoever opens it', () => {
    /* The reason the door is fitted by the route table and not by the screens:
       fourteen screens each writing their own check is fourteen chances to write
       isStaff and stop there, which is exactly what had happened. A fifteenth
       screen added without an entry here fails this. */
    const unguarded = ADMIN_PATHS.filter((path) => needFor(path) === undefined)

    expect(unguarded).toEqual([])
    /* The way in, the nine screens and the form of somebody with no number. */
    expect(ADMIN_PATHS).toHaveLength(11)
  })

  it('asks for nothing outside administration, so nothing else is wrapped', () => {
    expect(needFor('kalendar')).toBeUndefined()
    expect(needFor('dukati')).toBeUndefined()
  })

  it('leaves no box that no screen ever asks for', () => {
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

    expect(RIGHTS.map((right) => right.key).filter((key) => !asked.has(key))).toEqual([])
  })

  it('names a right that exists, wherever it names one', () => {
    /* A need pointing at a key no box in the matrix carries would be a screen
       nobody could ever be given, and it would fail silently: unticked is the
       same shape as unknown.

       Narrower than it was, and the reason is worth knowing. The rights are built
       by one function that both the table of moderators and the needs call, so for those the two sides can no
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
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['entity:events']))

    await expectFrontPage()
    expect(screen.queryByRole('table', { name: t('admin.pricing') })).not.toBeInTheDocument()
  })

  it('is never offered it in the navigation either, which is the point', async () => {
    /* The door and the navigation ask the same question of the same table
       (needs.ts), so a screen cannot be named in one and refused by the other. */
    renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues']))

    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

    expect(nav.getByRole('link', { name: 'Lige' })).toBeVisible()
    expect(nav.queryByRole('link', { name: t('admin.pricing') })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: /^Takmičari/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: 'Moderatori' })).not.toBeInTheDocument()
  })

  it('gets in where the right is his', async () => {
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['entity:pricing']))

    expect(
      await screen.findByRole('heading', { level: 1, name: t('admin.pricing') }),
    ).toBeVisible()
  })

  /* The visits since 27.12.2026: the superadmin's alone, as the moderators are. */
  it.each(['moderatori', 'posete'])('is kept out of %s even holding every right there is', async (address) => {
    renderAt(
      `/sr/administracija/${address}`,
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
    for (const path of ['administracija/cenovnik', 'administracija/posete', 'administracija/moderatori']) {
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

    // Nenad holds the events and nothing else, so the price list closes.
    await user.selectOptions(chooser, 'moderator:2')

    await expectFrontPage()
  })

  it('carries a tick taken away in the table through to the screen behind it', async () => {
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
    const matrix = within(await screen.findByRole('table', { name: t('admin.moderators') }))
    const box = matrix.getByRole('checkbox', { name: 'Jelena Radulović, Cenovnik' })

    await user.click(box)
    /* The tick is not this screen's confirmation to draw until the route answers,
       so the switch below must wait for the same thing a reader watching the box
       would: it unticking. */
    await waitFor(() => expect(box).not.toBeChecked())

    await user.selectOptions(screen.getByLabelText(devWords.role.label), 'moderator:1')

    /* The screen she was standing on is the one entity no moderator ever opens,
       so becoming her takes her off it and onto the front page. In again at a record
       she may open, and not through the menu, which opens the first section with work. */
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
