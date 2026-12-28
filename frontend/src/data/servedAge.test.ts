import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AGE_BANDS } from './categories'
import { RESOURCE_NAMES } from './client'
import { FIRST_SEASON } from './season'
import served from '../test/servedFields.snapshot.json'
import { SLOW } from '../test/slow'

/**
 * Nothing the portal serves carries a year of birth or an age, in any file, under
 * any name, except in the one field that is for it and only for a member who chose so
 * (`birthday`, owner, 06.09.2026: „ceo datum rođenja, samo godinu ili ništa").
 *
 * **Why this exists, and why it is a guard rather than a note.** Everything under
 * `public/mock` is a static file handed to anybody who asks for its address, signed
 * in or not (ADL A8). Until 13.09.2026 `competitors.json` carried `birthYear` for all
 * thirty two members, one of them a minor. Section 3 of the published privacy policy
 * said that day that the date of birth „se nikada ne prikazuje, ni u punom ni u skraćenom
 * obliku. Javna je samo kategorija koja iz njega proizlazi", and a year is the short
 * form. The field is gone and the age band is served in its place.
 *
 * The file it was in is **generated outside this repository**
 * (`btl-produkt/istorijski-podaci/napravi-mock.py`), so the next run of that tool can
 * put the field back with nobody typing it. That is the case this is written for.
 *
 * **Two questions, and each is complete in its own direction.**
 *
 * 1. **WHICH FIELDS ARE SERVED** is held as a snapshot of the whole set
 *    (`test/servedFields.snapshot.json`). It judges nothing, so it cannot be wrong
 *    about a name nobody has written yet: `born`, `age`, `godiste`, `yob` or a field
 *    called `y` all fail simply by not being in it. This is the shape the portal
 *    already uses wherever a filter would have to enumerate (`leagueScreens`,
 *    `dictionary`), and it converges in one round instead of growing by one word per
 *    review.
 * 2. **WHAT THOSE FIELDS HOLD** is asked of the value, and in two different ways
 *    depending on what the question really is. Where it is „does this look like a year
 *    of birth", the value is filtered to year-shaped ones first. Where it is „is this
 *    field still what it claims to be", as with the three seasons, **nothing is
 *    filtered at all**, because the answer must not depend on the wrong answer looking
 *    like the right one.
 *
 * **What the second half of that cost when it was got wrong** (review, 13.09.2026, and
 * this is why it is spelt out). The season check used to run over values already
 * filtered to `1900..2027`, so it could never see anything below 1900: `"teamSince": 58`
 * on a member passed the whole suite, and the profile then drew „U klubu Dunavski
 * trkači od 58." — a bare age, on a publicly served record. The guard this file
 * replaced caught exactly that, and replacing it took the live half away. A prefilter
 * belongs only where the question itself is about the shape of the value.
 */

/** The served folder itself, which is the source of truth for every case here. */
const MOCK = join(process.cwd(), 'src', 'test', 'mock')

/**
 * The codebook of the world's towns, which is not read here.
 *
 * Forty seven thousand rows nobody in this project wrote, holding no person and no
 * field of a person: it is an array of arrays, so it has no field names at all, and
 * its numbers are identifiers. `data/contract.test.ts` drops it from its own sweep for
 * the same reason and says so the same way. Named rather than filtered by size, and
 * the case below holds that it really is the only thing dropped.
 */
const NOT_READ = 'places.json'

/**
 * Every served file, at any depth, named by its path below `public/mock`.
 *
 * **Depth matters and was measured** (review, 13.09.2026). This read one level while
 * its own heading said „in any file", and `public/mock` already has a folder in it:
 * `logo/`, which `teams.json` points into. Vite copies the whole of `public/` across
 * verbatim, so a file one level down is served exactly as publicly as one at the top.
 * A `logo/roster.json` carrying a year of birth and an age passed the whole suite.
 */
function servedFiles(dir = MOCK, prefix = ''): { name: string; body: unknown }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = join(dir, entry.name)
    const name = prefix === '' ? entry.name : `${prefix}/${entry.name}`

    if (entry.isDirectory()) {
      return servedFiles(at, name)
    }

    if (!entry.name.endsWith('.json')) {
      return []
    }

    const body: unknown = JSON.parse(readFileSync(at, 'utf-8'))

    return [{ name, body }]
  })
}

