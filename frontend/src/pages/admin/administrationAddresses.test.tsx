import { act, configure, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import type { Role } from '../../roles/context'
import { RoleProvider } from '../../roles/RoleProvider'
import { SessionProvider } from '../../session/SessionProvider'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { ENTITY_FORMS } from './entityForms'
import { useMayAskWhatWaits, useMayOpen, usePermittedEntities, usePermittedQueues } from './mayOpen'
import { mayOpen, needFor } from './needs'
import { RIGHTS } from './rights'
import { QUEUES } from './queues'

/**
 * THE OLD ADDRESSES OF ADMINISTRATION ARE GONE, AND NOBODY GAINED A RIGHT BY IT (owner, 23.12.2026: „obrisi sve zastarele strane
 * Admin sekcije”; PDL „osam strana administracije”, (f): an old address answers as any address the portal does not have).
 *
 * The second half is the one that would not be seen: `useMayOpen` answers YES to an address the table of doors has never
 * heard of, so every question about a right that was asked through one of these addresses would have begun to answer yes to
 * everybody. Each place that asks is therefore asked here, with somebody who holds the box and somebody who does not.
 */

configure({ asyncUtilTimeout: SLOW / 2 })

const GONE = [
  'administracija/entiteti',
  'administracija/verifikacija',
  'administracija/verifikacija/rezultati',
  'administracija/verifikacija/uplate',
  'administracija/verifikacija/timovi',
  'administracija/verifikacija/trkacki-profil',
  'administracija/verifikacija/komentari',
  'administracija/clanovi',
  'administracija/timovi-pregled',
  'administracija/dogadjaji-pregled',
  'administracija/unos-rezultata',
]

describe('an old address of administration', () => {
  /* An address the portal does not have sends to the front page (owner, 30.07.2026, `NotFound.tsx`), so one nobody ever had is
     asked beside them: the two answer alike, whatever that answer becomes. */
  it.each([...GONE, 'administracija/ovoga-nema'].flatMap((path) => [[path, 'superadmin'] as const, [path, 'visitor'] as const]))(
    '%s answers a %s as every address the portal does not have, and leads to no screen of administration',
    async (path, role) => {
      const { router } = renderAt(`/sr/${path}?prikaz=akcija`, role)
      const stoodAt: string[] = [router.state.location.pathname]

      router.subscribe((state) => stoodAt.push(state.location.pathname))

      await expectFrontPage()
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe('/sr')
      expect(stoodAt.filter((one) => one !== `/sr/${path}` && one !== '/sr')).toEqual([])
    },
    SLOW,
  )
})

/** What a hook answers to somebody of this role holding these boxes. */
function asked<T>(hook: () => T, role: Role, rights: string[] | null): T {
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <RoleProvider initialRole={role} initialModerator={rights === null ? null : moderatorWith(rights)}>
        <SessionProvider>{children}</SessionProvider>
      </RoleProvider>
    ),
  }).result.current
}

const ids = (list: { id: string }[]) => list.map((one) => one.id)
const EVERY_QUEUE = ids(QUEUES)

/** What no box opens: assigning rights (PDL P21) and how the portal is visited (owner, 27.12.2026), WRITTEN OUT. */
const ONLY_THE_SUPERADMINS = ['visits', 'moderators']

/** Which section works on each queue, WRITTEN OUT from the owner's decision (26.12.2026: „Moderatori treba da imaju pune
    pristupe gornjim sekcijama”) and not read off `needs.ts`, which is what is asked. */
const HIS_BY: [right: string, queues: string[]][] = [
  ['entity:members', ['payments', 'profiles']],
  ['entity:events', ['results', 'comments']],
  ['entity:teams', ['teams']],
  ['entity:leagues', []],
  ['entity:sponsors', []],
  ['entity:pages', []],
  ['entity:pricing', []],
]

