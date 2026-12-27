import { addressOfThePage } from './head'
import POSTED_ADDRESSES from './postedAddresses.json'
import { routeObjects } from './routeObjects'
import { DETAILS } from './screens'
import {
  ACCOUNT_ROUTES,
  accountMenuFor,
  MY_DATA_ADDRESS,
  CONTACT_ADDRESS,
  EXTRA_ADDRESSES,
  FOOTER_ROUTES,
  NAV,
  navForRole,
  ROUTES,
  seoKeyFor,
  TABLE_ADDRESS,
  TEAMS_ADDRESS,
} from './routes'

/**
 * Every address the router table serves, in the order it serves them.
 *
 * The children of all the top-level entries rather than of the one at a known
 * position: the redirect at the root has no children of its own, so the table
 * can be read whole and there is no index here to keep in step with the one in
 * routeObjects.
 */
function servedPaths(): string[] {
  /* The children of the locale layout, and only those. A child path is relative
     to its parent, so two layouts could each legitimately serve `dashboard` and
     flattening them into one list would report a clash that is not one, and hand
     `seoKeyFor` a path from a namespace it does not answer for. There is one
     parent with children today; naming it is what keeps that from being a fact
     the test silently depends on. */
  const locale = routeObjects.filter((route) => route.path === '/:locale')

  expect(locale).toHaveLength(1)

  return locale
    .flatMap((route) => route.children ?? [])
    /* The screens that are loaded when they are opened stand in a group with no address of its own, which
       is where the portal's message for a piece that does not arrive is drawn (`routeObjects.tsx`); its
       children are served at the layout's own level. */
    .flatMap((child) => (child.path === undefined && child.index !== true ? (child.children ?? []) : [child]))
    .map((child) => child.path)
    .filter((path): path is string => path !== undefined)
}

describe('navForRole', () => {
  it('shows the five names the owner left, in that order, and administration last', () => {
    /* Owner, 16.11.2026: „Dakle ostaje 7 opcija ulogovanim članovima (Takmičari, BTL tabele, Top
       liste, Lige, Kalendar, koverta, logo), 8 opcija ulogovanim adminima (sve to, plus
       administracija)". The envelope and the picture are the header's own, not entries of this
       list; the rulebook went to the footer and the teams to the tables. Administration is the
       sixth and is shown to nobody else. */
    expect(navForRole('superadmin').map((section) => section.id)).toEqual([
      'people',
      'table',
      'boards',
      'leagues',
      'calendar',
      'admin',
    ])
  })

  it('marks „BTL tabele" on the teams, its third card, and no other entry on anything else', () => {
    /* Owner, 16.11.2026, answer 8: „BTL tabele" in the navigation lights on all three cards. The
       other way round too: an entry marked on an address that is not its card would light two
       entries at once. */
    expect(NAV.filter((section) => section.alsoMarkedOn !== undefined).map((section) => [
      section.path,
      section.alsoMarkedOn,
    ])).toEqual([[TABLE_ADDRESS, [TEAMS_ADDRESS]]])
    expect([TABLE_ADDRESS, TEAMS_ADDRESS]).toEqual(['tabela', 'timovi'])
  })

  it('hides administration from everyone who is not staff', () => {
    expect(navForRole('visitor').map((section) => section.id)).not.toContain('admin')
    expect(navForRole('competitor').map((section) => section.id)).not.toContain('admin')
    expect(navForRole('moderator').map((section) => section.id)).toContain('admin')
  })

  it('leaves everything except administration in place for a visitor', () => {
    expect(navForRole('visitor')).toEqual(NAV.filter((section) => section.staffOnly !== true))
  })
})

