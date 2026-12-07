/**
 * THE ATTRIBUTION OF A SCREEN'S REQUESTS (`attribution.ts`), measured on the shape of the run of 07.12.2026 that
 * failed: the hub of the administration sends the superadmin on to the payments, a moderator with another right
 * to a record of his own.
 *
 * <p>Runs in the e2e job, before the suite (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { addressOf, attribute, sortTheRequests, wherePart, type Entry, type Visit } from './attribution.ts'

const LINES = '/api/statements/lines'

/** What the superadmin's page did: the hub ended on the payments, the other two ended where they were opened. */
const VISITS: Visit[] = [
  { address: 'administracija', endedAt: 'administracija/uplate', own: [LINES] },
  { address: 'administracija/uplate', endedAt: 'administracija/uplate', own: [LINES] },
  { address: 'administracija/clanovi', endedAt: 'administracija/clanovi', own: ['/api/members'] },
]

/** A moderator who holds the members only: the hub opens, sends him on to the members, the payments are shut to him. */
const moderator = {
  doorIsOpen: async (address: string) => address !== 'administracija/uplate',
  answer: async (request: string) => (request === LINES ? 404 : 200),
}

test('a request belongs to the address the page ended on, and the hub that sent on asks for nothing of its own', () => {
  const entries = attribute(VISITS)

  assert.deepEqual(
    entries.find((one) => one.address === 'administracija'),
    { address: 'administracija', own: [] },
  )
  assert.deepEqual(entries.find((one) => one.address === 'administracija/uplate')?.own, [LINES])
  assert.deepEqual(entries.find((one) => one.address === 'administracija/clanovi')?.own, ['/api/members'])
})

test('an address a page was sent to that nobody opened gets an entry, and what it asked for is still measured', () => {
  const entries = attribute([{ address: 'administracija', endedAt: 'administracija/uplate', own: [LINES] }])

  assert.deepEqual(entries, [
    { address: 'administracija', own: [] },
    { address: 'administracija/uplate', own: [LINES] },
  ] satisfies Entry[])
})

test('a moderator without the right to the payments, sent from the hub to his own record, agrees with the server', async () => {
  assert.deepEqual(await wherePart('moderator', true, attribute(VISITS), moderator.doorIsOpen, moderator.answer), [])
})

test('the same moderator is held to the old reading by the shape of the failure: the request pinned to the hub parts', async () => {
  const pinned: Entry[] = VISITS.map(({ address, own }) => ({ address, own }))
  const parted = await wherePart('moderator', true, pinned, moderator.doorIsOpen, moderator.answer)

  assert.deepEqual(parted, [`/sr/administracija is open to moderator, and ${LINES} answers 404 instead of 200`])
})

test('a door open to a role whose server refuses what the screen asks for parts', async () => {
  const parted = await wherePart('moderator', true, attribute(VISITS), async () => true, moderator.answer)

  assert.deepEqual(parted, [`/sr/administracija/uplate is open to moderator, and ${LINES} answers 404 instead of 200`])
})

test('a door shut to a role whose server serves what the screen asks for parts', async () => {
  const parted = await wherePart('moderator', true, attribute(VISITS), async () => false, async () => 200)

  assert.deepEqual(parted, [
    `/sr/administracija/uplate is shut to moderator, and ${LINES} answers 200 instead of 404`,
    '/sr/administracija/clanovi is shut to moderator, and /api/members answers 200 instead of 404',
  ])
})

test('a visitor is owed 401 where the door is shut, and the superadmin 200 where it is open', async () => {
  assert.deepEqual(await wherePart('visitor', false, attribute(VISITS), async () => false, async () => 401), [])
  assert.deepEqual(await wherePart('superadmin', true, attribute(VISITS), async () => true, async () => 200), [])
  assert.equal((await wherePart('superadmin', true, attribute(VISITS), async () => false, async () => 404)).length, 3)
})

test('an address as the page ended on it is read off the pathname', () => {
  assert.equal(addressOf('/sr/administracija/uplate/'), 'administracija/uplate')
  assert.equal(addressOf('/sr/administracija'), 'administracija')
})

/* THE RULE OF THE DOORS FOR THOSE WHO ARE NOT STAFF (`wherePart`, first rule): a visitor and a member whose fee
   stands are shut out of every address of administration, and an open door to either is a part between the screen
   and `needs.ts` whatever the server answers. It was held by no case: the whole `if` could be deleted, or `standing`
   taken out of it, with every other case green (PR 885, review). */
test('an address of administration open to a visitor parts, even where the server answers as it owes', async () => {
  const parted = await wherePart('visitor', false, [{ address: 'administracija/clanovi', own: [] }], async () => true, async () => 401)

  assert.deepEqual(parted, ['/sr/administracija/clanovi is open to visitor, and needs.ts shuts every address of administration to anybody who is not staff'])
})

test('an address of administration open to a member whose fee stands parts, and the message names him', async () => {
  const parted = await wherePart('standing', true, [{ address: 'administracija/clanovi', own: [] }], async () => true, async () => 404)

  assert.deepEqual(parted, ['/sr/administracija/clanovi is open to standing, and needs.ts shuts every address of administration to anybody who is not staff'])
})

test('a door open to a moderator is not a part by that rule, which is for those who are not staff', async () => {
  assert.deepEqual(await wherePart('moderator', true, [{ address: 'administracija/clanovi', own: [] }], async () => true, async () => 200), [])
})

test('a door shut to a visitor and to a member whose fee stands is as it should be', async () => {
  for (const [role, signedIn] of [['visitor', false], ['standing', true]] as const) {
    assert.deepEqual(await wherePart(role, signedIn, [{ address: 'administracija/clanovi', own: [] }], async () => false, async () => 0), [])
  }
})

/* WHAT A VISITOR IS ANSWERED SORTS THE REQUESTS (`sortTheRequests`): a 401 is the screen's own, a 404 or a 403 is a
   route that hides itself from him (ADL A8: 401 is owed), a 200 is public, and what the page asked before the address
   was opened is not asked of anybody. */
test('a request a visitor is refused with 401 is the screen\'s own, and a 404 or a 403 is reported and not dropped', async () => {
  const answers: Record<string, number> = { '/api/a': 401, '/api/b': 404, '/api/c': 403, '/api/d': 200, '/api/e': 500 }
  const sorted = await sortTheRequests(Object.keys(answers), new Set(), async (request) => answers[request] ?? 0)

  assert.deepEqual(sorted, {
    own: ['/api/a'],
    hiding: [
      { request: '/api/b', status: 404 },
      { request: '/api/c', status: 403 },
    ],
  })
})

test('what the page asked before the address was opened is not asked of a visitor and belongs to nobody', async () => {
  const sorted = await sortTheRequests(['/api/header', '/api/mine'], new Set(['/api/header']), async (request) => {
    assert.notEqual(request, '/api/header', 'a request of the baseline was asked of a visitor')

    return 401
  })

  assert.deepEqual(sorted, { own: ['/api/mine'], hiding: [] })
})
