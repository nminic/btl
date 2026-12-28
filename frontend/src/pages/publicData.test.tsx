import { act, cleanup, screen, within } from '@testing-library/react'
import { EXTRA_ADDRESSES, ROUTES, UNNUMBERED_DATA_ADDRESS } from '../app/routes'
import { DEFAULT_LOCALE } from '../i18n/config'
import type { Role } from '../roles/context'
import { beginsWith, metSaid } from '../test/met'
import { BEHIND, BEHIND_DAY, DAY, PUBLIC, WITH_ROWS, type Part } from '../test/addresses'
import { playTheHistoryAsLeagueSeasons } from '../test/leagueSeasons'
import { renderAt } from '../test/render'
import { SLOW } from '../test/slow'

/* The page of the calendar in the telephone is measured as though it were on the portal, which since 26.12.2026
 * it is not (`app/phoneCalendarSwitch.ts`); the shut portal is measured by `member/phoneCalendarShut.test.tsx`. */
vi.mock('../app/phoneCalendarSwitch', () => ({ PHONE_CALENDAR_ON: true }))

/**
 * What a browser is allowed to ask the server for, and on whose behalf.
 *
 * A screen reads a resource by fetching the whole of it, so "the words never
 * reach the page" is not the same as "the words never reach the reader". They
 * are in the tab either way, one keystroke of the network panel apart.
 *
 * The moderation queue is the one that matters here. It carries the addresses
 * of people who have registered and are not members yet, and the bodies of
 * comments nobody has approved, one of which is the referral spam this portal
 * exists to keep off itself. So does the list of moderators, which carries
 * staff names, addresses and the whole matrix of rights. Both are
 * administration's to read, and administration is behind a sign-in.
 *
 * Written as a sweep rather than as a note on one screen, because this went
 * wrong by accident: a hook the event page calls started reading the queue in
 * order to find approved comments, and nothing said so. The next hook that does
 * it will not say so either.
 *
 * Read as production reads: the two development controls are switched off here.
 * They fetch the moderators on every screen they are drawn on, and they are
 * drawn on none in production (src/dev/tools.ts). A sweep that left them on
 * would have to allow that file everywhere.
 */

vi.mock('../dev/tools', () => ({
  devToolsEnabled: () => false,
  DEV_TOOLS_IN_THIS_BUILD: false,
  loadTheDevControls: null,
}))

/** What no screen outside administration may ask for, by the name in the
 *  address. */
const DENIED = ['verification', 'moderators']


/** The member the signed-in half of the sweep reads as. */
/* Somebody with a result on the event whose rating screen is among the
   addresses below: since 11.08.2026 the rating opens only for a member who ran
   the race, and an address that answers with a refusal is not the screen this
   file means to read. */
const ME = '000021'

/**
 * The day every row is read on.
 *
 * Fixed, because half these screens say something different on a date: the
 * registration opens on 01.10.2026 (pricing.ts), and a table of headings read
 * against the real clock is a table that breaks the build on a morning nobody
 * changed anything. Chosen before that day and before next season, which is
 * where the generated calendar lives.
 */

/**
 * A route pattern as what it matches: `takmicar/:memberNumber` against
 * `/sr/takmicar/000001`.
 *
 * Whole segments and anchored at both ends, because the first attempt compared
 * first segments only: `kalendar` then stood for the month, the day, an event,
 * the report of a result and the rating alike, and a new screen under any of
 * them joined the portal without joining this sweep.
 */
export function matcher(path: string): RegExp {
  return new RegExp(`^/sr${path === '' ? '' : `/${path.replaceAll(/:[^/]+/g, '[^/]+')}`}$`)
}

/**
 * Waits until the screen has stopped asking for things.
 *
 * Not "until something was asked for", which is what this did and was the whole
 * of its weakness: the shell fetches before any screen does, and a screen that
 * reads a second resource inside a `Resource` of the first only mounts once the
 * first has arrived. Measured on the event page, the old check fired while four
 * files had been asked for and the comments had not been reached at all, so the
 * one leak this file exists to catch walked straight past it.
 */
