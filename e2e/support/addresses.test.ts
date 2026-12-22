/**
 * THE FLOOR UNDER THE LIST OF PUBLIC ADDRESSES: every address the router serves is said, by hand and in one
 * place, to be a visitor's or behind a door, so a screen added to the router fails here the day it is added
 * and not on the day somebody notices that the suite never opened it.
 *
 * <p>Runs in the e2e job, before the suite (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { THE_BEHIND_A_DOOR, THE_VISITOR_OPENS, isBehindADoor, readTheRouter } from './addresses.ts'
import { A_TEAM_MAY_BE_MADE_ON, THE_WINDOW_IS_OPEN_ON } from './seed.ts'
import { DAYS } from './stack.ts'

const router = readTheRouter()

test('the router is read whole: the addresses of ROUTES and of EXTRA_ADDRESSES, each once', () => {
  assert.equal(new Set(router.all).size, router.all.length, 'an address is served twice')
  assert.ok(router.all.includes(''), 'the front page is not among them')
  assert.ok(router.all.includes('tabela'), 'a constant of routes.ts was not resolved')
  assert.ok(router.all.includes('administracija/podaci-clana/:competitorId'), 'a constant built from another was not resolved')
})

test('every address of the router is a visitor\'s or behind a door, and none is both', () => {
  const visitors = router.all.filter((path) => THE_VISITOR_OPENS.includes(path))
  const doors = router.all.filter((path) => isBehindADoor(path, router))
  const neither = router.all.filter((path) => !visitors.includes(path) && !doors.includes(path))
  const both = router.all.filter((path) => visitors.includes(path) && doors.includes(path))

  assert.deepEqual(neither, [], 'the router serves addresses nobody has classified: say whether a visitor opens them')
  assert.deepEqual(both, [], 'an address is a visitor\'s and behind a door')
})

test('nothing on the two lists is an address the router does not serve', () => {
  assert.deepEqual(THE_VISITOR_OPENS.filter((path) => !router.all.includes(path)), [])
  assert.deepEqual(THE_BEHIND_A_DOOR.filter((path) => !router.all.includes(path)), [])
})

test('the window of the transfers is said for every day of the suite and for no other', () => {
  assert.deepEqual(Object.keys(THE_WINDOW_IS_OPEN_ON).sort(), [...DAYS].sort())
  assert.deepEqual(Object.keys(A_TEAM_MAY_BE_MADE_ON).sort(), [...DAYS].sort())
  /* A team may be made wherever the window is open, and on top of that from 1 January to 31 March: the second table is never narrower than the first. */
  assert.deepEqual(Object.keys(THE_WINDOW_IS_OPEN_ON).filter((day) => THE_WINDOW_IS_OPEN_ON[day] === true && A_TEAM_MAY_BE_MADE_ON[day] !== true), [])
})
