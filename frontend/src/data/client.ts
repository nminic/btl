/* The only module that knows where THE DATA comes from.
 *
 * **SINCE 21.09.2026 IT FETCHES `/api`, AND THAT IS THE WHOLE OF THE SWITCH THIS
 * FILE EXISTED TO WAIT FOR.** No screen that draws a resource calls fetch, and none
 * of them knows where the answer came from; that is what made one constant enough
 * to move fourteen resources at once, which is what ADL A50 asks for („gasi se
 * odjednom, a ne resurs po resurs").
 *
 * **AND „ONE CONSTANT AND NOTHING ELSE" WAS STILL FALSE, which is why this file
 * spent a month saying so.** What moved with the constant is written down here
 * rather than left to be rediscovered, because a sentence promising the switch is
 * one line is what somebody plans the next one by:
 *
 * <ul>
 * <li>`.json` came off the address. A resource is asked for by name now, and the
 * answer's sort is the server's business.</li>
 * <li>Three fields the answer has not got left the types: `competitor.active`
 * entirely, `pairs.since` entirely, and `team.crop` gained a nothing. Two more
 * became conditional, `membershipBasis` and `referralCode`, because the answer
 * carries them to the administration and to the caller's own row and to nobody
 * else.</li>
 * <li>Two questions changed shape rather than losing a field. „Is this member
 * active" became „is this member on the list", because the server does not answer
 * for one whose fee has lapsed. And „who administers this team" became „did the
 * reader found it" (`data/teamAdmin.ts`), because the seat leaves only to the
 * administration.</li>
 * <li>One count moved to the server whole: how many members somebody brought in was
 * counted here over a field (`referredBy`) that is a KEY on the server and is
 * answered to nobody, so it arrives as `referredCount` instead.</li>
 * </ul>
 *
 * **What was measured on 20.09.2026, and is kept here because it is the record of
 * why this took two more days.** All fourteen names had a GET route, which
 * `contract.test.ts` holds, and **a declared address is not an answer a screen can
 * read**: on the morning of that day none of the fourteen answered in the shape read
 * here. Ten carried a text identity where the schema says `bigserial` (A36 O1);
 * `events.featured` and `races.renamed` carried „yes" and „no" where it says
 * `boolean`; `pages` was a record keyed by address here and a list there. The shapes
 * were closed that day and the FIELDS were not, and the owner's order was „Uskladi
 * oblike, pa polje po polje odluci". The fields were decided one by one over the two
 * days after it, through PRs 327 to 334, and this is the day after the last of them.
 *
 * **That one shape WAS `verification`, and it reached the owner as a crash before it
 * reached anybody as a decision (22.09.2026).** What stood here said it „answers
 * grouped by queue and carries nine fields fewer than the screen draws, and its shape
 * is a decision the owner has not taken". Both halves were true and naming them was
 * not enough: grouped, each `{queue, waiting}` wrapper passed this portal's own filter
 * for an item - it has a `queue`, and `decisions[undefined]` is undefined - so the
 * Timovi tab drew a wrapper as though it were an item and threw on `undefined.trim()`.
 * The answer is a flat list now, like the other thirteen, and the shape is measured
 * rather than named: `servedShape.test.ts` has no resource left in its `notSeen` list.
 * A list of `ServedPendingItem` and not of `PendingItem`, which is a distinction worth
 * the two words: six names have no home in the schema and are filled in by
 * `pages/admin/pending.ts`, and two more arrive in another SORT - the key as a number,
 * and the member number as text or as nothing at all. The fields it still does not
 * carry are in `PENDING.md`, each with the table that has nowhere to hold it, and what
 * the screens do with the answer as it really comes is measured in
 * `data/theRealAnswer.test.tsx`.
 *
 * **Two more things speak to `/api` and are not resources, and that has been true
 * since before the switch.** `pages/account` spends a link out of a message on
 * `/api/password-reset` and `/api/email-confirmation`, and `session/theServer.ts`
 * on `/api/sign-in`, `/api/sign-out` and `/api/me`. Those are writes, and the
 * question of who is asking; none of them has a shape on the list below, and none of
 * them goes through the cache.
 *
 * The files are served rather than imported so a million and a half bytes of
 * results stay out of the JavaScript bundle, and so the screens go through a
 * real request with a real loading state.
 */

const BASE = '/api'