async function quiet(asked: string[]): Promise<void> {
  for (let still = 0; still < 3; ) {
    const before = asked.length

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
    })

    still = asked.length === before ? still + 1 : 0
  }
}

/** What was in place before a case wrapped it, so it can be put back exactly.
 *  `vi.unstubAllGlobals` is the wrong tool here: it reverts to what stood before
 *  the setup file installed its own reader of the disc, which leaves every
 *  later case in this file with no fetch at all. */
let unwrapped: typeof globalThis.fetch | null = null

/** Writes down every address asked for, and hands the question on whole, so the
 *  screen renders exactly as it would. */
function watch(): string[] {
  const asked: string[] = []
  const real = globalThis.fetch

  unwrapped = real
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push(String(input))
    return real(input, init)
  }

  return asked
}

/** The part of a screen that is being read, where two parts share one heading.
 *  The screen marks it, so it is asked for the way a reader meets it. */
function expectPart(part: Part | undefined): void {
  if (part === undefined) {
    return
  }

  /* A card of the tables (`pages/TableCards.tsx`), which the screen marks itself and the address does
     not: the standing of the people drawn on `/timovi` would mark „Muškarci". Exactly one card is
     marked, so a row of cards that marks two is not read as the one it names. */
  if (typeof part === 'object') {
    const cards = within(screen.getByRole('group', { name: 'BTL tabele' }))

    expect(cards.getAllByRole('link', { current: 'page' }).map((one) => one.textContent)).toEqual([part.card])
    return
  }

  /* Read off the body and not off the navigation: the link is marked by the
     address, so it says which part was asked for and not which one was drawn.
     Swapping one part's screen for the other left the sweep green until this
     read what is actually under the heading. */
  if (part === '') {
    expect(screen.queryByRole('heading', { level: 2, name: 'Propozicije' })).toBeNull()
    return
  }

  expect(screen.getByRole('heading', { level: 2, name: part })).toBeVisible()
}


/**
 * That the page offers no way of its own up a level, on every address the portal has.
 *
 * Owner, 05.09.2026: „Obriši sve Nazad linkove koje si pomenuo, **ne želim da imam ni jedan
 * takav slučaj na portalu**... Default Back akcija mi je OK." That is a rule about the portal,
 * and the guard that stood knew only the word „Nazad". A review measured the hole: a way back
 * reading „Kalendar" walks straight past it, and two of the nine that were removed read exactly
 * that (06.09.2026).
 *
 * **Asked of the shape of the link, not of its words.** A way up a level is a link whose address
 * is a strict ancestor of the address being read: from `/sr/tim/dunavski-trkaci` to `/sr/timovi`
 * is not one, because `timovi` is not `tim`; from `/sr/kalendar/dan/2027-05-08` to `/sr/kalendar`
 * is. Read off the one link, with nothing followed through the code.
 *
 * **What is allowed is a named list, not a shape.** The first draft freed anything inside a
 * `<nav>` and anything standing beside a button, and both were measured and thrown out: on
 * `/sr/moji-rezultati` the second freed **277 of 278** links in the page, because every row
 * carries „Izmeni" beside a delete control, and the first freed any way back at all the moment
 * somebody wrapped it in breadcrumbs (review, 06.09.2026). A shape that common is not an
 * exception, it is a door.
 *
 * So the two that exist are written down by address and by target, and everything else fails.
 * They are the parts of a competition, where the link to the competition is the **other tab**,
 * and „Odustani" beside „Pošalji". A third cannot be let in by wrapping it in anything: it
 * fails the gate and asks for a decision once, which is where the cost belongs.
 */
