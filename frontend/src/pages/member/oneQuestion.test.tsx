import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { join, relative, sep } from 'node:path'
import { isValidElement } from 'react'
import { matchRoutes } from 'react-router'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routeObjects } from '../../app/routeObjects'
import { clearResourceCache } from '../../data/client'
import { renderAt } from '../../test/render'
import {
  answeredWith,
  forgetEveryCookie,
  isResource,
  serverThat,
  type Asked,
} from '../../test/serverAnswers'
import { aNeverPaidRecord } from '../../test/neverPaid'
import { SLOW } from '../../test/slow'
import { HOW_LONG_THE_DOOR_WAITS } from '../../session/useTheServersSession'
import { sources, WHOLE_PORTAL } from '../../test/sources'

/* The page of the calendar in the telephone is measured as though it were on the portal, which since 26.12.2026
 * it is not (`app/phoneCalendarSwitch.ts`); the shut portal is measured by `phoneCalendarShut.test.tsx`. */
vi.mock('../../app/phoneCalendarSwitch', () => ({ PHONE_CALENDAR_ON: true }))

/**
 * THE MEMBER AREA ASKS THE QUESTION THE HEADER ASKS, AND THERE IS ONE DOOR TO THE ANSWER.
 *
 * <p><b>What this is for.</b> `session/context.ts` says the question „is anybody signed
 * in" „must not be asked twice and get two answers", and until 20.09.2026 it was: the
 * header read `signedIn` and eleven screens behind the picture read the member number,
 * so every link in the menu behind a signed in member's own picture led to „Za ovo treba
 * prijava".
 *
 * <p><b>AND THE ONE DOOR THEN ANSWERED THE WRONG THING FOR EVERY MEMBER, for four days,
 * with this file green.</b> `GET /api/me` had carried a member number since 20.09.2026
 * and `session/theServer.ts` read past it, so the session knew an account and no person
 * and the hook rightly said „Ovaj deo je za takmicare" - on the owner's own profile.
 * Nothing here saw it because every case in this file signed somebody in as an ACCOUNT,
 * which was the only session the portal could make: the second half of the axis, a
 * member, had no case at all. That half is the first `describe` below, and it is the
 * whole reason to read this file for the shape rather than for the subject.
 *
 * <p><b>WHY THE QUESTION HERE IS ABOUT MODULES AND NOT ABOUT ADDRESSES.</b> The first
 * draft of this file walked `ACCOUNT_ROUTES` and called those five addresses „every screen
 * of the member area". Eleven screens had been changed. The six that are not on that list
 * live in `EXTRA_ADDRESSES` and `UNLISTED_ROUTES` - `rezultat/novi`, `novi-tim`,
 * `poruke/:id`, `tim/:slug/izmena`, `kalendar/:slug/prijava`, `kalendar/:slug/ocena` - and
 * a review put the old question back into all six at once with the package staying green,
 * 178 files and 2917 cases, the same numbers as a clean run (21.09.2026). „Which screens
 * belong to one person" has no bottom while it is answered with a list of addresses: the
 * addresses are spread over three exported lists and not one of them is about belonging.
 *
 * <p><b>What is asked instead has a bottom.</b> Which modules of the portal NAME
 * `SignedOut`. The files are found on the disc rather than written out (`test/sources.ts`);
 * every `import`, `export … from`, `import(…)` and `require(…)` is read off the parser
 * rather than off the text (`ts.preProcessFile`); and each specifier is resolved into a
 * path the way the bundler resolves it, so `'./SignedOut'`, `"./SignedOut.tsx"` and
 * `'../member/SignedOut'` are one answer and not three. Four drafts of one guard were lost
 * to those three spellings on 07.09.2026, which is why none of them is read here.
 *
 * <p><b>And the session is not handed in.</b> There is no prop for it: `SessionProvider`
 * refuses one on purpose, so that nothing can measure a signed in portal without
 * measuring the signing in. The only way in is the one a member has - a cookie in the
 * browser and `GET /api/me` answering - which is what the server below is.
 */

/** Where the portal's own modules live, so one can be named by its place under it. */
const SRC = join(process.cwd(), 'src')

/** A module by its place under `src`, spelt the one way on either platform. */
function named(path: string): string {
  return relative(SRC, path).split(sep).join('/')
}

/**
 * Enough of the project's own settings for a specifier to be resolved the way the
 * bundler resolves it.
 *
 * `allowImportingTsExtensions` is not decoration: `tsconfig.app.json` turns it on, so
 * `'./SignedOut.tsx'` is a spelling somebody may write tomorrow, and a reader that does
 * not know it would answer „nothing names this module".
 */
const AS_THE_BUNDLER_DOES: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
}

/**
 * Every module of the portal that names the given one, and how many were opened.
 *
 * The count comes back with the answer and is asserted beside it, because a sweep
 * narrowed by accident answers „nothing names it" in exactly the words of a clean
 * portal (`data/season.test.ts`, which measured that).
 */
function modulesNaming(wanted: string): { walked: number; naming: string[] } {
  let walked = 0

  const naming = sources().flatMap((one) => {
    const names = ts.preProcessFile(one.code, true, true).importedFiles.some((ref) => {
      const { resolvedModule } = ts.resolveModuleName(
        ref.fileName,
        one.path,
        AS_THE_BUNDLER_DOES,
        ts.sys,
      )

      return resolvedModule !== undefined && named(resolvedModule.resolvedFileName) === wanted
    })

    /* Counted after the file has been read rather than before, so this says what was
       parsed and not what was offered. */
    walked += 1

    return names ? [named(one.path)] : []
  })

  return { walked, naming }
}

const HOOK = 'pages/member/memberScreen.tsx'

/**
 * Every module of the portal, as the bundler itself resolves them.
 *
 * Lazily, so that asking which module the router hangs at an address costs the eleven
 * modules the table names and not two hundred and twenty seven.
 *
 * Swept from the PROJECT ROOT, which is the one spelling that does not change with whoever
 * asks. Measured: the same sweep written relative to this folder comes back keyed
 * `./MyProfile.tsx` and `../event/RateEvent.tsx`, so the key a row would have to guess at
 * depends on where the row is written down. That is the class of fault four drafts of one
 * guard were lost to on 07.09.2026, and the root-relative form has none of it.
 *
 * A prefix written out by hand cannot narrow this quietly: were it wrong, no row at all
 * would find its module and every one of them would fail below.
 */
