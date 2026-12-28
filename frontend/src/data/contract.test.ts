import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clearResourceCache, loadResource, RESOURCE_NAMES } from './client'
import { myOwnRecordFromMe, whoIAm } from '../test/theAnswer'
import { countriesByName, placesLike, plainly, type Place } from './places'
import { componentsOf } from '../test/javaRecords'
import { bare, sources, WHOLE_PORTAL } from '../test/sources'

/* Two rules that say something the code cannot say for itself, and that have
 * each been broken once without anything noticing.
 */

const SRC = join(process.cwd(), 'src')

describe('the list of resources', () => {
  it('is the nineteen names the backend has to answer for', () => {
    /* ADL A7 calls this a contract: whoever adds a twelfth resource adds it to
       the contract on the same day. Nothing was holding it, so the list could
       have grown or shrunk in silence, and the sentence in the log that says it
       is closed would have gone on saying so.

       Ten until 07.08.2026, when comments a moderator has published became a
       record of their own (owner, 06.08.2026). They arrive through the queue and
       do not live in it: the queue holds what is waiting, and a screen reading a
       published comment out of it would have to decide all over again what
       counts as decided.

       Eleven until 10.08.2026, when the codebook of the world's towns arrived:
       the event form offers a town from the second letter typed, and the
       codebook is 1300 KB that no screen but that one asks for (owner,
       10.08.2026).

       Thirteen since 11.08.2026, when a member could say they are going to a
       race: who is going is written by members and read by members, and an
       event is written by administration, so it is not a list on the event.

       Fifteen since 26.09.2026, when the price list became something the portal READS
       rather than something it ships. It is the one name here that was ANSWERED before it
       was ever asked for: `/api/pricing` has served `price_row` since the codebooks went
       in, and all three screens that quote a price read a constant compiled into the
       bundle instead. So an administrator who changed a price through
       `PUT /api/pricing/{key}` changed what the next member was CHARGED and none of what
       he was SHOWN - the public table under the article „Cena i rokovi", his own „Moja članarina", and the IPS
       QR code he scans to pay.

       Sixteen since 27.09.2026, when the screen of payments stopped being a queue. Owner,
       PDL section 15: „Reda za verifikaciju uplate NEMA i ne uvodi se." `'payments'` was
       read out of the `verification` resource, where nothing has ever written it - five
       places write that table and not one writes that word - so the rows the screen drew
       came from a fixture and the tab has always been empty in reality. It is a DERIVED
       list now: whoever holds no membership for the season being paid for, worked out on
       every read. It is also the second name here that was answered before it was ever
       asked for, `/api/payments` having served this since PR 393. */
    /* AND IT WENT WITH ITS SCREEN in phase 5d of „Takmičari” (21.12.2026), as `members` did: both lists are rows of
       `roster` now, and no screen asks for either. */
    /* Seventeen since 27.09.2026, when the inbox stopped living in the browser. It is the
       THIRD name here answered long before it was ever asked for, and the only one whose
       absence the owner felt himself: he refused a photograph with a reason, the message
       arrived, he signed out and in, and it was gone. Seven places in six classes write into
       `message` on the server and the decision he took is one of them
       (`VerificationWriteApi.tell`), so the row was always kept; what the three screens drew
       was the browser's own copy, held in `useState`, which dies with the component. */
    expect([...RESOURCE_NAMES]).toEqual([
      'attendance',
      'ducats',
      'comments',
      'competitors',
      'events',
      /* Twenty-two since 05.11.2026: the seasons the freeze has written down (`FrozenSeasonApi`), so a
         screen reads the snapshot of a season on it and the live answers for every other one. */
      'frozen-seasons',
      'inbox',
      'leagues',
      /* Eighteen since 28.09.2026, with the screen that answers a team's invitation. It is
         the FOURTH name here answered long before it was ever asked for, and the FIRST whose
         name carries a slash - `addressOf` builds `/api/<name>` and the route really is
         declared at `/api/me/applications`, which the case below reads out of the Java
         source rather than taking on trust. What it buys is the half `GET /api/inbox` cannot
         say: that answer carries `teamInvitationId` and no team at all, while
         `PUT /api/teams/{id}/invitations/{invitation}` needs both, so until this name a
         member could be sent an invitation through the portal and had no way on the portal
         to answer it. It is also the SECOND name a hook drops from the cache when the caller
         changes, after `inbox`, for the same reason (`data/useResource.ts`,
         `theWaitingNowBelongsTo`); `competitors` and `teams` depend on the caller as well and
         are dropped by the session (`session/theCachesFollowTheReader.ts`). */
      'me/applications',
      /* Nineteen since 10.10.2026, with „Moji rezultati" read off the server (R2 of the results
         flows): the asker's own runs that nobody has counted, declared at
         `/api/me/result-submissions` (`MyResultSubmissionsApi`). The FIRST name here with a
         hyphen in it, which `test/setup.ts` had to be told about, and the THIRD a hook drops
         when the caller changes (`theSubmissionsNowBelongTo`). */
      'me/result-submissions',
      'moderators',
      /* Twenty-eight since 23.12.2026, with the written pages edited in the portal: the days a page last changed and changes
         next, read by the pages themselves (`PageApi`), and the pages in brief for the table of the administration. */
      'page-days',
      'pages',
      'pages/standing',
      'pairs',
      /* Thirty-five since the same day, with the block „Zdravlje sistema” of the panel (`PanelHealthApi`). */
      'panel/health',
      /* Thirty-one since 27.12.2026, with the panel of the administration: the season on sale in numbers (`PanelSeasonApi`),
         answered to the administrator alone. */
      'panel/season',
      /* Thirty-four since the same day, with the letters counted day by day (`PanelMailApi`). */
      'panel/mail',
      /* Thirty-three since the same day, with the notes of the administration about a competitor (`CompetitorNotesApi`), answered to
         the administrator alone: the last three on the panel, and how many there are about whom, for the mark in the row. */
      'panel/notes',
      'places',
      'pricing',
      /* Twenty-nine since 23.12.2026, with the screen „Cenovnik” of the administration: the price list together with whom a
         change of it would touch, in numbers (`PriceEffectApi`). */
      'pricing/standing',
      'races',
      'results',
      /* Twenty-one since 19.10.2026, with the league's own entry of results on the event page: the
         members a moderator who checks results may pick (`ResultsByTheLeagueApi.runners`), declared
         at `/api/results/runners`. The first name with a slash under a name that is itself a
         resource, which `test/setup.ts` answers off `mock/results/runners.json`. */
      'results/runners',
      /* Twenty-six since 19.12.2026, with the screen „Takmičari” of the administration (`RosterApi`): one row per
         competitor, each column served only where the reader's rights open it. */
      'roster',
      'roster/notes',
      /* Twenty-five since 24.11.2026, with the sponsors entered in the administration (PDL, „Strana za
         upravljanje sponzorima"): the front page's sponsor of the day and strip at `/api/sponsors`
         (`SponsorApi`), asked in the reader's language as `pages` is, and the administration's list at
         `/api/sponsors/all` (`SponsorWriteApi.all`), a slash under a name that is itself a resource, the
         shape `results/runners` has above. */
      'sponsors',
      'sponsors/all',
      'teams',
      /* Twenty-three since 14.11.2026, with the profile and „Moji rezultati" showing the races the league
         does not score (PDL, „Ostale discipline kao lična evidencija"): the same row as `results`, with
         0 points, declared at `/api/unscored-results`. `/api/results` serves only the scored ones. */
      'unscored-results',
      'verification',
    ])
  })

  it('is answered by a route on the backend for every one of them', () => {
    /* The other half: a name in the contract nothing answers for is a screen that
       fails on a request nobody can serve.

       Until 20.09.2026 this asked for a file under `public/mock` instead. That
       question was the right one while the files were the only thing there was,
       and it dies the day they stop being: a name with a file and no route reads
       as kept, and a name with a route and no file reads as broken. Both are
       backwards now. The backend is what has to answer for the contract, so the
       backend is what is asked.

       Whole addresses, never a prefix. `/api/events/{id}` is a different address
       from `/api/events`, and a comparison that let the first stand for the second
       would report a resource as served by a route that answers about one row. */
    expect(RESOURCE_NAMES.filter((name) => !readRoutes().has(`/api/${name}`))).toEqual([])
  })

  it('reads the backend, so the line above is looking at something', () => {
    /* The floor, and it is derived rather than written down: the backend answers
       reads at more addresses than the contract names, so a sweep that has stopped
       recognising the annotation - moved folder, reformatted across two lines,
       renamed verb - collapses to a number under this one and says so, instead of
       passing over nothing.

       A sweep that reads no file at all fails the line above as well, because an
       empty set matches no name; this one catches the quieter half, where the form
       still matches often enough to cover the fourteen and nothing else.

       **Where this stops, said rather than left to be found.** It reads the
       annotation as it is written, which is the one thing a guard on this side of
       the repo can do: there is no Java compiler in this run to ask instead, and
       the routes are gathered the same way `btl-produkt/odluke-za-resurs.py`
       gathers them. So it holds that an address is DECLARED, never that the answer
       at it has the shape the screens read.

       **That second half was a real gap when this was written and has a guard of
       its own since the same day:** `data/servedShape.test.ts` writes the answer
       down as it came off the wire and hands it to the very types the screens read
       it through. The fields it named as missing were decided one by one over the
       two days after, and `BASE` moved to `/api` on 21.09.2026 - see the head of
       `data/client.ts`. */
    const routes = readRoutes()

    expect(routes.size).toBeGreaterThan(RESOURCE_NAMES.length)
  })

  it('is what the portal really asks for, name by name, at the declared address', async () => {
    /* **THE HALF NOTHING HELD UNTIL 21.09.2026, AND IT IS ABOUT THE SOURCE RATHER
       THAN THE SHAPE.** The two cases above ask whether the backend DECLARES an
       address; neither of them asks whether the portal goes there. While `BASE` was
       `/mock` both of them passed over a portal reading files off a disc, which is
       exactly what the switch changed and therefore exactly what has to be held: a
       constant moved back, by hand or by a merge, would leave both of them green.

       **Asked of the request and never of the answer**, which is the whole
       construction. What comes back here is the generated record, because that is
       what `test/setup.ts` answers a resource with and what every other case on the
       portal is written against; if this read the BODY it would be measuring the
       shape of a file and would pass just the same with `BASE` back on `/mock`.
       What it reads is the address that was asked for, which is the one thing only
       the constant decides.

       Every name and not one, because a resource is free to be fetched somewhere
       else: `places` already has a loader of its own (`data/places.ts`) and a
       fifteenth could arrive with another. */
    const asked: string[] = []
    const disc = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push(String(input))

      return disc(input, init)
    }

    try {
      clearResourceCache()

      await Promise.all(RESOURCE_NAMES.map(async (name) => loadResource(name)))

      expect([...asked].sort()).toEqual(RESOURCE_NAMES.map((name) => `/api/${name}`).sort())
    } finally {
      globalThis.fetch = disc
      clearResourceCache()
    }
  })

  it('asks for a resource by name, with no file extension on the end', async () => {
    /* The other half of the same constant, and it has its own case because it can
       be got wrong on its own: `/api/events.json` is a declared route with four
       characters after it, and the backend answers it 404. Nothing above would
       notice - the name is in the address either way - so the ending is asked about
       here, over every one of them rather than over a sample. */
    const asked: string[] = []
    const disc = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push(String(input))

      return disc(input, init)
    }

    try {
      clearResourceCache()

      await Promise.all(RESOURCE_NAMES.map(async (name) => loadResource(name)))

      expect(asked.filter((one) => /\.[a-z]+$/.test(one))).toEqual([])
    } finally {
      globalThis.fetch = disc
      clearResourceCache()
    }
  })
})