/**
 * Every field inside one served file, named by the PATH it sits at.
 *
 * **The path and not the bare name, and that too was measured** (review, 13.09.2026).
 * Collected as bare names and flattened into one set per file, a name that exists
 * nested covers the same name at the top of a record: `crop` carries `x`, `y` and
 * `size`, so all three were already in the snapshot, and `"y": 58` written at the top
 * of a record in `verification.json` changed nothing and passed. `crop.y` and `y` are
 * different fields and are now written down as such.
 *
 * Arrays are transparent: every element of a list is the same shape, so `sections.body`
 * is one field and not one per section.
 */
function fieldsIn(body: unknown, at = ''): string[] {
  if (Array.isArray(body)) {
    return body.flatMap((one) => fieldsIn(one, at))
  }

  if (typeof body === 'object' && body !== null) {
    return Object.entries(body).flatMap(([key, value]) => {
      const path = at === '' ? key : `${at}.${key}`

      return [path, ...fieldsIn(value, path)]
    })
  }

  return []
}

/** Every value inside one served file, with the path of the field it sits under. */
function valuesIn(body: unknown, at = ''): { under: string; value: unknown }[] {
  if (Array.isArray(body)) {
    return body.flatMap((one) => valuesIn(one, at))
  }

  if (typeof body === 'object' && body !== null) {
    return Object.entries(body).flatMap(([key, value]) =>
      valuesIn(value, at === '' ? key : `${at}.${key}`),
    )
  }

  return [{ under: at, value: body }]
}

const everything = servedFiles()
const read = everything.filter((one) => one.name !== NOT_READ)
/* Each value with the file it came out of, because since 20.09.2026 one of the
   rules below has to be told file by file: an identity is a number a sequence
   handed out, and a sequence counts into the band a year sits in. */
const everyValue = read.flatMap((one) =>
  valuesIn(one.body).map((each) => ({ ...each, file: one.name, path: `${one.name}:${each.under}` })),
)

describe('the sweep itself', () => {
  /* **The floor, and the reason this describe is first.** A guard over a folder answers
     „nothing is wrong" and „nothing was looked at" with the same green, and the second
     is what happens when a path is wrong, a filter is narrowed, or the folder is empty.
     Run against an empty `public/mock`, every case below passes over an empty list;
     these fail. */
  it('reads every file the portal serves, and there are as many as the contract names', () => {
    expect(everything.length).toBeGreaterThanOrEqual(RESOURCE_NAMES.length)
    expect(everything.map((one) => one.name)).toContain('competitors.json')
  })

  it('reads the values inside them, not merely the files', () => {
    /* The file list can be right while the walk returns nothing, which is what a
       flattener that stops at the first array does. There are tens of thousands of
       values under this folder; a floor in the thousands cannot be met by one record. */
    expect(everyValue.length).toBeGreaterThan(5000)
    expect(everyValue.filter((one) => one.under === 'memberNumber').length).toBeGreaterThan(30)
  })

  it('goes down into folders, so a file one level below is read like any other', () => {
    /* Proved by running the sweep one folder higher, where `mock/` is itself a
       subfolder holding every file above. If it descends there it descends anywhere,
       and this needs no fixture written into the repository to say so.

       Worth doing because the mock folder already has a folder in it today — `logo/`,
       which `teams.json` points into. While `mock/` lived under `public/`, Vite copied
       the whole of it into what shipped verbatim, so a file one level down was served
       exactly as publicly as one at the top, which is why this recursion mattered
       enough to write down (review, 13.09.2026). The folder moved out of `public/`
       since (mock files leave the delivery), but `test/setup.ts` still answers any
       path under it from disc the same way regardless of depth, so a sweep stopping at
       one level would still miss whatever a nested folder like this one carries. While
       this read a single level, `logo/roster.json` carrying a year of birth and an age
       passed the whole suite (review, 13.09.2026). */
    expect(readdirSync(MOCK, { withFileTypes: true }).some((one) => one.isDirectory())).toBe(true)

    const deeper = servedFiles(join(process.cwd(), 'src', 'test')).map((one) => one.name)

    expect(deeper).toContain('mock/competitors.json')
    expect(deeper.length).toBeGreaterThanOrEqual(everything.length)
  }, SLOW)

  it('drops the codebook of towns and nothing else', () => {
    /* So that the one exclusion stays a decision rather than a hole that quietly grows
       to cover whatever fails next. Both halves: it really is dropped, and everything
       else really is read. */
    expect(read.map((one) => one.name)).not.toContain(NOT_READ)
    expect(everything.length - read.length).toBe(1)
  })
})

