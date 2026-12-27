/**
 * THE ATTRIBUTION OF A SCREEN'S REQUESTS (`attribution.ts`), measured on the shape of the run of 07.12.2026 that
 * failed: the hub of the administration sends the superadmin on to the payments, a moderator with another right
 * to a record of his own.
 *
 * <p>Runs in the e2e job, before the suite (`npm run guards`), and needs no stack.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { ALLOWED, addressOf, attribute, sortTheRequests, wherePart, type Entry, type Visit } from './attribution.ts'

const LINES = '/api/statements/lines'

/** What the superadmin's page did: the hub ended on the payments, the other two ended where they were opened. */
const VISITS: Visit[] = [
  { address: 'administracija', endedAt: 'administracija/uplate', own: [LINES] },
  { address: 'administracija/uplate', endedAt: 'administracija/uplate', own: [LINES] },
  { address: 'administracija/takmicari', endedAt: 'administracija/takmicari', own: ['/api/roster'] },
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
  assert.deepEqual(entries.find((one) => one.address === 'administracija/takmicari')?.own, ['/api/roster'])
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
    '/sr/administracija/takmicari is shut to moderator, and /api/roster answers 200 instead of 404',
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
  const parted = await wherePart('visitor', false, [{ address: 'administracija/takmicari', own: [] }], async () => true, async () => 401)

  assert.deepEqual(parted, ['/sr/administracija/takmicari is open to visitor, and needs.ts shuts every address of administration to anybody who is not staff'])
})

test('an address of administration open to a member whose fee stands parts, and the message names him', async () => {
  const parted = await wherePart('standing', true, [{ address: 'administracija/takmicari', own: [] }], async () => true, async () => 404)

  assert.deepEqual(parted, ['/sr/administracija/takmicari is open to standing, and needs.ts shuts every address of administration to anybody who is not staff'])
})

test('a door open to a moderator is not a part by that rule, which is for those who are not staff', async () => {
  assert.deepEqual(await wherePart('moderator', true, [{ address: 'administracija/takmicari', own: [] }], async () => true, async () => 200), [])
})