const MODULES = import.meta.glob<Record<string, unknown>>('/src/**/*.tsx')

/** What is at an address the router does not serve. A module cannot export it, so „nothing
 *  is there" can never be mistaken for „the row's own module is there". */
const NOTHING = Symbol('no screen at this address')

/**
 * Every screen that asks the question, and one address each.
 *
 * <p><b>The list is written by hand and both of its columns have a floor.</b> Which modules
 * ask is derived from the module graph, and a row is required for every one of them; which
 * screen the router hangs at an address is derived from the router. That is the shape
 * `pages/publicData.test.tsx` already uses: a hand table that fails on the day there is
 * something it has no row for.
 *
 * <p><b>The address had no floor until 21.09.2026 and that was a hole, not a limit.</b> A
 * module knows nothing about where it is hung, so this file long said the address could not
 * be derived at all. It can: the ROUTER knows, and is asked below. What the missing floor
 * allowed, measured by a review: a row naming the right module and pointing at ANOTHER
 * walked screen's address left that screen visited by nothing, and `Messages.tsx` given a
 * second door beside the hook passed the whole package of 2932 cases.
 *
 * <p><b>The addresses that carry a value carry a real one</b> - an event that was run, a
 * team that exists, a message that was sent. A made up slug would let a screen that bailed
 * out with „Ove strane nema" before the question was ever asked pass the first half of the
 * walk, which reads „a heading, and not the sign in".
 */
const WALKED: { screen: string; at: string }[] = [
  { screen: 'pages/event/RateEvent.tsx', at: '/sr/kalendar/jadovnicki-ultramaraton-2026/ocena' },
  { screen: 'pages/event/ReportResult.tsx', at: '/sr/kalendar/resolution-run-2027/prijava' },
  { screen: 'pages/member/EditTeam.tsx', at: '/sr/tim/dunavski-trkaci/izmena' },
  { screen: 'pages/member/GoogleCalendar.tsx', at: '/sr/google-kalendar' },
  { screen: 'pages/member/Membership.tsx', at: '/sr/moja-clanarina' },
  /* A message the SERVER kept and not one the bundle seeded: PDL 34 (28.09.2026) took
     `data/seedMessages.ts` out, so `41` is the first row of `test/mock/inbox.json`. */
  { screen: 'pages/member/MessageDetail.tsx', at: '/sr/poruke/41' },
  { screen: 'pages/member/Messages.tsx', at: '/sr/poruke' },
  /* HIS UNTIL HE IS APPROVED AND NOBODY ELSE'S (PDL 22.10.2026): to a member whose fee stands it is
     the card „Podaci" of his profile, to one whose fee has lapsed the page he renews on. */
  { screen: 'pages/member/MyData.tsx', at: '/sr/moji-podaci' },
  { screen: 'pages/member/MyProfile.tsx', at: '/sr/moj-profil' },
  { screen: 'pages/member/MyResults.tsx', at: '/sr/moji-rezultati' },
  { screen: 'pages/member/NewResult.tsx', at: '/sr/rezultat/novi' },
  { screen: 'pages/member/PhoneCalendar.tsx', at: '/sr/kalendar-u-telefonu' },
  { screen: 'pages/member/ProposeTeam.tsx', at: '/sr/novi-tim' },
  { screen: 'pages/member/Settings.tsx', at: '/sr/podesavanja' },
]

let server: { asked: Asked[]; stop: () => void } | null = null

/**
 * A server holding a session for somebody with no competitor record of their own.
 *
 * **This said „which is what every real session is today", and the function twenty lines
 * below refuted it in the same commit**: `aSignedInMember` is a real session with a
 * record, and the portal has read one since 24.09.2026. It was the eighth home of that
 * sentence and the only one left standing after the sweep that closed the other seven,
 * which is the whole argument for sweeping a class with more than one tool - the seven
 * were found by the field name and by the decision's words, and this one by reading.
 *
 * What is true of it, and always will be: a moderator's session and a superadmin's are
 * this, because one account is exactly one member (owner, 14.09.2026, PDL P21) and
 * administration has no member to be.
 */
function aSignedInAccount(role = 'competitor', account = 107): void {
  aServerAnswering({ role, account })
}

/**
 * A server holding a session for a MEMBER: the same answer with his own record in it.
 *
 * <p>Which is what `GET /api/me` really sends anybody the league has given a number, and
 * has sent since 20.09.2026. The portal read past it until 24.09.2026, so every real
 * member was the account above and met „Ovaj deo je za takmicare" on all eleven screens
 * of his own.
 *
 * <p><b>The account number is not the member number and is deliberately nothing like
 * it.</b> 107 is not a member of anything; `000001` is a row of the generated file with a
 * name on it. Read off the wrong one, a screen looks for member 107 and finds nobody, and
 * the two could not be told apart if the case let one number play both parts.
 */
function aSignedInMember(memberNumber = '000001', role = 'competitor', account = 107): void {
  /* With the seasons open for a report, which `MeApi.WhoIAm` carries for every account: the form for a
     result is drawn only where the server names one (PDL P9, 24.11.2026). */
  aServerAnswering({ role, account, member: { memberNumber }, seasonsOpenForAReport: [2027] })
}

