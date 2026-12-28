import '@testing-library/jest-dom'
import { configure } from '@testing-library/react'
import type { ReactElement } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, expect, vi } from 'vitest'
import { clearResourceCache } from '../data/client'
import { asAnswered, myOwnRecordFromMe, whoIAm } from './theAnswer'
import { hisRunsFrom } from './serverAnswers'
import { editionsFrom } from './editionsFrom'
import { SLOW } from './slow'
import { measureNothing } from './proseMirrorInJsdom'
import { eventSlug } from '../pages/admin/entityForms'

/**
 * NO TEST ON THIS PORTAL READS THE MACHINE'S CLOCK, since 21.09.2026.
 *
 * Two cases went red on 1 October 2026 with nothing changed but the date: they
 * never said what day they were being read as, so they took the machine's, and
 * the portal shuts the referral amount from 1 October. A gate that only runs
 * today cannot see that, and it is not a kind of failure that a reviewer finds
 * either - the diff is green on the day it is read.
 *
 * `clock/context.ts` holds the one reader of the machine's clock and
 * `clock/oneClock.test.ts` holds that over the source, so ONE function pinned
 * here pins every screen at once. Nothing else is touched: no list of file names
 * is kept, no fake timers are started, and the 955 places that already name their
 * day go on naming it - a day handed to `ClockProvider` still wins, exactly as it
 * did (`clock/ClockProvider.tsx`, `simulated ?? real`).
 *
 * **What makes this a floor rather than a second accident.** The gate runs the
 * suite twice, as two days a season and a year apart (`test/theDay.ts`,
 * `vitest.anotherDay.config.ts`). A case whose outcome turns on the day now
 * disagrees with itself between the two passes and is red in one of them, by
 * name, whatever day the machine is on. That the replacement is really in force
 * is held by `test/theDay.test.ts`, which the machine cannot satisfy: it is on
 * one day and the suite is read as two, so it can agree with at most one pass.
 */
vi.mock('../clock/context', async (whatItReallyIs) => {
  const actual = await whatItReallyIs<typeof import('../clock/context')>()
  const { THE_CLOCKS_OWN_TESTS, theDayTheSuiteIsReadAs } = await import('./theDay')

  return {
    ...actual,
    /* The one line of exception, and it is a consequence rather than an alibi:
       the clock's own tests are ABOUT the machine's clock, and pinning a day
       there would leave them measuring nothing while still passing. */
    realToday: (): string =>
      THE_CLOCKS_OWN_TESTS.test(expect.getState().testPath ?? '')
        ? actual.realToday()
        : theDayTheSuiteIsReadAs(),
    /* And the hour of it: ten by the world's clock, noon or eleven in Belgrade, and it stands. */
    realNow: (): number =>
      THE_CLOCKS_OWN_TESTS.test(expect.getState().testPath ?? '')
        ? actual.realNow()
        : Date.parse(`${theDayTheSuiteIsReadAs()}T10:00:00Z`),
  }
})

/**
 * How long `findBy` and `waitFor` are given, which is the clock that really fires.
 *
 * A case has two of them. Vitest gives the case itself five seconds, and Testing
 * Library gives each `findBy` one, and it is the second that runs out first on
 * anything that draws a whole screen. Raising the first without the second is
 * raising the wrong one: the case is then allowed twenty seconds to reach an
 * assertion that gave up after one, and the gate comes back red with „Unable to
 * find role=table", which points at production code rather than at the clock.
 *
 * Measured by a review on 28.08.2026 on an untouched tree, in one full pass of the
 * gate out of three: `leagueResults > reaches across every column` failed at 1.314
 * milliseconds with exactly that message, while the case it sat in had twenty
 * seconds to spare.
 *
 * The same number as the case's own (`SLOW`), because it is the same fact about
 * the same runner and two numbers would drift apart. Raising it costs what every
 * such number costs: a genuinely missing element is reported later. That is paid
 * once per real failure, against a red gate that lied on every busy run.
 */
/**
 * THE EDITOR OF A WRITTEN TEXT IS DRAWN AT ONCE IN A TEST, since 17.10.2026.
 *
 * On the portal it is loaded the first time it is drawn (`components/TextEditor.tsx`), so a screen
 * with one draws a place held for it first and the editor a moment later. Every case that opens a
 * form of the administration would then have to wait for that moment before it could find the
 * description of an event, and the cases that look for it at once (dozens of them, written before
 * the editor) would find the place and not the box. What they measure is the form and not the
 * loading, so here the wrapper is the editor itself.
 *
 * The loading is not left unmeasured: `components/TextEditor.test.tsx` asks for the real wrapper
 * (`importActual`) and holds that it draws the place first and the editor after it.
 */
vi.mock('../components/TextEditor', async () => {
  const { default: MarkdownEditor } = await import('../components/markdownEditor/MarkdownEditor')

  return { TextEditor: MarkdownEditor }
})

/**
 * EVERY SCREEN IS DRAWN AT ONCE IN A TEST, since 22.11.2026, the shape the editor above set.
 *
 * On the portal a screen is loaded the first time it is opened (`app/screens.tsx`, inkrement „Poboljšanje
 * performansi”, korak 2), so the first paint of an address is a moment with no screen in it. Two hundred
 * test files mount the routes and many read the screen at once, and a case that says something is ABSENT
 * would then pass in that empty moment whatever the screen does. What they measure is the screen and not
 * the loading, so here every row of the one table is loaded before the first case and handed to the router
 * as it stood before, behind the same door (`guarded`).
 *
 * The table is the real one (`importOriginal`), so a screen added there is a screen here; and the loading is
 * not left unmeasured: `app/screens.test.tsx` asks for the real `lazyRoute` and holds that the screen
 * before stays until the next one has arrived.
 */