test('a door shut to a visitor and to a member whose fee stands is as it should be', async () => {
  for (const [role, signedIn] of [['visitor', false], ['standing', true]] as const) {
    assert.deepEqual(await wherePart(role, signedIn, [{ address: 'administracija/takmicari', own: [] }], async () => false, async () => 0), [])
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

/* THE ONE EXCEPTION (owner, 20.12.2026, PR 941, (i)): the new screen of events counts the comments over `/api/comments`,
   which the page of an event reads for every member, so a signed-in person with the door of THAT screen shut is answered
   200 there. Narrow: this request, this screen, and the signed-in way only. */
const SCREEN = 'administracija/dogadjaji'
const COMMENTS = '/api/comments'
const THE_SCREEN: Entry[] = [{ address: SCREEN, own: [COMMENTS, '/api/results'] }]

test('the comments of the new screen of events answer a moderator 200 behind a shut door, and that is allowed', async () => {
  const parted = await wherePart('moderator', true, THE_SCREEN, async () => false, async (request) => (request === COMMENTS ? 200 : 404), ALLOWED)

  assert.deepEqual(parted, [])
})

test('the allowance is of that request and not of the screen: another request of the same screen answered 200 behind a shut door parts', async () => {
  const parted = await wherePart('moderator', true, THE_SCREEN, async () => false, async () => 200, ALLOWED)

  assert.deepEqual(parted, [`/sr/${SCREEN} is shut to moderator, and /api/results answers 200 instead of 404`])
})

test('the allowance is of that route and of its query, and not of a route whose name only begins like it', async () => {
  const entries: Entry[] = [{ address: SCREEN, own: [`${COMMENTS}?event=7`, `${COMMENTS}-of-others`] }]
  const parted = await wherePart('moderator', true, entries, async () => false, async () => 200, ALLOWED)

  assert.deepEqual(parted, [`/sr/${SCREEN} is shut to moderator, and ${COMMENTS}-of-others answers 200 instead of 404`])
})

test('the allowance is of that screen and not of the route: the same request at another screen answered 200 behind a shut door parts', async () => {
  const parted = await wherePart('moderator', true, [{ address: 'administracija/takmicari', own: [COMMENTS] }], async () => false, async () => 200, ALLOWED)

  assert.deepEqual(parted, [`/sr/administracija/takmicari is shut to moderator, and ${COMMENTS} answers 200 instead of 404`])
})

test('the allowance is for a signed-in person: a visitor answered 200 where 401 is owed at that request still parts, and so does a 500', async () => {
  const visitor = await wherePart('visitor', false, THE_SCREEN, async () => false, async () => 200, ALLOWED)
  const broken = await wherePart('moderator', true, THE_SCREEN, async () => false, async (request) => (request === COMMENTS ? 500 : 404), ALLOWED)

  assert.deepEqual(visitor, [`/sr/${SCREEN} is shut to visitor, and ${COMMENTS} answers 200 instead of 401`, `/sr/${SCREEN} is shut to visitor, and /api/results answers 200 instead of 401`])
  assert.deepEqual(broken, [`/sr/${SCREEN} is shut to moderator, and ${COMMENTS} answers 500 instead of 404`])
})

test('an open door is owed 200 and the allowance changes nothing there; without the allowance the same answer parts', async () => {
  assert.deepEqual(await wherePart('superadmin', true, THE_SCREEN, async () => true, async () => 200, ALLOWED), [])
  assert.deepEqual(await wherePart('moderator', true, THE_SCREEN, async () => false, async (request) => (request === COMMENTS ? 200 : 404)), [`/sr/${SCREEN} is shut to moderator, and ${COMMENTS} answers 200 instead of 404`])
})

/* THE SECOND EXCEPTION (owner, 27.12.2026): the hub draws the panel to the administrator alone, over a route that answers him
   alone, and lets a moderator through only to send him on. Narrow: this request, this address, a moderator, and 404. */
const PANEL = '/api/panel/season'
const THE_HUB: Entry[] = [{ address: 'administracija', own: [PANEL] }]

test('the panel answers a moderator 404 behind the open door of the hub, and that is allowed', async () => {
  for (const own of [PANEL, '/api/panel/mail']) {
    assert.deepEqual(await wherePart('moderator', true, [{ address: 'administracija', own: [own] }], async () => true, async () => 404, ALLOWED), [])
  }
})

test('the allowance of the panel is for a moderator, for that request, for that address and for 404 alone', async () => {
  const at = (role: string, entries: Entry[], answered: number) => wherePart(role, true, entries, async () => true, async () => answered, ALLOWED)

  assert.deepEqual(await at('superadmin', THE_HUB, 404), [`/sr/administracija is open to superadmin, and ${PANEL} answers 404 instead of 200`])
  assert.deepEqual(await at('moderator', [{ address: 'administracija', own: ['/api/roster'] }], 404), ['/sr/administracija is open to moderator, and /api/roster answers 404 instead of 200'])
  assert.deepEqual(await at('moderator', [{ address: 'administracija/lige', own: [PANEL] }], 404), [`/sr/administracija/lige is open to moderator, and ${PANEL} answers 404 instead of 200`])
  assert.deepEqual(await at('moderator', THE_HUB, 500), [`/sr/administracija is open to moderator, and ${PANEL} answers 500 instead of 200`])
  assert.deepEqual(await wherePart('moderator', true, THE_HUB, async () => false, async () => 200, ALLOWED), [`/sr/administracija is shut to moderator, and ${PANEL} answers 200 instead of 404`])
})

/* THE THIRD (27.12.2026, PDL P21): the notes about a competitor are the administrator's alone, on the panel and on a screen a
   moderator opens without them. */
test('the notes of the administration answer a moderator 404 behind two open doors, and only there', async () => {
  const at = (role: string, address: string, request: string, answered: number) =>
    wherePart(role, true, [{ address, own: [request] }], async () => true, async () => answered, ALLOWED)

  assert.deepEqual(await at('moderator', 'administracija/takmicari', '/api/roster/notes', 404), [])
  assert.deepEqual(await at('moderator', 'administracija', '/api/panel/notes', 404), [])
  assert.deepEqual(await at('superadmin', 'administracija/takmicari', '/api/roster/notes', 404), ['/sr/administracija/takmicari is open to superadmin, and /api/roster/notes answers 404 instead of 200'])
  assert.deepEqual(await at('moderator', 'administracija/takmicari', '/api/roster', 404), ['/sr/administracija/takmicari is open to moderator, and /api/roster answers 404 instead of 200'])
  assert.deepEqual(await at('moderator', 'administracija', '/api/roster/notes', 404), ['/sr/administracija is open to moderator, and /api/roster/notes answers 404 instead of 200'])
})