function aServerAnswering(said: object): void {
  server = serverThat((path) => {
    if (path === '/api/me') {
      return new Response(JSON.stringify(said), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    /* Everything else off the disc, exactly as every other screen reads it - and
       since 21.09.2026 „everything else" has to say which else. A resource is under
       `/api` now too, so the line below used to hand a 404 to every list the shell
       asks for and left every screen in this file empty. The question is derived from
       the contract rather than written out (`test/serverAnswers.ts`). */
    return path.startsWith('/api') && !isResource(path) ? answeredWith(404) : null
  })
}

beforeEach(() => {
  forgetEveryCookie()
})

afterEach(() => {
  server?.stop()
  server = null
  forgetEveryCookie()
})

describe('the one door to „nobody is signed in"', () => {
  /**
   * The sentence eleven screens used to say for themselves.
   *
   * <p>A screen that draws `SignedOut` has decided by itself that nobody is signed in,
   * which is the very fault this work removed, and it is the only way that sentence can
   * reach a reader: `SignedOut` is what writes it. So the answer has to be one module,
   * and it has to be the one that is asked instead.
   */
  it('is named by exactly one module, and that module is the hook', () => {
    const { walked, naming } = modulesNaming('pages/member/SignedOut.tsx')

    expect(walked, 'the portal is still here').toBeGreaterThan(WHOLE_PORTAL)
    expect(naming).toEqual([HOOK])
  }, SLOW)

  /**
   * And the same for the third answer, which arrived with this work.
   *
   * <p>„Ovaj deo je za takmičare" is a permanent state rather than a moment on the way to
   * being a member (`memberScreen.tsx` carries the reasoning), so a screen deciding on it
   * by itself is the same fault one answer along: two homes for one fact.
   */
  it('has a twin for „you are not racing", named by the same one module', () => {
    const { walked, naming } = modulesNaming('pages/member/NotRacing.tsx')

    expect(walked, 'the portal is still here').toBeGreaterThan(WHOLE_PORTAL)
    expect(naming).toEqual([HOOK])
  }, SLOW)

  /**
   * And the same for the fourth, which arrived on 11.10.2026 and changed its form on 23.10.2026.
   *
   * <p>Somebody who registered and has not paid is SENT to the page he pays on INSTEAD of a screen
   * of a member's (owner, 22.10.2026, PDL „Član koji još nije platio: bez reči nalog, samo
   * Članarina"); until that day he was told „Ovaj deo se otvara kad članarina bude evidentirana". A
   * screen deciding on it by itself is the same fault once more - two homes for one fact, and the
   * second home is the one that would be wrong the day the first is mended. The two screens that DO
   * draw for him ask the hooks beside this one for a different answer (`useScreenForTheUnpaidToo`,
   * `useScreenForTheUnpaidOnly`), so they do not name this module either.
   */
  it('has a twin for „you are sent to the page you pay on", named by the same one module', () => {
    const { walked, naming } = modulesNaming('pages/member/SentToTheFee.tsx')

    expect(walked, 'the portal is still here').toBeGreaterThan(WHOLE_PORTAL)
    expect(naming).toEqual([HOOK])
  }, SLOW)

  /**
   * The floor under the table below, and it is what makes the walk every screen rather
   * than the ones somebody remembered.
   *
   * <p>Both ways round on purpose. A twelfth screen asking the question and having no row
   * fails here, which is the fault a list of five addresses hid; and a row whose module has
   * stopped asking fails here too, which is a row that has quietly begun measuring nothing.
   *
   * <p><b>Where this is wider than „a screen", said rather than left to be found.</b> What
   * is asked is „which modules NAME this one", so something taking only the `MemberScreen`
   * type off it would be counted and would be asked for a row it has no address for.
   * Nothing does today. The answer then is to give that module an address or to move the
   * type, never to teach this to skip a kind of import: `import type` and `import` are one
   * statement away from each other, and a reader that skipped one would hand back the hole
   * this exists to close.
   */
  it('has a row for every screen that asks the question, and no row for one that does not', () => {
    const { walked, naming } = modulesNaming(HOOK)

    expect(walked, 'the portal is still here').toBeGreaterThan(WHOLE_PORTAL)
    expect(naming.toSorted()).toEqual(WALKED.map((one) => one.screen).toSorted())
  }, SLOW)

  /**
   * The floor under the OTHER column, and it is the router that lays it.
   *
   * <p>Which module a row names is derived above. WHERE that module is hung was written out
   * by hand and had nothing under it, so a row was free to name the right module and point
   * at the address of a different screen on the very same list. That screen is then visited
   * by nothing on the portal while every case here goes on passing, which a review proved
   * twice: the swap alone left all twenty nine of them green, and with `Messages.tsx` given
   * a second door beside the hook the whole package of 2932 cases stayed green too.
   *
   * <p>A SECOND DOOR and not a screen naming `SignedOut` again, and the difference was
   * measured on 21.09.2026: a screen that names it is caught by the module graph above
   * whatever the address column says, so it proves nothing about this. The regression that
   * really hid behind a wrong address is one that names nothing new - it keeps the hook and
   * answers the third case itself - and with the address put right that one falls on the
   * walk, one case out of 2933.
   *
   * <p><b>What is asked, and of whom.</b> A module knows nothing about where it is hung, but
   * the router does: `matchRoutes` hands back the very element `routeObjects` serves at an
   * address. So the question is put to the router and answered BY IDENTITY - is the thing
   * drawn there one of the things this row's module exports - never by a name, because a
   * name is a spelling and spellings are what sink guards like this one.
   *
   * <p>Both halves fail loudly rather than quietly. A module the sweep does not hold exports
   * nothing, and an address the router does not serve draws {@link NOTHING}; either way the
   * row reports what is really there instead of its own module, so an accidentally narrowed
   * sweep cannot read as a clean portal.
   *
   * <p><b>Where this is narrower than it looks, said rather than left to be found.</b> It is
   * the LEAF the router serves that must be the row's module, so a row pointing at an
   * administrative address would fail here even if the screen behind the door were right:
   * what is hung there is the door (`routeObjects.tsx`). No screen of the member area is
   * behind one today, and the answer on the day one is would be to ask this for the door's
   * child, never to stop asking.
   */
  it('has the router hanging that very module at the address written beside it', async () => {
    const hung = await Promise.all(
      WALKED.map(async ({ screen: itsModule, at }) => {
        const load = MODULES[`/src/${itsModule}`]
        const element = matchRoutes(routeObjects, at)?.at(-1)?.route.element
        const drawn = isValidElement(element) ? element.type : NOTHING
        const exported = load === undefined ? [] : Object.values(await load())
        /* What IS there, for the row that is wrong. A component's name carries no slash and
           no suffix, so this can never spell one of the modules and pass by accident. */
        const instead = typeof drawn === 'function' ? drawn.name : String(drawn)

        return `${at} · ${exported.includes(drawn) ? itsModule : instead}`
      }),
    )

    expect(hung).toEqual(WALKED.map((one) => `${one.at} · ${one.screen}`))
  })
})

/**
 * The two things the member area says INSTEAD of itself, and the only two: nobody is signed in; the
 * account races for nobody. The third, „Ovaj deo se otvara kad članarina bude evidentirana", was said
 * to somebody who registered and has not paid until 23.10.2026 and is not any more: he is sent to the
 * page he pays on (PDL 22.10.2026), so the sentence is in {@link GONE_WITH_THE_SCREEN}, asked to be
 * nowhere.
 */
const REFUSALS = ['Za ovo treba prijava', 'Ovaj deo je za takmičare']

/** What he used to be told, and the words of the screen that told him. */
const GONE_WITH_THE_SCREEN = [
  'Ovaj deo se otvara kad članarina bude evidentirana',
  'Registrovao si se, ali članarina još nije evidentirana',
]

/**
 * The screen's own heading, once the server has answered who is asking.
 *
 * <p><b>WAITED FOR ON THE HEADER FIRST, and that is not tidiness.</b> A visit begins with
 * nobody signed in and `GET /api/me` answers a tick later, so „Za ovo treba prijava" is
 * really on screen for one render. Read without this wait, every case below finds that
 * heading and reports the increment as undone - measured 24.09.2026, all eleven failed on
 * the sentence they exist to prove is gone. The sibling `describe` carries the same wait
 * and the same reason.
 *
 * <p>The account menu is the header saying it knows somebody is signed in, which is the
 * very question the screen behind it is being asked, and the two are written in one pass:
 * `SignIn` and `useTheServersSession` both set the role and the session together.
 */
async function theHeadingOnceTheAnswerHasArrived(): Promise<HTMLElement> {
  /* The button behind the picture, under either name: somebody who has not paid is given one without
     the word „nalog" (`shell.openMyMenu`, PDL 22.10.2026). */
  expect(await screen.findByRole('button', { name: /^Otvori (nalog|moj meni)$/ })).toBeVisible()

  /* AND THEN WAITED FOR AGAIN, because the answer and the screen are two arrivals and
     not one. The menu appearing says the session knows who is asking; the screen behind
     it may still be fetching the lists it draws from and carry no heading at all for a
     tick. Measured 24.09.2026: three of the eleven were in that state at this line.

     Sound to wait rather than read, and the reason is not patience: once the session
     names a member, `useMemberScreen` answers the same thing for the rest of the visit,
     so no refusal can appear AFTER this point. What is waited for can only be the
     screen's own heading. */
  return screen.findByRole('heading', { level: 1 })
}

describe('every screen of the member area, to a MEMBER the server has signed in', () => {
  /**
   * THE INCREMENT OF 24.09.2026, MEASURED ON EVERY ONE OF THE ELEVEN AND NOT ON ONE.
   *
   * <p>Owner, that day: „Trenutno ne mogu cak ni svojim profilom da se igram, podesavam,
   * prilozim slika." All three of those are addresses on this list and all three drew
   * „Ovaj deo je za takmicare", and so did the other eight: the session took no member
   * number off `GET /api/me`, so `useMemberScreen` had nobody to name.
   *
   * <p><b>Why the whole list rather than his profile.</b> One fact is read in one place
   * and every screen of the area hangs off it, so a case about one of them would measure
   * the hook and report it as a screen. The list is the module graph's (above), which is
   * what makes „every screen" mean every screen rather than the ones somebody remembered.
   *
   * <p><b>What is asserted, and why it is not the heading each screen really draws.</b>
   * That there IS a level one heading and that it is neither refusal. Named headings
   * would be a table about eleven screens, and this is one fact about one hook: the
   * screens have their own cases. „Not a refusal" alone would be satisfied by a screen
   * that draws nothing at all, which is a worse fault reported as none - `findByRole`
   * requires the heading to be there, so both halves have to hold.
   */
  it.each(WALKED)('draws $at rather than one of the refusals', async ({ at }) => {
    aSignedInMember()
    /* A VISITOR AND NO MEMBER NUMBER HANDED IN, which is a browser that has touched no
       development control and a case that cannot pass on the prop: the only thing that
       makes this a member is the answer above. */
    renderAt(at, 'visitor', null)

    expect(REFUSALS).not.toContain((await theHeadingOnceTheAnswerHasArrived()).textContent)
  })

  /**
   * AND IT IS HIS SCREEN, WHICH IS A SECOND QUESTION AND THE ONE THE NUMBER ANSWERS.
   *
   * <p>Every case above is satisfied by a member area that draws SOMEBODY. What says the
   * portal read the member number and not the account number is a name, and only one of
   * the two facts in the answer leads to one: `000001` is a row of the generated file
   * called Vladan Đurišić, and 107 is a number no member has.
   */
  it('names the member off the answer, and never the account beside him', async () => {
    aSignedInMember()
    renderAt('/sr/moj-profil', 'visitor', null)

    expect(await screen.findByRole('heading', { level: 1, name: 'Vladan Đurišić' })).toBeVisible()
  })

  /**
   * AND THE NUMBER IS THE ONE THE ANSWER CARRIES, not the first member the portal can
   * find.
   *
   * <p>The case above is read against a file whose first row is that same member, so „the
   * answer's number" and „whoever comes first" are one string there and it tells them
   * apart nowhere. A second member, named by the answer and not first in anything, is the
   * only thing that does.
   */
  it('names the member the answer carries, and not the first one on the list', async () => {
    aSignedInMember('000009')
    renderAt('/sr/moj-profil', 'visitor', null)

    const drawn = await theHeadingOnceTheAnswerHasArrived()

    expect(drawn.textContent).not.toBe('Vladan Đurišić')
    expect(REFUSALS).not.toContain(drawn.textContent)
  })
})

/**
 * THE ONE SCREEN OF THE ELEVEN THAT IS DRAWN TO AN ACCOUNT WITH NO COMPETITOR RECORD, since
 * 17.10.2026, and it is the settings.
 *
 * <p>PDL, the answers of 17.10.2026 on the language of the mail (chosen by the owner between offered
 * outcomes; the sentence is the record's and not his own words): „Jezik pošte sme da promeni svako ko
 * ima nalog [...] jer je to podešavanje naloga a ne takmičarsko pravo." A setting of the ACCOUNT is
 * the only thing on the member area that does not belong to a competitor, and the settings screen is
 * the only one that holds one (`useScreenForEveryAccount`). The other ten still tell such an account
 * „Ovaj deo je za takmičare", and the case below walks exactly those, so the exception is a name
 * written here and not a screen quietly dropped from the walk.
 */
const THE_SCREEN_AN_ACCOUNT_WITH_NO_RECORD_IS_DRAWN = 'pages/member/Settings.tsx'

const REFUSED_TO_AN_ACCOUNT_WITH_NO_RECORD = WALKED.filter(
  (one) => one.screen !== THE_SCREEN_AN_ACCOUNT_WITH_NO_RECORD_IS_DRAWN,
)

describe('every screen of the member area, to somebody the server has signed in', () => {
  it('refuses all but one of them to an account with no record, and draws that one', () => {
    /* The floor under the walk below: the exception is one screen, it is a row of the list, and the
       others are what is walked. A second screen dropped from the walk would move both. */
    expect(WALKED.map((one) => one.screen)).toContain(THE_SCREEN_AN_ACCOUNT_WITH_NO_RECORD_IS_DRAWN)
    expect(REFUSED_TO_AN_ACCOUNT_WITH_NO_RECORD).toHaveLength(WALKED.length - 1)
    expect(REFUSED_TO_AN_ACCOUNT_WITH_NO_RECORD).toHaveLength(13)
  })

  it.each(REFUSED_TO_AN_ACCOUNT_WITH_NO_RECORD)('does not send $at back to the sign in', async ({ at }) => {
    aSignedInAccount()
    /* A visitor and no member number, which is a browser that has touched no
       development control: the only thing that makes this a session is the answer
       above. */
    renderAt(at, 'visitor', null)

    /* WAITED FOR ON THE HEADER FIRST, and that is not tidiness. A visit begins with
       nobody signed in and the answer arrives a tick later, so the sign in really is on
       screen for one render. The account menu is the header saying it knows somebody is
       signed in, which is exactly the question the screen below is supposed to be asking
       too. */
    expect(await screen.findByRole('button', { name: 'Otvori nalog' })).toBeVisible()

    /* NAMED RATHER THAN DENIED. „Not the sign in" is satisfied by a screen that draws
       nothing at all, which is a worse fault reported as none; this is the one thing such
       a reader is to be told, and the address is in it only to say which screen said it. */
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' }),
    ).toBeVisible()
  })

  it.each(['competitor', 'moderator', 'superadmin'])(
    'draws the settings to a %s account with no record, and neither refusal nor the sign in',
    async (role) => {
      /* With the language of its mail in the answer, which `MeApi.WhoIAm` always carries: the panel
         is drawn from it, and an answer without it is the panel's own „Podaci se ne mogu učitati.". */
      aServerAnswering({ role, account: 11, mailLanguage: 'sr' })
      renderAt('/sr/podesavanja', 'visitor', null)

      /* Named, and not „is none of the refusals": that is satisfied by a screen that draws a
         different heading, and the screen's own is what proves the settings were reached. */
      expect((await theHeadingOnceTheAnswerHasArrived()).textContent).toBe('Podešavanja')
      expect(await screen.findByRole('group', { name: 'Jezik pošte' })).toBeVisible()
    },
    SLOW,
  )

  it.each(WALKED)('still sends $at to the sign in when nobody is signed in at all', async ({ at }) => {
    /* THE OTHER HALF OF THE SAME AXIS. Read alone, the case above is satisfied by a
       member area that lets everybody in, which is a worse fault than the one it
       measures, and by a screen that answers a visitor with nothing at all.

       WHAT IT COULD NOT TELL APART until 10.10.2026, said rather than left to be found: a
       session the server refused and one it had not answered yet were the same state, because
       `signedIn` is null in both and the hook answered them the same. They are two since then
       (`describe` „while the server has not said who is asking", below): the one that has not
       answered draws the portal's indicator, and the 401 below is what ends that wait. */
    server = serverThat((one) => (one.startsWith('/api') ? answeredWith(401) : null))
    renderAt(at, 'visitor', null)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Za ovo treba prijava' }),
    ).toBeVisible()
  })
})