/**
 * Every address under `/api` the backend answers a read at, off its own source.
 *
 * Gathered rather than listed, so a route that is renamed or deleted is a route
 * this file stops seeing on the same day. `@GetMapping` alone: the contract is
 * about reading a resource, and a resource that only accepts writes answers no
 * screen.
 */
let routes: Set<string> | null = null

function readRoutes(): Set<string> {
  if (routes !== null) {
    return routes
  }

  const java = under(join(process.cwd(), '..', 'backend', 'src', 'main', 'java'), '', ['.java'])
  const found = new Set<string>()

  for (const { code } of java) {
    for (const [, address] of code.matchAll(/@GetMapping\("(\/api\/[^"]*)"\)/g)) {
      found.add(address ?? '')
    }
  }

  /* Kept for the same reason the sweep below is: three cases ask for it and the backend
     does not change under a running package. */
  routes = found

  return found
}

/**
 * THE ONE ANSWER THAT IS ABOUT THE CALLER RATHER THAN ABOUT A RESOURCE.
 *
 * **Why it needs a home of its own here.** `data/servedShape.test.ts` holds every
 * resource's answer against the types and against the generated file, and it walks
 * `RESOURCE_NAMES`. `/api/me` is on no such list - it is not a resource - so nothing
 * reached it, and the thing that stands in for it in tests kept its seven names written
 * out by hand. Measured 21.09.2026: adding `active` to that hand-written record - a name
 * `MeApi` does not carry - left all 179 files and 2959 cases green. The harness answered
 * more than the server and nothing could tell, which is precisely how the one field the
 * server withholds from a member got past a whole suite once already.
 *
 * **What is held, and where it stops.** The set of component NAMES `MeApi.MyOwnRecord`
 * declares, against the keys of the record the harness answers with
 * (`test/theAnswer.ts`). It is read off the backend's own source, the same way the
 * routes above are and with the same boundary: it holds what is DECLARED, never that the
 * value at each name is the sort the portal expects. The one name the portal reads by
 * value has its own cases (`session/theServer.test.ts`, four states).
 */