export const RESOURCE_NAMES = [
  /* Who has said they are going to which event (owner, 11.08.2026). Its own
     record and not a list on the event: it is written by members and read by
     members, and an event is written by administration. */
  'attendance',
  'ducats',
  /* What members wrote about an event, after a moderator let it out (owner,
     06.08.2026). Its own record and not the queue it came through: the queue is
     what is waiting, and reading a published comment out of it would mean every
     screen that draws comments has to know what "decided" means. */
  'comments',
  'competitors',
  'events',
  /* THE SEASONS THE FREEZE HAS WRITTEN DOWN (`FrozenSeasonApi`, 05.11.2026), and only the list: the
     tables of one of them are read at `/api/frozen-tables/{season}` by `data/useFrozenTables.ts`, an
     address with a number in it that no name here can stand for. Public, and the same to every reader. */
  'frozen-seasons',
  /* WHAT WAS WRITTEN TO WHOEVER IS ASKING, PLUS WHAT WAS WRITTEN TO THE WHOLE LEAGUE
     (V13: „a message may be addressed to one member or to the whole league, and EMPTY
     MEANS EVERYBODY"). The seventeenth, since 27.09.2026, and the third name here that
     was ANSWERED long before it was ever asked for: `GET /api/inbox` has served this
     since `InboxApi` went in, and the three screens that draw a message read a list the
     browser itself was holding instead.

     **What that cost is the whole reason for this name, and it was measured on the owner
     rather than reasoned about.** He refused a photograph with a reason on 27.09.2026,
     the message arrived, he signed out and in, and IT WAS GONE. Seven places in six classes
     write into `message` on the server - the decision he took is one of them
     (`VerificationWriteApi.tell`) - so what he was shown was never the row the server
     had kept. It was the browser's own copy, held in `useState`, and a copy in a
     component dies with the component.

     THE FIRST NAME ON THIS LIST WHOSE ANSWER IS DIFFERENT FOR EVERY CALLER, and the cache
     above is keyed by name with nobody in the key. That is safe for exactly as long as a
     visit is one person, AND A VISIT IS NOT ONE PERSON: measured 27.09.2026, signing out and
     signing back in happen IN PLACE - `AccountMenu` calls `signOutOfTheServer()` and
     `signOut()`, `SignIn` calls `signInWith` and `navigate`, and not one of the four reloads
     anything. So this name is dropped from the cache the moment the caller changes, which is
     `theInboxNowBelongsTo` in `data/useResource.ts`, and that is the one thing on this list
     that a name in the key would otherwise have had to buy.

     **THIS SAID „THE ONE NAME", AND IT WAS NOT THE ONLY ONE THAT DEPENDS ON WHO IS ASKING
     (02.10.2026).** `competitors` and `teams` do as well: a member who hides his profile is
     answered to a reader who may not read a hidden profile without his team and his picture and to
     an active member or the administration with both (PDL, section 16; PDL P23, 03.10.2026), and a
     team tells a member whether he founded it. Nobody hands those two a
     member, so no hook of theirs could drop them; the session does, when the reader changes
     (`session/theCachesFollowTheReader.ts`). Which names depend on the caller is read out of the
     backend rather than out of this sentence, by `session/everyNameThatDependsOnTheReader.test.ts`. */
  'inbox',
  'leagues',
  /* EVERYTHING THE ONE ASKING IS WAITING TO HEAR BACK ABOUT (`MyApplicationsApi`). The
     eighteenth, since 28.09.2026, and the fourth name here that was ANSWERED long before
     anything asked for it.

     **Why a screen needs it at all, which is a fact about two routes rather than a
     preference.** `GET /api/inbox` answers `teamInvitationId` and nothing else about the
     question it carries, while `PUT /api/teams/{id}/invitations/{invitation}` needs the TEAM
     in its path as well. This is the only route that hands the invited member both halves,
     which `data/useResource.ts` wrote down as the boundary that increment ended on: „the
     screen it is owed is the increment that reads `/api/me/applications`."

     **THE FIRST NAME ON THIS LIST WITH A SLASH IN IT, and that is the address rather than a
     nesting.** `addressOf` builds `/api/<name>`, the route really is declared at
     `/api/me/applications` (`MyApplicationsApi`, a `@GetMapping` `data/contract.test.ts`
     reads out of the Java source), and a name that dropped the `me/` would be this file
     inventing an address the backend does not answer.

     **THE SECOND NAME A HOOK DROPS WHEN THE CALLER CHANGES**, after `inbox`, and the
     cache above is keyed by name with nobody in the key. It is dropped the moment the caller
     changes for exactly the reason written over `inbox`: signing out and back in happen IN
     PLACE, so a visit is not one person. That is `theWaitingNowBelongsTo` in
     `data/useResource.ts`. */
  'me/applications',
  /* THE ASKER'S OWN RUNS THAT NOBODY HAS COUNTED: the ones waiting on a moderator and the ones
     a moderator sent back with a reason (`MyResultSubmissionsApi`, R2 of the results flows).
     „Moji rezultati" drew them out of the browser's own session until 10.10.2026, so a run a
     member really sent was gone from his list the moment he reloaded the page, and a refusal
     never reached the list at all once the moderator's queue had moved onto the server.

     **THE THIRD NAME A HOOK DROPS WHEN THE CALLER CHANGES**, after `inbox` and
     `me/applications`, for the reason written over `inbox`: signing out and back in happen in
     place. That is `theSubmissionsNowBelongTo` in `data/useResource.ts`. */
  'me/result-submissions',
  'moderators',
  /* WHEN THE TEXT OF EACH WRITTEN PAGE LAST CHANGED, AND WHEN IT CHANGES NEXT (`PageDaysApi`, 23.12.2026): public, two
     days per page and nothing else. An address of its own and not two fields of `pages`, because that answer keeps the
     bytes it had before the pages had versions. */
  'page-days',
  'pages',
  /* THE SCREEN „STATIČNE STRANE” (`PageWriteApi.standing`, 23.12.2026): one row per page, under the right
     `entity:pages` and 404 to whoever has not got it, the same list to everybody who may read it. */
  'pages/standing',
  'pairs',
  /* HOW THE SYSTEM IS, on the panel of the administration (`PanelHealthApi`, 27.12.2026): one answer, not a list, and 404 to
     everybody but the administrator. */
  'panel/health',
  /* THE BLOCK „SEZONA” OF THE PANEL OF THE ADMINISTRATION (`PanelSeasonApi`), the administrator's alone: counted over the
     competitors and their payments, so it goes with `roster` ({@link GO_WITH}). */
  'panel/season',
  /* THE BLOCK „Mejlovi” OF THE PANEL OF THE ADMINISTRATION (`PanelMailApi`, 27.12.2026): how many letters went and were
     refused each day. To the administrator alone, 404 to the rest, and the same to every administrator. */
  'panel/mail',
  /* THE LAST THREE NOTES OF THE ADMINISTRATION ABOUT ANY COMPETITOR (`CompetitorNotesApi`, 27.12.2026), the administrator's
     alone. They go with `roster`, since a deleted competitor takes his notes with him. */
  'panel/notes',
  /* Every town in the region from five hundred people up, and every town in the
     world from fifteen thousand up, with the country each belongs to (owner,
     10.08.2026). The codebook is 1300 KB, which is why it is a resource and not
     an import: it is asked for when somebody starts typing a place, and on no
     other screen. */
  'places',
  /* What membership costs, and when each price is the one in force (owner, 04.08.2026:
     „cene su javne u Clanu 14 Pravilnika"). The fifteenth, since 26.09.2026, and the one
     resource that was already answered while nothing read it: `/api/pricing` has served
     `price_row` since the codebooks went in, and the three screens that quote a price read
     a constant compiled into the bundle instead. What that cost is the boundary
     `PricingWriteApi` names in its own heading - an administrator raised a price through
     the route and the page a member reads, together with the QR code he scans, went on
     carrying the old number. */
  'pricing',
  'pricing/standing',
  'races',
  'results',
  /* WHOEVER A MODERATOR WHO CHECKS RESULTS MAY ENTER A RUN FOR (`ResultsByTheLeagueApi`, PDL P9,
     18.10.2026): every member ever given a number, active or not, three fields each. Not `roster`,
     which answers people with their fees and seasons under rights a
     moderator of the results need not hold. Not answered to the reader either: it is the same list
     to everybody who may read it, and 404 to the rest, so it is not among the names a change of
     reader drops (`session/theCachesFollowTheReader.ts`). */
  'results/runners',
  /* THE SCREEN „TAKMIČARI” OF THE ADMINISTRATION (`RosterApi`, owner, 19.12.2026): one row per competitor.
     The same list, whole, to everybody who holds `entity:members`, and 404 to the rest (26.12.2026). A change of
     reader drops it all the same (`session/theCachesFollowTheReader.ts`). */
  'roster',
  /* WHO HAS A NOTE AND HOW MANY (`CompetitorNotesApi`, 27.12.2026), the administrator's alone and so an address of its own:
     `roster` is answered to a moderator as well, who may not learn that there is one. */
  'roster/notes',
  /* THE SPONSOR OF THE DAY AND THE STRIP OF THE FRONT PAGE (`SponsorApi`, PDL 24.11.2026, „Strana za
     upravljanje sponzorima"), public as the front page is, and the second name on this list that asks in
     a LANGUAGE (after `pages`): the description is the reader's, and Serbian where no English is written,
     so the address carries `?lang=` and the two languages are two answers in the cache. The sponsor of
     the day is worked out by the server in the league's time zone, so every visitor of a day reads the
     same one and nothing here counts days. */
  'sponsors',
  /* EVERY SPONSOR, AS THE ADMINISTRATION'S LIST DRAWS THEM (`SponsorWriteApi.all`), under the right
     `entity:sponsors` and 404 to whoever has not got it (ADL A8). The same list to everybody who may read
     it, so, like `results/runners`, it is not among the names a change of reader drops. A slash in it for
     the reason `me/applications` gives: the route really is declared at `/api/sponsors/all`. */
  'sponsors/all',
  'teams',
  /* THE RESULTS OF THE RACES THE LEAGUE DOES NOT SCORE (PDL, 14.11.2026, „Ostale discipline kao lična
     evidencija"): the same row as `results`, with 0 points, and read by „Moji rezultati", the page of an
     event and, since 22.11.2026, the profile through one member's own answer of this name
     (`ONE_MEMBERS_DOORS`). A name of its own and not a flag on `results`, because
     `/api/results` serves only the scored ones and every counter on the portal reads that list: an
     unscored result must never reach one of them (`data/unscoredResults.ts`). */
  'unscored-results',
  'verification',
] as const