describe('what a signed in account with no competitor record is told', () => {
  it('is that this part is for competitors, and not that nobody is signed in', async () => {
    aSignedInAccount()
    renderAt('/sr/moj-profil', 'visitor', null)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' }),
    ).toBeVisible()
    expect(
      screen.getByText(
        'Ovaj nalog nema takmičarski profil.',
      ),
    ).toBeVisible()
    /* The way onward is the front page and not the sign in: whoever reads this is signed
       in already, and offering them the form is the portal arguing with them. Read
       inside the screen rather than on the page, because the sign of the league in the
       header is a way to the front page as well. */
    const mine = within(screen.getByRole('main'))

    expect(mine.getByRole('link', { name: 'Naslovna strana' })).toHaveAttribute('href', '/sr')
    expect(mine.queryByRole('link', { name: 'Prijava' })).not.toBeInTheDocument()
  })

  it('is the same for a moderator, who by decision has no competitor record at all', async () => {
    /* Not a different sentence and not a different screen. „Jedan nalog je tacno jedan
       clan" (owner, 14.09.2026, PDL P21), and administration is nobody's member. */
    aSignedInAccount('moderator', 11)
    renderAt('/sr/moja-clanarina', 'visitor', null)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' }),
    ).toBeVisible()
  })
})

describe('the member number the screens read', () => {
  /**
   * THE SOURCE AND NOT THE OUTCOME. Both facts below say „somebody is signed in", and a
   * screen reading either one draws something rather than the sign in. What tells them
   * apart is WHOSE screen is drawn: only the member number names a person in the file of
   * members, and only one of the two homes carries it.
   */
  it('is taken from the answer even when a number is handed in beside it', async () => {
    /* **THE MUTATION THIS EXISTS FOR IS THE COMFORTABLE VERSION OF THE 24.09.2026
       CHANGE**, and it is comfortable because it looks careful: write the member number
       only when the answer really carries one, so that nothing can be cleared. It is
       wrong on the road where the answer is asked twice in a visit - `SignIn` can be
       walked back to and used by somebody else - and a moderator signing in after a
       member would keep the member's number and be handed his profile, his messages and
       his settings, with the header naming the moderator.

       Here the server says the account races for nobody and a number is handed in
       beside it. Written the careful way, the number survives and this screen draws
       Vladan Đurišić to somebody the server has just said is not him.

       And since 16.11.2026 this address leads a member on to his profile (owner, PDL P11, „Moj
       profil vodi na javnu adresu člana”), so the number handed in must not move him there either
       before the answer has taken it away: a move is made once and stays made. Read off the address
       as well as off the heading, and the wait is given half of the case, so a screen that went to
       Vladan's profile ends the case with these words and not with its clock (CLAUDE.md section 25). */
    aSignedInAccount()
    const { router } = renderAt('/sr/moj-profil', 'competitor', '000001')

    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Ovaj deo je za takmičare' },
        { timeout: SLOW / 2 },
      ),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/sr/moj-profil')
  }, SLOW)

  /**
   * AND A RECORD WITH NO NUMBER IN IT IS NOT A MEMBER, which is a state of the server's
   * making rather than of this portal's - and since 11.10.2026 it is not nobody either.
   *
   * <p>ADL A44, owner 11.09.2026: „Osoba je `competitor` od registracije, a clan postaje
   * kad dobije broj", so `MeApi.MyOwnRecord` leaves `memberNumber` out for somebody who
   * has registered and has not been given one. Read as „the record is here, so he is a
   * member", such a person is signed in as the member number `undefined`.
   *
   * <p><b>This case said until 11.10.2026 that he is told „Ovaj deo je za takmicare", and
   * called it a boundary rather than a decision.</b> It was neither: it was a sentence false
   * of him, because his account HAS a record and what it lacks is a number, and the owner
   * has since decided what he may do (PDL P8, the entry „Šta sme neplaćen član"). He was told
   * that the part opens when his fee is recorded until 23.10.2026, and is sent to the page he pays
   * on since (PDL 22.10.2026); the walk below measures it on every address.
   *
   * <p><b>The record is deliberately a poor one</b> - a basis and nothing else - because what
   * says „there is a record" is the presence of the object and not of any field in it
   * (`session/theServer.ts`, `hasARecord`). A reader that asked for a country, or a season, would
   * take this for an account that races for nobody.
   */
  it(
    'is missing rather than invented when the record carries no number',
    async () => {
      aServerAnswering({ role: 'competitor', account: 107, member: { membershipBasis: 'payment' } })
      const { router } = renderAt('/sr/moj-profil', 'visitor', null)

      /* The wait is given half of the time the case has, which is the arrangement of the cases
         below this one in the file for the new states (`waitsForHalfOfACase`); this case is older
         than that and was reworded, so it carries the half itself. */
      /* Asked of the address and not of a heading: a record this poor draws „Tvoji podaci o članstvu
         nisu stigli" on the page he is sent to, which is that page's business and not this case's. */
      await waitFor(() => expect(router.state.location.pathname).toBe('/sr/moja-clanarina'), {
        timeout: SLOW / 2,
      })
      expect(
        screen.queryByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' }),
      ).not.toBeInTheDocument()
    },
    SLOW,
  )

  it('is missing rather than guessed at when only the account is there', async () => {
    /* The same two facts with the member number taken away, which is the only difference
       between this case and the one above. */
    aSignedInAccount()
    renderAt('/sr/moj-profil', 'competitor', null)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ovaj deo je za takmičare' }),
    ).toBeVisible()
  })
})