describe('the shape of the navigation', () => {
  it('is one word one screen, with nothing that opens', () => {
    /* Owner, 04.08.2026: "Više neće biti multinivo navigacije". Every entry
       leads somewhere, so there is no panel to open and nothing behind a word
       that a reader has to guess at. */
    expect(NAV.map((section) => section.path)).toEqual([
      'takmicari',
      'tabela',
      'top-liste',
      'lige',
      'kalendar',
      'administracija',
    ])
  })

  it('still serves the rulebook and the teams, at the addresses they always had', () => {
    /* Off the navigation on 16.11.2026 and not off the portal: the rulebook is in the footer and the
       teams are the third card of the tables, both at their own address (owner, answer 8), so a link
       shared before that day still opens them. Read off the router table, which is what is served. */
    const served = servedPaths()

    expect(served).toContain('pravilnik')
    expect(served).toContain('timovi')
    expect(NAV.map((section) => section.path)).not.toContain('pravilnik')
    expect(NAV.map((section) => section.path)).not.toContain('timovi')
  })

  it('serves no address twice, and none of the three that were deleted', () => {
    /* The story of the league and the page of prices went with the group they
       stood in, and the ducats became a section of the rulebook (owner,
       04.08.2026). An address left behind would be a page nothing links to,
       which is the very thing that put those three into a group in the first
       place. Read out of the real router table rather than out of ROUTES,
       because that is what is served. */
    const served = servedPaths()

    expect(new Set(served).size).toBe(served.length)
    expect(served).toContain('pravilnik')
    expect(served).not.toContain('o-ligi')
    expect(served).not.toContain('clanarina')
    expect(served).not.toContain('znacke')
  })

  it('serves the nine screens of administration, the way into them and the form of somebody with no number, and nothing else under it', () => {
    /* „obrisi sve zastarele strane Admin sekcije I ostavi novih 8 strana” (owner, 23.12.2026), and the old addresses, which only sent
       on, went with them (PDL „osam strana administracije”, (f)). The ninth is „Posete” (owner, 27.12.2026). Written out and not counted: an address that came back
       would satisfy a count taken off the table itself. */
    expect(servedPaths().filter((path) => path.startsWith('administracija')).sort()).toEqual([
      'administracija',
      'administracija/cenovnik',
      'administracija/dogadjaji',
      'administracija/lige',
      'administracija/moderatori',
      'administracija/podaci-clana/:competitorId',
      'administracija/posete',
      'administracija/sponzori',
      'administracija/strane',
      'administracija/takmicari',
      'administracija/timovi',
    ])
    expect(NAV.map((section) => section.path).filter((path) => path.startsWith('administracija/'))).toEqual([])
  })
})

describe('ACCOUNT_ROUTES', () => {
  it('holds settings, which no longer hang off a cog of their own (PDL P28a)', () => {
    expect(ACCOUNT_ROUTES.map((route) => route.path)).toContain('podesavanja')
  })
  /* **WHAT SOMEBODY WHO HAS NOT PAID IS DRAWN, AND IN WHAT ORDER** (owner, 22.10.2026: „Neka ima u
     navigaciji stranu Moji Podaci dok nije odobren koja je iznad Moja Članarina", and „Sve opcije koje
     mu nisu dostupne privremeno (dakle sve osim Članarine) ne treba da mu uopšte budu dostupne"). */
  it('draws somebody who has not paid „Moji podaci" above „Moja članarina", and nothing else', () => {
    expect(accountMenuFor('neverPaid').map((route) => route.path)).toEqual(['moji-podaci', 'moja-clanarina'])
  })

  /* **IN THE ORDER THE OWNER NAMES THEM** (07.11.2026, PDL „Član svojim podacima pristupa iz glavnog
     menija”: „Moj profil”, „Moji podaci”, „Moji rezultati”, „Moja članarina”), and without the inbox. */
  it('draws a member whose fee stands „Moji podaci" second, under „Moj profil", and never the inbox', () => {
    expect(accountMenuFor('standing').map((route) => route.path)).toEqual([
      'moj-profil',
      'moji-podaci',
      'moji-rezultati',
      'moja-clanarina',
      'podesavanja',
    ])
  })

  /* Owner, 16.11.2026 (PDL P11, „Moj profil vodi na javnu adresu člana”), on a superadmin or a moderator
     with no competitor record: „Moj profil" leads to his public profile, and he has none. */
  it('draws an account with no competitor record the same list without „Moj profil"', () => {
    expect(accountMenuFor('account').map((route) => route.path)).toEqual([
      'moji-podaci',
      'moji-rezultati',
      'moja-clanarina',
      'podesavanja',
    ])
  })

  it('makes „Moj profil" the one entry that leads to his public profile', () => {
    expect(
      ACCOUNT_ROUTES.filter((route) => route.hisPublicProfile === true).map((route) => route.path),
    ).toEqual(['moj-profil'])
  })

  /* Owner, 07.11.2026 (PDL, „nema stavku „Moji podaci” u meniju”): „Član kome je istekla članarina nema
     stavku „Moji podaci” u meniju, a adresa ga šalje na „Moja članarina”". */
  /* And without „Moji rezultati” since 26.12.2026 (owner, PDL: „Zatvori i nju”). */
  it('draws a member whose fee has lapsed the same list without „Moji podaci" and „Moji rezultati"', () => {
    expect(accountMenuFor('lapsed').map((route) => route.path)).toEqual([
      'moj-profil',
      'moja-clanarina',
      'podesavanja',
    ])
  })

  it('names „Moji podaci" „Dopuni podatke" while a profile lacks something, and no other entry at all', () => {
    expect(
      ACCOUNT_ROUTES.filter((route) => route.unfinishedLabelKey !== undefined).map((route) => [
        route.path,
        route.unfinishedLabelKey,
      ]),
    ).toEqual([['moji-podaci', 'nav.completeData']])
  })

  it('serves „Moji podaci" at an address of its own, whoever the menu draws it to', () => {
    expect(ROUTES.map((route) => route.path)).toContain(MY_DATA_ADDRESS)
    expect(MY_DATA_ADDRESS).toBe('moji-podaci')
  })
})