describe("the caller's own record", () => {
  it('is the set the backend declares, and not one name more or fewer', () => {
    /* Both directions at once, because a set comparison is both: a name here the server
       has not got fails by name, and a name the server has that is missing here fails the
       same way. (It said „the seven" until 10.10.2026, when the record grew the twelve
       names its owner's own page is drawn from; a number in a title is a sentence that
       has to be changed with every field.) */
    expect(componentsOf('MyOwnRecord')).toEqual(Object.keys(myOwnRecordFromMe).sort())
  })

  it('arrives inside the three names the answer itself has, and no more', () => {
    /* **The floor one storey up, and it was open until 21.09.2026.** The record inside was
       held to `MyOwnRecord` while the answer AROUND it was written out by hand, so the
       harness could answer a fourth outer name the server has not got - measured, 141
       cases stayed green either way. The direction that matters is the harness answering
       MORE than the server, because that is how a field the server withholds went through
       a whole suite once already. */
    expect(componentsOf('WhoIAm')).toEqual(Object.keys(whoIAm).sort())
  })

  it('is read off the backend, so the line above is looking at something', () => {
    /* The floor, and it is the same one the sweep for routes carries: a reader that has
       stopped recognising the declaration - record renamed, components reformatted,
       annotations moved - collapses to a number under this one and says so, instead of
       passing over an empty set that would make the comparison above agree with a record
       nobody wrote. */
    expect(componentsOf('MyOwnRecord').length).toBeGreaterThan(4)
    expect(componentsOf('WhoIAm').length).toBeGreaterThan(2)
    /* And a name nothing declares comes back empty rather than agreeing with whatever is
       asked of it, which is what keeps the two comparisons above from passing over a
       reader that has quietly stopped finding anything. */
    expect(componentsOf('NoSuchRecord')).toEqual([])
  })
})