const ALLOWED: Record<string, string[]> = {
  /* **Keyed by the role as well as by the address**, because every public address is drawn
     twice and a render that does not draw the allowed link leaves the allowance unspent: on
     `/ocena` a visitor meets `SignedOut`, so a real way back added there was let through for
     free, one for one (review, 06.09.2026). Each render now says exactly what it may hold. */
  /* „Odustani" beside „Pošalji" on the screen that rates an event. Only to a member: a
     visitor is shown `SignedOut` and there is no form to close.
     **Not covered by the owner's sentence, and said so rather than dressed up.** What he kept on
     05.09.2026 was „samo dva dugmeta u administraciji (D), koja i nisu veze nego zatvaraju
     formu": those are buttons, in administration. This is a `<Link>` on a member's screen. It is
     allowed here because it does the same job, and because taking it away would leave a
     half-filled form with no way out but the browser; that reading is written down as a decision
     in `btl-produkt/PDL.md` so the journal carries it, and the owner can overturn it there. */
  'competitor /sr/kalendar/fruskogorski-maraton-2010/ocena': [
    '/sr/kalendar/fruskogorski-maraton-2010',
  ],
  /* NOT A WAY BACK FROM THIS SCREEN, BUT THE FRONT PAGE'S OWN LINK TO THE CALENDAR (19.10.2026). The
     league's entry of results is opened only by the right that checks results, so a visitor and a
     member are sent to the front page by the portal's guard (`admin/Guard.tsx`), and what this sweep
     then reads is the front page, whose own body links the calendar. Read against this address, that
     link is one level up from it; it is the same link every visitor of the front page meets. */
  'visitor /sr/kalendar/fruskogorski-maraton-2010/rezultati?trka=396': ['/sr/kalendar'],
  'competitor /sr/kalendar/fruskogorski-maraton-2010/rezultati?trka=396': ['/sr/kalendar'],
}

/** Which of the allowances were actually met, so the list cannot quietly go stale. */
const met = new Set<string>()

function noWayUp(address: string, role: Role): void {
  const path = address.split('?')[0] ?? address
  const allowed = ALLOWED[`${role} ${address}`] ?? []

  const up = within(screen.getByRole('main'))
    .queryAllByRole('link')
    .map((one) => (one.getAttribute('href') ?? '').split('?')[0] ?? '')
    .filter((href) => href !== FRONT && path.startsWith(`${href}/`))

  up.filter((href) => allowed.includes(href)).forEach((href) => met.add(`${role} ${address} ${href}`))

  expect(
    up.filter((href) => !allowed.includes(href)),
    `${address} offers no way of its own up a level`,
  ).toEqual([])

  /* **And exactly the ones it names, no more.** Read as „is this target allowed", a second link
     to the same address rides in free: on the screen that rates an event „Odustani" holds
     `/sr/kalendar/:slug`, so a real way back to the event was let through beside it, and that is
     the very link the owner had removed. Read as „no more than the allowance", the render that
     draws none of them leaves the allowance unspent and frees one anyway (reviews, 06.09.2026). */
  expect(up.sort(), `${role} on ${address} offers exactly the ways up allowed`).toEqual(
    [...allowed].sort(),
  )
}

/** The portal itself, which is nobody's parent, in the language every row here is written in.
 *  Read off `i18n/config.ts` rather than written out, because the day an `/en` row joins the
 *  table a hand-written `/sr` would call the way home a way back and free the real one. */
const FRONT = `/${DEFAULT_LOCALE}`


/**
 * And the same question over administration and over the two member forms the sweep above
 * cannot reach.
 *
 * **Why they are not in that sweep.** It asks what a browser downloads on behalf of somebody who
 * is not entitled to it, so administration is deliberately outside it. And two member forms
 * (`/sr/novi-tim`, `/sr/tim/:slug/izmena`) answer `SignedOut` or send the reader away for both
 * roles it walks with, so the form itself is never drawn there.
 *
 * **Why they must be asked anyway.** The owner's sentence was about the portal, and he reasoned
 * about administration by name when he kept the two controls that close a form. A review put a
 * real way back into `admin/AdminMembers.tsx` and into `member/EditTeam.tsx` and the whole
 * package stayed green (06.09.2026): eleven addresses and two forms had nobody at all.
 *
 * **Each row names the heading it expects**, for the reason this file already gives about the
 * public table: two of these rows reach a record through a hand-written slug or a hand-written
 * path, and those are exactly the ones that rot quietly. Without the name, a renamed team or a
 * renamed route leaves the row measuring the front page and passing (review, 06.09.2026).
 *
 * **And the list has a floor**: every administration address the route table has, with the one
 * pattern `verifikacija/:queue` opened into the five queues it stands for. Four of those five had
 * never been asked, because the table hides them behind one pattern.
 *
 * **The two member forms are named by hand and that is a boundary**, said rather than left to be
 * found: the floor below reads the route table for administration only, so deleting those two
 * rows takes them out of every sweep at once. A third form of the same kind needs its row written
 * here, and nothing will ask for it.
 *
 * **What is still outside, said rather than hidden:** the six screens that confirm a sending.
 * Nothing here draws the state after something is sent, so a way up on a confirmation would slip
 * past. Those six are held for what lies under them (`pages/backAfterSending.test.tsx`).
 */