export type ResourceName = (typeof RESOURCE_NAMES)[number]

/** What the visit's cache can be asked for: a name above, a door of one member that is no name of its own
 *  (`standing`, see {@link ONE_MEMBERS_DOORS}), or the door of one event (see {@link ONE_EVENTS_DOOR}). */
export type ReadableName = ResourceName | OneMembersDoor | OneEventsDoor

/**
 * What the server calls the parameter, held once so the address and every case that reads it
 * are one text rather than two that have to be kept equal.
 *
 * <p>It is `lang` while the column behind it is `language`, and that is deliberate on the
 * server's side too ({@code PageApi.THE_LANGUAGE_ASKED_FOR}): the parameter is named for the
 * `lang` attribute a screen reader reads, and the column is named for the thing it holds.
 */
const THE_LANGUAGE_ASKED_FOR = 'lang'

/**
 * THE ADDRESS OF A RESOURCE, AND THE ONE PLACE THAT KNOWS HOW A LANGUAGE GETS INTO IT.
 *
 * <p>Read by all four of {@link request}, {@link loadResource}, {@link arrivedResource} and
 * {@link clearResourceCache}, so those four cannot disagree about what the address is. That
 * is the whole reason it exists as a function: the two caches below are keyed by what comes
 * out of here, so a fetch that built its address one way and a cache that built it another
 * would hand one language's answer to the other reader and nothing would say so.
 *
 * <p><b>Why the language rides in the address rather than beside it.</b> `PageApi`'s own
 * heading settles this on the server's side and this is the other half of it: „A query string
 * is part of the address, so the edge holds the two languages as two resources." Anything
 * outside the address - a header, a cookie - would have to be varied on at the edge, „što
 * ruši keširanje na ivici (ADL.md, A6)" (PDL P18). The same sentence decides the cache here:
 * two languages are two addresses, therefore two entries, and nothing has to be dropped when
 * a reader switches language.
 *
 * <p><b>The fourteen names that pass no language get back exactly the address they had
 * before</b> - `/api/<name>`, byte for byte - so nothing about them moves. This is not the
 * shape `inbox` needed and the difference is worth the sentence: that answer differs per
 * caller at ONE address, so it is dropped when the caller changes
 * (`theInboxNowBelongsTo`, `data/useResource.ts`). A written page in two languages is two
 * addresses, so there is nothing to drop.
 *
 * <p><b>A tag and not a `Locale`, and that is a boundary rather than looseness.</b> This
 * module imports nothing from `i18n/` and this is the parameter that would have made it: what
 * the server is asked for is a language TAG, its own check is of the shape and not of a list
 * (`PageApi.A_LANGUAGE_TAG`), and this file's one job is to turn a name and what was asked
 * into an address. `data/useResource.ts` is the layer that knows the portal's locales, and it
 * is the one that imports them. The encoding is therefore real rather than decorative: it
 * cannot change anything for `sr` or `en`, but this signature does not promise it will only
 * ever be handed one of those.
 */