/* The reader of the record names stood here until 10.10.2026 and is `test/javaRecords.ts`
   since: the sample of the answer a profile is drawn from (`test/hisPage.ts`) is held to the
   very same names, and one reader for both is the arrangement this file argued for. */

describe('the screens that draw a section of a written page', () => {
  /* Three of them: the rulebook, the written pages, and the card on the front
   * page that carries the address of the president. What a record shows is its
   * own sections and the ones it takes in, and that is `sectionsOf`; reading
   * `page.sections` instead draws one record two ways depending on which screen
   * is drawing it.
   *
   * It has been broken quietly once already: the front page went on reading
   * `page.sections` while the comment that said why it should not was deleted in
   * the same change. A comment is not a guard, so this is one. Read off the
   * source, the same shape as the guard on the clock (src/clock/oneClock.test.ts)
   * and the one on the writing of a filter (src/app/filterParams.test.ts).
   *
   * It has to be read off the source, because no screen test can ever catch it:
   * no record in `src/test/mock/pages.json` takes another one in today, so the two
   * ways of reading a record draw the same thing. The day one does, the screen
   * that reads it the wrong way draws less, and nothing says so.
   */
  /* The sweep every guard of this kind uses (`test/sources.ts`), and not a copy
     of it written here. The copy is what this is about: it read the whole of
     `src` including the helpers the tests are written with, and its floor was the
     number 80 typed in by hand. Measured on 23.08.2026: narrowing that copy to
     three folders left a violator in `components/` unseen while 80 still passed,
     so the guard reported „nothing is wrong" where it meant „nothing was looked
     at". The shared sweep carries its own floor, so the two move together. */
  const files = sources()

  /* The files that reach for the field itself, each for a reason that is not drawing
     the record of a page: one says what a page shows, one counts the sections for the
     table of the administrator, and two draw a VERSION as it was published, which is
     one text of a page with nothing taken in. What is written, compared and published in
     the administration is boxes since 25.12.2026, and reads no section at all. */
  const ALLOWED = [
    join('data', 'pages.ts'),
    join('pages', 'admin', 'AdminPages.tsx'),
    join('pages', 'admin', 'PageReading.tsx'),
    join('pages', 'EarlierVersions.tsx'),
  ]

  it('reads the whole application, and finds every file that is allowed it', () => {
    expect(files.length).toBeGreaterThan(WHOLE_PORTAL)
    expect(files.filter(({ path }) => ALLOWED.some((one) => path.endsWith(one)))).toHaveLength(ALLOWED.length)
  })

  it('reaches a record through sectionsOf, never through its own sections', () => {
    /* The field itself, both ways it can be spelt: read off the record, and
       pulled out of it into a name of its own. The first version of this forbade
       `page.sections.map(` and held nothing, because the most ordinary rewrite
       there is walks straight past it; the second forbade `.sections` and was
       walked past by `const { sections } = page`.

       A name that merely reads `sections` is left alone: what comes back from
       `sectionsOf` is called that in the rulebook, and rightly. */
    const READ_OFF_THE_RECORD = /\.sections\b|\{[^}]*\bsections\b[^}]*\}\s*=/

    /* Comments blanked with the one blanker (`test/sources.ts`), which this file
       used to keep a copy of. The copy blanked from the first `//` to the end of
       the line, so an address blanked everything written after it: measured in
       `src/app/head.ts`, a violation on the same line as an address went unseen
       and the identical violation on the next line was found. */
    const straight = files.filter(
      ({ path, code }) =>
        !ALLOWED.some((one) => path.endsWith(one)) && READ_OFF_THE_RECORD.test(bare(code)),
    )

    expect(straight.map(({ path }) => path.slice(SRC.length + 1))).toEqual([])
  })
})