/** The one administration address with a key in it (owner, 10.11.2026), opened into the key of a
 *  registrant `test/mock/roster.json` serves with no member number. Compared whole rather than by its ending:
 *  another address with the same parameter name would be swallowed by it and lose its row without a sound
 *  (review, 06.09.2026). */
const UNNUMBERED_PATTERN = UNNUMBERED_DATA_ADDRESS
const AN_UNNUMBERED_KEY = '108'

describe('what administration and the member forms offer', () => {
  it('has a row for every administration address the route table has', () => {
    const every = [...ROUTES, ...EXTRA_ADDRESSES]
      .map((route) => route.path)
      .filter((path) => path.startsWith('administracija'))
      .map((path) =>
        path === UNNUMBERED_PATTERN ? path.replace(':competitorId', AN_UNNUMBERED_KEY) : path,
      )

    const missing = every.filter(
      (path) => !BEHIND.some(([address]) => address === `/sr/${path}`),
    )

    expect(missing).toEqual([])
  })

  it('keeps every row it has, including the two nothing else asks for', () => {
    /* The rows for administration have a real floor above: the route table asks for them. The
       two member forms have only this. Deleting one of them took it out of every sweep at once
       and nothing fell (review, 06.09.2026), because the public walk sends both roles away from
       those addresses before the form is drawn.

       A count is a weak floor and it is written down as one: it cannot say a row is right, only
       that one went missing. Changing this number is a decision, not a formality: nineteen since
       19.10.2026, with the moderator's own screen „Unos rezultata za događaj” (PDL P9), which the route
       table asks for, and twenty since 10.11.2026, with the data of somebody who has no member number
       (the pencil on its row), which it asks for too, and twenty one since 24.11.2026, with the sponsors
       (PDL, „Strana za upravljanje sponzorima"), which it asks for as well, and twenty two since 19.12.2026,
       with the roster of competitors (`administracija/takmicari`), which it asks for as well, and twenty three since
       20.12.2026, with the screen „Događaji” (`administracija/dogadjaji-pregled`), which it asks for as well, and twenty four since 20.12.2026, with the screen „Timovi” (`administracija/timovi-pregled`), which it asks for as well.
       Thirteen since 23.12.2026, when the eleven old addresses that only sent on went (PDL „osam strana administracije”, (f)),
       and fourteen since 27.12.2026, with the screen „Posete” (`administracija/posete`), which it asks for as well. */
    expect(BEHIND).toHaveLength(14)
  })

  it.each(BEHIND)('offers no way of its own up a level on %s', async (
    address,
    role,
    who,
    heading,
  ) => {
    renderAt(address, role, who, undefined, BEHIND_DAY)

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeVisible()

    noWayUp(address, role)
  })
})