/**
 * EVERY WAIT OF THE CASES THAT FOLLOW IS GIVEN HALF OF THE TIME A CASE HAS, so that a wait which
 * never succeeds ends the case with the assertion's own words and not with the case's clock
 * (`pages/admin/saveWhileSaving.test.tsx` found the arrangement for itself).
 *
 * <p>Called from inside a `describe` and not once for the file, because the cases above are older
 * than this and wait for the whole of a case, and halving their waits is not this change's to
 * decide. The value the wait had is put back after each case, whatever it was.
 */
function waitsForHalfOfACase(): void {
  let before = SLOW

  beforeEach(() => {
    before = getConfig().asyncUtilTimeout
    configure({ asyncUtilTimeout: SLOW / 2 })
  })

  afterEach(() => {
    configure({ asyncUtilTimeout: before })
  })
}

describe('every screen of the member area, to somebody who has registered and has not paid', () => {
  waitsForHalfOfACase()

  /**
   * THE TWO SCREENS THAT ARE DRAWN FOR HIM, and what each calls itself.
   *
   * <p>PDL 22.10.2026, „Član koji još nije platio: bez reči nalog, samo Članarina": „Neka ima u
   * navigaciji stranu Moji Podaci dok nije odobren koja je iznad Moja Članarina", and „Sve opcije koje
   * mu nisu dostupne privremeno (dakle sve osim Članarine) ne treba da mu uopšte budu dostupne [...]
   * Kad kažem dostupne, mislim vidljive niti deep linkom dostupne." (the owner's words), with the
   * address answered by the page he pays on (chosen by the owner between offered outcomes with the
   * recommendation). Paying and choosing a category are „Moja članarina", and his data are „Moji
   * podaci". The settings were drawn to him until 23.10.2026 and are not any more.
   *
   * <p><b>Written by hand, and held on both sides.</b> The walk below is derived from `WALKED`,
   * which has a floor of its own (the module graph and the router, above), and the case right
   * after this names both of these in it, so a rename on either side fails there and not by
   * quietly leaving a screen unwalked.
   */
  const HIS_OWN = [
    { screen: 'pages/member/Membership.tsx', heading: 'Moja članarina' },
    { screen: 'pages/member/MyData.tsx', heading: 'Moji podaci' },
  ]

  const THE_TWO = WALKED.flatMap((one) => {
    const his = HIS_OWN.find((own) => own.screen === one.screen)

    return his === undefined ? [] : [{ ...one, heading: his.heading }]
  })

  const THE_OTHER_TWELVE = WALKED.filter((one) => !HIS_OWN.some((own) => own.screen === one.screen))

  it('walks the two that are drawn for him and the twelve that are not, and nothing else', () => {
    expect(THE_TWO.map((one) => one.screen).toSorted()).toEqual(
      HIS_OWN.map((own) => own.screen).toSorted(),
    )
    expect(THE_OTHER_TWELVE).toHaveLength(WALKED.length - HIS_OWN.length)
    expect(THE_OTHER_TWELVE).toHaveLength(12)
  })

  it('ends a wait that never succeeds in an assertion and not in its own clock', () => {
    /* The floor under `waitsForHalfOfACase`, asked of the number that decides: without it a wait
       and the case that is waiting for it are both `SLOW`, and the clock of the case ends it. */
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })

  it.each(THE_TWO)(
    'draws its own page at $at, and does not send him away',
    async ({ at, heading }) => {
      aServerAnswering({ role: 'competitor', account: 107, member: aNeverPaidRecord })
      const { router } = renderAt(at, 'visitor', null)

      expect((await theHeadingOnceTheAnswerHasArrived()).textContent).toBe(heading)
      expect(router.state.location.pathname).toBe(at)
    },
    SLOW,
  )

  it.each(THE_OTHER_TWELVE)(
    'sends him from $at to the page he pays on, and says nothing of the page he was sent from',
    async ({ at }) => {
      aServerAnswering({ role: 'competitor', account: 107, member: aNeverPaidRecord })
      const { router } = renderAt(at, 'visitor', null)

      expect((await theHeadingOnceTheAnswerHasArrived()).textContent).toBe('Moja članarina')

      /* WHERE HE ENDED UP, asked of the router and not of the heading: a heading says what is drawn and
         the address says where he is. And replaced rather than pushed, so Back does not land on the
         address that sends him on again. */
      expect(router.state.location.pathname).toBe('/sr/moja-clanarina')
      expect(router.state.historyAction).toBe('REPLACE')

      /* The sentence he used to be told, and the screen it stood on: nothing on the page he lands on
         says another page exists. */
      for (const gone of GONE_WITH_THE_SCREEN) {
        expect(screen.queryByText(gone)).not.toBeInTheDocument()
      }
    },
    SLOW,
  )
})