/**
 * One name for one thing, after the rename of 06.08.2026.
 *
 * The owner asked for the badges to become Dukati and, asked whether that
 * reached the code and the addresses too, answered that it did (PDL P11). A
 * rename of five hundred occurrences across forty-five files is exactly the kind
 * that half happens: one file keeps the old word, and the portal has two
 * names for one thing again with nothing saying so.
 *
 * Two things keep the old word on purpose and are named here, so that "no
 * exceptions" does not have to mean "no old address":
 *
 * The public page that no longer exists. It was folded into the rulebook on
 * 04.08.2026, and two tests say so by name; an address that stopped being
 * served has to go on being written down somewhere or nothing holds that it
 * stopped.
 *
 * And this file, whose own prose is about the rename.
 */
describe('what the ducats are called', () => {
  /**
   * The three files that keep the old word on purpose.
   *
   * Named one by one rather than caught by a pattern: a pattern would let the
   * next file that keeps the old word in past it. And the list is held to
   * exactly these three below, because a list nothing bounds is a line anybody
   * can add to silence a file.
   */
  const ALLOWED = ['app/navigation.test.tsx', 'app/routes.test.ts', 'data/contract.test.ts']

  it('is nowhere still the old word, in any language', () => {
    const said: string[] = []

    for (const { path, code } of everything()) {
      if (ALLOWED.includes(path)) {
        continue
      }

      /* Without regard to case, because the first pass asked for `[Bb]adge` and
         a constant written `BADGES` walked past it, as did every capitalised
         `Značke`: a guard that sees two of the three ways a word is written is
         one that lets the third through. */
      /* Without regard to case, because the first pass asked for `[Bb]adge` and
         a constant written `BADGES` walked past it, as did every capitalised
         `Značke`.

         And with the vowel between, because the genitive plural of the old word
         is `značaka`: the pattern asked for `k` straight after `č`, so the one
         inflected form the dictionary actually used was the one form it could
         not see. */
      for (const match of code.matchAll(/[A-Za-z]*badge[A-Za-z_]*|zna[čc]a?k[a-zčćšđž]*/gi)) {
        said.push(`${path}: ${match[0]}`)
      }
    }

    expect(said).toEqual([])
  })

  it('holds the list of exceptions to exactly those three', () => {
    /* Otherwise the list is a place to put whatever fails: adding a path to it
       and the old word to that file passed everything, which is a guard that
       can be switched off from inside. */
    expect(ALLOWED).toHaveLength(3)
    expect(ALLOWED.filter((one) => one !== 'data/contract.test.ts')).toEqual([
      'app/navigation.test.tsx',
      'app/routes.test.ts',
    ])
  })

  it('keeps the dead public address written down, which is what those two hold', () => {
    const holding = ['app/navigation.test.tsx', 'app/routes.test.ts']
    const kept = everything().filter((one) => holding.includes(one.path))

    expect(kept.map((one) => one.path).sort()).toEqual([...holding].sort())
    expect(kept.every((one) => one.code.includes('znacke'))).toBe(true)
  })

  it('reads the words a visitor sees, and not only the code', () => {
    /* The dictionary and the generated records were outside the sweep, and that
       is where the old word actually survived: a heading that said Dukati over a
       paragraph whose first word was Značka, and a ducat whose own name began
       with it. Neither is code, and both are on a public page. */
    const read = everything().map((one) => one.path)

    expect(read).toContain('i18n/sr.json')
    expect(read).toContain('test/mock/pages.json')
    expect(read).toContain('test/mock/ducats.json')
    /* And the stylesheets, which were the one kind nothing pinned: dropping
       '.css' from the list of what is read switched thirty-six files out of the
       sweep in silence. */
    expect(read).toContain('components/DucatArt.css')
    /* And the page the browser is handed, which carries words of its own. */
    expect(read).toContain('index.html')
    /* And not the codebook of towns, for the reason written where it is
       dropped. Held here so that dropping it stays a decision rather than
       something that quietly grows to cover whatever fails next. */
    expect(read).not.toContain('test/mock/places.json')
  })

  it('reads every file, so the sweep above is looking at something', () => {
    /* Read rather than written down. The number here happened to equal the floor
       every other sweep uses and was not taken from it, so the two could drift
       apart without a word. This sweep reads more than that one does, the words a
       visitor sees and the records the portal is generated from among them, so
       the shared floor is a floor for it too. */
    expect(everything().length).toBeGreaterThan(WHOLE_PORTAL)
    expect(everything().some((one) => one.path.endsWith('DucatGallery.tsx'))).toBe(true)
  })
})