describe('what a browser downloads outside administration', () => {
  it('visits every address the route table has', () => {
    const every = [...ROUTES, ...EXTRA_ADDRESSES]
      .map((route) => route.path)
      .filter((path) => !path.startsWith('administracija'))
    /* The address without its query, because a route is a path: one address in
       the list below carries `?trka=`, which the form it opens needs and which
       the route table knows nothing about. */
    const missing = every.filter(
      (path) => !PUBLIC.some(([address]) => matcher(path).test(address.split('?')[0] ?? address)),
    )

    expect(missing).toEqual([])
  })

  it.each(PUBLIC)('asks for nothing of anybody else on %s, to a visitor', async (
    address,
    heading,
    _member,
    part,
  ) => {
    const asked = watch()

    renderAt(address, 'visitor', null, undefined, DAY)

    await quiet(asked)

    /* The screen this row names, by the heading it draws. Without it a slug
       that stopped matching the data would send the portal to the front page
       and the sweep would go on passing, having swept the front page three
       times over. */
    const named = await screen.findByRole('heading', { level: 1, name: heading })

    expect(named).toBeVisible()

    /* **And the page begins with it.** Held here rather than in a sweep of its own,
       because this one already opens every address outside administration twice and
       waits for it to settle, so the question costs nothing more than the asking.

       It is asked because a guard over three chosen screens was not enough: two rounds
       of review found first a third screen of the same shape and then four more pages
       that began with „Nazad na…" before their own heading (04.09.2026). Chosen screens
       are a list somebody keeps; this row is every address the route table has, and the
       case above refuses to let one in without a row here. */
    expect(beginsWith(named), `${address} begins with its heading, met ${metSaid(named)}`).toBe(true)

    noWayUp(address, 'visitor')
    expectPart(part)
    expect(asked.filter((one) => DENIED.some((name) => one.includes(name)))).toEqual([])
  })

  /* And the same walk signed in. Half of these screens draw `SignedOut` before
     they read anything, so to a visitor they are a sweep of an empty room: a
     hook added under the guard would be invisible. The queue is no less
     somebody else's in a member's browser than in a stranger's. */
  it.each(PUBLIC)('asks for nothing of anybody else on %s, to a member', async (
    address,
    _visitor,
    heading,
    part,
  ) => {
    const asked = watch()

    renderAt(address, 'competitor', ME, undefined, DAY)

    await quiet(asked)

    const named = await screen.findByRole('heading', { level: 1, name: heading })

    expect(named).toBeVisible()

    /* Signed in as well as out, because half of these screens draw something else
       entirely to a visitor: measured, a member's own screens answer `SignedOut` to a
       stranger, which begins with a heading of its own and would have said nothing
       about the screen behind it (review, 04.09.2026). */
    expect(beginsWith(named), `${address} begins with its heading, met ${metSaid(named)}`).toBe(true)

    noWayUp(address, 'competitor')
    expectPart(part)
    expect(asked.filter((one) => DENIED.some((name) => one.includes(name)))).toEqual([])
  })

  /* The other half, so the sweep above is known to be looking at something: the
     queue is fetched, by the screen whose queue it is. */
  it('meets every way up it allows, so the list cannot go stale', () => {
    /* The allowance is written by hand, and a hand-written list rots in two directions: it can
       be short, which the case above catches, and it can keep a line for a link nobody draws any
       more, which nothing would catch. Both walks above have run by now, so what was met is
       known. */
    const promised = Object.entries(ALLOWED).flatMap(([address, hrefs]) =>
      hrefs.map((href) => `${address} ${href}`),
    )

    expect([...met].sort()).toEqual(promised.sort())
  })

  it('asks for it on the screen that decides on it', async () => {
    const asked = watch()

    renderAt('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari', 'superadmin')

    await quiet(asked)

    expect(asked.some((one) => one.includes('verification'))).toBe(true)
  })

  /* And that the waiting is long enough to see a screen's second wave: the
     comments under an event are read inside the `Resource` of the event, so
     they are asked for only after it has arrived.

     As a member, since 03.10.2026: they are read by active members and by the
     administration (PDL P6, 03.10.2026, „Komentare vide aktivni članovi i
     administracija, isto kao najava dolaska"), and a screen asks for nothing it
     will not draw, so a visitor's page no longer reads them at all
     (`pages/event/commentsAreReadByActiveMembers.test.tsx` holds that). */
  it('waits long enough to see what a screen reads second', async () => {
    const asked = watch()

    renderAt('/sr/kalendar/fruskogorski-maraton-2010', 'competitor', ME, undefined, DAY)

    await quiet(asked)

    expect(asked.some((one) => one.includes('comments'))).toBe(true)
  })
})