vi.mock('../app/screens', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../app/screens')>()
  const drawn = new Map<unknown, ReactElement>()

  for (const load of [...Object.values(actual.SCREENS), ...actual.DETAILS.map((one) => one.load)]) {
    drawn.set(load, await load())
  }

  return {
    ...actual,
    lazyRoute: (path: string, load: Parameters<(typeof actual)['lazyRoute']>[1]) => {
      const element = drawn.get(load)

      return element === undefined ? actual.lazyRoute(path, load) : { path, element: actual.guarded(path, element) }
    },
  }
})

/**
 * BOTH BOOKS OF WORDS ARE ON THE SHELF BEFORE THE FIRST CASE, since 22.11.2026, the shape the screens above
 * set.
 *
 * On the portal only the book of the language being read is loaded, and the page waits for it
 * (`i18n/config.ts`, `app/LocaleLayout.tsx`). Hundreds of cases draw a screen and read its words at once,
 * and the language control moves at once when the book is already there; what they measure is the screen
 * and not the loading. So the real loader is asked for both here, through the same table the portal asks.
 *
 * The moment before a book arrives is not left unmeasured: `i18n/dictionaries.test.tsx` empties the shelf
 * (`forgetTheDictionaries`), holds a row of the table back, and puts both books back after every case.
 */
const { loadDictionary, LOCALES } = await import('../i18n/config')

await Promise.all(LOCALES.map((one) => loadDictionary(one)))

configure({ asyncUtilTimeout: SLOW })

/* The editor of the texts of the administration asks for a layout jsdom does not draw. */
measureNothing()

// The data layer caches a resource for the whole visit. Tests are separate
// visits, so each one starts from an empty cache. So does the day the portal is
// being read as, which the development switch leaves behind in the tab
// (src/clock/ClockProvider.tsx): a test that moved it must not move it for the
// next one.
beforeEach(() => {
  clearResourceCache()
  /* **AND NOTHING FROM `data/useResource.ts` OR ANYTHING UNDER IT IS IMPORTED HERE, which is a
     measurement of 27.09.2026 rather than a style.** PDL 27a gave the inbox two module-level facts
     beside this cache - whose the answer was, and how many times it has gone out of date - and the
     obvious thing was to reset them from here. It cannot be done from here, and the failure is not
     obvious: this file runs BEFORE each test module, so importing the data layer loads
     `data/client.ts` for real and caches it; a test whose `vi.mock('./client')` comes later then
     registers a mock that the already-loaded `useResource.ts` never sees.
     `data/useResource.test.tsx` is that test, its mock answers three names, and it hung for
     twenty seconds on a real `fetch` it never asked for.

     **Neither fact needs resetting, which is why there is nothing here to do.** `clearResourceCache`
     above drops the answer, so a stale „whose was it" can only cause one extra drop of a cache that
     is already empty; and the revision is read as a `useResource` dependency, where what matters is
     that it CHANGES during a case and never what it started at. The listeners look after themselves:
     `useSyncExternalStore` removes each one when its component unmounts, which Testing Library does
     between cases. */
  sessionStorage.clear()
  whoTheCookieNames = null
  theSeasonsNamed = null
})

/**
 * WHO THE COOKIE NAMES, for the one answer that is about the caller rather than about
 * a resource.
 *
 * **Why the harness has to answer this at all, since 21.09.2026.** `GET /api/me` is
 * where a member is told how his own membership is held: `/api/competitors` decides
 * that field by asking whether the CALLER is the administration rather than whether
 * the row is his (`CompetitorApi`), so it is withheld from a member even on his own
 * row. The screen about his fee reads it off `/api/me` now, and a harness that went on
 * answering that address 404 would leave every such case measuring „I was not told".
 *
 * **Set in one place and not in three hundred.** `test/render.tsx` sets it from the
 * member a case is rendered as, so nothing in a case changes; a case that wants
 * another answer puts its own server in front (`test/serverAnswers.ts`), which is what
 * `pages/member/oneQuestion.test.tsx` does.
 *
 * Cleared before every case, like the caches above it: a visit that named somebody
 * must not name them for the next one.
 */
let whoTheCookieNames: { role: string; memberNumber: string; rights?: readonly string[] } | null = null

/**
 * @param who whoever the cookie names; `rights` are the boxes a moderator holds, which the server answers a
 *            moderator alone (`MeApi.WhoIAm.rights`, owner PDL 06.12.2026), and which `renderAt` hands in so
 *            that the server and the switch name the same moderator
 */
let theSeasonsNamed: readonly number[] | null = null

/**
 * THE SEASONS `GET /api/me` NAMES OPEN FOR A REPORT, for a case about another window than the ordinary one of 2027
 * (`theAnswer.ts#whoIAm`). The server works them out on its own clock, so a case that reads the portal as a day of
 * another year names them beside the day; they last as long as the case does.
 */
export function theSeasonsOpenAre(seasons: readonly number[] | null): void {
  theSeasonsNamed = seasons
}

export function theCookieNames(who: { role: string; memberNumber: string; rights?: readonly string[] } | null): void {
  whoTheCookieNames = who
}

/** The other direction of {@link theCookieNames}, for a fake server that has to answer
 *  as whoever `renderAt` rendered the case as (`test/fakeQueue.ts`): a real server reads
 *  a submission's author off the session and never off the body, and a fake one has
 *  nowhere else to read it from either. */