/**
 * Every number the portal writes down about the codebook of towns, against the
 * codebook.
 *
 * **Why this exists.** A number measured once and written into a sentence goes
 * stale the next time the codebook is rebuilt, and it goes stale one home at a
 * time. Counted on 09.09.2026: the size of the codebook is written in six
 * sentences across the portal, three of them still said „nine hundred
 * kilobytes" over a file of 1247, and the review that found it had named two of
 * those three. The third turned up only by sweeping for the fact rather than
 * working through the list. The two counts of shared names and the count of
 * curly apostrophes had drifted the same way, in one home each.
 *
 * **What holds it.** Not a list of files: the facts below are read out of every
 * file the sweep opens, so a home written tomorrow is held the day it is
 * written. The expected side is derived from the shipped codebook every time
 * this runs, and the names that stand in more than one country are counted by
 * `countriesByName` itself, folding and the reading back of labels included,
 * rather than by a copy of it, so a name is counted the way the portal counts it.
 * On 02.10.2026 the figure written beside the field's lock came out the same
 * before and after the labels, which is the check that reading them back changes
 * nothing the field answers: counted over the names as the shipped file writes
 * them it comes out smaller, and the difference is the namesakes whose bare name
 * the field reads back.
 *
 * **And what it does not hold, measured rather than assumed.** The „written down
 * somewhere" line is per fact and not per home. It fails when the last home of a
 * fact stops matching the pattern, and says nothing while any other home still
 * matches. Measured on 09.09.2026: the size of the codebook has six homes, and
 * one of them reworded out of the pattern altogether left the whole suite green.
 * Nothing here can close that. Naming which files ought to carry a fact is the
 * list this deliberately does not keep, and no derived question answers „was
 * this sentence here yesterday" over a working tree. So it is written down as a
 * boundary instead: a fact that every home drops is caught, a home that goes
 * quiet on its own is not.
 *
 * **Where it stops, said rather than left to be found.** Two more numbers about
 * the same codebook are not held here: how many towns there are, and how many
 * carry an English name. Neither is written exactly in anything this sweep
 * opens, which is `frontend/` and nothing else. How many towns there are appears
 * inside it only rounded, a claim about a property that stays true as the
 * codebook grows; how many carry an English name does not appear at all. Both
 * are written out exactly in `V3__place.sql` and in the template in
 * `backend/tools/generate_reference_migrations.py` it came out of. The migration
 * is the home that needs no guard, because Flyway remembers its checksum
 * (ADL A2) and `MigrationsAreImmutableTest` pins the number it computed: that
 * prose is a snapshot of the day it was written and must not be rewritten, so a
 * guard expecting it to keep up would be asking for the one thing that must not
 * happen. The template is a copy of that snapshot, and the generator refuses to
 * write a migration `main` already carries, so nothing it says about today's
 * codebook is ever read.
 *
 * **What this paragraph used to say, and what that cost.** It excused a third
 * number the same way, how many name-and-country pairs repeat, on the grounds
 * that its home was that migration. That number had four homes, and two of them
 * are edited as freely as any other line: `places.ts`, which this very sweep
 * opens, and `PlaceIdentityTest`. Measured on 09.09.2026, a wrong number written
 * into `places.ts` left the whole suite green, so the sentence excusing it was
 * telling the next reader not to look at the one home that had gone stale. It was
 * held here until 02.10.2026, when towns that were called alike were given the
 * nearest bigger town in brackets (owner, PDL "Odluke iz ciscenja nalaza
 * (02.10.2026, vlasnik)") and the number became zero. A zero is written down
 * nowhere, so there is nothing for this sweep to hold: `data.test.tsx` holds it
 * on the shipped codebook, `ReferenceDataMatchesCodebookTest` on the source file,
 * and `V3__place.sql` still says how many pairs there were on the day it loaded.
 */