/** Writes down every address asked for, on top of whatever the case is already served by, and hands the
 *  question on whole. Unlike `watch()` it leaves nothing for `afterEach` below to put back: the
 *  history the next describe serves is put back by its own hook, and a copy of it written into
 *  `unwrapped` would be served a second time by the case after. */
function recording(): string[] {
  const asked: string[] = []
  const served = globalThis.fetch

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push(String(input))
    return served(input, init)
  })

  return asked
}

/** `WITH_ROWS`, once for a visitor and once for the member the signed-in half reads as. */
const WITH_ROWS_WALK: [address: string, role: Role, who: string | null, heading: string, part: string | undefined][] =
  WITH_ROWS.flatMap(([address, heading, part]) => [
    [address, 'visitor', null, heading, part],
    [address, 'competitor', ME, heading, part],
  ])

describe('what a browser downloads on the three screens that draw rows, with rows in them', () => {
  /* The history in league seasons, because the table and the boards offer no season before 2027 and
     the trophies count none (`test/leagueSeasons.ts`). Read as it is served on `DAY` all three are
     drawn with no row in them, and every case above then asks its questions of an empty room: a
     link put into a row of the trophies, or a read added to a row of a table, would never be met
     (measured 17.10.2026: 0 cells on each of the three, and a link to `/sr/takmicar/000001` put into
     the cell of a trophy passed this whole file, 88 of 88). */
  playTheHistoryAsLeagueSeasons()

  it('names only addresses the walk above has a row for', () => {
    const paths = PUBLIC.map(([address]) => address.split('?')[0])

    expect(WITH_ROWS.filter(([address]) => !paths.includes(address.split('?')[0]))).toEqual([])
  })

  it.each(WITH_ROWS_WALK)(
    'asks for nothing of anybody else on %s, as %s, and offers no way up from a row',
    async (address, role, who, heading, part) => {
      const asked = recording()

      renderAt(address, role, who, undefined, DAY)

      /* Every wait here is half of the time the case has, so a screen that never draws its heading or
         its row fails with the words of the wait and not with the clock of the case (the precedent and
         the reason are in `pages/admin/saveWhileSaving.test.tsx`). */
      const named = await screen.findByRole('heading', { level: 1, name: heading }, { timeout: SLOW / 2 })

      expect(named).toBeVisible()

      /* The row, before anything else is asked: without one this case is the one above it. */
      expect(
        (await screen.findAllByRole('cell', {}, { timeout: SLOW / 2 })).length,
        `${role} on ${address} draws no row`,
      ).toBeGreaterThan(0)

      await quiet(asked)

      expect(beginsWith(named), `${address} begins with its heading, met ${metSaid(named)}`).toBe(true)

      noWayUp(address, role)
      expectPart(part)
      expect(asked.filter((one) => DENIED.some((name) => one.includes(name)))).toEqual([])
    },
    SLOW,
  )
})

describe('the pattern a route is matched by', () => {
  /* Its own checks, because a matcher that is too loose only ever makes the
     sweep above pass: it shortens the list of what is missing. */
  it('matches an address of that shape and nothing longer or shorter', () => {
    expect(matcher('takmicar/:memberNumber').test('/sr/takmicar/000001')).toBe(true)
    expect(matcher('takmicar/:memberNumber').test('/sr/takmicar/000001/priznanja')).toBe(false)
    expect(matcher('takmicar/:memberNumber').test('/sr/takmicar')).toBe(false)
    expect(matcher('kalendar/:slug').test('/sr/kalendar/dan/2027-05-08')).toBe(false)
    expect(matcher('kalendar/:slug/ocena').test('/sr/kalendar/neka-trka/ocena')).toBe(true)
    expect(matcher('').test('/sr')).toBe(true)
    expect(matcher('').test('/sr/kalendar')).toBe(false)
  })
})

afterEach(() => {
  cleanup()

  if (unwrapped !== null) {
    globalThis.fetch = unwrapped
    unwrapped = null
  }
})