export function addressOf(name: ReadableName, language?: string, member?: string): string {
  if (member !== undefined) {
    return `${BASE}/${isAnEventsDoor(name) ? 'events' : 'competitors'}/${encodeURIComponent(member)}/${name}`
  }

  return language === undefined
    ? `${BASE}/${name}`
    : `${BASE}/${name}?${THE_LANGUAGE_ASKED_FOR}=${encodeURIComponent(language)}`
}

/**
 * THE NAMES THAT ALSO ANSWER FOR ONE MEMBER, at `GET /api/competitors/{memberNumber}/<name>`
 * (`ResultApi.resultsOf`, inkrement „Poboljšanje performansi”, korak 1, owner, 21.11.2026: „Profil traži
 * samo rezultate tog člana ... umesto rezultata cele lige”).
 *
 * <p><b>A NARROWER ANSWER OF THE SAME NAME, and never a name of its own</b>, the way a language is a
 * narrower answer of `pages`: the server serves at that address exactly the rows of `/api/<name>` with his
 * number on them, so whatever makes the league's answer out of date makes his out of date as well. That is
 * why {@link clearResourceCache} drops every member's answer of a name together with the name, and why
 * nothing that writes a result has to know that the profile reads it this way.
 *
 * <p><b>`standing` IS THE ONE THAT HAS NO LEAGUE'S ANSWER BESIDE IT</b> (`CompetitorStandingApi`, owner,
 * 25.12.2026): his places month by month and his personal records are worked out from the results and are
 * asked of one member at a time, so there is no `/api/standing` and the name is not in
 * {@link RESOURCE_NAMES}. It is dropped with `results`, which it follows from ({@link GO_WITH}). `map` is the second
 * such (`data/hisMap.ts`, 28.12.2026): where he ran and where he plans to, dropped with everything it is put together of.
 */