describe('what the portal writes down about the codebook of towns', () => {
  /** The shipped file, which `everything()` deliberately drops and which is the
   *  source of truth for every number below. */
  const CODEBOOK = join(process.cwd(), 'src', 'test', 'mock', 'places.json')

  const towns: Place[] = JSON.parse(readFileSync(CODEBOOK, 'utf-8'))

  /** Both names a town is written under, which is what the portal folds and
   *  searches: the local one always, the English one where the town has one. */
  const written = (town: Place) => (town[3] === undefined ? [town[1]] : [town[1], town[3]])

  /**
   * **The Icelandic Eth is not the letter D with stroke**, and the two look alike. „Ðurđevo" written with U+00D0
   * folds to „durdjevo" (the Eth as a plain d, the đ after it as „dj"), so nobody who types „đurđevo" or
   * „djurdjevo" finds the town (V155). The one language of
   * the codebook's countries that writes the letter is Icelandic (and Faroese), so a name may carry it, capital
   * U+00D0 or small U+00F0, only in IS or FO.
   *
   * The English names of nine Croatian towns carry it too and are not on the owner's list of V155, so they are
   * named here by mark, in both directions: a new one fails, and so does one of the nine once it is put right.
   */
  const ETH = /[\u00d0\u00f0]/
  const outsideIceland = towns.filter((town) => town[2] !== 'IS' && town[2] !== 'FO')

  it('writes no town outside Iceland with the Icelandic Eth', () => {
    expect(outsideIceland.filter((town) => ETH.test(town[1])).map((town) => town[1])).toEqual([])
    expect(
      outsideIceland
        .filter((town) => ETH.test(town[3] ?? ''))
        .map((town) => town[0])
        .sort((a, b) => a - b),
    ).toEqual([3189350, 3189351, 3191126, 3191249, 3195069, 3200943, 3200962, 3200963, 3202109])
    /* And the letter is really looked for: Iceland writes it and the sweep above passes it by. */
    expect(towns.some((town) => town[2] === 'IS' && ETH.test(town[1]))).toBe(true)
  })

  it.each(['đurđevo', 'djurdjevo', 'durdevo'])('finds Đurđevo of Serbia by „%s"', (typed) => {
    expect(placesLike(towns, typed).map((town) => town[0])).toContain(790898)
  })

  /** How many names stand in more than one country, counted over whichever
   *  spelling of a town's names is handed in. */
  function inMoreThanOneCountry(spelling: (town: Place) => string[]): number {
    const countries = new Map<string, Set<string>>()

    for (const town of towns) {
      for (const name of spelling(town)) {
        const already = countries.get(name)

        if (already === undefined) {
          countries.set(name, new Set([town[2]]))
        } else {
          already.add(town[2])
        }
      }
    }

    return [...countries.values()].filter((held) => held.size > 1).length
  }

  /**
   * The marks `plainly` folds onto a straight apostrophe, asked of `plainly`
   * rather than written out here.
   *
   * A list here would be a second copy of the one in `places.ts`, which is the
   * very thing the sentence being held is about. Every letter the codebook
   * actually carries is offered to the fold, and the ones that come back an
   * apostrophe are the marks that sentence means.
   */
  function marksThatFoldOntoAnApostrophe(): Set<string> {
    const every = new Set<string>()

    for (const town of towns) {
      for (const name of written(town)) {
        for (const letter of name) {
          every.add(letter)
        }
      }
    }

    return new Set([...every].filter((letter) => letter !== "'" && plainly(letter) === "'"))
  }

  const curly = marksThatFoldOntoAnApostrophe()

  /**
   * One fact: what it is, the shape the portal writes it in, and what the
   * codebook says it is.
   *
   * `says` carries exactly one group, the number, and is read against a file
   * whose comment stars have been taken off and whose whitespace has been
   * collapsed, so a sentence that wraps over three lines is still one sentence.
   */
  const FACTS: { what: string; says: RegExp; is: number }[] = [
    {
      what: 'how big it is, in kilobytes rounded to the nearest hundred',
      says: /codebook is (\d+) KB/g,
      is: Math.round(statSync(CODEBOOK).size / 1024 / 100) * 100,
    },
    {
      what: 'names in more than one country, counted the way the field counts them',
      says: /(\d+) names in it stand in more than one country/g,
      is: [...countriesByName(towns).values()].filter((held) => held.size > 1).length,
    },
    {
      what: 'names in more than one country, spelt the way the codebook spells them',
      says: /(\d+) names in the codebook stand in more than one country/g,
      is: inMoreThanOneCountry((town) => [town[1]]),
    },
    {
      what: 'towns carrying a mark that folds onto an apostrophe',
      says: /which (\d+) towns carry/g,
      is: towns.filter((town) =>
        written(town).some((name) => [...name].some((letter) => curly.has(letter))),
      ).length,
    },
  ]

  /** A file as one long sentence: the star a block comment puts at the head of
   *  each of its lines taken off, and every run of whitespace collapsed, so a
   *  phrase that wraps is still that phrase. The star that closes a comment
   *  keeps its slash and is left alone. */
  const flat = (code: string) => code.replace(/^[ \t]*\*(?![/*])/gm, ' ').replace(/\s+/g, ' ')

  const swept = everything().filter((one) => one.path.endsWith('.ts') || one.path.endsWith('.tsx'))

  it('reads the whole portal, tests and all', () => {
    /* The floor under everything below, and asked of the list these tests really
       read rather than of the sweep it was filtered from: a narrowing slipped in
       between would leave the count answering for what was offered while the
       facts were measured over less. Tests are in it on purpose. Three of the
       six homes of the size are test files, and a sweep of production code alone
       would have held half of them. */
    expect(swept.length).toBeGreaterThan(WHOLE_PORTAL)
    expect(swept.filter((one) => one.path.includes('.test.')).length).toBeGreaterThan(0)
  })

  it.each(FACTS)('agrees with the codebook about $what', ({ says, is }) => {
    const said: string[] = []

    for (const { path, code } of swept) {
      for (const found of flat(code).matchAll(says)) {
        said.push(`${path}: ${found[1] ?? ''}`)
      }
    }

    /* Written down somewhere, or the pattern has stopped recognising the
       sentence it was written for and the line below is measuring nothing. */
    expect(said).not.toEqual([])
    expect(said.filter((one) => !one.endsWith(`: ${String(is)}`))).toEqual([])
  })
})

/**
 * Everything the rename had to reach: the code, the words a visitor reads, and
 * the records the portal is generated from.
 *
 * One root since the mock fixtures moved under `src/test` (mock files leave the
 * delivery, PDL „Mock fajlovi izlaze iz isporuke odmah"): they are inside `src/**`
 * now, so the sweep below that already walks it finds them on its own, at
 * `test/mock/pages.json`, and there is no second root left to walk beside it. Until
 * that move this needed two roots, because the old word survived in neither of the
 * places `src/**` alone could see, and a file under the old `public/mock` read as
 * `mock/pages.json` without that prefix.
 */
/* **Read once and kept, since 21.09.2026, and that is about the clock rather than
   about tidiness.** Six cases in this file call it, so the whole of `src` was walked
   six times, about four hundred milliseconds each on an idle machine. That
   is comfortable alone and not comfortable beside another gate: measured that day, two
   runs of the package minutes apart gave one failure and then two, and every one of them
   was this file running out of its five seconds in a sweep rather than a case saying
   anything. Two runs with different numbers means one of them measured nothing
   (`CLAUDE.md`), so the work is done once instead of the limit being raised.

   Nothing mutates what comes back, and the files do not change while a run is in
   progress: a case that means to see a changed file writes it and reads it itself. */
let swept: { path: string; code: string }[] | null = null

function everything(): { path: string; code: string }[] {
  swept ??= [
    ...under(join(process.cwd(), 'src'), '', ['.ts', '.tsx', '.css', '.json']),
    /* The codebook of the world's towns is not among them, and is dropped
       below: it is forty seven thousand place names nobody here wrote, and one
       of them is a town in Alaska called Badger. Reading it for the words the
       portal uses would be reading somebody else's atlas for our own prose. */
    /* The page the browser is handed before any of that. It carries a title and
       a description of its own, which is words a visitor reads. */
    { path: 'index.html', code: readFileSync(join(process.cwd(), 'index.html'), 'utf-8') },
  ].filter((one) => one.path !== 'test/mock/places.json')

  return swept
}

function under(dir: string, prefix: string, kinds: string[]): { path: string; code: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = join(dir, entry.name)
    const name = prefix === '' ? entry.name : `${prefix}/${entry.name}`

    if (entry.isDirectory()) {
      return under(at, name, kinds)
    }

    return kinds.some((kind) => entry.name.endsWith(kind))
      ? [{ path: name, code: readFileSync(at, 'utf-8') }]
      : []
  })
}