describe('who holds what, asked of every place that asks', () => {
  it('which queues he may work in: those of his section, all of them for the superadmin and none for a member', () => {
    /* The floor under the table: every right there is has its row, and every queue stands in exactly one. */
    expect(HIS_BY.map(([right]) => right)).toEqual(RIGHTS.map((one) => one.key))
    expect(HIS_BY.flatMap(([, queues]) => queues).sort()).toEqual([...EVERY_QUEUE].sort())

    for (const [right, queues] of HIS_BY) {
      expect(ids(asked(usePermittedQueues, 'moderator', [right])).sort(), right).toEqual([...queues].sort())
      expect(asked(useMayAskWhatWaits, 'moderator', [right]), right).toBe(queues.length > 0)
    }

    expect(ids(asked(usePermittedQueues, 'moderator', []))).toEqual([])
    expect(ids(asked(usePermittedQueues, 'superadmin', null))).toEqual(EVERY_QUEUE)
    expect(ids(asked(usePermittedQueues, 'competitor', RIGHTS.map((one) => one.key)))).toEqual([])
    expect(ids(asked(usePermittedQueues, 'visitor', null))).toEqual([])
    expect(asked(useMayAskWhatWaits, 'superadmin', null)).toBe(true)
    expect(asked(useMayAskWhatWaits, 'visitor', null)).toBe(false)
  })

  it('no right over a queue opens anything, since there is no such right', () => {
    /* A list a server of the day before the change still answers with: „queue:*” is gone as a right (owner, 26.12.2026). */
    const old = EVERY_QUEUE.map((queue) => `queue:${queue}`)

    expect(asked(usePermittedQueues, 'moderator', old)).toEqual([])
    expect(asked(usePermittedEntities, 'moderator', old)).toEqual([])
    expect(asked(useMayAskWhatWaits, 'moderator', old)).toBe(false)
  })

  it('which records he may open: the one of his box, and never the visits or the moderators', () => {
    for (const { id } of ENTITY_FORMS) {
      expect(ids(asked(usePermittedEntities, 'moderator', [`entity:${id}`])), id).toEqual(ONLY_THE_SUPERADMINS.includes(id) ? [] : [id])
    }

    expect(ids(asked(usePermittedEntities, 'moderator', RIGHTS.map((one) => one.key)))).toEqual(
      ids(ENTITY_FORMS).filter((id) => !ONLY_THE_SUPERADMINS.includes(id)),
    )
    expect(ids(asked(usePermittedEntities, 'superadmin', null))).toEqual(ids(ENTITY_FORMS))
    expect(ids(asked(usePermittedEntities, 'visitor', null))).toEqual([])
  })

  it('whether administration is his at all: with any one box, and not without one', () => {
    const wayIn = needFor('administracija')

    if (wayIn === undefined) {
      throw new Error('the way into administration asks for nothing')
    }

    const holding = (...rights: string[]) => mayOpen(wayIn, 'moderator', (right) => rights.includes(right))

    for (const { key: right } of RIGHTS) {
      expect(holding(right), right).toBe(true)
    }

    expect(holding()).toBe(false)
    /* What no box opens is no way in either (PDL P21). */
    for (const id of ONLY_THE_SUPERADMINS) {
      expect(holding(`entity:${id}`), id).toBe(false)
    }

    expect(mayOpen(wayIn, 'superadmin', () => false)).toBe(true)
    expect(mayOpen(wayIn, 'competitor', () => true)).toBe(false)
  })

  it('which screens the door lets him through: the one of his box and no other', () => {
    const screens = ENTITY_FORMS.map((one) => one.path)

    for (const { id, path } of ENTITY_FORMS) {
      const his = asked(useMayOpen, 'moderator', [`entity:${id}`])

      expect(screens.filter((one) => his(one)), id).toEqual(ONLY_THE_SUPERADMINS.includes(id) ? [] : [path])
    }

    const hers = asked(useMayOpen, 'superadmin', null)

    expect(screens.filter((one) => hers(one))).toEqual(screens)
  })

  it.each([
    ['administracija/takmicari', 'entity:events'],
    ['administracija/dogadjaji', 'entity:teams'],
    ['administracija/timovi', 'entity:members'],
    ['administracija/posete', 'entity:members'],
    ['administracija/moderatori', 'entity:members'],
  ])('and %s turns away a moderator who holds %s', async (path, right) => {
    const { router } = renderAt(`/sr/${path}`, 'moderator', null, moderatorWith([right]))

    await expectFrontPage()
    expect(router.state.location.pathname).toBe('/sr')
  }, SLOW)

  it('asks the server for the list of what waits for a moderator of a section with a queue, and not for one without', async () => {
    const server = serverThat(() => null)
    const askedForIt = () => server.asked.some((one) => one.path === '/api/verification')

    const without = renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues']))
    await screen.findByRole('heading', { level: 1, name: 'Lige' })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(askedForIt()).toBe(false)
    without.unmount()

    renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues', 'entity:events']))
    await waitFor(() => expect(askedForIt()).toBe(true))

    server.stop()
  }, SLOW)
})