export const ONE_MEMBERS_DOORS = ['results', 'unscored-results', 'standing', 'map'] as const

/** One of {@link ONE_MEMBERS_DOORS}: the only names a member number may be handed with. */
export type OneMembersDoor = (typeof ONE_MEMBERS_DOORS)[number]

/**
 * THE ONE NAME ASKED OF AN EVENT, at `GET /api/events/{slug}/editions` (`data/servedEditions.ts`): the running it
 * names and every other running of the same race, each with its races and the runs of our members. It has no
 * answer for the whole league, the way `standing` has none, and what stands in the place of the member number is
 * the address of the event. Dropped with the events, the races and the results it is put together out of
 * ({@link GO_WITH}).
 */
export const ONE_EVENTS_DOOR = 'editions'

/**
 * AND THE OTHER ONE: the courses of its races with their maps, at `GET /api/events/{slug}/courses` (`data/courses.ts`).
 * Dropped with the events and the races it hangs off, and by whoever sends, changes or takes away the course of one race
 * ({@link dropTheCourses}).
 */
export const COURSES_DOOR = 'courses'

/** Every name that is asked of one event. */
export const ONE_EVENTS_DOORS = [ONE_EVENTS_DOOR, COURSES_DOOR] as const

export type OneEventsDoor = (typeof ONE_EVENTS_DOORS)[number]

const isAnEventsDoor = (name: ReadableName): boolean => ONE_EVENTS_DOORS.some((door) => door === name)

async function request<T>(name: ReadableName, language?: string, member?: string): Promise<T> {
  const response = await fetch(addressOf(name, language, member))

  if (!response.ok) {
    throw new Error(`Cannot load ${name}: ${response.status}`)
  }

  /* Written out rather than left to `json()`, which is typed `Promise<any>` and
     would carry the same claim into `T` with nothing said. That is worse than
     the assertion, not better: the linter cannot see a type, so an `any` here
     would be the one lie on the portal that nothing reports. This is the third
     of the named places below, and it goes when the answers have a known shape.
  */
  // oxlint-disable-next-line typescript/consistent-type-assertions
  return (await response.json()) as T
}

/* One request per resource per visit. Without this every screen change fetches
 * and parses the whole result set again, and on QA the no-store header means
 * the browser cannot help either. The promise is cached rather than the value,
 * so two screens mounting at once share a single request.
 *
 * A failure is not cached: it is dropped so the next attempt can succeed.
 *
 * **KEYED BY THE ADDRESS AND NOT BY THE NAME SINCE 28.09.2026**, which is what let one name
 * answer in two languages. Keyed by name, `/en/uslovi-koriscenja` was served whatever
 * `/sr/uslovi-koriscenja` had already fetched: measured before the change, switching the
 * language on a written page made NO new request and left the Serbian text on screen. The key
 * comes out of {@link addressOf} and out of nowhere else, so what is fetched and what is
 * stored cannot drift apart. */
const inFlight = new Map<string, Promise<unknown>>()