export function whoTheCookieCurrentlyNames(): { role: string; memberNumber: string } | null {
  return whoTheCookieNames
}

/** What `/api/me` answers, off the generated record of whoever the cookie names.
 *
 *  The same components `MeApi.WhoIAm` carries and in the same shape: the role, an
 *  account number, and the caller's own record nested under `member`. The account is
 *  a number the portal only ever compares with nothing, so it is a constant here.
 *
 *  **The record is cut to the KEYS of `myOwnRecordFromMe` and never to a list written
 *  here, which is the correction of 21.09.2026.** These seven names stood in this file
 *  by hand, and a harness that answers MORE than the server is exactly how a field the
 *  server withholds went unnoticed once already: measured that day, adding `active` here
 *  left the whole package green. `test/theAnswer.ts` is the one home now, and
 *  `data/contract.test.ts` holds its keys against the components `MeApi.MyOwnRecord`
 *  really declares. */
function whatMeAnswers(): Response {
  if (whoTheCookieNames === null) {
    return new Response(null, { status: 401 })
  }

  const members: Record<string, unknown>[] = JSON.parse(
    readFileSync(join(PUBLIC_DIR, 'mock/competitors.json'), 'utf-8'),
  )
  const mine = members.find((one) => one.memberNumber === whoTheCookieNames?.memberNumber)

  /* The outer names are cut to the keys of `whoIAm` for the same reason the record
     inside them is cut to `myOwnRecordFromMe`: written out here, a fourth name the server
     has not got would be answered by the harness with nothing able to tell, which is the
     direction `membershipBasis` came through one floor down. */
  const answered = {
    role: whoTheCookieNames.role,
    account: 1,
    /* The language of the account's mail (V59), which `MeApi.WhoIAm` carries for every account and
       the language panel of the settings reads (`member/MailLanguageChoice.tsx`). Left out, the
       harness answered a body no server sends, and every screen of the settings drew that panel's
       „Podaci se ne mogu učitati." under whatever the case was about. Serbian, because that is what
       a row the owner has never touched holds. A case that means to measure another language puts
       its own server in front (`member/mailLanguageChoice.test.tsx`). */
    mailLanguage: 'sr',
    /* AND THE SEASONS OPEN FOR A REPORT, which are the clock's and the same for every account
       (`MeApi.WhoIAm.seasonsOpenForAReport`), so no row of the file carries them. A case about another
       window puts its own server in front. */
    seasonsOpenForAReport: theSeasonsNamed ?? whoIAm.seasonsOpenForAReport,
    googleCalendarOffered: whoIAm.googleCalendarOffered,
    /* AND THE BOXES OF A MODERATOR, which the server answers a moderator and nobody else
       (`MeApi.WhoIAm.rights`, owner PDL 06.12.2026). Answered here only where the case named them. */
    ...(whoTheCookieNames.rights === undefined ? {} : { rights: whoTheCookieNames.rights }),
    /* **THE COOKIE NAMING A MEMBER IS THE RECORD EXISTING, and the generated file only
       fills the rest of it in.** This answered NO RECORD AT ALL for a number the file has
       no row for until 24.09.2026, and that conflated two things `MeApi` exists to keep
       apart: „this account races for nobody", which is administration, and „this member
       is not on the public list", which is a MEMBER WHOSE FEE HAS LAPSED. `CompetitorApi`
       ends `AMemberIsActive` and leaves him off; `/api/me` answers him, deliberately -
       „the profile and the historical tables of a member whose fee has lapsed need a
       resource that knows them, and it is not this one."

       Harmless while the portal read no number off this answer, because the session took
       its member from the prop and never from here. It read past the number for four
       days and the day it stopped, six files went red at once - a member the list has no
       row for is a state eight cases are ABOUT, and every one of them was reaching it
       through a prop the server now overrules. Nothing was wrong with those cases; the
       harness was answering something no server answers.

       Which is why absence stays absence here and is spelt the one way that means it:
       the cookie naming nobody, answered 401 above. */
    ...(mine === undefined
      ? { member: { memberNumber: whoTheCookieNames.memberNumber } }
      : {
          member: {
            ...asAnswered(mine, myOwnRecordFromMe),
            referredCount: broughtIn(members, mine),
            /* THE CATEGORY OF HIS CARD AS `/api/me` SPELLS IT (V81): the band and the mark apart and the
               season they are OF, off the card the file carries for him, and his band of 2027 where the
               card is withheld from the public (`MeApi` tells him his own whatever the list says). */
            ...cardFromTheFile(mine),
            /* THE THREE COLUMNS THE PUBLIC FILE DOES NOT HAVE, BY DECISION (PDL „Uvek privatno: mejl,
               telefon i adresa"), so `asAnswered` cannot copy them off the row. They are the sample's
               own, the same for every member of the file, which is the arrangement
               `referredCount` has just above for the reason that one has: a case about a pair of
               values puts its own server in front. */
            address: myOwnRecordFromMe.address,
            phone: myOwnRecordFromMe.phone,
            /* And his size, private for the same reason since 23.10.2026 (privacy policy, section 3). */
            shirtSize: myOwnRecordFromMe.shirtSize,
            /* And the three he sees locked since 24.10.2026, for the same reason. */
            fatherName: myOwnRecordFromMe.fatherName,
            birthDate: myOwnRecordFromMe.birthDate,
            idNumber: myOwnRecordFromMe.idNumber,
            /* And the wish to join the community on Viber since 20.11.2026, his alone the same way. */
            viberCommunity: myOwnRecordFromMe.viberCommunity,
          },
        }),
  }

  return new Response(JSON.stringify(asAnswered(answered, whoIAm)), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

/** The category of his card out of a row of the file, in the three fields `/api/me` answers it with. */
function cardFromTheFile(mine: Record<string, unknown>): { ageBand: unknown; beginner: unknown; categorySeason: unknown } {
  const card: unknown = mine.category
  const first: unknown = Array.isArray(mine.categories) ? mine.categories[0] : undefined
  const read: unknown = typeof card === 'object' && card !== null ? card : first

  return typeof read === 'object' && read !== null
    ? {
        ageBand: Reflect.get(read, 'ageBand'),
        beginner: Reflect.get(read, 'beginner'),
        categorySeason: Reflect.get(read, 'season'),
      }
    : { ageBand: '40-54', beginner: false, categorySeason: 2027 }
}

/**
 * How many this member brought in whose fee is standing, worked out the way the server
 * works it out.
 *
 * **This lived in `test/serverAnswers.ts` until 25.09.2026, beside the answer to
 * `/api/competitors`, because that is the answer that carried the count.** P26a moved the
 * count to `/api/me`, so it moved here with it: the arithmetic belongs beside the door
 * that answers it, and the old home no longer has a reader for it.
 *
 * **Written down as an arithmetic rather than as a figure**, so that a change to the seed
 * moves the answer and every case together, which is the whole reason the portal's cases
 * read the generated data at all. It answered a flat nought here until this move, which
 * was harmless only because nothing read it: the real count arrived on the other door.
 *
 * Both halves are the SQL's (`MeApi`, „`where brought.referred_by = c.id and
 * brought.active`"): everybody this member's code brought, and of those only the ones
 * whose fee is standing. The file says `referredBy` in codes where the column says keys,
 * which is the one difference between the two and the reason `referred_by` may not leave
 * the server at all (V7).
 */
function broughtIn(file: Record<string, unknown>[], me: Record<string, unknown>): number {
  return file.filter((one) => one.referredBy === me.referralCode && one.active === true).length
}

/* The data layer fetches /api/<name>, which on QA is Spring and in development is
 * the proxy in front of it. In tests there is no server, so a request for a
 * resource is answered off the disc out of the generated file of the same name.
 * Tests therefore run against the real generated data, not against a hand-written
 * fixture that could drift away from it.
 *
 * **The ADDRESS IS THE APPLICATION'S AND THE ANSWER IS THE DISC'S, and the two are
 * kept apart on purpose.** Until 21.09.2026 they were the same thing: the portal
 * asked for `/mock/teams.json` and that was a path under `public/`. It asks for
 * `/api/teams` now, so this is the one place that knows the generated file is
 * where a test's answer comes from, and every case that cares about the address
 * asks what was ASKED FOR (`test/serverAnswers.ts`, `asked`) rather than what came
 * back.
 *
 * **What this does NOT do, said out loud because it is the thing a green suite
 * could be hiding.** It does not reduce the file to what the server really
 * answers: `competitors.json` still carries `active` and a member whose fee has
 * lapsed, `pairs.json` still carries `since`, `teams.json` still carries a seat for
 * everybody. None of the three is READ any more - they are out of the types, so
 * the compiler refuses a screen that reaches for one - and the cases that turn on
 * the real answer build it themselves rather than trusting this
 * (`profile/visible.test.ts`, `data/realAnswer.test.tsx`). A field the answer does
 * not carry and the portal does not read is exactly what a real extra column on a
 * real table is, and it is handled the same way: ignored.
 *
 * Anything that is not a resource - a picture, a write, `/api/me` - has no file and
 * is answered 404 here, which is what it was before and is why `serverAnswers.ts`
 * exists. */
/* Named for what it used to be rather than renamed, on purpose: this file is shared
   with PR 380 in flight, and a rename would touch every line below that says
   `PUBLIC_DIR` for no reason this increment needs. The mock fixtures moved out of
   `public/` (mock files leave the delivery, PDL „Mock fajlovi izlaze iz isporuke
   odmah"), so this now points at `src/test`, one folder above where they live now. */
const PUBLIC_DIR = join(process.cwd(), 'src', 'test')

/** The member `mock/ducat-awards.json` is the answer of `GET /api/ducat-awards/{memberNumber}` for. */
const THE_MEMBER_THE_SERVED_DUCATS_ARE_OF = '000001'

/** Which file under `src/test/` answers an address: the generated record of a
 *  resource, and otherwise the path itself, which is how a picture is still read.
 *
 *  **WHAT WAS ASKED OF THE RESOURCE IS DROPPED, AND THAT IS THE FLOOR SAYING WHAT IT IS
 *  RATHER THAN PRETENDING.** Since 28.09.2026 one name carries a language,
 *  `/api/pages?lang=en`, and there is one generated file per resource: the Serbian answer.
 *  So on `/en` this floor serves the Serbian words and the `language` field in that file
 *  says `sr`, which is exactly what the route answers for a page that has not been
 *  translated (`PageApi.pagesIn`, „whole or nothing"). That makes the floor honest and it
 *  makes it USELESS for measuring the difference: a case that turns on which language came
 *  back has to put its own server in front (`test/serverAnswers.ts`) and answer the two
 *  languages differently, or it is reading the absence of an English fixture and calling it
 *  a fallback.
 *
 *  **A NAME MAY NOW CARRY A SLASH, since `me/applications` on 28.09.2026.** `addressOf`
 *  builds `/api/<name>` and that route really is declared at `/api/me/applications`, so a
 *  pattern of one lowercase run stopped matching the eighteenth name and answered it 404 -
 *  which reads exactly like a screen asking for something the server does not have.
 *
 *  **Widened rather than derived from `RESOURCE_NAMES`, and that is a measurement rather
 *  than laziness.** Reading the list would be the exact question instead of a shape, and it
 *  is refused for the reason this file already states above about `data/useResource.ts`:
 *  `setup.ts` runs before every test MODULE, so importing `data/client.ts` here loads and
 *  caches it, and `data/useResource.test.tsx`'s own `vi.mock('./client')` would then
 *  register a mock nothing sees. The shape stays a shape.
 *
 *  **AND A HYPHEN, since `me/result-submissions` on 10.10.2026**, for the same reason one
 *  level up: the route is declared at `/api/me/result-submissions` (`MyResultSubmissionsApi`),
 *  and a pattern of lowercase runs joined by slashes answered the nineteenth name 404.
 *
 *  **Nothing else moves, because every other address under `/api` carries something this
 *  pattern still refuses, or has no fixture**: a digit (`/api/inbox/612/read`,
 *  `/api/teams/1/invitations/7`) or an upper case letter is refused here, and an address with
 *  a hyphen and no file of its name (`/api/sign-in`, `/api/password-reset`) is now turned into
 *  a path that does not exist and lands on the same 404 it landed on before, by the `try` below
 *  rather than by this pattern - measured on the day: `src/test/mock` holds no file with a
 *  hyphen in its name but this one. `/api/me` never reaches here at all, and a lowercase address
 *  with no fixture (`/api/me/photo`) meets that same `try`. */
function fileFor(path: string): string {
  const resource = /^\/api\/([a-z]+(?:[-/][a-z]+)*)(\?[^#]*)?$/.exec(path)

  return resource === null ? path : `/mock/${resource[1] ?? ''}.json`
}

/**
 * THE THREE WRITES THAT ANSWER 201 RATHER THAN A FILE, standing in for
 * `TeamWriteApi`, `CommentWriteApi` and `ResultWriteApi` when a case installs no server of
 * its own.
 *
 * <p><b>`/api/results` joined them on 28.09.2026 and the reason is the paragraph below,
 * which had been true of it all along.</b> `POST /api/results` was falling through to
 * {@link fileFor}, which does not look at the verb, so a run sent in was answered with
 * `mock/results.json` - 200 and an array of somebody else's counted results. That happened
 * to read as done, because `askTheServer` has counted 200 as success since `PUT` came back
 * with its caller, so it looked exactly like a floor that worked. It stands here now
 * answering 201 with an id, which is what `ResultWriteApi.write` really answers.
 *
 * <p><b>The other two verbs of that class are deliberately NOT here.</b>
 * `PUT` and `DELETE /api/results/{id}` carry a digit, so {@link fileFor} refuses them and
 * they meet the 404 at the bottom - which is right: correcting or taking back a counted
 * result is a case that has to say what the server answered, because the screen's whole
 * behaviour turns on it.
 *
 * <p>Read by the VERB and not by the path alone, and asked before {@link fileFor}
 * ever runs: that function does not look at the method at all, so a bare path
 * match would answer this POST with the very file the matching GET reads - 200,
 * an array, and none of it what `askTheServer` reads as done (204 or 201). A case
 * that measures what was sent, a refusal, or what a moderator sees afterwards
 * puts its own server in front (`test/serverAnswers.ts`, `test/fakeQueue.ts`);
 * this is only ever the floor underneath it, the same relationship
 * `whatMeAnswers` has with every case that wants a different answer to
 * `/api/me`.
 */
const WRITES_THAT_QUEUE = new Set(['/api/teams', '/api/comments', '/api/results'])

/**
 * WHETHER A POSTED RATING HAS WORDS, which is what `CommentWriteApi` answers `waiting` by (owner,
 * 19.10.2026): „Komentar se salje na moderaciju samo ako ima tekst". Only for the default answer
 * above: a case that reads what the screen does with either answer puts its own server in front
 * (`test/fakeQueue.ts`, `serverThat`). The words are the box's text with its white space taken away,
 * the server's `strip`.
 */
function wordsIn(init: RequestInit): boolean {
  const sent: unknown = JSON.parse(typeof init.body === 'string' ? init.body : '{}')
  const body: unknown = Reflect.get(Object(sent), 'body')

  return typeof body === 'string' && body.trim() !== ''
}

/**
 * AND THE WRITE THAT TAKES A ROW OUT OF A QUEUE, standing in for
 * `VerificationWriteApi.decide` when a case installs no server of its own.
 *
 * <p>A pattern rather than a member of the set above, because the address carries the
 * item: `POST /api/verification/{id}/decision`.
 *
 * <p><b>The identity is matched as text and NOT as digits, and that is a measurement of
 * 26.09.2026 rather than laxity.</b> `ServedPendingItem.id` is a `number` - the column
 * is a `bigserial` - but the generated `public/mock/verification.json` this stub answers
 * every read from still carries `ver-kom-1`, `ver-sli-2` and twelve more of that shape,
 * and not one of its fourteen ids is numeric. Written `\d+` first, this matched none of
 * them: every card in the suite was answered 404, the screen refused all four comments
 * („Rešeno je 0 stavki."), and it looked exactly like a screen that had stopped working.
 * The file being older than the resource it stands in for is the same gap
 * `serverAnswers.ts` names for `competitors.json`, and it is handled the same way -
 * ignored, rather than tightened against.
 *
 * <p><b>Why this exists at all, measured rather than assumed.</b> Without it every
 * decision on the three queues `admin/PendingQueue.tsx` serves would meet the 404 at
 * the bottom of this stub, `askTheServer` would read it as `{got:'wrong'}`, and the
 * seven files that press „Odobri" on a pending queue would each be measuring a refusal
 * rather than the thing they were written for. The floor keeps them measuring what they
 * always did; a case that wants a refusal, or wants to read what was sent, puts its own
 * server in front (`test/serverAnswers.ts`, `test/fakeQueue.ts`).
 */
const A_DECISION = /^\/api\/verification\/([\w-]+)\/decision$/

/**
 * THE CALENDAR'S SIX WRITES, standing in for {@link EventWriteApi} and
 * {@link RaceWriteApi} when a case installs no server of its own.
 *
 * <p><b>Why this exists, and it is the same reason `WRITES_THAT_QUEUE` and `A_DECISION`
 * give one screen along.</b> Until 28.09.2026 `admin/AdminEvents.tsx` and
 * `event/EventActions.tsx` wrote into the session overlay, so entering an event, copying
 * one and deleting one never touched `fetch` at all. Now every one of those goes to a
 * route, and without this floor all of them would meet the 404 at the bottom of this stub:
 * some forty cases across `adminFlows.test.tsx` and `eventActions.test.tsx` would be
 * measuring a refusal rather than the thing they were written for.
 *
 * <p><b>The identities are handed out the way a `bigserial` does</b>, counting UP from a
 * number no generated record uses, because that is the one thing the screen reads off the
 * answer and the one thing the old overlay got wrong: it counted DOWN from nought
 * (`admin/raceIds.ts`), and `eventWrites.ts` refuses anything at or below nought precisely
 * so that range can never come back.
 *
 * <p><b>The address is built by the portal's own rule rather than written out again</b>
 * (`admin/entityForms.ts`, `eventSlug`), so the stub cannot drift from what the screen
 * expects. It is the rule and not the whole route: `EventAddress.keptOrRebuilt` KEEPS the
 * standing address where the name and the day still build it, which matters only for an
 * imported event whose address carries more than the rule can build. A case that turns on
 * that puts its own server in front, which is what every case here is told to do.
 */
const AN_EVENT = /^\/api\/events\/(\d+)$/
const A_RACE = /^\/api\/races\/(\d+)$/

/** Counted up from well past anything the generated files carry. */
let handedOut = 90_000

function said(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body ?? '{}'))
}

/**
 * One field of a body that came off the wire, as text.
 *
 * <p>Narrowed by looking at it and never asserted into a dictionary (ADL A14, which the
 * linter refuses outright): a body of some other shape answers the empty string rather
 * than being claimed to hold fields.
 */
function field(body: unknown, name: string): string {
  return typeof body === 'object' && body !== null ? String(Reflect.get(body, name) ?? '') : ''
}

function wrote(body: object, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/**
 * THE ADDRESS A CHANGED EVENT IS LEFT AT, which is `EventAddress.keptOrRebuilt` and NOT
 * simply what the rule builds.
 *
 * <p><b>Written out because a stub that answered the rule's answer was measured to lie,
 * and in the one direction that matters.</b> An event put off by a week keeps its address
 * and everything joined to it (owner, 10.08.2026), so the route rebuilds the address only
 * where the NAME or the DAY moved. The generated calendar carries imported addresses that
 * carry a month - `gradska-liga-usce-2017-05` - which the rule cannot build at all, so a
 * stub that answered `eventSlug(name, date)` handed back `gradska-liga-usce-2017` for an
 * event nobody had renamed, and the screen dutifully wrote the lie into its list.
 *
 * <p>The standing record is read out of the served file, which is what the route reads out
 * of the table, so the stub asks the same question of the same data.
 */
function keptOrRebuilt(id: number, form: unknown): string {
  const wanted = eventSlug(field(form, 'name'), field(form, 'date'))

  try {
    const file: unknown = JSON.parse(readFileSync(join(PUBLIC_DIR, '/mock/events.json'), 'utf-8'))
    const before = (Array.isArray(file) ? file : []).find(
      (one): one is Record<string, unknown> =>
        typeof one === 'object' && one !== null && Reflect.get(one, 'id') === id,
    )

    if (before === undefined) {
      return wanted
    }

    return eventSlug(field(before, 'name'), field(before, 'date')) === wanted
      ? field(before, 'slug') || wanted
      : wanted
  } catch {
    return wanted
  }
}

vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  const asked = String(input)

  if (asked === '/api/me') {
    return whatMeAnswers()
  }

  /* THE RUNNING PASSPORT (`GET /api/me/passport/{format}/{lang}.jpg`, 26.12.2026): the caller's own and nobody else's, so
     nobody signed in is answered 401 and an address of another shape or language 404. The bytes are not a drawing but the
     words „which picture this is”, so a case can read off a file whether it is the one that was asked for. */
  if (asked.startsWith('/api/me/passport/')) {
    const drawn = /^\/api\/me\/passport\/(feed|story)\/(sr|en)\.jpg$/.exec(asked)

    return whoTheCookieNames === null
      ? new Response(null, { status: 401 })
      : drawn === null
        ? new Response(null, { status: 404 })
        : new Response(`${drawn[1]} ${drawn[2]} ${whoTheCookieNames.memberNumber}`, {
            status: 200,
            headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-cache' },
          })
  }

  /* THE FROZEN SEASONS, answered as the server answers them on the days this suite is read as (2026 and
     2027, `test/theDay.ts`): none, because the first season freezes on 1.1.2028 at 16:00. The file
     `mock/frozen-seasons.json` names 2027 and is the shape the server gives a season on the list
     (`FrozenSeasonApiTest` holds the two to each other); answered here, it would put every screen of the
     suite on a snapshot of the season the suite reads live. A case about a frozen season puts its own
     server in front, and the tables of 2027 are answered off `mock/frozen-tables.json` below. */
  if (asked === '/api/frozen-seasons') {
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
  }

  const frozenTables = /^\/api\/frozen-tables\/(\d+)$/.exec(asked)

  if (frozenTables !== null) {
    const file: unknown = JSON.parse(readFileSync(join(PUBLIC_DIR, '/mock/frozen-tables.json'), 'utf-8'))

    return String(Reflect.get(Object(file), 'season')) === frozenTables[1]
      ? new Response(JSON.stringify(file), { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response(null, { status: 404 })
  }

  /* THE VERSIONS OF A WRITTEN PAGE (`PageApi`, 23.12.2026), answered as they stand on the day nobody has changed any of
     them: one version, in force, without a day, and its text is the page itself, read off the file of the pages and never a
     copy of it. A case about a second version puts its own server in front. */
  const ofAVersion = /^\/api\/page-(history|versions)\/([a-z-]+)(?:\/1\?lang=[a-z]+)?$/.exec(asked)

  if (ofAVersion !== null) {
    const pages: unknown = JSON.parse(readFileSync(join(PUBLIC_DIR, '/mock/pages.json'), 'utf-8'))
    const page = (Array.isArray(pages) ? pages : []).find((one) => field(one, 'slug') === ofAVersion[2])
    const first = { number: 1, standing: 'inForce', inForceFrom: null, replacedOn: null }

    /* A section without a drawing says so here (`PageHistoryApi`), where the page itself leaves the name out. */
    const sections = page?.sections.map((one: object) => ({ gallery: null, ...one }))

    return page === undefined
      ? new Response(null, { status: 404 })
      : wrote(ofAVersion[1] === 'history' ? [first] : { ...page, ...first, sections }, 200)
  }

  /* THE DUCATS ONE MEMBER HOLDS (`DucatAwardApi`), answered off `mock/ducat-awards.json` for the member
     that file is the answer for, and as nothing for every other number: what the server says of a member
     who holds none, of a number nobody holds and of a deleted member alike. `DucatAwardApiTest` holds the
     file to the server's answer. A case about another member's ducats puts its own server in front. */
  const heldDucats = /^\/api\/ducat-awards\/([^/]+)$/.exec(asked)

  if (heldDucats !== null) {
    return new Response(
      heldDucats[1] === THE_MEMBER_THE_SERVED_DUCATS_ARE_OF
        ? readFileSync(join(PUBLIC_DIR, '/mock/ducat-awards.json'), 'utf-8')
        : '[]',
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }

  /* THE RUNS OF ONE MEMBER (`ResultApi.resultsOf`, inkrement „Poboljšanje performansi”), answered as the
     server answers them: the rows of the file of the league's own door that carry his number, in the order
     that file holds them, and an empty list for a number nobody holds. Read off the same file and never a
     copy of it, so a case cannot hand the profile one history and the rest of the portal another. A case
     that answers the league's door itself answers his too (`test/serverAnswers.ts`, `hisRunsFrom`). */
  const hisRuns = /^\/api\/competitors\/([^/]+)\/(results|unscored-results)$/.exec(asked)

  if (hisRuns !== null) {
    const league: unknown = JSON.parse(readFileSync(join(PUBLIC_DIR, `/mock/${hisRuns[2] ?? ''}.json`), 'utf-8'))

    return new Response(JSON.stringify(hisRunsFrom(league, decodeURIComponent(hisRuns[1] ?? ''))), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  /* THE COURSE OF ONE RACE, AS THE ADMINISTRATION READS IT (`pages/admin/courseOfARace.ts`), answered as the server answers
     a race that has none. A case about one puts its own answer in front. */
  if (/^\/api\/races\/\d+\/course$/.test(asked) && (init?.method ?? 'GET') === 'GET') {
    return wrote({ raceId: 0, noCourse: true }, 200)
  }

  /* THE COURSES OF THE RACES OF AN EVENT (`data/courses.ts`), answered as the server answers an event none of whose races
     has one. A case about a course puts its own answer in front (`test/nigdina.ts`). */
  if (/^\/api\/events\/[^/]+\/courses$/.test(asked)) {
    return wrote({ map: { state: 'none', all: null, places: [] }, courses: [] }, 200)
  }

  /* WHERE ONE MEMBER STANDS AND WHICH RUNS ARE HIS RECORDS (`CompetitorStandingApi`), answered as the server
     answers a member who has neither: a place needs the ladder, which is the server's and is not copied here. A
     case about the places puts its own answer in front (`pages/profile/progress.test.tsx`). */
  if (/^\/api\/competitors\/[^/]+\/standing$/.test(asked)) {
    return new Response(JSON.stringify({ records: [], seasons: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  /* WHERE ONE MEMBER RAN AND WHERE HE PLANS TO (`GET /api/competitors/{memberNumber}/map`), answered as the server answers
     of a member it may say nothing of: which town a name of the generated files stands for is the server's to know. A
     case about the map puts its own answer in front (`pages/profile/raceMap/raceMap.test.tsx`). */
  if (/^\/api\/competitors\/[^/]+\/map$/.test(asked)) {
    return wrote({ places: [], races: [], planned: [] }, 200)
  }

  /* EVERY RUNNING OF ONE RACE (`GET /api/events/{slug}/editions`), put together out of the four files the other doors
     are answered from. A case that answers those doors itself answers this one too (`test/serverAnswers.ts`). */
  const editions = /^\/api\/events\/([^/]+)\/editions$/.exec(asked)

  if (editions !== null) {
    const [events, races, results, unscored] = ['events', 'races', 'results', 'unscored-results'].map((name) =>
      JSON.parse(readFileSync(join(PUBLIC_DIR, `/mock/${name}.json`), 'utf-8')),
    )
    const answer = editionsFrom(decodeURIComponent(editions[1] ?? ''), events, races, results, unscored)

    return answer === null ? new Response(null, { status: 404 }) : wrote(answer, 200)
  }

  /* WHERE ONE MEMBER STANDS AND WHICH RUNS ARE HIS RECORDS (`CompetitorStandingApi`), answered as the server
     answers a member who has neither: a place needs the ladder, which is the server's and is not copied here. A
     case about the places puts its own answer in front (`pages/profile/progress.test.tsx`). */
  if (/^\/api\/competitors\/[^/]+\/standing$/.test(asked)) {
    return new Response(JSON.stringify({ records: [], seasons: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  /* `GET /api/me/photo` (`MePhotoApi.mine`), READ ONLY: the same address takes the picture itself as a
     `POST`, and that one is not answered here. A member the harness signs in has no picture waiting
     and none standing under a public address - the generated files keep their pictures under `/mock`,
     which is not an address the server hands out - so both halves are null, which is what the server
     says of a member with none. A case about a picture puts its own server in front. */
  if (asked === '/api/me/photo' && init?.method === undefined) {
    return new Response(JSON.stringify({ waiting: null, standing: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  if (init?.method === 'POST' && WRITES_THAT_QUEUE.has(asked)) {
    return new Response(JSON.stringify(asked === '/api/comments' ? { id: 1, waiting: wordsIn(init) } : { id: 1 }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    })
  }

  const how = init?.method ?? 'GET'

  if (how === 'DELETE' && (AN_EVENT.test(asked) || A_RACE.test(asked))) {
    return new Response(null, { status: 204 })
  }

  if (asked === '/api/events' && how === 'POST') {
    const form = said(init)

    handedOut += 1

    return wrote(
      { id: handedOut, slug: eventSlug(field(form, 'name'), field(form, 'date')) },
      201,
    )
  }

  const changingEvent = how === 'PUT' ? AN_EVENT.exec(asked) : null

  if (changingEvent !== null) {
    const form = said(init)
    const id = Number(changingEvent[1])

    return wrote({ id, slug: keptOrRebuilt(id, form) }, 200)
  }

  if (asked === '/api/races' && how === 'POST') {
    const form = said(init)

    handedOut += 1

    /* The three the route really answers with: a race can MOVE the event it hangs off,
       because an event follows its earliest morning (owner, 10.08.2026). Nothing on the
       screen reads either of the last two - `eventWrites.ts` says why, and reads only the
       id - so they are here to be the shape rather than to be measured. */
    return wrote({ id: handedOut, eventDate: field(form, 'date'), eventSlug: '' }, 201)
  }

  const changingRace = how === 'PUT' ? A_RACE.exec(asked) : null

  if (changingRace !== null) {
    const form = said(init)

    return wrote(
      { id: Number(changingRace[1]), eventDate: field(form, 'date'), eventSlug: '' },
      200,
    )
  }

  const deciding = init?.method === 'POST' ? A_DECISION.exec(asked) : null

  if (deciding !== null) {
    /* WHAT THE ROUTE REALLY ANSWERS, which is 200 and the row as it now stands:
       `ResponseEntity.ok(new Decided(item.id(), state))`. The state is worked out from
       the body for the same reason the identity is taken off the address - the route
       reads it „back from the row and not from the request", and a floor that answered
       `approved` to a refusal would be a floor no case could tell from the truth.

       The identity goes back as the TEXT it arrived as rather than as a number, for the
       reason above the pattern: the ids in the generated file are not numeric, so
       `Number()` here would answer `NaN` and call it an identity. Nothing reads this
       field today - `askTheServer` hands the body on and `approve` does not look at
       it - so what matters is that it is not a lie. */
    const said: unknown = JSON.parse(String(init?.body ?? '{}'))
    const yes =
      typeof said === 'object' && said !== null && Reflect.get(said, 'approved') === true

    return new Response(
      JSON.stringify({ id: deciding[1], state: yes ? 'approved' : 'rejected' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }

  const at = fileFor(asked)

  try {
    const body = readFileSync(join(PUBLIC_DIR, at), 'utf-8')
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })
  } catch {
    return new Response('not found', { status: 404 })
  }
})

/* jsdom has no matchMedia, and the shell asks it about widths and movement, so a
 * stub is needed; tests that care override .matches. */
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
})

/* jsdom lays nothing out, so it has no scrolling either, and calling scrollTo
 * prints "Not implemented" once per navigation. ScrollRestoration in the shell
 * calls it on every one of them, which buried the real output of the suite under
 * a few hundred lines of noise. A stub, because there is nothing to scroll: what
 * the shell does with the scroll is checked in the browser, not here. */
Object.defineProperty(window, 'scrollTo', { writable: true, value: vi.fn() })