describe('every screen of the member area, to a member whose fee has lapsed', () => {
  waitsForHalfOfACase()

  /**
   * HE HAS A NUMBER, SO HE IS A MEMBER, and the flag on the answer is what the settings read and
   * nothing else on the portal does (PDL P8, the addition of 11.10.2026).
   *
   * <p>The mutation this exists for is deciding „has not paid" by the flag alone: both people are
   * not active, and only the number parts them. Read that way, this man would be told on nine
   * screens that the part opens when his fee is recorded, which is a sentence for somebody who has
   * none. The answer carries the number and a plain no, and nothing else, because that is the
   * smallest answer that can tell the two apart.
   */
  it('ends a wait that never succeeds in an assertion and not in its own clock', () => {
    /* The floor under `waitsForHalfOfACase`, asked here as well as above because the call is made
       once in each `describe` and one of the two could be taken out alone. */
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })

  /**
   * THE SCREENS THAT SEND HIM ON, written by hand and held on both sides like the two of somebody who has not paid: his
   * data (PDL 07.11.2026), and the screens of what the server takes from a member whose fee stands alone - a result, a
   * rating, the inbox and the team (PDL 19.09.2026, „samo strani za obnovu clanarine"), and the list of his results (PDL
   * 26.12.2026, „Zatvori i nju"). THE CALENDAR IN HIS TELEPHONE IS NOT ONE OF THEM: the page stays his and tells him the
   * calendar is empty until he renews, with the way to „Moja članarina" (the drawing approved on 25.12.2026).
   */
  const SENT_ON = [
    'pages/event/RateEvent.tsx',
    'pages/event/ReportResult.tsx',
    'pages/member/EditTeam.tsx',
    'pages/member/GoogleCalendar.tsx',
    'pages/member/MessageDetail.tsx',
    'pages/member/Messages.tsx',
    'pages/member/ProposeTeam.tsx',
    'pages/member/MyData.tsx',
    'pages/member/MyResults.tsx',
    'pages/member/NewResult.tsx',
  ]
  const lapsed = () =>
    aServerAnswering({
      role: 'competitor',
      account: 107,
      member: { memberNumber: '000032', active: false },
      seasonsOpenForAReport: [2027],
    })

  it('walks the ten that send him on and the rest that do not', () => {
    expect(WALKED.filter((one) => SENT_ON.includes(one.screen))).toHaveLength(SENT_ON.length)
    expect(WALKED.length - SENT_ON.length).toBe(4)
  })

  it.each(WALKED.filter((one) => !SENT_ON.includes(one.screen)))(
    'draws $at rather than one of the refusals',
    async ({ at }) => {
      lapsed()
      const { router } = renderAt(at, 'visitor', null)

      expect(REFUSALS).not.toContain((await theHeadingOnceTheAnswerHasArrived()).textContent)
      /* And is not sent on to the page he renews on, unless it is that page he opened. */
      expect(router.state.location.pathname === '/sr/moja-clanarina').toBe(at === '/sr/moja-clanarina')
    },
    SLOW,
  )

  it.each([
    ...WALKED.filter((one) => SENT_ON.includes(one.screen)),
    /* The same form at the addresses that name what it is to change or send again. */
    { screen: 'pages/member/NewResult.tsx', at: '/sr/rezultat/novi?ispravka=22' },
    { screen: 'pages/member/NewResult.tsx', at: '/sr/rezultat/novi?ponovo=40' },
  ])(
    'sends him from $at to the page he renews on',
    async ({ at }) => {
      lapsed()
      const { router } = renderAt(at, 'visitor', null)

      await waitFor(() => expect(router.state.location.pathname).toBe('/sr/moja-clanarina'))
      expect(router.state.historyAction).toBe('REPLACE')
    },
    SLOW,
  )

  /* WHOEVER ELSE HE IS, HE IS A MEMBER WHOSE FEE HAS LAPSED (PDL 16.10.2026, „je istekao clan"), and in the other language
     he lands on the page of that language. */
  it.each([
    ['moderator', 'sr'],
    ['superadmin', 'sr'],
    ['competitor', 'en'],
  ])('sends a lapsed %s on from the inbox, the team forms and his results, in %s', async (role, locale) => {
    for (const at of ['poruke', 'poruke/41', 'novi-tim', 'tim/dunavski-trkaci/izmena', 'moji-rezultati']) {
      aServerAnswering({ role, account: 107, rights: [], member: { memberNumber: '000032', active: false } })
      const { router, unmount } = renderAt(`/${locale}/${at}`, 'visitor', null)

      await waitFor(() => expect(router.state.location.pathname).toBe(`/${locale}/moja-clanarina`))
      expect(router.state.historyAction).toBe('REPLACE')
      unmount()
      server?.stop()
      server = null
      clearResourceCache()
    }
  }, SLOW)

  /* An account with no record has no fee to renew: the same forms go on telling it what every screen of a member does. */
  it.each(WALKED.filter((one) => SENT_ON.includes(one.screen)))(
    'keeps an account with no record on $at',
    async ({ at }) => {
      aSignedInAccount('superadmin')
      const { router } = renderAt(at, 'visitor', null)

      expect((await theHeadingOnceTheAnswerHasArrived()).textContent).toBe('Ovaj deo je za takmičare')
      expect(router.state.location.pathname).toBe(at)
    },
    SLOW,
  )
})

