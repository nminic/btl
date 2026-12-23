import { afterEach, describe, expect, it } from 'vitest'
import { arrivedResource, loadResource } from '../../data/client'
import { first } from '../../test/at'
import { componentsOf } from '../../test/javaRecords'
import { answeredWith, refused, serverThat } from '../../test/serverAnswers'
import { letInBy, theServerWasAskedToLetMeIn } from './fromTheBalance'

/**
 * WHAT `POST /api/me/membership` IS SENT, AND WHAT COUNTS AS ITS ANSWER.
 *
 * <p>The screen's own cases (`letMeIn.test.tsx`) stand on a server that answers properly. These are the
 * halves that cannot be seen from the screen: the exact verb and address, that what he saw is in the request
 * and nothing about any member, which resource is dropped and on which answer, and the narrowing of the answer
 * itself, each refusal of it on its own.
 */

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }
})

const letIn = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 201, headers: { 'content-type': 'application/json' } })

describe('the press', () => {
  it('is a POST to the address the read uses, says what he saw, and names nobody', async () => {
    const server = serverThat((path, init) =>
      path === '/api/me/membership' && init?.method === 'POST' ? letIn({ season: 2027, memberNumber: '000032' }) : null,
    )

    stops.push(server.stop)

    expect((await theServerWasAskedToLetMeIn({ amount: 42.5, currency: 'EUR' })).got).toBe('done')

    const sent = server.asked.filter((one) => one.init?.method === 'POST')

    expect(sent).toHaveLength(1)
    expect(first(sent).path).toBe('/api/me/membership')
    expect(first(sent).init?.body).toBe('{"seen":{"amount":42.5,"currency":"EUR"}}')
  })

  /* THE SPOJ BETWEEN THE TWO SIDES IS THE NAMES OF THE BODY, held against the records the route reads: a
     rename on either side fails here, and not as a member who is told to refresh a page that is fresh. */
  it('names exactly what the records of the route declare', async () => {
    const server = serverThat((path, init) =>
      path === '/api/me/membership' && init?.method === 'POST' ? refused('theFeeHasMoved', 409) : null,
    )

    stops.push(server.stop)
    await theServerWasAskedToLetMeIn({ amount: 4800, currency: 'RSD' })

    const sent: unknown = JSON.parse(String(first(server.asked.filter((one) => one.init?.method === 'POST')).init?.body))

    expect(Object.keys(Object(sent)).sort()).toEqual(componentsOf('TheForm', 'MyMembershipWriteApi.java'))
    expect(Object.keys(Object(Reflect.get(Object(sent), 'seen'))).sort()).toEqual(
      componentsOf('Seen', 'MyMembershipWriteApi.java'),
    )
  })

  /* A refusal may be the price having moved, and the panel writes the price of the list over the amount. */
  it.each([
    ['drops the price list where he was refused', () => refused('theFeeHasMoved', 409), false],
    ['keeps it where he was let in', () => letIn({ season: 2027, memberNumber: '000032' }), true],
    ['keeps it where the server failed', () => answeredWith(500), true],
  ])('%s', async (_what, answer, kept) => {
    const server = serverThat((path, init) =>
      path === '/api/me/membership' && init?.method === 'POST' ? answer() : null,
    )

    stops.push(server.stop)
    await loadResource('pricing')
    expect(arrivedResource('pricing')).not.toBeUndefined()

    await theServerWasAskedToLetMeIn({ amount: 4800, currency: 'RSD' })

    expect(arrivedResource('pricing') !== undefined).toBe(kept)
  })

  /* `competitors` answers `AMemberIsActive`, and being let in is what makes him active, so a list held
     from before would go on leaving him out of it. A refusal changed nothing, so it drops nothing. */
  it.each([
    ['drops the two lists of members where he was let in', () => letIn({ season: 2027, memberNumber: '000032' }), false],
    ['keeps them where he was refused', () => refused('theBalanceDoesNotCoverTheFee', 409), true],
    ['keeps them where the server failed', () => answeredWith(500), true],
  ])('%s', async (_what, answer, kept) => {
    const server = serverThat((path, init) =>
      path === '/api/me/membership' && init?.method === 'POST' ? answer() : null,
    )

    stops.push(server.stop)
    await loadResource('competitors')
    await loadResource('roster')

    expect(arrivedResource('competitors')).not.toBeUndefined()
    expect(arrivedResource('roster')).not.toBeUndefined()

    await theServerWasAskedToLetMeIn({ amount: 4800, currency: 'RSD' })

    expect(arrivedResource('competitors') !== undefined).toBe(kept)
    expect(arrivedResource('roster') !== undefined).toBe(kept)
  })
})

describe('the answer, narrowed by looking at it', () => {
  it('reads the season and the number', () => {
    expect(letInBy({ season: 2028, memberNumber: '000077', fromTheBalance: {} })).toEqual({
      season: 2028,
      memberNumber: '000077',
    })
  })

  it.each([
    ['nothing at all', null],
    ['a number', 7],
    ['no season', { memberNumber: '000077' }],
    ['a season that is not a whole number', { season: 2027.5, memberNumber: '000077' }],
    ['a season that is a string', { season: '2027', memberNumber: '000077' }],
    ['no number', { season: 2027 }],
    ['a number that is a number', { season: 2027, memberNumber: 77 }],
  ])('is nothing for %s', (_what, body) => {
    expect(letInBy(body)).toBeNull()
  })

  /* THE SPOJ BETWEEN THE TWO SIDES IS THE NAME: each name read here is a component of the record the
     route answers with, so a rename on the server fails here and not on a screen that quietly says no
     season. */
  it('reads only names the Java record declares', () => {
    const declared = componentsOf('Activated', 'MyMembershipWriteApi.java')

    expect(declared).toContain('season')
    expect(declared).toContain('memberNumber')
    expect(Object.keys(letInBy({ season: 2027, memberNumber: '000032' }) ?? {}).sort()).toEqual(
      ['memberNumber', 'season'].filter((name) => declared.includes(name)),
    )
  })
})