/* What has already arrived, kept beside the promise that fetched it.
 *
 * A promise cannot be read while a component renders, so a screen opened for the
 * second time still had to start empty and fill a moment later. That is not only
 * a flash: the reader who goes back to a table they had scrolled halfway down
 * lands on a page that is one loading box tall at the moment the router puts the
 * scroll back, so the browser has nowhere to scroll to and the position is lost
 * (owner, 04.08.2026). The value is what makes the second visit whole from the
 * first paint. */
const arrived = new Map<string, unknown>()

/* THE ADDRESSES OF ONE MEMBER'S ANSWERS, by the name each narrows (`ONE_MEMBERS_DOORS`), so that a drop
 * of the name can find them: they are keyed in the two maps above by an address with a number in it,
 * which the name alone cannot build. */
const oneMembersAnswers = new Map<ReadableName, Set<string>>()

/** The addresses filed under one name, made on first use so that no caller needs a branch for none. */
function oneMembersAnswersOf(name: ReadableName): Set<string> {
  let addresses = oneMembersAnswers.get(name)

  if (addresses === undefined) {
    addresses = new Set()
    oneMembersAnswers.set(name, addresses)
  }

  return addresses
}

/*
 * The two assertions below, with the one in `request` above, are three of the
 * four left under `src/` (ADL A14 bans them, and the linter refuses them
 * everywhere else; the fourth is in `pages/admin/entityForms.ts`).
 *
 * They are here because the two caches are one store holding twelve different
 * shapes, keyed by name, and what a name is worth is decided by the caller.
 * TypeScript has no way to say that: a map's value type is one type, so what
 * comes back out is `unknown` and the caller's `T` has to be put back on it.
 *
 * Not written round with `any`, which would let the same claim through in
 * silence. Left visible, named, and refused by default.
 *
 * **This promised that the day the backend arrived and the shapes were known by
 * name, this was the place that changed. That day came on 20.09.2026 and the
 * three stay, so the promise is replaced by what was measured.** Naming a shape
 * here would mean writing down one record type per resource and reading the two
 * caches by that name rather than by the caller's `T`, which is a change of its
 * own size and is written out below. What the shapes being closed changed is that
 * such a name would now be TRUE; it was not before, and that is why the first of
 * the two things this was waiting for is done.
 *
 * **And both of the things it was waiting for have now happened, so what is left
 * owing is this and nothing else.** The screens came to the shapes on 20.09.2026,
 * and the resources that know who is asking arrived over the two days after
 * (P-javno, 13.09.2026, and PRs 330 to 334). The switch above is done and the three
 * assertions are still here, which is the measurement rather than the plan: naming
 * a shape per resource is a change of its own size and nothing about it got easier
 * or harder on the day `BASE` moved.
 *
 * `arrivedResource` is the one of the three that a table of shapes by resource
 * name would actually remove, because an object typed `{ [K in ResourceName]?:
 * Shapes[K] }` reads and writes by key without a claim. It is left as it is
 * because the signature would then be keyed by name rather than by the caller's
 * `T`, and `useResource` and every one of its callers would have to follow; a
 * change of that size is its own PR. `loadResource` would not fall out even
 * then: the stored value wraps the indexed type in a promise, and TypeScript
 * refuses the correlated write.
 */
export function loadResource<T>(name: ReadableName, language?: string, member?: string): Promise<T> {
  const at = addressOf(name, language, member)
  const cached = inFlight.get(at)

  if (cached !== undefined) {
    // oxlint-disable-next-line typescript/consistent-type-assertions
    return cached as Promise<T>
  }

  /* ONE MEMBER'S ANSWER IS FILED UNDER THE NAME IT NARROWS, so that dropping the name drops it too
     (see {@link ONE_MEMBERS_DOORS}). Filed as it is asked for, before the answer is in: a drop that comes
     while it is on its way must throw it away like any other read of the name. */
  if (member !== undefined) {
    oneMembersAnswersOf(name).add(at)
  }

  const promise = request<T>(name, language, member)
    .then((data) => {
      /* **KEPT ONLY WHILE THIS IS STILL THE READ THE VISIT HOLDS FOR THE ADDRESS** (review of PR 618,
         round 1). `clearResourceCache` throws a promise away when the answer it will give has stopped
         being the visit's: a caller that changed (`theInboxNowBelongsTo`), a write that went through. An
         answer that arrives after that is an answer to a question nobody is asking any more, and
         writing it down would put the previous caller's mail where the next one's screen looks first.
         The promise is still handed to whoever holds it, which is their own read and their own business. */
      if (inFlight.get(at) === promise) {
        arrived.set(at, data)
      }

      return data
    })
    .catch((error: unknown) => {
      /* **A PROMISE REMOVES ITS OWN ENTRY AND NOBODY ELSE'S** (review of PR 618, round 2, measured).
         A read that `clearResourceCache` threw away and a newer read of the same address started can
         be out at once; the older one failing late used to delete the entry of the newer, so its answer
         was not kept, `isTheReadHeld` said no, and a reader showing the failure of the address was never
         told that it had arrived (and the next reader asked the server a third time for what the visit
         was already waiting for). The same identity the answer above is kept by. */
      if (inFlight.get(at) === promise) {
        inFlight.delete(at)
      }

      throw error
    })

  inFlight.set(at, promise)

  return promise
}