describe('which fields the portal serves', () => {
  it('is the set that was written down, path by path', () => {
    /* **The whole set held as it stands**, which is what makes this complete: a field
       added anywhere under `public/mock`, whatever it is called and whatever it holds,
       is a field this does not recognise. `born`, `age`, `godiste`, `yearOfBirth`, `dob`
       and a field called `y` all fail here for the same reason, and so does a field that
       has nothing to do with a birthday.

       **What it costs, said plainly:** serving a new field is a change in two files. That
       is the same cost the dictionary and the drawn screens already pay, and it is the
       point. The snapshot is written by hand from the files it describes; there is no
       command that regenerates it, because a snapshot something else can rewrite is a
       snapshot nobody reads. Rewriting it wholesale to make this pass is not a way round
       the guard, it is the deliberate act the guard exists to put in front of a reader. */
    const now = Object.fromEntries(
      read.map((one) => [one.name, [...new Set(fieldsIn(one.body))].sort()]),
    )

    expect(now).toEqual(served)
  })

  it('is a snapshot of something, so the case above is comparing two full sets', () => {
    /* Without this the comparison passes when both sides are empty, which is what a
       broken read gives. Thirteen files and a hundred and fifty three paths on
       13.09.2026, of which twenty three are nested. Fourteen since 26.09.2026, when the
       price list became a resource the portal reads: seven more paths, none of them
       nested, and not one of them about a person - a price row belongs to nobody, which
       is why `PricingApi` is public and says so at length.

       **Five more since 27.09.2026, and these ARE about a person: `photo` and `crop` on a
       member, with the three fractions under the square** (PDL P28f of 26.09.2026, the
       portrait reaching every avatar). They were added to the snapshot by hand, as this
       file requires, and what makes them safe to serve is the thing they are NOT: the
       address is the digest of the CONTENT and never `photo.id` (`PhotoApi`), so nothing
       countable leaves, and the three fractions are fractions of the picture's own edges
       and say nothing about the person in it. The fractions also cannot trip the rule
       below: nothing between 0 and 1 is year-shaped.

       **Sixteen files since 27.09.2026, when the inbox became something the portal reads.**
       Eight more paths, none of them nested, and they are about a person in the plainest way
       anything on this list is: a message carries whoever sent it and whatever was written.
       What is NOT among the eight is the one field that would matter - `to_id` never leaves
       the server at all (`InboxApi`), so a served line cannot say whose it is, only that it
       reached whoever asked. The two dates under it are DAYS and not years, which is what
       keeps them clear of the rule below: `sent_at` leaves as `2026-07-18`, and the rule
       refuses a bare four-digit year standing where a person's age could be read off it.

       **Three more since 28.09.2026, and none of them is about a person either: `currency`,
       `expected` and `balance` on an account that owes for the season** (PDL section 19, the
       owner's definitive specification of the payments screen). No new FILE, so the count below
       is unchanged; `payments.json` grew from six paths to nine. What each of them is: the
       currency is worked out from the member's COUNTRY and is one of two words, the expected
       amount is what the price list says he should send, and the balance is what his own book
       adds up to. None is countable about him, and none can be year-shaped in the way the rule
       below cares about - a fee is thousands of dinars or tens of euro, and a balance is money
       rather than a year. The three were added to the snapshot by hand, as this file requires.

       **Seventeen files since 28.09.2026, and this one is the first that is not at the top of
       the folder: `me/applications.json` sits one level down, because the address it stands in
       for is `/api/me/applications` and `test/setup.ts` turns an address into a path.** The
       sweep above already descends and has its own case saying so; what moves here is the
       count. Nineteen more paths, fifteen of them nested, over four lists of what one member is
       waiting to hear back about.

       **None of the nineteen is about a person except one, and that one is a member NUMBER**:
       `pairInvites.memberNumber` is the other half of a racing pair, which is the spelling every
       public answer on this portal already uses for somebody (`PairApi`, `AttendanceApi`) and is
       exactly what `/api/competitors` is keyed by. The route drops it where that member's fee
       has lapsed, for the rule of 13.09.2026 - „Nijedan javni odgovor ne sme da imenuje člana
       kome je članarina istekla, NI POSREDNO" - so the field has two states and the served file
       holds the named one.

       **And none of the nineteen can be year-shaped in the way the rule below cares about.**
       The four dates leave as DAYS (`2026-10-06`), the same as the inbox's two; the keys are
       identifiers a sequence handed out; `teamId` is a team's key and not a season, and the
       one field that sounds like a year is not there at all - `MyApplicationsApi` answers no
       `season` on any of the four lists, which is `TeamJoiningWriteApi`'s own decision that the
       season is read on the day of the ANSWER and never off the question.

       **One more path since 02.10.2026, `alsoInTheTeam` on a team, and it IS about a person:**
       a member who hides his profile, named on his team to a visitor because his own record no
       longer names it (PDL, odeljak 16, [ODLUKA 27.09.2026, owner]). Added to the snapshot by
       hand, as this file requires. Every served team carries it EMPTY - no generated member hides
       his profile - so the two names under it are not in the file at all and the rule below has
       none of their values to read. What they hold on the server is a member NUMBER, the same
       spelling every public answer uses for somebody, and `since`, which is `teamSince` told on
       the other door: the season a membership began in, which V11 keeps at 2027 or later, and
       not anything an age could be read off.

       **Eight more paths since R1 of the results flows, on `verification.json`, and none of
       them is about a person: the run a result waits with** (`raceId`, `raceDate`, `raceKind`,
       the four figures and `link`), which `/api/verification` answers on every item and fills
       on the results tab alone. Added to the snapshot by hand, as this file requires. Every
       item the served file holds is on another tab, so all eight are empty there and the rule
       below has no value of theirs to read. What they hold on the server is a race's key, a
       DAY (`2027-03-06`, never a bare year), a word, kilometres, metres and seconds. The one
       that could ever land in the band below is the time - a run of thirty two to thirty four
       minutes is 1900 to 2040 seconds - and the day a served run carries one, the case after
       this one asks for that path to be named rather than letting it through.

       **Eighteen files since R2 of the results flows (10.10.2026): `me/result-submissions.json`,
       one level down for the reason `me/applications.json` is, and the asker's own runs that
       nobody has counted.** Sixteen more paths, none of them nested, and they ARE about a
       person, which is exactly why the route answers them to that person alone: what he ran,
       where, how far and in what time, the proof he gave and why a moderator sent it back. What
       is NOT among them is the point of the route's own note - who decided and when, and the day
       it was sent. Added to the snapshot by hand, as this file requires. None of the sixteen can
       land in the band below on the served file: the days leave as DAYS, the keys are a
       sequence's, and the four times it holds are all past 2040 seconds. On the server the time
       can be anything a person runs, which is the same open question the line above names for
       the queue's run, and the case after this one is what would name the path.

       **Nineteen files since 18.10.2026: `members.json`, the moderation's list of everybody ever
       given a member number (`MembersApi`).** Thirteen paths, two of them nested, and they are about
       a person: his name, town and category, whether his fee stands, and every season he was a member
       of on its basis. Served to the administration over the members alone. Added to the snapshot
       by hand, as this file requires; the two seasons it carries are named in `MAY_HOLD_A_YEAR`.
       Eighteen paths the same day, when a payment began to be recorded on the row: the season on
       sale and what a payment for it would be, in his money (`seasonOnSale`, `currency`, `expected`,
       `price`, `balance`; PDL P8, „Moderator sa pravom nad članovima vidi balans i očekivani iznos
       svakog člana na redu u moderaciji”). The season is the third named in `MAY_HOLD_A_YEAR`; the
       four amounts are money, and in the file they are 43, 40, 4800, 6000, 12.75 and 0.

       **Twenty files since 18.10.2026: `results/runners.json`, the list a moderator who checks
       results picks a member from on the event page (`ResultsByTheLeagueApi`, PDL P9, 18.10.2026,
       „U padajućoj listi su svi članovi sa članskim brojem, aktivni i neaktivni").** Three paths,
       none nested: the number and the two names, and nothing about his fee or his age. Served to
       the administration over the results alone. Added to the snapshot by hand, as this file
       requires; none of the three can be year-shaped.

       **Twenty two since 05.11.2026: `frozen-seasons.json` and `frozen-tables.json`, the seasons the
       freeze has written down and every table of one of them (`FrozenSeasonApi`, PDL 31.07.2026,
       „Zamrznuta sezona je materijalizovan zapis, ne izračun”).** Public, as the tables of a season are.
       About a person they carry what a table already shows: the number, the name, the gender and the
       category of that season (public by PDL „Oblik zamrzavanja”, point 6), and nothing about his
       fee or his age. Added to the snapshot by hand; the two seasons are named in `MAY_HOLD_A_YEAR`.

       **Twenty three since 13.11.2026: `ducat-awards.json`, the ducats one member holds
       (`DucatAwardApi`, step five of „Dukate dodeljuje verifikacija rezultata").** Public, as the results
       they are won from are. Five paths, none nested: which family, the threshold, the tier, and the
       season and month of a ducat of a period; never the day of the race that won it (PDL, 08.11.2026,
       „taj datum ne prikazuje nigde na portalu"). Added to the snapshot by hand; the season is named in
       `MAY_HOLD_A_YEAR`.

       **Twenty four since 14.11.2026: `unscored-results.json`, the races the league does not score
       (`GET /api/unscored-results`, PDL „Ostale discipline kao lična evidencija").** The very row of
       `results.json`, fifteen paths, none nested, with 0 points: what a member swam or rode and in what
       time, which is what the public profile already shows of a run. Added to the snapshot by hand.

       **Six paths more on each of the two files of results since 08.12.2026: `runner` and its five
       names** (`ResultApi.Runner`: the first name, the last name, the sex, the age band and the
       beginner's mark of the season of the result), which the server has answered since 03.10.2026 and
       the page of an event now reads, so a member who is not on `/api/competitors` is headed by his name
       and not by his number (PDL P11, „Ime ide uz stari rezultat člana kome je istekla članarina.”).
       What a table of the league already shows of a member, and nothing about his fee or his age: the
       band is a band, never a year. Added to the snapshot by hand.

       **Twenty six since 24.11.2026: `sponsors.json` and `sponsors/all.json`, the sponsors of the front
       page and the administration's list of them (`SponsorApi`, `SponsorWriteApi.all`, PDL „Strana za
       upravljanje sponzorima").** Neither is about a person: a sponsor is a company, its name, its link,
       its two lines of description and the address of its logo, and the only numbers are a key and a
       place in the manual order, neither year-shaped. The front page's file answers nobody on purpose
       (`servedShape.test.ts` says why), so it adds two paths; the list adds ten. Added to the snapshot by
       hand.

       **Twenty-seven files since 19.12.2026: `roster.json`, the list of the screen „Takmičari” of the
       administration (`RosterApi`, owner, 19.12.2026).** One row per competitor, each group of fields served
       only where the reader's rights open it. About his age it carries the band and the beginner's mark of each
       season, never a year of birth. Its three seasons (the season on sale, the season of each category, the
       season of each membership) are named in `MAY_HOLD_A_YEAR`; the registration day is a day the account was
       created, and the money is money. Added to the snapshot by hand.

       **Twenty-five since phase 5d of „Takmičari” (21.12.2026): `members.json` and `payments.json` went with
       the screens „Članovi” and „Uplate”**, which were all that read them; what they said is on a row of
       `roster.json`. Taken out of the snapshot by hand. */
    /* **Twenty-six since the screen „Cenovnik” (23.12.2026): `pricing/standing.json`** (`PriceEffectApi`). Seven prices, how many
       members each touches and the last change of each: counts and never names, so nothing about anybody. Added to the
       snapshot by hand; its two seasons are named in `MAY_HOLD_A_YEAR`. */
    /* **Twenty-eight since the written pages are edited in the portal (23.12.2026): `page-days.json` and `pages/standing.json`**
       (`PageApi`, `PageWriteApi`). A page is about nobody: its address, its title, two counts, and the number, the days and the
       publisher of its versions, whose days are days of the text and not of a person. Added to the snapshot by hand. */
    /* **One path more since 25.12.2026, `birthday` on a member, and it IS about how old he is** (`CompetitorApi`): as much of his
       date of birth as he chose to show on his profile, and null for everybody who chose nothing, which is everybody until he
       does. Added to the snapshot by hand; what it may hold is asked member by member below, never of the path alone. */
    /* **Twenty-nine since „Kalendar u telefonu” (26.12.2026): `me/calendar.json`** (`MeCalendarApi`), which the route answers to the
       member alone: what goes into his calendar, whether his fee stands, and the secret address of it, a made up one in the
       file. Added to the snapshot by hand. */
    /* **Thirty since the box „Google kalendar” of the settings (26.12.2026): `me/google-calendar.json`**, answered to the member alone: whether the
       portal can offer it, where it stands, what goes in and when it was last written. Nothing in it is about how old anybody is.
       Added to the snapshot by hand. */
    /* **Thirty-one since the panel of the administration (27.12.2026): `panel/mail.json`** (`PanelMailApi`): how many letters went
       and were refused each day. Counts and days, about nobody. Added to the snapshot by hand. */
    /* **And thirty-two with `panel/season.json`** (`PanelSeasonApi`). Counts and sums by month
       and never a name, so nothing about anybody. Added to the snapshot by hand; its season is named in `MAY_HOLD_A_YEAR`. */
    /* **Thirty-three since the notes of the administration (27.12.2026): `panel/notes.json` and `roster/notes.json`**
       (`CompetitorNotesApi`), answered to the administrator alone: whom a note is about, its text and its day, and how many there
       are about whom. The day is the day it was written. Added to the snapshot by hand. */
    /* **Thirty-four since the letters counted day by day (27.12.2026): `panel/mail.json`** (`PanelMailApi`). Numbers of letters by day
       and never whom one went to. Added to the snapshot by hand. */
    /* **Thirty-five since the health of the system on the same panel (27.12.2026): `panel/health.json`** (`PanelHealthApi`). Moments, sizes, names
       of classes and numbers, and nothing about anybody. Added to the snapshot by hand. */
    expect(Object.keys(served)).toHaveLength(35)
    expect(Object.values(served).flat().length).toBeGreaterThan(100)
    expect(Object.values(served).flat().filter((one) => one.includes('.')).length).toBeGreaterThan(
      10,
    )
  })
})

