import { describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { serverThat } from '../test/serverAnswers'
import { editionsFrom } from '../test/editionsFrom'
import type { BtlEvent } from './types'
import { addressOf, arrivedResource, clearResourceCache, loadResource } from './client'
import { useEditions } from './servedEditions'

/**
 * THE AXES. The event asked for against another event, so an answer kept under the name alone would hand one page the
 * history of the other; each of the three names it is put together out of against a name it is not; and the chain
 * walked forwards against backwards.
 */
describe('every running of a race', () => {
  it('lives under the address of its event, and a member goes on living under his own', () => {
    expect(addressOf('editions', undefined, 'maraton 2026')).toBe('/api/events/maraton%202026/editions')
    expect(addressOf('standing', undefined, '000002')).toBe('/api/competitors/000002/standing')
  })

  it('is asked for by the page of one event and kept apart from another', async () => {
    const server = serverThat((path) => new Response(JSON.stringify([{ slug: path }]), { status: 200 }))

    try {
      const one = renderHook(() => useEditions('prva'))
      const other = renderHook(() => useEditions('druga'))

      await waitFor(() => {
        expect(one.result.current).toEqual({ status: 'ready', data: [{ slug: '/api/events/prva/editions' }] })
        expect(other.result.current).toEqual({ status: 'ready', data: [{ slug: '/api/events/druga/editions' }] })
      })
    } finally {
      server.stop()
    }
  })

  it.each(['events', 'races', 'results'] as const)('is out of date when the %s are', async (name) => {
    const server = serverThat(() => new Response('[]', { status: 200 }))

    try {
      await loadResource('editions', undefined, 'prva')

      clearResourceCache('teams')
      expect(arrivedResource('editions', undefined, 'prva'), 'a drop of another name took it').toBeDefined()

      clearResourceCache(name)
      expect(arrivedResource('editions', undefined, 'prva')).toBeUndefined()
    } finally {
      server.stop()
    }
  })

  it('is joined in both directions, the oldest first, and leaves out a race of another chain', () => {
    const event = (id: number, date: string, copiedFrom: number | null): BtlEvent => ({
      id,
      slug: `e${String(id)}`,
      name: 'Trka',
      date,
      copiedFrom,
      startTime: '',
      startsAt: '',
      kind: 'race',
      city: 'Kotor',
      country: 'ME',
      featured: false,
      highlighted: false,
      description: '',
      link: '',
    })
    const events = [event(3, '2027-05-01', 2), event(1, '2025-05-01', null), event(2, '2026-05-01', 1), event(9, '2026-06-01', null)]
    const ids = (slug: string) => editionsFrom(slug, events, [], [], [])?.map((one) => one.id)

    expect(ids('e2')).toEqual([1, 2, 3])
    expect(ids('e1')).toEqual([1, 2, 3])
    expect(ids('e9')).toEqual([9])
    expect(editionsFrom('nema', events, [], [], [])).toBeNull()
  })
})