/**
 * WHETHER THIS READ IS STILL THE ONE THE VISIT HOLDS FOR ITS ADDRESS, as opposed to one that
 * {@link clearResourceCache} has thrown away since it was started (review of PR 618, round 1).
 *
 * <p>Asked by a reader before it tells the others that its address has arrived: only an answer the
 * cache itself kept is news to them. The promise is compared by identity, which is the one thing a
 * newer read of the same address cannot share with an older one.
 */
export function isTheReadHeld(
  read: Promise<unknown>,
  name: ReadableName,
  language?: string,
  member?: string,
): boolean {
  return inFlight.get(addressOf(name, language, member)) === read
}

/**
 * What this visit already holds for a resource, or nothing where it holds none.
 *
 * Read while rendering, which is the whole point of it: absence here means the
 * screen has to wait, and that is a fact about the visit rather than a failure.
 */
export function arrivedResource<T>(name: ReadableName, language?: string, member?: string): T | undefined {
  const known = arrived.get(addressOf(name, language, member))

  // oxlint-disable-next-line typescript/consistent-type-assertions
  return known === undefined ? undefined : (known as T)
}

/**
 * Tests start from an empty cache when this is called with nothing, which is what every
 * `serving()` in the suite still does.
 *
 * **A name narrows the clearing to one resource, since 25.09.2026.** The screens that write
 * call it after their own write goes through - `AdminLeagues.tsx` on `'leagues'` among them,
 * and until 21.11.2026 `Leagues.tsx` as well, when the terms and the prizes were still changed
 * there - so the NEXT mount of any screen that reads the resource asks the server again rather
 * than reading what this visit fetched before that write. Before that day nothing in the application
 * called this at all; both screens held what they wrote in the session's own provider
 * instead, which is what let them survive being unmounted without asking again, and this
 * cache staying full for the whole visit was never the fault while that was true.
 *
 * **A language narrows it further, and it is asked for through {@link addressOf} like
 * everything else here.** Nothing calls it that way today - the one name that carries a
 * language is `pages`, and nothing on the portal writes a written page (ADL, 18.09.2026:
 * „Upisne rute za strane nema i nece je biti"). It takes the argument regardless, because
 * the alternative is worse than an argument nobody passes: without it this function would
 * build `/api/pages`, an address the cache has not held since the language went into it, and
 * a caller clearing the written pages would be handed a silence that reads as success.
 */
export function clearResourceCache(name?: ResourceName, language?: string): void {
  if (name === undefined) {
    inFlight.clear()
    arrived.clear()
    oneMembersAnswers.clear()
    RESOURCE_NAMES.forEach(wasDropped)
    tellWhoWatchesTheDrops()

    return
  }

  for (const one of [name, ...(GO_WITH[name] ?? [])]) {
    drop(one, language)
  }

  tellWhoWatchesTheDrops()
}

function drop(one: ReadableName, language?: string): void {
  /* The name's own address and every member's answer of it (see {@link ONE_MEMBERS_DOORS}); and, asked with no
     language, the name's answer in every language this visit holds, since 25.11.2026: the page of an event reads
     `events` in the reader's language (`useEventsInTheReadersLanguage`), and the seven writes that drop `events`
     name no language, so without this the page would go on drawing the event as it stood before the write. */
  const inEveryLanguage = language === undefined ? everyLanguageOf(one) : []

  for (const at of [addressOf(one, language), ...oneMembersAnswersOf(one), ...inEveryLanguage]) {
    inFlight.delete(at)
    arrived.delete(at)
  }

  oneMembersAnswersOf(one).clear()
  wasDropped(one)
}

/** The courses of every event this visit has read are out of date: one race was given a course, or lost it. */
export function dropTheCourses(): void {
  drop(COURSES_DOOR)
  tellWhoWatchesTheDrops()
}