describe('what the portal serves about how old somebody is', () => {
  /**
   * The three fields that name a season, and the rule they are held to.
   *
   * **Nothing is filtered before this.** Every value at these three paths is read,
   * whatever it is, because the question is „is this still a season" and not „does this
   * look like a year". A prefilter here is what let `58` through.
   */
  const SEASONS = ['firstSeason', 'season', 'teamSince']

  /** The league's earliest imported season (PDL P26). Nothing it serves is older. */
  const FIRST_LEAGUE_SEASON = 2010

  /** And the latest it can name: the season being sold is the one after the first
   *  official one, so a season past that is not one either. Read off the portal's own
   *  constant rather than written here, so the two cannot drift. */
  const LAST_LEAGUE_SEASON = FIRST_SEASON + 1

  const WHOLE_NUMBER = /^-?\d+$/

  /** A value read as a whole number whether it arrived as a number or as text.
   *
   *  **Text matters, and that was measured.** The checks below used to ask
   *  `typeof value === 'number'` while a comment beside them claimed a year moved into
   *  `firstSeason` would be caught. A review wrote `"1975"` there — the very year this
   *  change had just taken off that member — and the whole suite stayed green
   *  (13.09.2026). JSON has no opinion about which of the two a number arrives as. */
  function asWholeNumber(value: unknown): number | null {
    if (typeof value === 'number') {
      return Number.isInteger(value) ? value : null
    }

    if (typeof value === 'string' && WHOLE_NUMBER.test(value.trim())) {
      return Number(value.trim())
    }

    return null
  }

  it('holds every season to a season the league has had, whatever the value looks like', () => {
    /* **Read over every value at those three paths with no filter in front of it**, which
       is the whole point: an age, a day of the month, a word or a year of birth in a
       field that claims to be a season are all the same failure, and a guard that only
       looks at values already shaped like a year sees none of them.

       Null is a season nobody has: a member with no club has no year of joining one, and
       the two travel together (`data/types.ts`).

       **The boundary, written here rather than left for somebody to find.** A season and
       a year of birth overlap between 2010 and today, so a recent year of birth written
       into one of these three reads as a season and is not caught — the youngest member
       served is inside that window. What closes it is the backend, not a wider guard: no
       query over a public file can tell one 2013 from another. Everything OUTSIDE that
       window is caught, and that includes a bare age, which is what this case was blind
       to until 13.09.2026. */
    const wrong = everyValue
      .filter((one) => SEASONS.includes(one.under) && one.value !== null)
      .flatMap((one) => {
        const season = asWholeNumber(one.value)

        return season === null || season < FIRST_LEAGUE_SEASON || season > LAST_LEAGUE_SEASON
          ? [`${one.under}: ${JSON.stringify(one.value)}`]
          : []
      })

    expect(wrong, 'a field that names a season is holding something that is not one').toEqual([])
  })

  /**
   * The fields that carry a value shaped like a year, and the only ones that may.
   *
   * Read off the files rather than remembered: these are every path under `public/mock`
   * holding a whole number between 1900 and 2027, measured on 13.09.2026 and again on
   * 20.09.2026. Seasons, a race's metres and seconds, which really do reach those
   * sizes, and one identity.
   *
   * **By file and by path since 20.09.2026, not by path alone.** A name on this list
   * used to excuse that name in every served file at once, and the entry that made
   * that intolerable is `id`: it is an identity in ten files and a quantity in none.
   */
  const MAY_HOLD_A_YEAR = [
    /* **THE ONE YEAR OF BIRTH THERE IS, since 25.12.2026**, and only because the member asked for it: „Izbor
       privatnosti da li član želi da prikaže ceo datum rođenja, samo godinu ili ništa" (owner, 06.09.2026). The
       path is permitted here and the VALUE is not left to that: `serves of a birthday only what that member
       chose` below reads every one of them beside the choice it stands with. */
    'competitors.json:birthday',
    /* TWO SEASONS AND NOT A YEAR OF BIRTH, since 30.10.2026: the season the category on his card is
       the category OF, and the season of each category he stands in a table under (`CompetitorApi`,
       PDL, owner, 30.10.2026, „Kategorija se čuva po sezoni"). Both are seasons he holds a membership
       of, or the running one, so never before 2027; their value in the file is 2027. Added to the
       snapshot by hand, as this file requires, with the band and the beginners' mark beside each. */
    'competitors.json:categories.season',
    'competitors.json:category.season',
    'competitors.json:firstSeason',
    /* A SEASON, NOT A YEAR OF BIRTH, since 18.10.2026: the season the basis of a membership is the
       basis of, which is the season on sale (PDL P8, „Osnov članstva ima jedan dom”). It stands
       beside `membershipBasis` and is present exactly when it is; its value in the file is 2027, the
       first season of the league, for the twenty nine members the file frees of the fee. */
    'competitors.json:membershipSeason',
    'competitors.json:teamSince',
    /* THE SEASON OF A DUCAT OF A MONTH OR OF A SEASON, since 13.11.2026 (`DucatAwardApi`): which season a
       ducat he holds is FOR, copied when it was won (`ducat_award.season`, V15). The months and seasons a
       family repeats in begin in the league's first season (`DucatInstances`), so never before 2027; its
       value in the file is 2027. Nothing about him besides the ducat itself. */
    'ducat-awards.json:season',
    /* THE FROZEN SEASON ITSELF, since 05.11.2026 (`FrozenSeasonApi`): which seasons the freeze has
       written down, and the season one snapshot is OF. Never before 2027 (`season_frozen_season_not_before
       _the_league`, V83), and their value in the files is 2027, the first season of the league. */
    'frozen-seasons.json:season',
    'frozen-tables.json:season',
    'leagues.json:season',
    'pairs.json:season',
    /* THE SEASON ON SALE, since 27.12.2026 (`PanelSeasonApi`): read off the clock of the sale, 2027 in the file, about nobody. */
    'panel/season.json:season',
    /* THE SEASON ON SALE AND THE SEASON A PERIOD NEXT STARTS FOR, since 23.12.2026 (`PriceEffectApi`): facts about a price and
       never about a person, read off the clock of the sale; their values in the file are 2027 and 2028. */
    'pricing/standing.json:rows.startsForSeason',
    'pricing/standing.json:seasonOnSale',
    'races.json:ascentM',
    'races.json:descentM',
    'results.json:ascentM',
    'results.json:descentM',
    /* **The one that is not a quantity at all, and the reason this list is now told
       file by file** (20.09.2026). A result is identified by a number the schema
       hands out (`/api/results`, `bigserial`), and a sequence that has handed out
       three and a half thousand rows has counted through 1900 to 2027 on its way.
       Named here and nowhere else: `id` permitted across the folder would permit a
       year of birth under that name in `competitors.json`, which is the one file
       this whole guard is about. */
    'results.json:id',
    'results.json:seconds',
    /* THREE SEASONS AND NOT A YEAR OF BIRTH, since 19.12.2026 (`RosterApi`): the season on sale, read once off
       the clock (`SeasonClock.seasonBeingPaidFor`); the season of each category, from the first season of the
       league to the season on sale; and the season of each membership, which `membership` cannot hold before
       2027. Served to the administration only. Their value in the file is 2027, the first season of the league. */
    'roster.json:competitors.categories.season',
    /* AND THE SEASON OF EACH ACT ON A MEMBERSHIP AND OF EACH PAYMENT, since phase 2 (19.12.2026, „cela istorija se
       vidi u „Sve sezone””): a season of the league, never a year of birth. */
    'roster.json:competitors.changes.season',
    'roster.json:competitors.memberships.season',
    'roster.json:competitors.payments.season',
    'roster.json:competitors.shirts.season',
    /* The season the line of a statement a payment task is about was taken for (owner, 20.12.2026, „svaka uplata u
       prikazu nosi svoju godinu”): a season of the league, never a year of birth. */
    'roster.json:competitors.tasks.season',
    'roster.json:seasonOnSale',
    'roster.json:shirtFiles.season',
    /* The first season a team scores in (V11, `team.first_season`), answered to the administration for „boduje od
       2027” (the plan of 20.12.2026): a season of the league and a fact about a team, never anybody's birth. */
    'teams.json:firstSeason',
  ]

  /**
   * What to do when the two cases below fail, written here because the failure message
   * is the only place the next person is standing.
   *
   * **Do not add the field to `MAY_HOLD_A_YEAR`.** It is the cheapest fix and it is
   * usually the wrong one: an entry here permits a year of birth at that exact path. `value` is the one to watch, because it is three fields in three
   * files (`comments.json`, `ducats.json`, `verification.json`) and a ducat is a round
   * number a step away from this band — `duk-sezonski-km` stands at 1000 today and 2000
   * is the next rung. `last` reaches 1000, `tierUpFrom` 500 and `step` 100.
   *
   * **What to do instead: look at the value.** If it is a year of birth or an age, it
   * must not be served at all, and that is this guard working. If it is a genuine figure
   * that has grown into this band, the honest fix is to say so in the same breath as
   * widening the list, and to say which files that widens it in. By value alone a ducat
   * of 2000 and a year of birth of 2000 cannot be told apart, and no guard here will
   * ever tell them apart; what can be told apart is a decision somebody wrote down and
   * one nobody did.
   */
  const READ_THIS_BEFORE_WIDENING_THE_LIST =
    'do NOT add this path to MAY_HOLD_A_YEAR to make this pass: that permits a year of' +
    ' birth at exactly that path. Look at the value first. See the note above' +
    ' MAY_HOLD_A_YEAR in this file.'

  const yearShaped = everyValue.flatMap((one) => {
    const year = asWholeNumber(one.value)

    return year !== null && year >= 1900 && year <= 2027 ? [{ ...one, year }] : []
  })

  it('serves of a birthday only what that member chose', () => {
    /* The shape each choice allows, and nothing else in the field: a whole date under „year", or anything at
       all under „none", is a date of birth its owner did not show. All three choices are in the file, so none
       of the three questions is asked of nobody. */
    const ALLOWED: Record<string, RegExp> = {
      none: /^null$/,
      year: /^"\d{4}"$/,
      full: /^"\d{4}-\d{2}-\d{2}"$/,
    }
    const members: { memberNumber: string; birthdayShown: string; birthday: string | null }[] = JSON.parse(
      readFileSync(join(MOCK, 'competitors.json'), 'utf-8'),
    )

    expect([...new Set(members.map((one) => one.birthdayShown))].sort()).toEqual(Object.keys(ALLOWED).sort())
    expect(
      members
        .filter((one) => ALLOWED[one.birthdayShown]?.test(JSON.stringify(one.birthday)) !== true)
        .map((one) => `${one.memberNumber}: ${one.birthdayShown}, ${JSON.stringify(one.birthday)}`),
    ).toEqual([])
  })

  it('holds the list of fields that may carry a year to the files themselves', () => {
    /* Both directions. A field on the list that is not in the files excuses something
       that is not there; a field in the files and not on the list is what the case after
       this is about, and it would find it, but this says which of the two went wrong. */
    const carrying = [...new Set(yearShaped.map((one) => one.path))].sort()

    expect(carrying, READ_THIS_BEFORE_WIDENING_THE_LIST).toEqual([...MAY_HOLD_A_YEAR].sort())
  })

  it('carries no year-shaped value in any other field, in any file', () => {
    /* The value and not the name, so a year of birth restored as `born`, as `age`, as
       `y` or with no new field at all lands here. Read as text or as a number alike. */
    const loose = yearShaped
      .filter((one) => !MAY_HOLD_A_YEAR.includes(one.path))
      .map((one) => `${one.path}: ${String(one.year)}`)

    expect(loose, READ_THIS_BEFORE_WIDENING_THE_LIST).toEqual([])
  })

  it('serves every category an age band, and only a band the rulebook has', () => {
    /* A category with no band at all, or with one invented, fails here: the one on the card and every
       one of a season he stands in (`Competitor.category`, `Competitor.categories`, V81). Held to
       `AGE_BANDS` rather than to four strings written out again, so the two cannot drift: the rulebook
       fixes the bands and `categories.ts` is where the portal keeps them (PDL P7). */
    const members: { memberNumber: string; category?: { ageBand?: unknown } | null; categories?: { ageBand?: unknown }[] }[] =
      JSON.parse(readFileSync(join(MOCK, 'competitors.json'), 'utf-8'))

    expect(members.length).toBeGreaterThan(30)

    const bands = members.flatMap((one) =>
      [...(one.category === null || one.category === undefined ? [] : [one.category]), ...(one.categories ?? [])].map(
        (category) => ({ memberNumber: one.memberNumber, ageBand: category.ageBand }),
      ),
    )

    expect(bands.length, 'no category is served, so nothing below is asked of anything').toBeGreaterThan(30)

    const wrong = bands
      .filter((one) => typeof one.ageBand !== 'string' || !AGE_BANDS.some((b) => b === one.ageBand))
      .map((one) => `${one.memberNumber}: ${String(one.ageBand)}`)

    expect(wrong).toEqual([])
  })
})