/**
 * A `GET /api/me` that has not come back, with the two ways it can end for somebody nobody
 * signed in: a 401 and a network that is gone.
 *
 * <p>The rule for everything else is the one `aServerAnswering` keeps (the disc for a resource,
 * a 404 for anything else under `/api`), so a screen is waiting for ONE answer and not for all
 * of them.
 */
function aMeStillOnItsWay(): { says401: () => void; goesDown: () => void } {
  let deliver: (answer: Response) => void = () => undefined
  let fail: (why: unknown) => void = () => undefined
  const waiting = new Promise<Response>((resolve, reject) => {
    deliver = resolve
    fail = reject
  })

  server = serverThat((path) => {
    if (path === '/api/me') {
      return waiting
    }

    return path.startsWith('/api') && !isResource(path) ? answeredWith(404) : null
  })

  return { says401: () => deliver(answeredWith(401)), goesDown: () => fail(new TypeError('Failed to fetch')) }
}

/** The portal's own indicator for a whole screen, which is `Loader` and says one word. */
function theScreenIsWaiting(): HTMLElement[] {
  return screen.queryAllByRole('status').filter((one) => one.textContent === 'Učitavanje')
}

describe('while the server has not said who is asking', () => {
  waitsForHalfOfACase()

  /* SHORTER STILL than half of a case: ten seconds is the bound after which the portal stops waiting by
     itself (`HOW_LONG_THE_DOOR_WAITS`), so a screen that waits for ever for the wrong reason was let go by
     the bound and a wait of the same ten seconds saw the sign in arrive and passed. Measured on the first
     series of mutations of this work (`session/beforeTheServerHasSaid.test.tsx` says the rest). */
  beforeEach(() => {
    configure({ asyncUtilTimeout: HOW_LONG_THE_DOOR_WAITS / 2 })
  })

  /**
   * THE ELEVEN SCREENS SAY NOTHING ABOUT THE READER UNTIL THE SERVER HAS SAID WHO HE IS (owner,
   * 10.10.2026, chosen between offered outcomes; PDL, P26 of the answers of that day, the first
   * of the three parts: „Jedanaest članskih ekrana pokazuje „Učitavanje" umesto „Za ovo treba
   * prijava" dok odgovor ne stigne"; the record's sentence and not his own words).
   *
   * <p>Walked over the same list as every other `describe` here, which is what keeps „eleven" the
   * number of the screens that ask the question and not the number somebody wrote down. What is
   * asked is three things at once and none of them alone: the indicator IS there, none of the
   * three refusals is, and when the answer comes back saying nobody is signed in the sentence a
   * visitor has always been told IS (so the wait ends on an answer and is not a screen that waits
   * for ever, which is what „the session names nobody" read as a wait would be).
   */
  it.each(WALKED)(
    'draws the indicator at $at and no refusal, and tells a visitor the sign in once he is one',
    async ({ at }) => {
      const me = aMeStillOnItsWay()
      renderAt(at, 'visitor', null)

      await waitFor(() => expect(theScreenIsWaiting().length).toBeGreaterThan(0))
      for (const refusal of REFUSALS) {
        expect(screen.queryByRole('heading', { level: 1, name: refusal })).toBeNull()
      }

      me.says401()

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Za ovo treba prijava' }),
      ).toBeVisible()
    },
    SLOW,
  )

  /**
   * AND A NETWORK THAT IS GONE ENDS IT THE SAME WAY (owner, 10.10.2026, „pad mreže isto kao
   * posetiocu"). The request throws and never answers, which is the one outcome that is neither a
   * 401 nor a body, and the screen must not stand on the indicator for it.
   */
  it.each(WALKED)(
    'tells a visitor the sign in at $at when the network is gone',
    async ({ at }) => {
      const me = aMeStillOnItsWay()
      renderAt(at, 'visitor', null)

      await waitFor(() => expect(theScreenIsWaiting().length).toBeGreaterThan(0))
      me.goesDown()

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Za ovo treba prijava' }),
      ).toBeVisible()
    },
    SLOW,
  )
})