/** Every address of a name asked for in a language that the two caches hold now, whatever the language. */
function everyLanguageOf(name: ReadableName): string[] {
  const inALanguage = `${addressOf(name)}?${THE_LANGUAGE_ASKED_FOR}=`

  return [...new Set([...inFlight.keys(), ...arrived.keys()])].filter((at) => at.startsWith(inALanguage))
}

/**
 * THE NAMES WHOSE ANSWER IS OUT OF DATE WHENEVER ANOTHER ONE'S IS, dropped with it.
 *
 * <p>**The results of the scored races and of the unscored ones are two answers about one table**
 * (`result`, split by `scored_race`, V99): whatever takes a result away, a deletion of the member, of
 * the event or of a race, a save that takes races away or a correction, takes it from whichever of the
 * two it was in, and the screen that asked cannot tell which. So every place that drops `results` drops
 * `unscored-results` with it, by being this call, and there is no list of those places to keep (the
 * finding of the review of PR 728, „Nijedno zatečeno brisanje ne briše keš `unscored-results`”, on six
 * of them). The other way round is not said: what moves only an unscored result (none does yet) has no
 * reason to drop the scored list.
 *
 * <p>**And what one member's places and records are worked out from is the scored results**, so his `standing` goes
 * with them as well; the unscored ones enter neither.
 *
 * <p>**The editions of an event are the events, the races and the results put together**, so they go with any of the
 * three. Its courses hang off the races and are asked for by the address of the event, so they go with those two.
 *
 * <p>**The map of a member is his runs, the ones the league does not score too, and the races he is going to**, each at the
 * town of its event, so it goes with all five.
 *
 * <p>**The season on the panel of the administration is counted over the competitors**, their memberships and their
 * payments, and whatever changes any of the three drops `roster`, so it goes with it.
 */
const GO_WITH: Partial<Record<ResourceName, readonly ReadableName[]>> = {
  results: ['unscored-results', 'standing', 'map', ONE_EVENTS_DOOR],
  'unscored-results': ['map'],
  attendance: ['map'],
  events: ['map', ONE_EVENTS_DOOR, COURSES_DOOR],
  races: ['map', ONE_EVENTS_DOOR, COURSES_DOOR],
  roster: ['panel/season', 'roster/notes', 'panel/notes'],
  'roster/notes': ['panel/notes'],
}

/**
 * HOW MANY TIMES THE CACHE OF A NAME HAS BEEN DROPPED DURING THIS VISIT, and who is told when it
 * is (PENDING 29561, measured on 18.10.2026 on the header of every administrative screen).
 *
 * <p><b>Why a count lives beside the cache.</b> {@link clearResourceCache} throws a promise away
 * and says nothing to a component that already put the answer it gave into its own state. The
 * counter in the header (`app/Shell.tsx`) is such a component: it stands beside the outlet and
 * never comes down while a moderator is signed in, so a member who sent a comment or proposed a
 * team (both drop `verification` once the server has taken the row) saw the queue grow under the
 * screen and the number over it stay where it was: „Administracija 15" before and after.
 *
 * <p><b>Not every reader of every name is made to read again, and that is still the boundary
 * `HowToRead.revision` states</b> (`data/useResource.ts`): one deletion of a member (`admin/RosterWindows.tsx`) drops
 * nine names in one breath. This only COUNTS, and a reader that wants to follow a name asks the
 * count (`useHowManyTimesDropped`) and puts it into its own `revision`. The only readers that do
 * are those of the queue (`admin/pending.ts`), which the header, the tabs and the cards count
 * through.
 *
 * <p>A full clear (the tests' own, which every case starts with) counts for every name, and a
 * clear narrowed to a language counts for its name: nothing that is dropped goes uncounted.
 */
const drops = new Map<ReadableName, number>()

/** Everybody who wants to know that something was dropped. A `Set`, so that unsubscribing is by
 *  identity and the same listener twice is one. */
const whoWatchesTheDrops = new Set<() => void>()

function wasDropped(name: ReadableName): void {
  drops.set(name, (drops.get(name) ?? 0) + 1)
}

function tellWhoWatchesTheDrops(): void {
  for (const listener of [...whoWatchesTheDrops]) {
    listener()
  }
}

/** How many times this name has been dropped; the snapshot half of `useSyncExternalStore`. */
export function timesDropped(name: ReadableName): number {
  return drops.get(name) ?? 0
}

/** Calls `listener` after every drop of anything, and returns the way to stop. The subscribe half
 *  of `useSyncExternalStore`; a listener that wants one name asks {@link timesDropped} for it. */
export function watchTheDrops(listener: () => void): () => void {
  whoWatchesTheDrops.add(listener)

  return () => {
    whoWatchesTheDrops.delete(listener)
  }
}