describe('ROUTES', () => {
  it('gives every route a unique path and a key that is not empty', () => {
    const paths = ROUTES.map((route) => route.path)

    expect(new Set(paths).size).toBe(paths.length)
    expect(ROUTES.every((route) => route.labelKey.includes('.'))).toBe(true)
    // That each of those keys resolves is guarded in src/i18n/keys.test.ts.
  })

  it('carries an address for every navigation entry, account screen and footer link', () => {
    const paths = ROUTES.map((route) => route.path)

    for (const path of [
      ...NAV.map((section) => section.path),
      ...ACCOUNT_ROUTES.map((route) => route.path),
      ...FOOTER_ROUTES.map((route) => route.path),
    ]) {
      expect(paths).toContain(path)
    }
  })

  it('has no screen for contact, because contact is an address', () => {
    expect(ROUTES.map((route) => route.path)).not.toContain('kontakt')
    /* The rulebook first, before the privacy policy (owner, 16.11.2026: „Pravilnik prelazi na dno,
       footer, pre Politike privatnosti"). */
    expect(FOOTER_ROUTES.map((route) => route.path)).toEqual([
      'pravilnik',
      'politika-privatnosti',
      'uslovi-koriscenja',
    ])
    expect(CONTACT_ADDRESS).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)
  })
})

