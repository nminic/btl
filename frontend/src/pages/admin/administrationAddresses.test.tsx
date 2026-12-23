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

describe('who holds what, asked of every place that asks', () => {
  it('which queues he may work in: his own, all of them for the superadmin and none for a member', () => {
    for (const queue of EVERY_QUEUE) {
      expect(ids(asked(usePermittedQueues, 'moderator', [`queue:${queue}`])), queue).toEqual([queue])
    }

    expect(ids(asked(usePermittedQueues, 'moderator', ['entity:leagues', 'entity:members']))).toEqual([])
    expect(ids(asked(usePermittedQueues, 'moderator', []))).toEqual([])
    expect(ids(asked(usePermittedQueues, 'superadmin', null))).toEqual(EVERY_QUEUE)
    expect(ids(asked(usePermittedQueues, 'competitor', EVERY_QUEUE.map((queue) => `queue:${queue}`)))).toEqual([])
    expect(ids(asked(usePermittedQueues, 'visitor', null))).toEqual([])
  })

  it('whether the list of what waits is asked for: by whoever holds a queue, and by nobody else', () => {
    for (const queue of EVERY_QUEUE) {
      expect(asked(useMayAskWhatWaits, 'moderator', [`queue:${queue}`]), queue).toBe(true)
    }

    expect(asked(useMayAskWhatWaits, 'moderator', ['entity:leagues'])).toBe(false)
    expect(asked(useMayAskWhatWaits, 'superadmin', null)).toBe(true)
    expect(asked(useMayAskWhatWaits, 'visitor', null)).toBe(false)
  })

  it('which records he may open: the ones of his boxes, less the four the superadmin alone opens', () => {
    const ONLY_THE_SUPERADMIN = ['members', 'events', 'teams', 'moderators']

    for (const { id } of ENTITY_FORMS) {
      expect(ids(asked(usePermittedEntities, 'moderator', [`entity:${id}`])), id).toEqual(
        ONLY_THE_SUPERADMIN.includes(id) ? [] : [id],
      )
    }

    expect(ids(asked(usePermittedEntities, 'moderator', EVERY_QUEUE.map((queue) => `queue:${queue}`)))).toEqual([])
    expect(ids(asked(usePermittedEntities, 'superadmin', null))).toEqual(ids(ENTITY_FORMS))
    expect(ids(asked(usePermittedEntities, 'visitor', null))).toEqual([])
  })

  it('whether administration is his at all: with any one box, and not without one', () => {
    const wayIn = needFor('administracija')

    if (wayIn === undefined) {
      throw new Error('the way into administration asks for nothing')
    }

    const holding = (...rights: string[]) => mayOpen(wayIn, 'moderator', (right) => rights.includes(right))

    for (const right of [...EVERY_QUEUE.map((queue) => `queue:${queue}`), 'entity:members', 'entity:leagues', 'entity:pricing']) {
      expect(holding(right), right).toBe(true)
    }

    expect(holding()).toBe(false)
    /* The one record no box opens is no way in either (PDL P21). */
    expect(holding('entity:moderators')).toBe(false)
    expect(mayOpen(wayIn, 'superadmin', () => false)).toBe(true)
    expect(mayOpen(wayIn, 'competitor', () => true)).toBe(false)
  })

  it('which screens the door lets him through: none of the three that took over, whatever box of the old ones he holds', () => {
    const boxes = ['entity:members', 'entity:events', 'entity:teams', ...EVERY_QUEUE.map((queue) => `queue:${queue}`)]
    const his = asked(useMayOpen, 'moderator', boxes)
    const hers = asked(useMayOpen, 'superadmin', null)

    for (const screenOfWork of ['administracija/takmicari', 'administracija/dogadjaji', 'administracija/timovi']) {
      expect(his(screenOfWork), screenOfWork).toBe(false)
      expect(hers(screenOfWork), screenOfWork).toBe(true)
    }
  })

  /* A BOUNDARY, WRITTEN DOWN AND NOT DECIDED: the three screens are the superadmin's alone until the rights are carried over by
     page (the plan of 20.12.2026). There are no moderators (owner, 20.12.2026). */
  it.each([
    ['administracija/takmicari', 'entity:members'],
    ['administracija/takmicari', 'queue:payments'],
    ['administracija/takmicari', 'queue:profiles'],
    ['administracija/dogadjaji', 'queue:results'],
    ['administracija/dogadjaji', 'queue:comments'],
    ['administracija/timovi', 'queue:teams'],
  ])('and %s turns away a moderator who holds %s', async (path, right) => {
    const { router } = renderAt(`/sr/${path}`, 'moderator', null, moderatorWith([right]))

    await expectFrontPage()
    expect(router.state.location.pathname).toBe('/sr')
  }, SLOW)

  it('asks the server for the list of what waits for a moderator with a queue, and not for one without', async () => {
    const server = serverThat(() => null)
    const askedForIt = () => server.asked.some((one) => one.path === '/api/verification')

    const without = renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues']))
    await screen.findByRole('heading', { level: 1, name: 'Lige' })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(askedForIt()).toBe(false)
    without.unmount()

    renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues', 'queue:comments']))
    await waitFor(() => expect(askedForIt()).toBe(true))

    server.stop()
  }, SLOW)
})