describe('seoKeyFor', () => {
  it('answers for every address the router serves, not only for the listed ones', () => {
    /* Read out of the real router table, so that a route added there without
       words to go with it fails here rather than quietly showing up in a browser
       tab as "Ove strane nema", which is how the detail screens got that name in
       the first place. */
    const served = servedPaths().filter((path) => path !== '*')

    expect(served.length).toBeGreaterThan(30)
    expect(served.filter((path) => seoKeyFor(path) === undefined)).toEqual([])
  })

  it('answers for the home page, which has no path at all', () => {
    expect(seoKeyFor('')).toBe('home')
  })

  it('fills the value in an address that carries one', () => {
    expect(seoKeyFor('takmicar/000001')).toBe('competitor')
    expect(seoKeyFor('kalendar/beogradski-maraton-2027-04-17')).toBe('event')
    expect(seoKeyFor('poruke/41')).toBe('message')
    expect(seoKeyFor('administracija/podaci-clana/108')).toBe('unnumberedMemberData')
  })

  it('never lets an address with a value answer for the screen above it', () => {
    expect(seoKeyFor('kalendar')).toBe('calendar')
    expect(seoKeyFor('poruke')).toBe('messages')
  })

  it('answers with nothing for an address the portal does not have', () => {
    expect(seoKeyFor('ovoga-nema')).toBeUndefined()
    expect(seoKeyFor('takmicar/000001/rezultati')).toBeUndefined()
    /* An old address of administration is one of them (PDL „osam strana administracije”, (f)). */
    expect(seoKeyFor('administracija/verifikacija/rezultati')).toBeUndefined()
    expect(seoKeyFor('administracija/clanovi')).toBeUndefined()
  })

  it('gives every address its own seo entry, so that no two pages share a name', () => {
    /* Over PAGES and not over addresses, since 25.10.2026: `registracija/:code` is the
       registration page with a referral code in it and names itself as that page
       (`addressOfThePage`, app/head.ts), so it is one page with two addresses and one name. Every
       other address is its own page. */
    const pages = [...ROUTES, ...EXTRA_ADDRESSES].filter(
      (address) => addressOfThePage(address.path) === address.path,
    )
    const keys = pages.map((address) => address.seoKey)

    expect(pages.length).toBe(ROUTES.length + EXTRA_ADDRESSES.length - 1)
    expect(new Set(keys).size).toBe(keys.length)
  })

  /* THE TABLE THE E2E SUITE READS IS THE ONE THE ROUTER IS BUILT FROM, which is not the whole of it: the router is made of
     `ROUTES` and of `DETAILS` (`app/screens.tsx`), and `e2e/support/addresses.ts` reads `ROUTES` and `EXTRA_ADDRESSES`.
     `seoKeyFor` answers by pattern, so a screen added to `DETAILS` alone, at `kalendar/arhiva`, drew a page, was named, and was
     on no list the suite classifies by (PR 884, review). */
  it('lists every address a detail screen is drawn at, so the list the e2e suite classifies is the router\'s', () => {
    const listed = new Set([...ROUTES, ...EXTRA_ADDRESSES].map((address) => address.path))

    expect(DETAILS.length).toBeGreaterThan(5)
    expect(DETAILS.map((one) => one.path).filter((path) => !listed.has(path))).toEqual([])
  })

  it('names the registration page with a referral code in it as the registration page', () => {
    expect(seoKeyFor('registracija/7f07b38ff7ee7543')).toBe('register')
    expect(seoKeyFor('registracija/7f07b38ff7ee7543')).toBe(seoKeyFor('registracija'))
    expect(addressOfThePage('registracija/7f07b38ff7ee7543')).toBe('registracija')
    /* Only that one address: a value under any other screen is its own page. */
    expect(addressOfThePage('takmicar/000001')).toBe('takmicar/000001')
    expect(addressOfThePage('registracija')).toBe('registracija')
    expect(addressOfThePage('registracija/a/b')).toBe('registracija/a/b')
  })
})

/**
 * THE OTHER HALF OF THE FLOOR UNDER THE ADDRESSES THE SERVER POSTS IN A MESSAGE.
 *
 * `WhatTheMessageSays.Message` hangs a path on the portal's own address and posts it, so
 * every message already in somebody's mailbox carries that exact path. If no route answers
 * there, `navigation.test.tsx` documents what the reader gets: the FRONT PAGE, with no error
 * and no sentence. The invitation is quietly dead.
 *
 * MEASURED, TWICE, AND BOTH TIMES AGAINST A DRAFT THAT LOOKED FINE. A single case cannot
 * hold this, because the two homes are in two languages and neither side can execute the
 * other. A case that read the Java as text missed a path moved into a constant. A case in
 * Java that read THIS table as text missed a route commented out, a route moved into
 * `EXTRA_ADDRESSES` (which is deliberately not routes), and even the whole of
 * `UNLISTED_ROUTES` dropped out of `ROUTES` - all three left it green while the portal
 * mailed links nobody was served.
 *
 * SO EACH HALF EXECUTES ITS OWN SIDE AND THEY MEET ON `postedAddresses.json`.
 * `APostedAddressHasAScreenTest` asks `Message.values()` what goes out and requires that file
 * to say exactly that. This asks `servedPaths()`, which reads the ROUTER OBJECT, and requires
 * every address in that file to be among them. The file is pinned from both ends, so editing
 * it to hide a mismatch only moves the failure to the other side.
 */
describe('every address the server posts in a message', () => {
  it('is one the router object itself serves', () => {
    const served = servedPaths()

    expect(
      POSTED_ADDRESSES,
      'postedAddresses.json is empty, so this compared nothing. The Java half is what fills'
        + ' it; an empty file means that half is failing too, and this one says so rather'
        + ' than passing quietly.',
    ).not.toHaveLength(0)

    for (const posted of POSTED_ADDRESSES) {
      expect(
        served,
        `WhatTheMessageSays posts ${posted}, and no entry of the router table answers there.`
          + ' Every message already sent carries that address; a reader who clicks it lands'
          + ' on the front page with nothing said, so the invitation is dead and silent.',
      ).toContain(posted.replace(/^\//, ''))
    }
  })
})
