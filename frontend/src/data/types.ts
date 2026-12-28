/* Domain types, in the terminology fixed by ADL A2: an event (dogadjaj) holds
 * one or more races (trka). The word "distance" is never an entity, because
 * timed and free races have no fixed length.
 */

import type { AgeBand } from './categories'

export type Gender = 'M' | 'F'

/**
 * Which square of a picture is the picture, as three fractions.
 *
 * Here rather than beside the arithmetic that reads it (components/crop.ts),
 * because it is part of two records and a record cannot be described in terms
 * of a component: a team keeps one, and so does a picture waiting for a
 * moderator. What each number means, and why they are fractions rather than
 * pixel edges, is written where the arithmetic is.
 */
export type Crop = { x: number; y: number; size: number }

/** The five length categories from PDL P5. Marathon and half marathon are
 *  recognised by the exact value 42.2 and 21.1, with no tolerance. */
/* Shortest to longest, the same order as CATEGORIES in derive.ts, which is
   where the order is decided and where a test holds it. */
export type RaceCategory = 'short' | 'half' | 'long' | 'marathon' | 'ultra'

/* What a coloured dot beside an event can say, which is the five lengths and one
   thing besides: that the event holds a race which fixes no length at all.

   **Not a sixth `RaceCategory`.** That list is read in thirteen places across seven
   files and by five families of words: the ring on a profile, the filter of the
   standings, the boards by length, the rotation on the front page. None of them has
   anything to say about a race with no fixed length, because such a race belongs to
   no board and has no ring segment; the owner asked for a colour **in the calendar**
   on 30.08.2026, not for a sixth length in the whole portal. Measured before the
   code was written, and it is what kept `CATEGORIES` at five.

   A list rather than a union, so the guard over the words for these can be walked
   (`i18n/keys.test`). Written out rather than spread from `CATEGORIES`, which lives
   in `data/derive.ts` and would make this file depend on that one; a case holds the
   two to each other instead (`derive.test.ts`). */
export const DOTS = ['short', 'half', 'long', 'marathon', 'ultra', 'unmeasured'] as const

export type Dot = (typeof DOTS)[number]

/* What a race fixes before anybody runs it, and so what is left to the runner
   (PDL, from the specification on): a race of a **length** fixes the distance and
   the runner brings the time, a **timed** race fixes the time and the runner
   brings the distance, and a **free** race fixes neither and is run until its own
   goal is met, the way Round 'n' Around is.

   First in the list is what a race is unless somebody says otherwise, so the order
   is not cosmetic. That is the same reason `EVENT_KINDS` is ordered as it is, and
   this list is that one's shape on purpose: a list rather than a union, so a guard
   over the words for these can be walked (i18n/keys.test) and so the data can be
   held to them (data.test). A union is gone by the time anything runs. */
export const RACE_KINDS = ['length', 'time', 'free'] as const

export type RaceKind = (typeof RACE_KINDS)[number]

/* What is being put on: a scored race, an unscored race (owner, 14.11.2026: „Bodovana trka,
   Nebodovana trka, Trening, Skup"), a training session, or a gathering (owner,
   10.08.2026). The calendar has always carried things that are not races; this
   is the first field that says which is which. First in the list is what a new
   event is, so the order is not cosmetic.

   A list rather than a union, so the guard over the words for these can be
   walked (keys.test). A union is gone by the time anything runs. */
export const EVENT_KINDS = ['race', 'unscored', 'training', 'gathering'] as const

export type EventKind = (typeof EVENT_KINDS)[number]

/**
 * Whether an event of this kind has races under it: a scored race and an unscored one do, a training
 * and a gathering do not (PDL, 14.11.2026, fourth supplement of „Ostale discipline kao lična evidencija":
 * „Nebodovana trka" is chosen for the whole event and its races are filed and edited exactly as those of a
 * scored one). Asked of a WORD and not of the event, because the administration asks it of what is typed into
 * the form before anything is saved.
 */
export function kindHasRaces(kind: string): boolean {
  return kind === 'race' || kind === 'unscored'
}

/**
 * One member saying they are going to one RACE (owner, 28.11.2026: „Želim da se takmicari
 * prijavljuju ubuduće na nivou trke, a ne događaja"; one event until then, 11.08.2026). The event
 * is the race's to say (`Race.eventId`), so it is not served here a second time.
 *
 * A stated intention and nothing more: PDL P10 has said since the beginning that
 * signing up through the portal is „samo iskazana namera, ne obaveza".
 */
export type Attending = {
  raceId: number
  memberNumber: string
  /**
   * Whether a result of HIS on THIS race is in, as far as the reader may know (`AttendanceApi.Attendance`):
   * a counted one for every reader, and one still waiting only for the member himself and the administration.
   * Read by the profile (`going.ts`, `plannedBy`; owner, 07.12.2026, „Planirana trka nestaje sa liste
   * planiranih") and by the page of an event (`going.ts`, `goingTo`; owner, 26.12.2026). The calendar still
   * counts the row.
   */
  resultEntered: boolean
}

/* The three ways a membership of a season is held: a recorded payment, the fee waived by the
   Managing Board, and the balance (PDL P8, 26.09.2026: „Član se aktivira na tri načina"), which
   are the three words of `membership_basis_known` (V38). `balance` was missing here until
   18.10.2026, so a member let in on his balance was answered a word the portal did not know and
   was drawn with no basis at all. A list rather than a union, so what the server said can be
   looked FOR among them rather than asserted to be one of them (ADL A14, and the shape
   `SIGNED_IN_ROLES` already has): a word the answer carries that the portal does not know is
   „I was not told", not a fourth basis. */
export const MEMBERSHIP_BASES = ['payment', 'feeExempt', 'balance'] as const

export type MembershipBasis = (typeof MEMBERSHIP_BASES)[number]

/** What a member shows of their birthday on their own profile. */
export const BIRTHDAY_SHOWN = ['none', 'year', 'full'] as const

export type BirthdayShown = (typeof BIRTHDAY_SHOWN)[number]

/**
 * The category of ONE SEASON, as the server works it out (`CategoryOfASeason`): the age band
 * of that season and whether he runs in the beginners' category in it.
 *
 * The age band this member competes in, which is the whole of what the portal
 * is allowed to know about how old they are.
 *
 * **The band is stored and the year of birth is not, since 13.09.2026.** The
 * record carried `birthYear` and the band was worked out from it. That is the
 * right way round for a database and the wrong way round here: every field on
 * this record that is not behind the question of who is asking is public to
 * anybody who asks for the address, signed in or not (ADL A8), and the band is
 * not one of the three that are (`/api/competitors`). The category is public and the
 * date of birth is not, unless the member himself chose to show it on his profile, whole
 * or as the year alone (`birthday`, section 3 of the privacy policy). So the portal
 * carries the thing that is public and not the thing it was derived from.
 *
 * **What that costs, measured rather than guessed.** The band moves with the
 * calendar and this field does not: it is the band for `SEASON`. Counted over
 * the served data on 13.09.2026, 25 of the 32 members change band somewhere
 * between 2010 and 2027, so every screen that draws a category for an earlier
 * season now draws today's band for them. Keeping that exact would mean a band
 * per season, and that was measured too: from a band per season over 2010-2027
 * the **exact** year of birth comes back for those same 25 members, because the
 * season a band changes in fixes it. One band pins nobody: nought of the 32.
 *
 * **What one band does still give away, and the first draft of this got it
 * wrong.** It said the narrowest set of years a band is consistent with is
 * fifteen wide. That is true of the band READ ON ITS OWN and false of the record
 * it sits in. Nobody enters a league, joins a club, runs a race or writes a
 * comment before they are born, and all four of those are public and dated on
 * the same file or beside it. Measured against the years this change removed,
 * 000007's window is **eight** years wide (2003-2010, closed by a comment of his
 * dated 2010-05-08) and six of the 32 come in under fifteen. Every one of the 32
 * true years lies inside its window, so these are hard bounds and not a guess.
 *
 * **So the rule this field is under is not „the band gives nothing away".** It is
 * that a window is not a year: eight candidates is not a date of birth, and Član
 * 74 is about the date. What follows is a cost to weigh rather than a licence:
 * every further public fact with a date on it narrows these windows again, so one
 * is worth adding on its own merits and not on the grounds that the band already
 * reveals nothing.
 *
 * So exactness through history and a private date of birth cannot both be had out
 * of a public file, and this is the half the policy names. The other half is what
 * the backend is for (ADL A8).
 */
export type SeasonCategory = {
  season: number
  ageBand: AgeBand
  /**
   * Whether he runs in the beginners' category rather than in the one for his age in that season
   * (PDL P7): the wish of that season AND the right, worked out by the server, so a wish he no longer
   * has a right to reads as his band here.
   */
  beginner: boolean
}

/**
 * A member of the league, as `/api/competitors` answers for one.
 *
 * **WHETHER THE FEE IS STANDING IS NOT A FIELD HERE, AND SINCE 21.09.2026 IT IS THE
 * PRESENCE OF THE ROW.** `active` stood here until the portal read the generated
 * file, where every member was on the list and a flag said which of them counted.
 * The server does not answer that way and cannot be made to: the owner closed it on
 * 13.09.2026, and `CompetitorApi` says why in one line - a member whose fee has
 * lapsed is not on the list, so that nothing may be read out of the DIFFERENCE
 * between one answer and another.
 *
 * **So every question the flag used to answer is now asked of the list**, and the
 * two are not the same shape of question. „Is this member active" was a field on a
 * record somebody already had; „is this member on the list" is a lookup that
 * answers nothing for a number nobody has - which is the same answer, deliberately
 * (PDL P23: a profile that cannot be reached and a profile that does not exist read
 * alike). The five screens that asked it all held the `undefined` half already,
 * because a member administration had deleted has always been able to leave a
 * comment or a result behind.
 *
 * **What it cost to get wrong, measured before it could:** `profile/visible.ts` read
 * the flag, and a field the answer has not got arrives `undefined`, so the first
 * reader of the switched portal would have been refused every profile on it.
 */
export type Competitor = {
  memberNumber: string
  firstName: string
  lastName: string
  gender: Gender
  city: string
  country: string
  /**
   * THE CATEGORY ON HIS CARD AND IN THE HEAD OF HIS PROFILE, the places that are not tied to a
   * season, or null where it is withheld (`CompetitorApi`). PDL, owner, 30.10.2026: „dok traje
   * trenutna sezona, prikazuje se kategorija u trenutnoj sezoni. Ukoliko clan nije clan trenutne
   * sezone nego naredne, prikazuje se na njegovom profilu da je clan te buduce kategorije". Null
   * where he holds that season without the right to rank in it, and the screens draw nothing then.
   */
  category: SeasonCategory | null
  /**
   * THE CATEGORY OF EVERY SEASON HE STANDS IN THE TABLE OF, oldest first (`CompetitorApi`): each
   * season he holds a membership of with the right to rank, with the category of THAT season. PDL,
   * owner, 30.10.2026: „poredak svake sezone prikazuje kategoriju te sezone", and of the frozen ones,
   * „Prikazuj u proslim, svakako se to zamrzava". A season he holds without the right is not here
   * (PDL, 30.10.2026: „Za sezonu bez prava rangiranja server u javnom odgovoru ne šalje ni kategoriju
   * ni oznaku"), which is what the table of that season already shows; neither is a season he holds
   * no membership of. So „does he stand in the table of this season" is asked of this list
   * (`standsIn`), and never of the list of members as a whole.
   */
  categories: SeasonCategory[]
  firstSeason: number
  /**
   * WHAT HE CHOSE IN THIS VISIT, AND NOTHING THE SERVER SENDS: the session's overlay of his own choice
   * on „Moja članarina", written as `season:yes` or `season:no` (`useMyCategory`). PDL P7, owner,
   * 18.10.2026: „baš svuda svuda da ostane. Ako vratim na starosnu, treba svuda da se promeni ponovo",
   * and a screen already holding the list would otherwise go on drawing the category he had before.
   * It is the category the route answered (the wish AND the right), and it is folded over the season
   * it is FOR and no other (`categoryIn`, `cardCategoryOf`), so a choice for next season leaves the
   * running season alone.
   */
  chosenCategory?: string
  /**
   * A MEMBER THE LIST DOES NOT CARRY, STOOD IN FOR OUT OF HIS RESULTS, AND NOTHING THE SERVER SENDS: set by
   * `theFieldOf` (`data/derive.ts`) and by nothing else, on a member whose fee has lapsed and who is named in
   * the live table of an earlier season by the `runner` of his results there. PDL P11, the owner's choice of
   * 03.10.2026: „Ime ide uz stari rezultat člana kome je istekla članarina.” - plain text, with no link to the
   * profile, for every reader. `reachable` (`pages/profile/visible.ts`) reads it, which is the one door every
   * link to a profile goes through; `profileHidden` alone would still lead an active member to a profile that
   * nobody serves.
   */
  onlyAsARunner?: true
  /**
   * How this membership is held, and ONLY TO THE ADMINISTRATION.
   *
   * PDL, 793: the basis is administration's to see. `/api/competitors` answers it
   * on every row or on none, and the condition is the CALLER rather than the row
   * (`CompetitorApi`), so a screen that is not the administration's gets a record
   * without the key at all.
   *
   * **The `?` is the whole of that sentence and it is not a convenience.** Typed
   * `MembershipBasis` the portal claimed every member carries it, which was true of
   * the generated file and is false of the answer; the administration, the one
   * reader that drew it, read it behind the same door the field is.
   *
   * **It is the basis of the SEASON ON SALE**, and absent as well for a member who holds no
   * membership of that season (owner, 18.10.2026, PDL P8: „do 14.10. je osnova 2027, od 15.10 je
   * osnova 2028"). The season it is the basis of is `membershipSeason`, beside it.
   */
  membershipBasis?: MembershipBasis
  /** The season `membershipBasis` is the basis of, present exactly when it is. */
  membershipSeason?: number
  /*
   * TWO FIELDS STOOD HERE BETWEEN 21.09.2026 AND 25.09.2026 AND BOTH ARE GONE:
   * `referralCode` and `referredCount`, each optional because `/api/competitors`
   * answered it on the caller's OWN row and on no other.
   *
   * **They did not move because the portal stopped reading them.** „Moja članarina"
   * draws both and the terms of use promise both. What moved is the DOOR: the owner
   * decided on 25.09.2026 (PDL P26a) that the personal referral link „se sklanja sa
   * javne liste takmicara" and stays only on that page.
   *
   * **The reason is a measurement rather than tidiness.** `CompetitorApi` ends
   * `AMemberIsActive`, so a member whose fee has lapsed has no row on that list at
   * all and never reached the condition that filled the two fields in - and he is
   * exactly the man V24 section 6 promises the link to, on exactly the page he opens
   * to renew. Both now arrive through `GET /api/me`, which answers ONE row and that
   * row is his whether or not his fee is standing: `session/theServer.ts` reads
   * them, `SessionProvider` remembers them, and `useSession` hands them over. It is
   * the same road `membershipBasis` takes and for the same kind of reason.
   *
   * A type is a home too, so they are named here rather than simply deleted: a
   * reader who goes looking for them on a competitor should find out where they went
   * instead of adding them back.
   */
  /**
   * Whether this member has hidden their profile from readers who are neither an active member nor
   * the administration (a visitor, a free account and a member whose fee has lapsed: PDL P23,
   * 03.10.2026, „Skrivanje deluje prema svakome ko nije aktivan član ni administracija,
   * nikad prema aktivnom članu").
   *
   * The published privacy policy has promised this since it was written: „U podešavanjima
   * možete sakriti profil od posetilaca koji nisu prijavljeni, ali ne i od ostalih članova,
   * jer bi time nestao smisao zajedničkog rangiranja." Nothing in the code answered for it
   * until 06.09.2026, when the owner asked for the control rather than for the sentence to go.
   * (The policy no longer gives the reason since 29.10.2026, when the editorial revision struck
   * the explanation and kept the promise: „ali ne i od ostalih aktivnih članova".)
   *
   * **What it hides is the profile page, not the member.** The reason is the one the policy's
   * sentence gave: the standing would stop meaning anything. So the name keeps its place in every
   * table and every ranking, and it is the page behind it that says nothing to a stranger.
   */
  profileHidden: boolean
  /**
   * How much of the birthday this member has chosen to show on their own profile.
   *
   * Owner, 06.09.2026: „Izbor privatnosti da li član želi da prikaže ceo datum rođenja, samo
   * godinu ili ništa služi za to šta će biti vidljivo na njegovom / njenom profilu, i ni za šta
   * više." One field with three values rather than two switches, because that is the shape of
   * the question, and the default is „none" because section 3 of the policy already says the
   * exception is off unless chosen.
   *
   * It is the choice and never the date: what it lets a reader see is {@link birthday}, which the
   * server answers and no screen works out. It hides the date, never the category, which is public
   * whatever is chosen here.
   */
  birthdayShown: BirthdayShown
  /**
   * As much of his date of birth as he chose to show and this reader may see: the whole date
   * (`1961-04-17`), the year (`1961`), or null for everything else.
   *
   * **Null is the ordinary case**: a member who chose nothing, which is everybody until he does, and a
   * member who hides his profile from this reader (`CompetitorApi.Competitor.birthday`). The two read
   * alike on purpose. Drawn in one place, the line under the name on his own profile (owner,
   * 06.09.2026: „služi za to šta će biti vidljivo na njegovom / njenom profilu, i ni za šta više").
   */
  birthday: string | null
  /**
   * The team of the membership that has not ended, or null for a member in none - AND, since
   * 02.10.2026, for a member who hides his profile when the reader may not read a hidden profile.
   *
   * PDL, odeljak 16, [ODLUKA 27.09.2026, owner], chosen between offered outcomes: the team is
   * withheld from a visitor the same as the biography and the photograph, and it reads exactly like
   * no team at all, which is the shape the portrait was given (`CompetitorApi`). **So null here does not mean „in no team" to every
   * reader**, and nothing that counts a team's members may read it alone: the member is named on
   * his team instead, as `Team.alsoInTheTeam`, and `data/derive.ts` (`membersOf`) is the one place
   * the two are put together.
   */
  teamId: number | null
  /**
   * The season this member joined their club, which is not the season they
   * joined the league.
   *
   * The profile names both, one after the other, because they answer different
   * questions and people join a club years after they start racing (owner,
   * 31.07.2026). Null wherever there is no club, so the two always travel
   * together and a club can never be named without a year - and null wherever
   * `teamId` is withheld, for the same reason.
   */
  teamSince: number | null
  /**
   * The racing biography, as published, or null for a member who hides their profile when
   * the reader may not read a hidden profile.
   *
   * Written by the member, and approved as written or refused with a reason and
   * handed back (PDL P11, P22, 06.08.2026), so what is here is what the member
   * wrote. Empty for most of them, which is the state the profile has to look
   * right in - and a DIFFERENT state from null, because the column itself is never empty
   * on the server: hiding is the only reason this answers null (PDL, 06.09.2026 names the
   * biography beside the photo among what hiding hides; CompetitorApi's own note says why
   * it is a case rather than a fifth state to draw).
   *
   * Null and not the empty string, the same reasoning `photo` and `logo` already carry on
   * this file: the two must not collide, or a member who has written nothing would read as
   * a member who is hiding. `profile/visible.ts`'s `reachable` is the one place that decides
   * whether a reader may reach a profile at all, by the identical rule, so the only screen
   * that reads this field (`CompetitorProfile.tsx`) never actually sees it null - which is a
   * property of that screen's own guard, not of this type, so this stays honest about every
   * OTHER reader of the same list.
   */
  bio: string | null
  /**
   * Where this member's approved portrait is asked for, or null for a member who has none.
   *
   * **The whole address as the answer gives it, never a name to build one out of.** It is
   * `/api/photos/<digest>` on the server and `/mock/...` out of the seeded file, so the two
   * prefixes differ and nothing on the portal may compose either: `CompetitorApi` builds it
   * from `A_PICTURE_IS_ASKED_FOR_AT` plus the digest of the CONTENT, deliberately not
   * `photo.id`, because an identity is countable and a visitor walking 1, 2, 3 would learn
   * how many pictures the portal holds (`PhotoApi`). A screen that assembled the address
   * would be a second home for that decision, and the one of the two that knows least.
   *
   * **Null ALSO for a member who hides his profile from a reader who may not read it, and that
   * collision is the decision rather than a looseness.** Owner, 26.09.2026 (PDL P28f): the
   * digest „se zadrzava od neprijavljenog", and `PhotoApi` refuses the same portrait to the
   * same caller, because the digest IS the whole permission - it asked nobody who they
   * were. PDL requires that „Oba slucaja dobijaju isti ishod": told apart, the absence
   * would say „this member has a picture and I am not showing it to you", which names him
   * as one of the members who hide. So `photo` and `crop` carry the same shape as `bio`
   * above, for the same reason and by the same sentence.
   *
   * **Who that is measured against is the KIND OF READER** (PDL P23, 03.10.2026, „Skrivanje
   * deluje prema svakome ko nije aktivan član ni administracija,
   * nikad prema aktivnom članu"): an active member and the
   * administration read a hidden profile, and a visitor, a free account and a member whose fee has
   * lapsed do not. It was „anybody with a session" until that day (PDL, 27.09.2026, point 17, which
   * the owner's choice overturned for everybody but the administration). The hiding runs one way
   * only: toward a reader who is not an active member. Owner, 27.09.2026: „Prema clanu se ne krije
   * nista." An active member sees every other member's portrait whatever either of them chose.
   *
   * Null and never the empty path, the same reasoning `Team.logo` carries below: a member
   * who has none is not a member whose portrait is the empty address.
   */
  photo: string | null
  /**
   * Which square of that portrait the circle shows (components/crop.ts).
   *
   * The other half of `photo` and never answered without it: `CompetitorApi` reads both off
   * one JOINED row of `photo`, every column of which is NOT NULL (V8), so the two „go out
   * together or neither does".
   *
   * Typed `Crop | null` rather than `Crop` for the reason `Team.crop` writes out at length:
   * a non-null type here would claim a square for a member who has no picture to cut.
   * Nothing breaks at the place that reads it either way, because `cropIn` has answered
   * `WHOLE` for a record with no square since the day a missing key took a whole table into
   * the error boundary - but the type is a sentence about the answer, and the answer has
   * nothing here for most members.
   */
  crop: Crop | null
  /**
   * Where the same portrait is asked for ALREADY CUT to that square and made small, or null
   * exactly when `photo` is.
   *
   * Owner, 23.10.2026 (PDL, „Umanjene slike za kružiće"): „Server pravi i šalje umanjenu, već
   * isečenu sliku za kružiće (Top 10 i svuda gde se slika prikazuje mala); original ostaje za
   * profil." So every circle but the profile's own draws this and no crop at all, and the
   * profile draws `photo` cut by `crop`, as every circle did until that day
   * (`components/Portrait.tsx`).
   *
   * The whole address as the answer gives it, for `photo`'s reason: `PhotoApi` spells the
   * square into it, and a screen that spelt it again would be a second home for that.
   */
  smallPhoto: string | null
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE BIOGRAPHY, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `bio` above stays what was written, in every answer,
   * because what the member wrote is what his own form edits; absent as well where the biography is withheld from this reader.
   */
  bioShown?: ShownText
}

/** One season a member was a member of, on that season's own basis (`RosterApi.Held`). */
export type MemberSeason = {
  season: number
  basis: MembershipBasis
  /**
   * Whether that season's membership carries the right to rank in it (activated by 31 March of it,
   * `RosterApi.Held`). The row says „bez prava rangiranja" beside a season that does not, and
   * nothing else on the portal does (PDL, 30.10.2026).
   */
  ranked: boolean
}

/**
 * Somebody a moderator who checks results may enter a run for, as `GET /api/results/runners`
 * answers for one (`ResultsByTheLeagueApi`): every member ever given a number, active or not (PDL P9,
 * 18.10.2026, „U padajućoj listi su svi članovi sa članskim brojem, aktivni i neaktivni"). Three fields:
 * what the list shows and is searched by, and nothing about the fee.
 */
export type Runner = {
  memberNumber: string
  firstName: string
  lastName: string
}

/* ~~A race has no name of its own (owner, 11.08.2026).~~ **Overturned 23.08.2026
   by the owner**, and this note was left behind saying the opposite of the field
   two lines below it: „ja mogu da u okviru Beogradskog maratona imam dve trke, od
   42.2 i 21.1, i obe će dobiti default naziv Beogradski maraton. Ali onda mogu
   izmeniti ovu drugu da se zove Beogradski polumaraton."
 *
   So what tells one race from another is its name and its length, always both,
   and its day where two of them share those (`data/raceLabel.ts`). The 11.08.2026 sentence
   is kept here in its own words because it explains why every race in the
   generated file still carries its event's name: they were made before there was
   anything else to carry. */
export type Race = {
  id: number
  eventId: number
  /**
   * What this race is called.
   *
   * Every race has one, and it starts out as the name of its event (owner,
   * 23.08.2026): „ja mogu da u okviru Beogradskog maratona imam dve trke, od 42.2 i
   * 21.1, i obe će dobiti default naziv Beogradski maraton. Ali onda mogu izmeniti
   * ovu drugu da se zove Beogradski polumaraton."
   *
   * Never empty. It is what a member is offered when they report a result and what
   * their own list of results shows them afterwards, so a race with no name is a
   * row nobody can pick out.
   */
  name: string
  /**
   * Whether that name was given by hand.
   *
   * A race that still carries its event's name follows it when the event is
   * renamed; one that was renamed keeps what it was given (owner, 23.08.2026).
   * Written down rather than worked out by comparing the two names, because
   * comparing gets it wrong for the race somebody deliberately typed the event's
   * name into: it would go on following, and the next rename would take away a
   * choice that was made.
   *
   * A true or a false, which is what the schema keeps and what `/api/races`
   * answers with (`CalendarApi.Race`, `renamed boolean not null`). It was the
   * words „yes" and „no" until 20.09.2026, because the session store keeps every
   * value as text (`session/context.ts`, `Created`) and a boolean written into it
   * comes back as the string „false", which is true. That is a fault of the
   * store and not a shape of the record, and the store already answers for it:
   * `forms/records.ts` turns the two buttons of a yes-or-no question into a
   * boolean on the way in (`recordValue`, `like`) and back into the words on the
   * way out (`valuesFor`), which is how `Competitor.beginner` has been
   * kept since it was written.
   */
  renamed: boolean
  /**
   * The day this race is run on, which is not always the day of its event.
   *
   * One event may run over more than one morning: two races on the Saturday and
   * one on the Sunday are one event with three races and not two events (owner,
   * 10.08.2026). The event's own date is the day it begins, which is the day of
   * its first race, and that is the date its address is made from; a race that
   * runs later carries the day it runs on.
   */
  date: string
  /**
   * Which of the three kinds this race is.
   *
   * Every race in the data is `length` and was before this field existed, because
   * until it existed there was nothing else a race could be. It is written on all
   * 1612 of them rather than left out and read as a default, which is how
   * `EVENT_KINDS` was carried into the events when it arrived: a field written on
   * every record can be held to the list of words that exist (`data.test`), and a
   * default cannot, since a misspelt kind and an absent one read alike.
   */
  kind: RaceKind
  /**
   * How long a timed race lasts, in seconds. Zero on every other kind.
   *
   * This is the race's own limit and not anybody's time: on a timed race it is the
   * same for everyone who finished, and it is what the formula scores against
   * (owner, 29.08.2026, `Tsec` = 24 h = 86400 s). He turned down the other reading,
   * in which `Tsec` is the time a runner actually spent, because that one rewards
   * stopping: 60 km in 6 h would beat the same 60 km run out over the full 24.
   */
  limitSeconds: number
  /**
   * How far this race is, in kilometres.
   *
   * Fixed by the race only where `kind` is `length`. On a timed and on a free race
   * the distance is what each runner covered, so it is carried by their result and
   * not by the race, and this is zero.
   */
  distanceKm: number
  ascentM: number
  descentM: number
  category: RaceCategory
  /**
   * The dots the calendar draws for this race, in no particular order.
   *
   * Worked out by the server and only there (`CalendarApi.DOTS`), because the one
   * rule of them that is new needs the results: a timed race carries the sixth dot
   * until its results say otherwise (PDL, 12.11.2026), and then carries exactly the lengths
   * they were run at (PDL, „Ispravke sa ekrana 16.10.2026"). `category` is not that and does not move:
   * on a timed race it is the category of nought.
   */
  dots: readonly Dot[]
  /** When it starts, „09:00" by the clock of the place, and an empty text where nobody wrote it (owner, 26.12.2026). No rule
   *  about a day reads it: a result is entered on the day of the race or later whatever the hour. */
  startTime: string
  /** How long the course is open, in seconds, and nought where there is no limit. What a timed race lasts is
   *  `limitSeconds`, so this is nought on one. */
  cutoffSeconds: number
  /** „2027-05-09T15:00" by the same clock, worked out by the server from the start and the limit, and an empty text
   *  where either is missing. */
  endsAt: string
  /** The moment of its start, „2027-05-09T07:00:00Z", and an empty text where the server does not know it. What two lists of
   *  one day are put in order by (`startOrder.ts`) and never shown: what is shown is `startTime`, the clock of the place. */
  startsAt: string
}

export type BtlEvent = {
  id: number
  slug: string
  name: string
  date: string
  city: string
  country: string
  kind: EventKind
  /**
   * Whether the event is singled out in the calendar and on the front page
   * (owner, 11.08.2026).
   *
   * **The form still asks it as a list of two and not as a box to tick**, which
   * is what the owner asked for: a list says what both answers are before either
   * is chosen, and a box says only one of them. What the RECORD keeps is a true
   * or a false, because that is what the schema keeps and what `/api/events`
   * answers with (`CalendarApi.Event`, `featured boolean not null`). The two
   * meet in `forms/records.ts`, which is where every question asked in words and
   * kept as a flag has met since `Competitor.beginner` was written.
   *
   * **The event's own choice and nothing besides** (owner, PDL 24.11.2026: „Polje „Istaknuto” na formi
   * događaja se ne menja: pokazuje samo ručni izbor"), so the form of the event and the copy of it read this,
   * and the calendar reads `highlighted`.
   */
  featured: boolean
  /**
   * WHETHER THE CALENDAR DRAWS THE EVENT GOLD: its own choice, or a race of it counted by a league whose box
   * „Istakni događaje" is ticked (owner, PDL 24.11.2026: „svi događaji te lige automatski dobijaju istaknutost
   * u kalendaru. Ako ih izbacim iz lige, istaknutost se gubi").
   *
   * Worked out by the server on every read (`CalendarApi.HIGHLIGHTED`) and written nowhere, which is the plan
   * the owner approved („bez prepisivanja na događaj"). Read by the two tiles of the calendar and by nothing
   * else: the highlight is seen only in the calendar (PDL, the same day), and every screen that writes an event
   * writes `featured`.
   */
  highlighted: boolean
  /**
   * What the organiser says this race is, and where they say the rest of it.
   *
   * Neither is asked for (owner, 23.08.2026): an event entered a fortnight before
   * its distances are known has neither, and the calendar is drawn from the name,
   * the day and the town. Both are carried onto a copy, because next year's
   * running of a race is described the same way and points at the same page, and
   * whoever is copying edits them from there.
   *
   * The link is an address of somebody else's page, which is the second such
   * value the portal keeps; the first is the link to official results on a
   * result. It is refused the same way, by the shape the form asks for.
   */
  description: string
  link: string
  /**
   * The event this one was copied from, or nothing at all.
   *
   * **Nothing, and not an empty string.** The column is nullable and
   * `/api/events` answers with `null` for an event nobody copied
   * (`CalendarApi.Event`, `Long copiedFrom`); an empty string is a value that
   * says the copy came out of an event whose identity is blank, which is not a
   * state this portal has.
   *
   * Written the moment a copy is made and never again (owner, 11.08.2026), so
   * one edition knows what it came out of and a chain of them reads backwards
   * however long it is. What it carries is the comments: what was said about
   * last year's running is said about this race.
   *
   * Explicit and not by name, because the name changes: "Beogradski maraton"
   * becomes "Wizz Air Beogradski maraton" and is the same race, while two
   * unrelated "Novogodišnja trka" are not one race in two towns.
   */
  copiedFrom: number | null
  /** When a training or a gathering starts, „10:00". An empty text on an event of races, whose hour is on each race. */
  startTime: string
  /** The moment of the first start on the day the event begins, of its races or its own, as a race says it. */
  startsAt: string
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE DESCRIPTION, and only in an answer asked for in a
   * language (`useEventsInTheReadersLanguage`, `CalendarApi.Event.descriptionShown`): absent from `/api/events`
   * asked with no `lang`, which is what every other screen reads.
   *
   * **`description` above stays the description as it was written**, in every answer, because it is what the form
   * of the event edits and what the copy of an event carries into the next year (`event/copyOf.ts`). This is the
   * one field a reader is drawn from (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac
   * vidi").
   */
  descriptionShown?: ShownText
}

/**
 * WHAT A READER IS SHOWN OF A TEXT THE PORTAL TRANSLATES BY MACHINE (`TranslatedText.Shown` on the server).
 *
 * `language` is the portal's tag of the language the words are in, or `null` where nobody knows yet (an original
 * the service has not read), and the screen marks the words with it so that a screen reader reads them in their
 * own phonetics (ADL A7). `machine` says the words are the machine's, which the screen says beside them (owner,
 * 25.11.2026, „uz mašinski preveden tekst stoji kratka oznaka").
 */
export type ShownText = {
  text: string
  language: string | null
  machine: boolean
}

/* An event does not list its races. It did, in `raceIds`, and the same link was
   written a second time on the race itself: two records of one fact drift apart
   the moment one is written and the other is not, which is what happened to
   every race entered by hand. The race says which event it belongs to and that
   is the whole of it (ADL A7, 06.08.2026). */

export type Result = {
  id: number
  /**
   * Whose run it was, while there is a member number to name.
   *
   * **Nothing is an ordinary answer here since V16.** A row in `competitor` is a
   * person who registered; a MEMBER is a row whose `member_number` is there, so a
   * result can belong to somebody who has no number yet and `/api/results`
   * answers with `null` for them (`ResultApi.Result`).
   */
  memberNumber: string | null
  raceId: number
  /**
   * The name of the race this result was run in, carried on the result the way
   * the event's name already is.
   *
   * This is what every list of results shows (owner, 23.08.2026): „u listi
   * rezultata na profilu npr. treba da se prikazuju nazivi trka na kojima je čovek
   * učestvovao, a ne događaja."
   */
  raceName: string
  /**
   * And the name of the event it belonged to, which is **not** what those lists
   * show any more. It stays because the link out of such a row goes to the event
   * and is built from it, and because the calendar and the event's own page name
   * the event and go on doing so.
   */
  eventName: string
  /**
   * The address of the event this race belonged to, carried on the result
   * itself the way the event's name already is.
   *
   * Every race named in a table of results is a link to its event (owner,
   * 31.07.2026). The alternative was for each such screen to load the races and
   * the events as well, two files of one and a half and one and two tenths
   * thousand rows, to print one column. A results endpoint would join the event
   * anyway, so this is the shape the backend will hand back.
   */
  eventSlug: string
  date: string
  distanceKm: number
  ascentM: number
  descentM: number
  seconds: number
  points: number
  category: RaceCategory
  /**
   * Whether a season counts this result: true exactly when its member was a member OF the year it
   * was run in (`ResultApi.Result`, which asks `membership`), and so never before 2027.
   *
   * PDL P9, the owner's choice of 18.10.2026 on the recommendation put to him: „Rezultat za datum
   * pre 2027 ili za godinu kad čovek nije bio član vidi se na profilu člana (istorija, krugovi po
   * tipu trke) i na strani događaja, a ne ulazi ni u jednu sezonsku tabelu, Top listu ni nagradu."
   * So the result is drawn wherever a result is drawn, and this is read by one function only,
   * `seasonOf` (`data/derive.ts`), which answers no season for a result that counts in none.
   */
  inItsSeason: boolean
  /**
   * Whether the STANDINGS of its season count this result: `inItsSeason`, and the membership of
   * that season was activated by 31 March of it (`ResultApi.Result`, `WhenASeasonWasActivated`).
   *
   * PDL, 28.10.2026: a member without the right to rank „ima profil, unosi rezultate i vidi svoje
   * bodove i statistiku na profilu; ne pojavljuje se u tabelama lige, rang listama ni u kategoriji, a
   * bodovi mu ne ulaze u zbir tima ni para". The day of activation decides, and this side does not
   * have it, so the server says it. Read by one function only, `standingSeasonOf`
   * (`data/derive.ts`); what keeps reading `inItsSeason` instead - the profile, the ducats, the
   * threshold of the beginners' category, the season before on the board of progress, the list of a
   * race - does so by the owner's decisions of 30.10.2026.
   */
  inItsStanding: boolean
  /**
   * WHO RAN IT, as the server names him on every result of a member with a number
   * (`ResultApi.Runner`), and null on a result whose competitor has no number (`ResultApi`: „A result
   * whose competitor has no member number carries "runner": null").
   *
   * It is what lets a member who is not on `/api/competitors` still be named under a result of his.
   * PDL P11, the owner's choice of 03.10.2026 between offered outcomes: „Ime ide uz stari rezultat
   * člana kome je istekla članarina.”; and 10.10.2026, the name goes with every served result of a
   * member with a number (question 33, S1).
   */
  runner: WhoRanIt | null
}

/**
 * The member a result names, as `ResultApi.Runner` answers him: five names and nothing else. The band
 * and the beginner's mark are those of the season of the result, and both are null on a run of a
 * season he holds without the right to rank (PDL, 30.10.2026); the name stays either way.
 */
export type WhoRanIt = {
  firstName: string
  lastName: string
  gender: Gender
  ageBand: AgeBand | null
  beginner: boolean | null
}

/**
 * A racing pair: two members who confirmed one another, for one season.
 *
 * **A record of its own rather than a field on a member** (odluka 07.09.2026). A team is a field
 * (`teamId`) because the relation is many to one; a pair is symmetric, so `pairWith` written on
 * both members would be one fact in two homes and the two could drift apart (ADL A31). It is also
 * what the board of best pairs ranks, and a board ranks records.
 *
 * `season` is the season the pair holds for. Forming has to be finished by 31 December for the
 * pair to count in the season that follows (PDL, „Trkacki par"), so a pair is made in one year and
 * raced in the next.
 *
 * **THE DAY THE PAIR WAS MADE IS NOT HERE, AND THAT IS THE OWNER'S DECISION RATHER THAN A FIELD
 * THE SERVER HAS NOT GOT YET.** 13.09.2026, of `pairs.since`: the day „se ne prikazuje nikome",
 * and when the mock was switched off it „sklanja se i sa ekrana". That happened on 21.09.2026 and
 * the day went off the screen with it; the twin of this sentence, in
 * `pages/profile/RacingPairLine.tsx`, says the same in the same tense. `/api/pairs` answers `id`,
 * `season` and the two numbers and nothing else, so a field here would be a promise every row
 * broke. What the season already says is the thing anybody needed it for: which season the pair
 * runs in.
 */
export type RacingPair = {
  id: number
  season: number
  /** Both members, and exactly two: a pair is one man and one woman (PDL). */
  memberNumbers: [string, string]
}

/** On what ground a member leads a team (`TeamApi.groundOf`): chosen in „Podaci tima”, the founder, the longest in it, or
 *  named into the seat by the job of 1 January (owner, PDL 20.12.2026, „Timovi faza 1, PR 938” (b)). */
export type LeadingGround = 'chosen' | 'founder' | 'longest' | 'named'

/** Who leads a team and who would after him, as the administration is told it (`TeamApi.Leading`). */
export type TeamLeading = {
  memberNumber: string
  ground: LeadingGround
  nextMemberNumber: string | null
  nextGround: LeadingGround | null
}

export type Team = {
  id: number
  slug: string
  name: string
  city: string
  country: string
  /**
   * Who sits in this team's seat, AND ONLY TO THE ADMINISTRATION.
   *
   * PDL P13: the seat is appointed by „Superadmin ili moderator sa pravom nad timovima", and
   * somebody who may appoint it cannot be refused the sight of who is in it. `/api/teams`
   * answers this field to them and to nobody else.
   *
   * **The `?` and the `null` are two different sentences and both are needed** (`TeamApi`, four
   * states, 21.09.2026). The key ABSENT is „I am not telling you", which is every reader outside
   * the administration. An empty string is „nobody holds this seat". A number is the member who
   * does. JSON `null` is „somebody holds it and he is not a member, so there is no number to give
   * you" - a row in `competitor` may have no member number since V16, and it may hold a seat.
   *
   * **A member is answered `foundedByMe` instead**, which is this reduced to what section 3 of the privacy policy lets
   * a reader have: nothing about anybody else at all.
   */
  organizerMemberNumber?: string | null
  /**
   * WHO LEADS THE TEAM, ON WHAT GROUND, AND WHO WOULD IF HE WENT, AND ONLY TO THE ADMINISTRATION (`TeamApi.Leading`).
   * Owner, PDL 20.12.2026, R2: „ručno izabrani član ima prednost dok je u timu; posle njegovog izlaska vodi osnivač
   * ako je član, pa član sa najdužim stažom. Isti obračun važi u tabeli, prozorima, pravima organizatora i obradi
   * izmena.” Worked out on the server and nowhere else. Absent is „not for you”, null is „nobody stands in it”.
   */
  leading?: TeamLeading | null
  /** The first season the team scores in, to the administration alone (`TeamApi`, „boduje od 2027”). */
  firstSeason?: number
  /**
   * Whether the one asking founded this team, AND ONLY WHEN SOMEBODY IS ASKING.
   *
   * Absent - not false - from a visitor's answer, because „you did not found this" and „I do not
   * know who you are" are two sentences and a visitor must be told the second (`TeamApi`).
   *
   * This is the SEAT and never the right: it is no longer read by `data/teamAdmin.ts`, which asks
   * `administeredByMe` below (20.12.2026). Both are answered together to every signed in member.
   */
  foundedByMe?: boolean
  /**
   * Whether the one asking ADMINISTERS this team by the owner's whole rule (PDL 21.09.2026: „Server
   * primenjuje celo pravilo o sedištu administratora i članu odgovara jednim poljem: „ja administriram"
   * ili ne."), AND ONLY WHEN SOMEBODY IS ASKING, in the shape `foundedByMe` has (`TeamApi`).
   *
   * It names nobody: false is „not you" and never „it is him". `data/teamAdmin.ts` reads it for every
   * control of the team's page, the edit screen and „Pozovi u tim".
   */
  administeredByMe?: boolean
  /**
   * What the team says about itself, as published.
   *
   * The first third of the team page (owner, 31.07.2026), beside the races and
   * the figures. Empty on a team that has just been founded, which is the state
   * the page has to look right in.
   */
  bio: string
  /**
   * The team's own page, or empty where it has none (PDL P13, 11.08.2026: „opis (ograniceni
   * unos) i neobavezni link"). Drawn under the description on the team's page since 23.11.2026.
   *
   * Optional, and the one field of a team that is: the server always answers it (`TeamApi.Team`),
   * but the portal also builds team records of its own that are no answer of any route (the team
   * a frozen season names, `Teams.tsx`), and those have no page to point at. Read as `?? ''`.
   */
  link?: string
  /**
   * The logo, as a path to a picture, or null until the team has one.
   *
   * Owner, 12.08.2026: added at team level and drawn in the table of teams
   * before the name, in a circle. Null and not an empty string, because the two
   * would mean the same thing on screen and different things in a record: a team
   * that has none is not a team whose logo is the empty path.
   */
  logo: string | null
  /**
   * Which square of that logo the circle shows (components/crop.ts).
   *
   * Kept on the record rather than cut into the file, which is the same
   * decision as on a waiting item and made for a second reason here: the file
   * is what the team sent, and a mark drawn from it is one of the sizes it is
   * drawn at. Cutting the file would mean a team that wanted its logo framed
   * differently had to send the logo again.
   *
   * The whole picture where nobody chose, which is every team the league
   * started with and every team an administrator enters by hand.
   *
   * **Nothing at all for a team with no mark, and that is the answer's shape rather than a
   * looseness.** `/api/teams` reads the square off the picture's own row, every column of which
   * is NOT NULL, so the mark and its square „go out together or neither does" (`TeamApi`). Typed
   * `Crop` the portal claimed a square for a team that has no picture to cut. Nothing breaks at
   * the one place that reads it, because `components/crop.ts` has answered `WHOLE` for a record
   * with no square since the day a missing key took a whole table into the error boundary.
   */
  crop: Crop | null
  /**
   * The same logo already cut to that square and made small, which is what the circle in the
   * table of teams draws (owner, 23.10.2026, „umanjenu, već isečenu sliku za kružiće"). Null
   * exactly when `logo` is, and read as the answer gives it (`Competitor.smallPhoto` says why).
   */
  smallLogo: string | null
  /**
   * THE MEMBERS OF THIS TEAM WHOSE OWN RECORD DOES NOT NAME IT TO THE ONE READING, with the
   * season each is in it from.
   *
   * Since 02.10.2026 that is a member who hides his profile, read by somebody who may not read
   * it (a visitor, and since 03.10.2026 a free account and a member whose fee has lapsed, PDL P23,
   * 03.10.2026, „Skrivanje deluje prema svakome ko nije aktivan član ni administracija,
   * nikad prema aktivnom članu"):
   * `/api/competitors` answers his `teamId` as null to that reader (PDL, odeljak 16, [ODLUKA
   * 27.09.2026, owner]), and the owner's own limit on the same decision is that the team keeps
   * him - „mozda on sakrije profil, ali ako je deo tima, njegovo ime se vidi u timu i bodovi koje
   * je doneo." His record is still on the list; only its link to this team is here instead.
   *
   * **Empty for an active member and for the administration, and never absent**: to them the
   * records carry every link, so the two never name the same member. `data/derive.ts`
   * (`membersOf`) reads both and is
   * the one place that does. `since` is the `teamSince` his record would have carried, and the
   * season rule reads it the same way (`inTeamIn`).
   */
  alsoInTheTeam: { memberNumber: string; since: number }[]
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE DESCRIPTION, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `bio` above stays what was written, in every answer,
   * because the team's own form edits it.
   */
  bioShown?: ShownText
}

/**
 * A competition that runs alongside the league (PDL P15a): the Balkan league itself is not one of
 * these, because it counts every race of every event of the calendar and is not a record
 * (owner, 12.09.2026: „Balkanska trkačka liga se ne sklapa nego broji sve").
 */
export type League = {
  id: number
  slug: string
  name: string
  season: number
  /**
   * THE RACES THIS COMPETITION COUNTS, which is what is counted and the whole of it.
   *
   * **Races and not events, and that is the owner's own word** (12.09.2026, `PDL.md`): „Neograničen
   * broj događaja i trka; izbor događaja bira sve njegove trke odjednom, a sme se izabrati i samo
   * neka trka." A day with four distances may count one of them, so a competition cannot be told
   * which of its races count by being told which days it runs on, and nothing that works out a
   * standing, a list or a count of days may ask `eventIds` instead
   * (`pages/league/leagueCounting.ts` is the one place this is asked).
   *
   * **In the order the calendar runs them** (`LeagueApi`), and empty for a competition no race has
   * been given yet, which is the state every one of them is in before its season. Always present on
   * what the server answers, so there is no „the answer did not say" to fall back on.
   */
  raceIds: number[]
  /**
   * The days those races fall on, one entry however many of a day's races count, which the server
   * DERIVES from `raceIds` (`LeagueApi`) and does not store beside them.
   *
   * **Nothing on the portal reads it since 01.10.2026**, on purpose. A day a competition runs on is
   * worked out of the races it counts (`pages/league/leagueCounting.ts`), and a second reading off
   * this list is the fault that drew every race of a day into a table that counts one of them. It
   * stays on the type because the server answers it and `data/servedShape.test.ts` hands the
   * answer to this very type, not because anything is meant to ask it.
   */
  eventIds: number[]
  /** Written for this league; empty until somebody writes it, and then the
   *  section does not appear at all. */
  rules: string
  prizes: string
  /**
   * THE LEAGUE'S MARK, as a path to a picture, or null until the administration gives it one (owner, PDL
   * 23.11.2026, „Pravi logo lige": „krug, seče se kao znak tima ... čuva se original, prikazuje se u krugu;
   * bez loga ostaje krug sa inicijalima"). The shape `Team.logo` has, for the reason it gives: null and
   * never the empty path, because a league with none is not a league whose mark is the empty path.
   */
  logo: string | null
  /** Which circle of that mark is drawn (components/crop.ts); nothing for a league with no mark, as `Team.crop`. */
  crop: Crop | null
  /** The same mark already cut to that circle and made small, which is what the circles draw. Null exactly when `logo` is. */
  smallLogo: string | null
  /**
   * THE BOX „ISTAKNI DOGAĐAJE" ON THE FORM OF THE LEAGUE (V109, owner PDL 24.11.2026: „Ukoliko je to
   * štiklirano, svi događaji te lige automatski dobijaju istaknutost u kalendaru"). Read here only by that
   * form; what it does to an event the server works out and serves as `BtlEvent.highlighted`.
   */
  highlightsEvents: boolean
  /**
   * WHETHER THE SEASON OF THIS LEAGUE HAS FROZEN AT THE MOMENT OF THE ANSWER, worked out by the server with the very
   * question its routes ask before they refuse a change (`SeasonClock.isFrozen`, `LeagueApi`). The screen of the
   * leagues locks what the route would refuse by it, before anything is typed (owner, 21.12.2026, the plan of the
   * screen „Lige” accepted whole). Read off the server and not off the day, because the freeze falls at 16:00.
   */
  frozen: boolean
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE RULES, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `rules` above stays what was written, in every answer,
   * because the form of the league edits it.
   */
  rulesShown?: ShownText
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE PRIZES, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `prizes` above stays what was written, in every answer,
   * because the form of the league edits it.
   */
  prizesShown?: ShownText
}

/**
 * ONE ROW OF THE PRICE LIST, AS `GET /api/pricing` REALLY ANSWERS IT.
 *
 * **The shape is the answer's and never the portal's own.** `PriceRow` in
 * `data/pricing.ts` is the older of the two and writes `''` for a row with no window and
 * `false` for a row with no say in the standing; the answer writes `null` for both, and
 * `PricingApi` says at length why - „copying it here would be answering „no period" and
 * „not ranked" where the truth is „the question does not apply"". So this is a separate
 * type rather than a widening of that one: a null read through a field typed `string`
 * draws „undefined - undefined" in a cell, which is how the two spellings of absence part
 * company.
 *
 * **`kind` is what tells the rows apart, and it is the field the screens split on.**
 * The portal used to split by holding four separate constants - the periods, the junior
 * level, the referral and the fee - so a row it had no constant for could not be drawn at
 * all. Read by kind, a row is placed by what the schema says it is
 * (`price_row_kind_known`, V4) rather than by whether this build happens to know its key.
 *
 * **There is no `sortOrder`, and the ORDER of the list is the answer instead.** That is
 * `PricingApi`'s own decision and the three codebooks before it made the same one: „a
 * position said twice - once by where a row is and once by a number on it - is two things
 * to keep equal, and the day they disagree there is nothing to say which of them the
 * reader should believe." So nothing that draws this list may sort it.
 *
 * **And there is a name on it since V34 (25.09.2026, PDL P12b), which was a plan and is
 * now a field.** Owner: the name of a row becomes a column an administrator edits through
 * `PUT /api/pricing/{key}`, rather than text of the portal changed through a pull request.
 * The six period and level names stood in `i18n/sr.json` under `pricing.rows.*` before the
 * column existed, and the seventh - the processing fee - had no name anywhere at all, which
 * is why it had no button on the administrator's screen either; both read `label` now.
 */
export type Price = {
  /** The name the row is known by, unique across the list, and what `PUT
   *  /api/pricing/{key}` addresses it as. */
  key: string
  /** What the row is called, in the words a reader sees. A column since V34 (PDL P12b,
   *  owner 25.09.2026) and no longer text of the portal: the administration changes it
   *  through `PUT /api/pricing/{key}`, and it is never blank
   *  (`price_row_label_not_blank`). */
  label: string
  /** One of `period`, `level`, `fee`, `referral`. */
  kind: string
  /** The day of the year the window opens, `MM-DD`, and null on every kind but a
   *  period. A day of the year and never a date, because the list repeats every year. */
  from: string | null
  to: string | null
  eur: number
  /** Null on the processing fee alone: there is no payment intermediary on the dinar
   *  side to pay (PDL, owner 04.08.2026), and V4 holds that in both directions. */
  rsd: number | null
  /** Whether what this buys carries a place in the standing, and null on every kind but
   *  a period - a level, a fee and a referral do not answer the question. */
  ranking: boolean | null
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE LABEL OF THE ROW, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `label` above stays what was written, in every answer,
   * because the form of the price list edits it.
   */
  labelShown?: ShownText
}

/** The members a row of the price list is the bill of today, in one currency (`PriceEffectApi.Members`). */
export type PriceMembers = {
  /** Asked for a payment by that row at this moment. */
  owing: number
  /** Of those, how many have a payment code prepared for the season on sale. **It never says that anybody saw an amount.** */
  codePrepared: number
  /** The same members where nothing is left to pay: the balance covers all of it, or the row is free. */
  nothingToTransfer: number
}

/** A row of the price list as it was written at one moment (`PriceChanges`). */
export type PriceWritten = {
  key: string
  label: string
  eur: number
  rsd: number | null
}

/** One change of a row: when, by whom, and the whole row on both sides of it. */
export type PriceChange = {
  changedAt: string
  changedBy: string
  before: PriceWritten
  after: PriceWritten
}

/** ONE ROW OF THE PRICE LIST AS THE ADMINISTRATION READS IT (`PriceEffectApi.PriceRow`): what everybody reads, always under
 *  its Serbian name, and what a change of it would touch today. */
export type PriceStandingRow = Omit<Price, 'labelShown'> & {
  /** Whether somebody may pay by it today. Never worked out by a screen. */
  inSaleNow: boolean
  /** The next first day of a period that is not on sale today, and the season it will be sold for. */
  startsOn: string | null
  startsForSeason: number | null
  /** Whether the route would refuse the row today, which it does for the referral alone, and the day that turns. */
  locked: boolean
  lockMovesOn: string | null
  /** The season on sale, which a change of the referral moves too while it may be changed. */
  alsoMovesSeason: number | null
  inDinars: PriceMembers
  inEuro: PriceMembers
  /** What has been recorded by the row already and stays as it is. */
  recorded: number
  /** Nothing where the history holds no change of the row, which is not that there never was one. */
  lastChange: PriceChange | null
}

/** The price list and what it touches, counted at one moment (`GET /api/pricing/standing`). */
export type PriceStanding = {
  countedAt: string
  seasonOnSale: number
  nextPeriod: { key: string; startsOn: string }
  rows: PriceStandingRow[]
}

/**
 * Somebody the superadmin has made a moderator (PDL P21, P28a).
 *
 * Three things are asked for and the fourth is given rather than typed. There is
 * no password here and there never will be: a credential somebody else types is
 * a credential two people know, so the moderator sets their own when the backend
 * arrives (ADL A8).
 *
 * `rights` is what the superadmin has ticked, as the keys from rights.ts. An
 * empty list is not a broken record, it is a moderator who has just been made and
 * may do nothing yet.
 */
export type Moderator = {
  id: number
  firstName: string
  lastName: string
  email: string
  rights: string[]
}

/** What a run of the backup left of itself (`WhatTheBackupLeft`): a good one past its age is `old`, never `good`. */
export type BackupRecord = {
  state: 'good' | 'failed' | 'old' | 'unknown'
  run: string | null
  good: string | null
  bytes: number | null
}

/** How the system is, for the administrator (`PanelHealthApi`). */
export type SystemHealth = {
  errors: {
    lastDay: number
    last: string | null
    kinds: { at: string; place: string; kind: string; times: number }[]
  }
  builtAt: string | null
  copy: BackupRecord
  proof: BackupRecord
  disk: { state: 'good' | 'low' | 'unknown'; free: number | null; total: number | null }
  calendars: { offered: boolean; linked: number; failing: number; broken: number; lastWritten: string | null }
}

export type PageSection = {
  heading: string
  body: string
  /**
   * A drawing the section carries, named rather than written.
   *
   * Where it stands is the body's to say: a line holding nothing but
   * `[[gallery]]` is the place it goes (src/components/PageSectionBody.tsx). The name
   * is here and the place is there, so neither is written twice, and a section
   * that names a drawing has to mark a place for it.
   *
   * The renderer of written pages is a deliberately small subset of Markdown and
   * has no pictures in it (ADL A7), which is right: an administrator writes these
   * records, and a page that can point at any image is a page that can point at
   * anything. One name for one drawing the portal already has is a different
   * thing, and it is what the rulebook needed when the owner made the ducats a
   * section of it rather than a screen of their own (04.08.2026).
   *
   * The list is closed and it is this: `ducats`, the wall of every ducat the
   * league awards, and `prices`, the price list of the membership fee.
   *
   * `statute` was a third value for one day, 22.08.2026: the owner asked for the
   * statute at the foot of the rulebook in the morning and, on reading the terms
   * the same evening, asked for it to be a link in their first section instead.
   * A link in prose needs no drawing and no third value.
   *
   * `prices` is here for the same reason `ducats` is. The statute puts the
   * amount of the fee with the management board (član 24), so the rulebook names
   * that decision and shows the table under it; typed into the text it would be
   * a copy of figures the portal already has, and the copy that drifts is the one a
   * member reads.
   *
   * **Where those figures come from moved on 26.09.2026** and this sentence used to
   * name `data/pricing.ts`. `components/PriceTable.tsx` reads `GET /api/pricing` now,
   * so the table under the article „Cena i rokovi" shows what the administration really set rather than
   * what this build shipped. See {@link Price}.
   */
  gallery?: 'ducats' | 'prices' | null
}

/** A page of written text: the rulebook, the terms, the page about the league.
 *  Kept as data rather than in the translation dictionary because these run to
 *  thousands of words and are written and revised on their own schedule. */
export type StaticPage = {
  /** The address this page answers at, and the one identity in this portal a
   *  human still types (ADL A4d). It is on the record rather than the key of a
   *  dictionary around it, because that is what `/api/pages` answers with
   *  (`PageApi.Page`): a list whose rows carry their own address. */
  slug: string
  title: string
  /**
   * THE LANGUAGE THE WORDS OF THIS PAGE ARE REALLY IN, which is not always the language they
   * were asked for.
   *
   * <p>A page answers in the language asked for only when its title AND every one of its
   * blocks have been written in it; otherwise the whole page answers in Serbian
   * (`PageApi.pagesIn`, „whole or nothing" - „Eighteen articles of the rulebook in English and
   * the nineteenth in Serbian is not a contract anybody could rely on"). So this field is the
   * answer to „did the translation I asked for exist", per page, and the server works it out
   * rather than leaving it to be guessed.
   *
   * <p><b>Read for one thing only: the `lang` attribute of the element the words are drawn
   * in.</b> That is WCAG 2.2 AA 3.1.2 and it is the reason `i18n/config.ts` keeps a table of
   * which address is written in which language at all - „`lang="en"` over Serbian text makes a
   * screen reader read it with English phonetics, which is unintelligible". The document's own
   * `lang` follows the DICTIONARY (`app/useRouteChrome.ts`), which is the right answer for
   * every other word on the screen and the wrong one for a page that fell back; this field is
   * the finer and the true fact, and it is per page because the fallback is per page.
   *
   * <p><b>A tag and not a `Locale`, deliberately.</b> The server checks the SHAPE of what it
   * was handed and nothing more (`PageApi.A_LANGUAGE_TAG`, two or three lower-case letters),
   * on purpose: a closed list „would answer 400 for `cnr` on the day that tag is entered as
   * data, which PDL P18 („kao unos a ne kao razvoj") is written to prevent". Narrowing it here
   * would put that list back on this side of the wire, and nothing on the portal needs this
   * value to be one of ours - it is put on an attribute and never compared to a locale.
   */
  language: string
  sections: PageSection[]
  /**
   * Slugs of other written pages shown above this page's own sections.
   *
   * One text that belongs on two screens is kept once and pointed at twice: the
   * address of the president stands on the front page and on "O ligi" (PDL P28a),
   * and the administrator who maintains it edits one record. Copying it into both
   * would guarantee that one of the copies is out of date.
   */
  includes?: string[]
}

/* What is waiting for a decision, in the five queues `/api/verification` answers for.
 *
 * Here rather than beside the screens that draw it, because it describes an answer
 * the server gives and `src/data` is the only place that says what the portal's data
 * looks like. It also has to be reachable from the session: a competitor proposes a
 * team during a visit, and that proposal joins the same queue as everything the
 * server answered, so both ends need the shape and neither may import the other.
 *
 * Five until 22.09.2026: PDL P10a removed the schedule queue „u celini, zajedno
 * sa pravom za njega", so this list is one shorter than the row count V5 seeded
 * used to be. Four from then until the results moved onto the server with R1 of the
 * results flows: until that day a result waited in the browser's session and not in
 * this answer, and the list named only what the answer could hold. The results come
 * first because they are first on the screen (`admin/queues.ts`, `QUEUES`), and that
 * order is decided here rather than wherever a record happens to be written.
 */
export const PENDING_QUEUE_IDS = ['results', 'payments', 'teams', 'profiles', 'comments'] as const

export type PendingQueueId = (typeof PENDING_QUEUE_IDS)[number]

/**
 * What a member wrote about an event, once it is out on the portal.
 *
 * The queue item it came from stays in the queue: this is the record of what was
 * published, and it is what every public screen reads. Keeping one shape for
 * both would mean a comment on the event page carrying an email address and two
 * dates it has no use for, and every reader of it deciding all over again what
 * counts as published.
 */
export type EventComment = {
  id: number
  /** Which event, by the id and not the name: an event is copied into the next
   *  season with its name unchanged (PDL P6), and a comment belongs to the one
   *  it was written about. */
  eventId: number
  /** The author's, while there is a profile to lead to, and nothing where there
   *  is not: a member who did not renew, or one who is gone altogether. The
   *  comment itself stays either way, because it is published prose (owner,
   *  07.08.2026); it is the LINK that goes (`CommentApi.EventComment`). */
  memberNumber: string | null
  /** The name as it was when the comment went out, for a comment whose author
   *  has since left the league and has no profile to read it off. */
  who: string
  date: string
  rating: EventRating
  /** Empty where the member rated the event and said nothing, which the form
   *  allows on purpose (RateEvent.tsx). */
  body: string
  /**
   * WHAT A READER OF THE LANGUAGE ASKED FOR IS SHOWN OF THE COMMENT, and only in an answer asked for in a language
   * (owner, PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi"): absent from the answer with
   * no `lang`, which is what every other screen reads. `body` above stays what was written, in every answer,
   * because the member's own form edits it.
   */
  bodyShown?: ShownText
}

/* The three marks an event is rated on (PDL P6). The names are the owner's, with
   "okruženje" renamed to "ambijent" on 07.08.2026,
   and that one to "staza" on 26.12.2026. The key keeps its first name.

   A list with the shape derived from it, rather than the shape alone. Both the
   form that asks and the card that shows walk them, and both wrote the list out
   again for want of one to import; the words for them are walked off it too
   (keys.test). */
export const RATING_MARKS = ['organisation', 'value', 'ambience'] as const

export type RatingMark = (typeof RATING_MARKS)[number]

export type EventRating = Record<RatingMark, number>

/**
 * A rating nobody has given: the starting state of the form, and what a comment
 * written before the ratings existed carries.
 *
 * Frozen, and deliberately not annotated `: EventRating`. `Object.freeze`
 * returns `Readonly<T>` and the annotation widened that straight back to
 * mutable, so the compiler allowed a write to it and the freeze was left to
 * throw at the reader instead. Without the annotation the write is a build
 * error, which is where it belongs: this object is handed out by reference, so
 * one careless assignment would give a rating to everything that has none.
 *
 * The shape is given to `freeze` rather than to the constant, so a mark spelled
 * wrong is still refused: without it anywhere to check against, an extra field
 * would go in silently and the three real ones would be the only ones read.
 */
export const NO_RATING = Object.freeze<EventRating>({
  organisation: 0,
  value: 0,
  ambience: 0,
})

/* What sorts of thing a queue may hold. The empty one is every queue that holds
   only one sort, which is all of them but the racing profile and the teams.

   `teamEdit` is a team that already exists, put forward again by its
   administrator with something about it changed (owner, 04.09.2026: „Izmena tima
   ide u isti red za verifikaciju kao i predlog novog tima, uz oznaku šta je
   šta"). One queue and a mark on the item, rather than a queue of its own: a
   moderator looks at one place to decide about teams, and the two decisions
   differ only in what an approval writes.

   `correction` is a run that corrects a result already counted, on the results
   queue, read off V32's pointer by `VerificationApi` the way `teamEdit` is read off
   V11's. It is the whole of what the owner asked the queue to be told about it:
   „samo labela, ne šta je ispravljano" (PDL P9, 27.08.2026).

   `teamLogo` is a team's logo, sent by the member who runs the team and waiting on
   the teams queue for a moderator (owner, PDL 25.11.2026, „Urednik tima postavlja
   znak tima slikom”), read off V112's pointer the way `teamEdit` is read off V11's. */
export const ITEM_KINDS = ['', 'bio', 'photo', 'teamEdit', 'correction', 'teamLogo'] as const

export type ItemKind = (typeof ITEM_KINDS)[number]

export type PendingItem = {
  id: string
  queue: PendingQueueId
  /**
   * Which sort of thing it is, where one queue holds more than one.
   *
   * The racing profile alone: a biography and a picture are the same member's
   * profile and are looked at together (owner, 06.08.2026), but the decision
   * over them is not quite the same one. Both are approved as they stand or
   * refused with a reason and handed back; what differs is what the moderator
   * is asked to write, since a picture is changed by an instruction precise
   * enough to work from and a text is written again. Empty everywhere else,
   * because every other queue holds one sort of thing.
   *
   * A closed list and not an open string, exactly as the queues are: a value
   * outside it would be quietly treated as a picture, so a biography would be
   * refused under the heading „Profilna slika je vraćena", about a thing the
   * member never sent (`returned` in pages/admin/queues.ts). The empty one is every queue that
   * holds a single sort of thing, and the racing profile never carries it.
   */
  kind: ItemKind
  /** The day it arrived in the queue. */
  date: string
  /**
   * Who sent it in, or empty. A row may be about nobody in the record at all
   * (V9: „A payment waiting to be recognised may be about a person who is not
   * one yet"), the same reason an uploaded photo nobody has claimed carries no
   * sender; and on the payments queue it is empty for a second reason too: a
   * registration whose fee is not recorded has no member number yet, which is
   * the whole of the 30.07.2026 decision made visible in the data.
   */
  memberNumber: string
  who: string
  /** What the decision is about: the name of the league, the team, the member
   *  or the event. */
  subject: string
  /**
   * The same thing by its id, where approving it has to write a record about it.
   *
   * A name is what a moderator reads and is not what a record is filed under: two
   * events across two seasons carry one name (PDL P6), so a comment approved by
   * its subject would land on whichever of them was looked up first.
   *
   * Read today by the comments queue alone, whose approval writes a record filed
   * under the event. The reported changes of date used to carry it as well, to
   * say which event to move onto a newly confirmed date; PDL P10a, 22.09.2026
   * removed that queue and the move with it. Empty on the three that decide
   * about something with no id yet, or about a person rather than a record.
   */
  subjectId: string
  /** The text to read before deciding: the biography, the comment, the reason
   *  given, or the file name of a picture. */
  body: string
  /**
   * The picture itself, on the two queues that carry one, and empty on the
   * other five.
   *
   * A profile picture and a team's logo, which are the two the owner asked to
   * be croppable inside the site (12.08.2026). The file name in `body` is what
   * a moderator reads; this is what they look at, and without it a decision
   * about a photograph is made by reading its file name aloud.
   *
   * The picture as text, because until F5 there is nowhere to put a file. The
   * browser reads it off the member's own disc and it travels no further than
   * the tab it was chosen in, which is what lets the whole flow be walked before
   * a server stores anything. What replaces it in F5 is a path, and nothing that
   * draws it changes.
   *
   * Empty on the items seeded into the mock file as well, and that is not an
   * oversight: those stand for pictures sent before this visit, and there is
   * nowhere they could have been kept. A card with no picture says so
   * (pages/admin/PendingQueue.tsx) rather than drawing an empty frame.
   */
  picture: string
  /**
   * Which square of that picture the member chose (components/crop.ts).
   *
   * Beside the picture rather than baked into it. Cutting the file down would
   * throw away exactly what the owner asked to keep visible: „da se nazire
   * ispod... i ono što se neće videti", and a moderator who cannot see what was
   * cut out cannot tell a portrait from a photograph with somebody else's child
   * in it. Kept apart, the decision is reversible and the evidence survives it.
   *
   * The whole picture where nothing was chosen, which is what every queue that
   * carries no picture holds.
   *
   * **For a row that holds a picture it is the circle the server served**
   * (`VerificationApi.Waiting.crop`, since 10.10.2026), and the one thing that reads it is
   * the decision about that card (`admin/PendingQueue.tsx`, `approvalOf` and `refusalOf`):
   * a circle moved over the same picture does not change `photoId`, and a decision is only
   * about what the moderator saw (PDL, 10.10.2026). **The card does not draw it** - it shows
   * the whole original, and drawing the crop is a job of its own - so this is the print of a
   * decision and not yet a picture.
   */
  crop: Crop
  /**
   * The key of the row in `photo` while there still is one, and null on the three
   * queues that never carry a picture and on everything this visit itself proposed.
   *
   * `VerificationApi.Waiting.photoId`, and the only name this row's answer carries
   * that `PendingItem` did not use to have (see `ServedPendingItem` below, where it
   * used to be added rather than inherited). Never the address: `GET
   * /api/verification/{id}/photo` (`PhotoApi.waitingOn`) is keyed by THIS item's own
   * `id`, not by this number, which follows it only as a query the route does not read
   * (`admin/verificationWrites.ts`, `photoPath`), and answers 404 alike to a moderator with
   * no right over the row and to a row that never held a picture - the two cannot be told
   * apart from here, on purpose (ADL A8), so this field says whether to ask at all and
   * WHICH picture the card drew. That second is what a decision about the card names
   * (`VerificationWriteApi.Answered.seenPhotoId`; PDL, 10.10.2026: „Obe odluke o profilnoj
   * slici, odobravanje i odbijanje, važe samo za sliku koju je moderator video"), and it is
   * the key and not a digest because it is the number the answer already carried.
   *
   * Null on a proposal (`prop-`) for the same reason `picture` and `crop` are empty
   * on one: nothing this visit makes up locally has a server row to hold a key for.
   * Both callers of `propose` (`pages/member/ProfileBio.tsx`,
   * `pages/member/EditTeam.tsx`) write `photoId: null` for exactly that reason.
   */
  photoId: number | null
  /**
   * The two days a reported change of term carried, off the one queue that asked for
   * them, and empty everywhere else since V9 first wrote this shape.
   *
   * **The queue that populated these is gone (PDL P10a, 22.09.2026): „Ne postoji
   * nepotvrđen termin... Redova je pet, ne šest."** Between 22.09.2026 (ADL A64) and
   * that same day's later decision the schedule tab answered both for real; kept here,
   * required rather than dropped, because `ServedPendingItem` already had a place for a
   * field no queue can fill (`email`, `picture`, `crop`) and this is now two more of
   * that same shape rather than a shape of its own. See `ServedPendingItem` for where
   * the two are omitted from what the server answers, and `pages/admin/pending.ts` for
   * what fills them in for every screen regardless.
   */
  currentDate: string
  proposedDate: string
  /**
   * What a member thought of the event, on the comments queue and nought
   * everywhere else (PDL P6, owner 06.08.2026).
   *
   * Three marks and not four. The fourth is the overall, and PDL P6 says it is
   * arithmetic: the average of these three. Stored as well it would be a fourth
   * place for the same fact to disagree with itself, and the first rounding
   * anybody changed would leave two answers on the portal at once.
   *
   * A comment with no rating at all is nought on all three: the rating is what
   * a member came to give and the comment is optional, so a nought here means
   * the record predates the rating rather than that somebody rated it nothing.
   */
  rating: EventRating
  /** The payments queue only. Until the fee is recorded there is no number to go
   *  by, so a waiting registration is known by its name and its address (PDL
   *  P8). Empty on the other four. */
  email: string
  /**
   * The town and the country, on the three queues that have one.
   *
   * On the payments, because how a member pays follows the country they live in
   * (PDL P8), so it belongs beside the fee. On the new teams, because approving
   * a proposal is what makes the team and these are two of the four things it is
   * made from (PDL P13). And on the results, for a run on a race the calendar does
   * not hold: the town the member gave for it, where the event an approval makes
   * will stand, which the moderator is to see (the owner's answer of 10.10.2026,
   * in the record's wording, „moderator u redu vidi mesto koje je član upisao").
   * A run from the calendar names none. Empty on the other two.
   */
  city: string
  country: string
  /**
   * On the queue of teams, the team's own page the proposal or the change would write
   * (`VerificationApi`, `coalesce(rs.link, tp.link, '')`, since 23.11.2026), which the card shows
   * and the moderator may correct before approving (PDL P13, „[ODLUKE 23.11.2026 ...]").
   * Optional because an item this visit makes up locally names none; the server always sends it.
   */
  link?: string
}

/**
 * THE SAME ITEM AS `/api/verification` REALLY ANSWERS IT, which is `PendingItem`
 * less the four the schema has nowhere to hold, has nowhere to read from, or no
 * longer has a queue to fill.
 *
 * **Derived by `Omit` and never written out, which is the whole point.** A
 * hand-written list of „what the server sends" is a second home for the shape, and
 * the one that goes short: a sixteenth field added to `PendingItem` would simply not
 * be asked of the server, and the screen would read `undefined` in silence. Written
 * this way the server is asked for every field of `PendingItem` BY DEFAULT, and the
 * only way out is to add a name below and say why.
 *
 * **That silence is not a story: it is what happened on 22.09.2026.** The answer was
 * grouped by tab and carried six fields fewer, the portal asked for it as
 * `PendingItem[]`, and „Administracija → Verifikacija → Timovi" threw on
 * `undefined.trim()` in front of the owner. Nothing compared the two ends.
 *
 * **`rating` left this list on 22.09.2026 and stayed** (ADL A64): V30 gave the
 * comments tab a table of its own to hold a mark in (`comment_submission`), closing
 * the pointer `verification` had none of before. **`currentDate` and `proposedDate`
 * left the same day and came BACK the same day, the two names on this list PDL P10a
 * touches.** V30 gave the schedule tab the identical shape
 * (`schedule_proposal`) within hours of `rating` gaining its table, and the owner's
 * later decision that same 22.09.2026 took the tab away before either date was read
 * by a screen fed from the real server: „Redova je pet, ne šest." The four that are
 * left carry the reason that is true of EACH of them, in `PENDING.md` too:
 *
 * - `email` — a registration's address. `account.email` exists; serving it here is a
 *   decision about what the payments queue may say, not a shortfall of this shape.
 * - `picture` — ADL A60, 20.09.2026: „Slika koju drzi samo nesto sto ceka
 *   odluku moderatora nije javna... Takva slika odgovara tacno isto kao slika koje
 *   nema." `verification.photo_id` is exactly such a holder, so `/api/photos/` answers
 *   a waiting picture the same as one that was never uploaded. An address answered
 *   here would draw a broken frame, which is worse than drawing none.
 * - `currentDate`, `proposedDate` — PDL P10a, 22.09.2026: the one queue that asked a
 *   member for either day is gone „u celini, zajedno sa pravom za njega", and an event
 *   carries one date and no state for anybody to report a change against any more.
 *   Not a shortfall either: there is nothing left to answer.
 *
 * `photoId` USED TO BE the one name this answer carried that `PendingItem` had not
 * got, kept so that the day A60 was revisited there would be something to revisit
 * rather than a field to invent. That day is this one: PR 399 gave the picture an
 * address of its own (`GET /api/verification/{id}/photo`, `PhotoApi.waitingOn`),
 * `PendingItem` carries `photoId` too now (see it there), and `admin/pending.ts`
 * stopped throwing the number away. So it is no longer added below - `Omit` leaves
 * it alone and it comes through with everything else `PendingItem` already had.
 * `picture` is untouched by that: it is still not answered here, for the reason given
 * above, and `admin/pending.ts` says why it has not gained a real reader on the strength
 * of `photoId` alone.
 *
 * **`crop` LEFT THAT LIST ON 10.10.2026 AND IS ANSWERED NOW, as `Crop | null`**: the circle
 * of the picture the row holds, and null on every row that holds none. The reason above is
 * about an ADDRESS, which can be asked for and refused; three fractions of the picture's own
 * edges are not one. What it is answered FOR is the print of a decision and nothing else
 * (`PendingItem.crop`): the card still draws no circle.
 *
 * **THREE NAMES DIFFER BY SORT RATHER THAN BY PRESENCE, and those are written out rather
 * than omitted**, because a field that arrives as the wrong sort is read in silence
 * where a field that does not arrive at all is read as `undefined`.
 *
 * - `id` is a NUMBER here and text there. The server answers `verification.id`, a
 *   `bigserial` (`VerificationApi`: „the shapes are the schema's and not the file's"),
 *   and the portal identifies a waiting item by text because it also holds items this
 *   visit made up, which never came out of a sequence.
 * - `memberNumber` is a number OR NOTHING here and always text there, and the nothing is
 *   ordinary twice over: `verification.competitor_id` is nullable by V9's own decision
 *   („A payment waiting to be recognised may be about a person who is not one yet"), and
 *   since V16 somebody who has registered and whose fee is not recorded is a row in
 *   `competitor` with no number at all.
 * - `crop` is a circle OR NOTHING here and always a circle there: null on every row that
 *   holds no picture, where `PendingItem.crop` is „the whole picture where nothing was
 *   chosen" (`WHOLE`), and `admin/pending.ts` turns the one into the other.
 *
 * **That nothing is JSON null and not an empty string, and that is the portal's own
 * word measured rather than chosen here.** `/api/comments` answers `memberNumber` as
 * null for an author there is no profile to lead to, `/api/results` does the same for a
 * result of somebody with no number, and `TeamApi` wrote down why the other spelling was
 * refused: `coalesce(seat.member_number, '')` made the answer say „nobody holds this
 * seat" about a seat that is HELD, because the empty string already means something on
 * the screen that reads it.
 *
 * **It means something here too, which is why the two meet in one place.**
 * `PendingItem.memberNumber` is „who sent it in, or empty", written for a registration
 * whose fee is not recorded and so has no number yet (30.07.2026) - a change of date
 * used to be the second reason, reported by somebody with no account at all (PDL P10),
 * until PDL P10a took the whole queue away and left this the only one - and
 * `canSendBack` refuses to hand an item back to it, because an empty recipient in
 * this portal is not nobody but the WHOLE LEAGUE (`session/context.ts`, `Message.to`).
 * A null travelling on into the screen passes `item.memberNumber !== ''`, so a
 * moderator's reason for refusing one person's picture would be addressed to null and
 * delivered to nobody at all. The one place these two shapes meet turns the nothing into
 * the portal's own empty, and it is the same place that turns the number into text,
 * turns a null circle into `WHOLE` and fills the five above.
 *
 * **And it carries the run a result waits with** ({@link WaitingRunFields}), on every item
 * and empty on four tabs of the five, since R1 of the results flows moved that tab onto
 * this answer.
 */
export type ServedPendingItem = Omit<
  PendingItem,
  'id' | 'memberNumber' | 'email' | 'picture' | 'crop' | 'currentDate' | 'proposedDate'
> & { id: number; memberNumber: string | null; crop: Crop | null } & WaitingRunFields

/**
 * THE RUN A RESULT WAITS WITH, as `/api/verification` answers it on every item and fills
 * on the results tab alone (`VerificationApi.Waiting`, R1 of the results flows).
 *
 * <p><b>On every item and empty on the other four tabs</b> - the empty string for text and
 * nothing for a number or a day, the shape `photoId` already has - which is the server's
 * own answer and is why these are part of {@link ServedPendingItem} rather than of a type
 * of their own on the wire.
 *
 * <p><b>Not part of {@link PendingItem}, and that is a boundary rather than an oversight.</b>
 * A `PendingItem` is also made up during a visit (`session/context.ts`, `propose`), and
 * nothing a visit proposes is a run: the results tab is fed by the server alone. So the
 * names travel on the answer and on {@link WaitingRun}, which is what the one screen that
 * reads them is handed (`admin/pending.ts`, `useWaitingRuns`).
 *
 * - `raceId` and `raceDate`: the race the run was run at and the day it was run, which is
 *   not `date` - that one is the day it was SENT, and the owner asked the verifier to see
 *   it (PDL P9, 18.09.2026: „Odnosno verifikator vidi kad je rezultat poslat"). Nothing for
 *   `raceId` where the calendar does not hold the race yet.
 * - `raceKind`: the calendar's kind where the race is in it, and the member's hint where it
 *   is not.
 * - the four figures AS AN APPROVAL WOULD COUNT THEM TODAY, worked out by the server
 *   (`WhatARaceCarries.figuresOf`): a figure the race fixes is the race's as it stands now.
 * - `link`: the official results the member pointed at, or empty.
 * - `eventId` and `eventName`: the event the run is on, which the moderator's panel starts from
 *   (V66, `VerificationApi.Waiting`): the race's for a run from the calendar; on a run the calendar
 *   does not hold, the event the member chose, by its key and its name as it is now, or the name he
 *   typed with no key; nothing on a run sent before V66 named one.
 */
export type WaitingRunFields = {
  raceId: number | null
  raceDate: string | null
  raceKind: string
  distanceKm: number | null
  ascentM: number | null
  descentM: number | null
  seconds: number | null
  link: string
  eventId: number | null
  eventName: string | null
  /** The kind of the event the run is on (`VerificationApi.Waiting.eventKind`, V101): `race` for a scored
   *  race, `unscored` for an unscored one; the kind the member sent a described run under. Shown to the
   *  moderator as a fact and never offered to change (PDL, 15.11.2026, „moderator vrstu ne menja"). */
  eventKind: string | null
  /** The moment the run was sent or last changed by its member (`VerificationApi.Waiting.runSentAt`), and
   *  nothing on a row that holds no run. Never drawn: a decision names it (`Answered.seenRunSentAt`), so a
   *  run changed while the moderator read it is not decided by what it was. Kept as the text the server
   *  wrote, since a `Date` would lose what is under a millisecond. */
  runSentAt: string | null
}

/** One run waiting in the results tab, as the screen reads it: a waiting item and its run. */
export type WaitingRun = PendingItem & WaitingRunFields

/**
 * ONE ACCOUNT WHOSE MEMBERSHIP FOR THE SEASON IS NOT ACTIVE, as the activation reads it (`admin/activation.ts`,
 * `admin/Asking.tsx`). Built off a row of „Takmičari” (`admin/rosterList.ts#dueOf`) since phase 5d, when the screen „Uplate”
 * went; the shape and the notes below are of `GET /api/payments`, whose fields it still names one for one.
 *
 * **Nine fields (eight until 10.10.2026, when `price` was added), and the route's own note says
 * each one had to earn its place.** What is NOT here is still the point of the type: no address, no postal address, no telephone, no
 * date of birth, no country, no basis of membership, and no method or day. The screen
 * therefore cannot draw any of them by accident - the compiler refuses it - which is what
 * the shape of a type is for. The screen it replaces drew two of them (`account.email` and
 * the country), off a queue item that carried a richer stand-in.
 *
 * **Five until 28.09.2026, and the sentence that stood here said „no amount, currency" among
 * the things deliberately absent. That is now FALSE and is rewritten rather than left**, which
 * is the class `CLAUDE.md` names: a sentence asserting an overturned state is an instruction to
 * the next reader to restore it. The owner's definitive specification of this screen (PDL
 * section 19, dictated 27.09.2026) asks the row for three things the five could not carry -
 * „Labela „Ocekivan iznos: IZNOS"", „Prazno polje sa oznakom valute pored njega. Valuta zavisi
 * od zemlje clana", and „Kucica „ukljuci balans (iznos balansa)"" - and `GET /api/payments`
 * has served all three since PR 403. The type was the one place still saying they do not
 * exist.
 *
 * **The town IS here and its reason is NEW rather than inherited, which is written down
 * because the old reason is still readable two files away** (`VerificationApi`, which
 * says a town is drawn „because how a member pays follows the country they live in").
 * That reason fell with the owner's decision of 27.09.2026: „Molim te pojasni mi zasto je
 * bitno?? Novac je legao, mogu da ga aktiviram." Nothing about money is decided from a
 * town any more. It stays for a different job: nothing stops two people sharing a first
 * and last name, most of this list has no member number to tell them apart, and a
 * moderator booking the wrong row books one man's money to another. The town is what he
 * can read.
 */
export type MembershipDue = {
  /**
   * `competitor.id`, and the whole purpose of the route.
   *
   * **Never the member number, and that is a rule rather than a preference.** Activation
   * takes this and nothing else that identifies anybody, and the population this list
   * exists for is exactly the one that may hold no number yet.
   */
  competitorId: number
  /**
   * His, or BLANK where he has none - never null.
   *
   * The route answers `coalesce(c.member_number, '')`, so the nothing has already been
   * turned into the portal's own empty on the far side. Blank rather than absent is the
   * route's own choice and it says so; what matters here is that a cell is drawn without
   * asking whether the field is there.
   */
  memberNumber: string
  firstName: string
  lastName: string
  /** Out of the codebook or as he typed it, whichever of the two holds it. The schema
   *  makes exactly one of them present, so this can neither be empty nor be two things. */
  city: string
  /**
   * `'RSD'` or `'EUR'`, and NEVER a choice anybody makes.
   *
   * Worked out from where he lives, which is the owner's sentence: „Valuta zavisi od zemlje
   * clana" (PDL section 19). `RosterApi` answers dinars for Serbia and euro for
   * everywhere else, and Kosovo needs no rule of its own because the town codebook already
   * carries it as `RS`.
   *
   * **Typed as the string the route sends rather than as a union of the two**, which is the
   * shape every other served word on this file has (`ServedPendingItem`, the basis of a
   * membership). A union here would be a second home for a set the schema owns, and a third
   * currency arriving would be a compile error on a screen rather than a sentence from the
   * server.
   */
  currency: string
  /**
   * WHAT THE PORTAL EXPECTS HIM TO SEND, in {@link currency}.
   *
   * **The fee plus the processing charge, not the fee**, which is the owner's own choice of
   * 27.09.2026: „„Ocekivan iznos" je ono sto clan SALJE, dakle sa uracunatom taksom." For a
   * member abroad on a fee of forty with a charge of three, this is forty-three. On the dinar
   * side the charge is nought, so the same field is right in both currencies without the
   * screen knowing which side it is on.
   *
   * **Never worked out here.** Which row of the price list applies is a question about the day
   * and about a year of birth, and one of the two lives nowhere on this type - the date of
   * birth is deliberately not served.
   */
  expected: number
  /**
   * WHAT THE MEMBERSHIP COSTS HIM, in {@link currency}, WITHOUT the processing charge: the
   * fee itself, and the one number a balance is measured against.
   *
   * **Served since 10.10.2026, for two reasons that are one fact.** A fee paid out of a balance
   * carries no processing charge (PDL, [IZVEDENO 02.10.2026] „Članarina plaćena iz balansa ne
   * nosi taksu ... ekran se usklađuje sa serverom"), so `POST /api/memberships` takes
   * `min(balance, price)` off the book and never `min(balance, expected)`. A member abroad whose
   * balance stands between the fee and the fee plus the charge is therefore covered to the last
   * para while `expected` is still larger, and the screen has to compare with THIS number to call
   * that press „Odobri iz balansa" and not „Odobri umanjen iznos iz balansa". And the prompt for
   * the balance names it, because the owner chose so on 10.10.2026 (PDL, the entry „Odgovori na
   * pitanja skupljena dok je bio odsutan", item „Članstvo i uplate"): „prompt „Odobri iz balansa"
   * pokazuje članarinu umesto očekivanog iznosa".
   *
   * **Never `expected` less a charge worked out here**: the charge is the server's, and so is the
   * price list it comes from. The junior price replaces the period price rather than reducing it,
   * and this is whichever of the two applies to him. On the dinar side the charge is nought, so
   * there the two fields are one number.
   *
   * **Called `price` and not `fee`** because the server's own `Price.fee()` is the processing
   * charge, and a name that means one thing on one side and another thing on the other is how the
   * two get swapped.
   */
  price: number
  /**
   * WHAT HIS BOOK ADDS UP TO TODAY, in the same {@link currency}, and it is the number the
   * tick box carries in its own label (PDL section 19, point 3).
   *
   * **Never negative and never absent, and both halves of that are measured rather than
   * assumed.** `Balance.Money` refuses a negative amount in its constructor, and
   * `BalanceBook.forEveryOneOf` answers `NOTHING` for a member with no entry at all - which is
   * most of this list. So nought is the only empty state there is, and a screen asking whether
   * this is there is asking a question with one answer.
   *
   * **And it may have decimals, which `expected` and `price` may not.** Those two come out of a
   * price list typed as whole numbers; a balance is worked out, and converting at the rate of 120
   * gives it two decimals (650 RSD is 5.42 EUR). PDL, the entry „Odgovori na pitanja skupljena dok
   * je bio odsutan", item „Članstvo i uplate", 10.10.2026: „celi brojevi važe za ono što se kuca,
   * balans sme decimale". It is shown with `money()`, which writes two decimals where there are
   * any and none where there are not.
   *
   * **ONE amount in ONE currency, which is what the SCREEN sees, and the server still decides
   * by the pair.** `RosterApi` picks the column his country names, so this is already the
   * shape PDL section 25 asks for („balans je uvek u valuti zavisno od drzave... nije ni bitno
   * koliko je to u drugoj valuti"). `balance_entry` is not: V38 holds `eur` and `rsd` side by
   * side and `balance_entry_a_membership_takes` demands both move, so
   * `POST /api/memberships` refuses a one-sided book that this field shows as money. That gap
   * is named on `admin/activation.ts` and is answered by saying what the server said rather
   * than by predicting it here.
   */
  balance: number
  /**
   * WHETHER „OBRIŠI" STANDS ON HIS ROW: a registration that never became a member, which the owner's
   * decision of 23.11.2026 names as the only one the button is for („Dugme je samo za prijavu koja nikad
   * nije postala član, isti skup kao kod dugmeta „Obriši nalog” od 20.11.2026").
   *
   * **The server answers it and the screen never works it out**, because the set has a dozen clauses and
   * one of them is about his account administering the portal, which nothing on this row says. It is the
   * question `DELETE /api/members/unnumbered/{competitorId}` asks again under its holds
   * (`ARegistrationIsDeletedApi`), so the button is drawn only where the route would let it through.
   * A blank member number is not the same thing: a registration with a payment waiting or a balance has
   * one too.
   */
  mayBeDeleted: boolean
}

/**
 * ONE LINE OF THE INBOX AS THE SERVER REALLY ANSWERS IT.
 *
 * **A `ServedMessage` and not a `Message`, for the same two words' worth of distinction
 * `ServedPendingItem` is kept apart by** (`data/client.ts`): this is what comes off
 * `GET /api/inbox`, and `session/context.ts`'s `Message` is what the prototype's own
 * provider holds. The two agree on what a message IS and differ in three measured ways,
 * each of which would be a silent fault if one type stood for both:
 *
 * <ul>
 * <li>the key arrives as a NUMBER (`message.id` is a `bigserial`), while the session
 * numbers its own with text and the address of one message is text either way;</li>
 * <li>the two questions arrive as `teamInvitationId` and `pairInviteId`, keys into
 * `team_invitation` and `pair_invite`, where the session carries `invitation` and
 * `pairInvite`, the text identities of the records it made itself;</li>
 * <li>`to` never leaves the server at all. The route spent it on the `where` clause
 * before a row was read (`InboxApi`: „{@code to_id} ITSELF DOES NOT LEAVE"), so there is
 * nothing here to filter by and nothing here that could leak whose a message is.</li>
 * </ul>
 *
 * **Every name below is measured rather than hoped for**: `InboxApiTest`'s
 * „everyFieldAScreenReadsIsAnsweredAndTheAddresseeNeverLeaves" asks the real answer for
 * exactly these eight and refuses a ninth.
 */
export type ServedMessage = {
  /**
   * `message.id`, a number.
   *
   * The address of one message is text (`useParams`), so whoever compares the two puts
   * this through `String` rather than the other way about - the same shape `useLive`
   * already uses for a key that is a number on one side of a comparison and text on the
   * other.
   */
  id: number
  /**
   * `message.from_name`: a person's name, the league's own name, or the place a name used
   * to be.
   *
   * **Never empty and never absent**, which is a fact about the schema rather than a
   * hope: V13 holds this `not null` with `message_from_name_not_blank` beside it. So the
   * screen draws it without asking, and the axis „did the portal write this or did a
   * person" is NOT read off an absence here - the owner decided on 19.09.2026 that when
   * the portal writes to a member the sender is the LEAGUE'S NAME, so both states of that
   * axis arrive as an ordinary name and the portal has no business telling them apart.
   */
  from: string
  subject: string
  body: string
  /** The day it was sent, in the league's own zone, as a calendar day and never an
   *  instant: `InboxApi` converts it in `SeasonClock.ZONE` precisely so that the day is
   *  not the day of whatever machine answered. */
  date: string
  /** Whether THE ONE ASKING has read it - never whether anybody has, which for a message
   *  addressed to the whole league is a different question with a different answer per
   *  member (`message_read`, keyed by message AND member). */
  read: boolean
  /**
   * The invitation into a team this message asks about, or absent for one that only tells.
   *
   * **`null` and not absent, which is how the answer really arrives**: Jackson omits neither,
   * so a message that only tells carries `null` here rather than nothing at all.
   *
   * **AND NOTHING READS IT YET, which is a refusal written down rather than a gap.**
   * `data/useResource.ts` says why at `asServed`: the screen that answers an invitation
   * treats one it cannot find as one that is OVER, so handing it a served key would tell a
   * member a question was closed while the server still held it open. Kept apart from the
   * field beside it rather than sharing one with a kind next to it, which is the reason
   * `session/context.ts` gives for its own two: „the compiler is then the thing that keeps
   * them apart".
   */
  teamInvitationId: number | null
  /** The invitation into a racing pair this message asks about, kept apart from the one
   *  above for the reason written there. */
  pairInviteId: number | null
}

/**
 * ONE LINE OF THE INBOX AS THE THREE SCREENS DRAW IT.
 *
 * **Why this is not `ServedMessage` and not `session/context.ts`'s `Message` either.** It
 * is what the two have in common plus the one thing neither of them can say. The server's
 * row has a number for a key and no `to`; the session's record has text for a key and a
 * `to` it filters itself by. A screen needs the key as text, because the address of one
 * message is text (`/:locale/poruke/:id`), and needs no `to` at all, because whose a
 * message is was decided before it got here - by the route's `where` clause for a served
 * row, and by the provider's own filter for a held one.
 *
 * **And `to` is deliberately absent rather than carried as an empty string**, which would
 * be the one shape that lies: V13 gives „empty" a meaning - the whole league - so a field
 * invented here to satisfy a type would say every served message was a broadcast.
 */
export type InboxLine = {
  /** The key as text, whichever side it came from. */
  id: string
  from: string
  subject: string
  body: string
  date: string
  read: boolean
  /** The team invitation this line asks about, for the one kind that asks rather than
   *  tells. Absent for every other, which is what lets the screen ask about a value - and
   *  absent on EVERY served line as well, whether it carries a question or not, for the
   *  reason `data/useResource.ts` gives at `asServed`. */
  invitation?: string
  /** The racing pair invitation, kept apart from the one above for the reason
   *  `session/context.ts` gives: the compiler is then the thing that keeps the two
   *  answers apart. */
  pairInvite?: string
  /**
   * `pair_invite.id`, THE KEY THE SERVER ANSWERS A PAIR INVITE BY, and the one thing on
   * this type that goes back to a route rather than onto the screen.
   *
   * **A NUMBER AND NOT TEXT, WHICH IS THE ONLY REASON IT IS A SEPARATE FIELD AT ALL.** The
   * field above is the text identity of a record the browser made itself, and this is a key
   * in `pair_invite` on the server. Sharing one field between the two, or spelling this one
   * as text as well, would leave the difference to whoever read it: both are answered by
   * buttons that say „Prihvati" and „Odbij", and one of the two must reach
   * `PUT /api/pairs/{id}` while the other must never. Spelt as a number, that mistake does
   * not compile, which is the floor `CLAUDE.md` asks for - a guard asks the tool that
   * already knows the answer, and for „are these two the same sort of thing" the tool is the
   * compiler.
   *
   * **What the compiler still cannot keep apart, said out loud because it is where the
   * fault would live.** `ServedMessage` carries `teamInvitationId` and `pairInviteId` and
   * both are `number | null`, so the one place that could put one where the other belongs is
   * `data/useResource.ts#asServed`, and nothing in the language separates them there. Only
   * an assertion can, and `member/pairInviteAnswered.test.tsx` holds exactly that: it serves
   * a message whose two keys are DIFFERENT numbers and reads which of the two the address
   * carried.
   *
   * **Absent on every line the browser holds**, whether it asks or not: those records live
   * in a `useState` and no route knows their keys.
   */
  pairInviteOnTheServer?: number
  /**
   * `team_invitation.id`, THE KEY THE SERVER ANSWERS A TEAM'S INVITATION BY, and the second
   * thing on this type that goes back to a route rather than onto the screen.
   *
   * **A NUMBER AND NOT TEXT, for the reason written over the field above**: `invitation` is
   * the text identity of a record the browser made itself and this is a key in
   * `team_invitation` on the server. Both are answered by buttons that say „Prihvati" and
   * „Odbij", and one of the two must reach `PUT /api/teams/{id}/invitations/{invitation}`
   * while the other must never. Spelt as a number, that mistake does not compile.
   *
   * **IT IS HALF OF AN ADDRESS AND NOT THE WHOLE OF ONE, which is the difference from the
   * pair key beside it and the reason this arrived later.** `PUT /api/pairs/{id}` is
   * satisfied by its key alone; this route needs the TEAM in the path as well and
   * `TeamJoiningWriteApi.invitationHeMayAnswer` really asks for it. No field of
   * `GET /api/inbox` carries a team, so the screen that answers this fetches the other half
   * from `GET /api/me/applications` (`data/useResource.ts`, `useWhatIsWaiting`).
   *
   * **What the compiler still cannot keep apart, said out loud because it is where the fault
   * would live.** `ServedMessage` carries `teamInvitationId` and `pairInviteId` and both are
   * `number | null`, so `data/useResource.ts#asServed` is the one place one could be put
   * where the other belongs with nothing failing to compile. Only a case can, and
   * `member/teamInviteAnswered.test.tsx` is the one that does it for this field.
   *
   * **HOW that case measures it is worth the sentence, because the obvious way is a row the
   * database refuses.** V13 holds `check (team_invitation_id is null or pair_invite_id is
   * null)`, so no message carries two numbers and the swap cannot be measured by reading which
   * of two keys travelled. What it is measured by instead is the OTHER field being `null`: the
   * message that asks about a team carries no pair key, so a swapped `asServed` hands the
   * screen nothing, no buttons are drawn, and the whole file goes red. Measured on 28.09.2026:
   * that swap fails fifteen of its sixteen cases.
   *
   * **Absent on every line the browser holds**, for the same reason as the field above.
   */
  teamInvitationOnTheServer?: number
  /**
   * WHICH OF THE TWO STORES HOLDS THIS LINE'S READ MARK, and it is the server for every
   * line that came off the server.
   *
   * **This field used to answer a different question and the difference is the whole of PDL
   * 27a.** Until 27.09.2026 it was `canBeMarkedRead`, and it was false for a served line
   * because no route WROTE `message_read` - the mark was readable and unwritable, so a
   * served line was drawn with no button and opening it marked nothing. `InboxReadApi` is
   * that route (`POST /api/inbox/{id}/read`), so „can this be marked read" is now **true
   * either way** and would be a field with one state - a branch nothing reaches, which the
   * coverage floor is there to refuse. What is still two-stated, and is what the one screen
   * that opens a message has to know, is WHERE the mark goes.
   *
   * **Kept as a field on the line rather than worked out from the key**, though the two
   * halves do number themselves differently (`msg-1` against `41`). A screen that read the
   * shape of an identity to decide where to write would be answering a question about
   * storage by looking at a string, and the day either side renumbers, nothing fails - the
   * wrong store is simply written. One place decides it (`data/useResource.ts`, `asALine`
   * and `asServed`) and the line carries the answer.
   *
   * <ul>
   * <li>`true`: opening it sends `POST /api/inbox/{id}/read` and the mark survives signing
   * out, because it is a row in `message_read` keyed by message AND member.</li>
   * <li>`false`: the browser is holding this one and the portal IS its store, so opening it
   * writes through `session/SessionProvider.tsx` and dies with the visit.</li>
   * </ul>
   *
   * **And NEITHER of them is drawn with a button**, which is the owner's own narrowing of
   * 27a: „Ne treba mi dugme da se nesto oznaci kao procitano ili neprocitano." Opening is
   * the only trigger there is.
   */
  readMarkIsTheServers: boolean
}

/**
 * A TEAM ASKING THIS MEMBER IN, as `GET /api/me/applications` answers it.
 *
 * **The `teamId` is the whole reason this resource is read at all, and that is measured
 * rather than a convenience.** `GET /api/inbox` carries `teamInvitationId` and nothing
 * else about the question, while `PUT /api/teams/{id}/invitations/{invitation}` needs the
 * TEAM in its path and `TeamJoiningWriteApi.invitationHeMayAnswer` really asks for it
 * (`where i.id = ? and i.team_id = ? and i.competitor_id = ? and AMemberIsActive`). So the two
 * halves of one address live on two routes, and this is the one that holds the half the
 * inbox cannot say.
 *
 * **`date` is carried and nothing draws it**, which is what the route answers rather than
 * what this increment needs: `MyApplicationsApi.TeamInvitation` is `(id, teamId, date)`
 * and a type that dropped a field would make `data/servedShape.test.ts` hold the answer
 * against a narrower shape than the one that arrives.
 */
export type ServedTeamInvitation = {
  id: number
  teamId: number
  /** The day it was sent, in the league's own zone, as a calendar day. */
  date: string
}

/**
 * EVERYTHING THE ONE ASKING IS WAITING TO HEAR BACK ABOUT, as `GET /api/me/applications`
 * answers it.
 *
 * **The second resource a hook drops from the cache when the caller changes**, after
 * `inbox`, for the same reason (`data/useResource.ts`, `theWaitingNowBelongsTo`): a visit is
 * not one person, because signing out and back in happen in place. It is not the second that
 * DEPENDS on the caller - `competitors` and `teams` do too, and the session drops those
 * (`session/theCachesFollowTheReader.ts`).
 *
 * **Three of the five lists are answered and none of them is read**, and that is the shape
 * `data/servedShape.test.ts` asks for rather than an oversight: the type is what the route
 * really answers, and which parts of it a screen uses is the screen's question. Today one
 * screen reads `teamInvitations` and `alreadyInATeam` and no screen reads the other three.
 */
export type WhatIsWaiting = {
  teamApplications: { id: number; teamId: number; date: string }[]
  teamInvitations: ServedTeamInvitation[]
  teamProposals: { id: number; teamId: number | null; name: string; date: string }[]
  pairInvites: { id: number; memberNumber: string | null; sentByMe: boolean; date: string }[]
  /**
   * WHETHER A TEAM HE ALREADY HAS STANDS IN THE WAY OF ACCEPTING AN INVITATION.
   *
   * **It is NOT the transfer window and must not be read as one**, which is
   * `MyApplicationsApi.Waiting#alreadyInATeam`'s own warning in as many words: the two are
   * two sentences on this portal's own screen, `teams.inviteWaits` for a shut window, when
   * the invitation has expired (owner, 22.12.2026), and the overtaken sentence for a member
   * who has a team.
   *
   * **And it is NOT `GET /api/me`'s `teamId` either**, which is the nearer trap: that
   * field is „the team of the membership that has NOT ENDED" and its own note says „WHAT
   * IT DOES NOT SAY is which team he is in THIS season". Two sources for one decision that
   * can come apart is what this boolean exists to prevent, so the screen that hides
   * „Prihvati" reads this and never that.
   */
  alreadyInATeam: boolean
  /**
   * THE SEASON HE HAS TO PAY BEFORE HE CAN ENTER A TEAM, or `null` where there is none.
   *
   * PDL, ODLUKA 30.10.2026, „U prelaznom roku svaki ulaz u tim traži plaćenu narednu sezonu":
   * the screen says „U tim za sezonu [sezona] ulaziš kad platiš članarinu za tu sezonu", and
   * [sezona] is this number. It is the SERVER'S answer to „does he hold the season he would join
   * for" (`MyApplicationsApi.Waiting#seasonToPayFor`), beside `alreadyInATeam` and for the same
   * reason: three screens draw their button from it - the team's page, the invitation in the
   * inbox and the page that proposes a team - and a copy worked out on each from the session
   * would be that fact with three homes.
   *
   * **`null` means two things that must not be read as one**: he holds the season, and the
   * transfer window is shut. The first leaves the button; the second is not this field's to say,
   * the screens that draw anything in a shut window ask the clock.
   */
  seasonToPayFor: number | null
}

/**
 * ONE RUN OF THE ASKER'S THAT NOBODY HAS COUNTED, as `GET /api/me/result-submissions` answers
 * it (`MyResultSubmissionsApi.Sent`, R2 of the results flows).
 *
 * <p><b>Two states and never a third.</b> The route serves what waits on a moderator and what a
 * moderator sent back; an approved run is a result, read at `GET /api/results`, and serving it
 * here as well would draw one counted run twice. The words are V9's own.
 *
 * <p><b>Newest first, by the moment it was SENT</b>, which is the route's order and the screen
 * keeps it rather than sorting again (derived on 10.10.2026 with the owner's answers: „Najnovije
 * prvo" in „Moji rezultati" is by the moment of sending).
 *
 * - `id` is the submission's own key, which is what `?ponovo=` carries, and NOT a result's.
 * - `raceId`: the race in the calendar, or nothing for a race the calendar does not hold.
 * - `raceName`: the race as it is called NOW, or the name typed for a described race.
 * - `raceDate`: the day it was run, never the day it was sent.
 * - `raceKind`: the race's kind, or the member's hint for a described race.
 * - `city`, `country`: the event's town for a race in the calendar, the run's own for a
 *   described one; the country by its code.
 * - the four figures AS AN APPROVAL WOULD COUNT THEM TODAY, worked out by the server
 *   (`WhatARaceCarries.figuresOf`), the same answer the moderator's queue is given.
 * - `link`, `comment`: the run's own proof, empty where there is none.
 * - `reason`: why a moderator sent it back, and nothing while it waits.
 * - `amendsResultId`: the counted result a correction would replace (`result.id`), and nothing
 *   for a fresh run.
 *
 * <p>Who decided and when are not answered, and the picture is not either: the first for the
 * reason a payment's row carries no moderator's name (19.09.2026, „odalo bi ko je odbio
 * uplatu"), the second because a picture is deleted once it has been decided (ADL A12).
 */
export type SentRun = {
  id: number
  state: 'waiting' | 'rejected'
  raceId: number | null
  raceName: string
  raceDate: string
  raceKind: string
  city: string
  country: string
  distanceKm: number
  ascentM: number
  descentM: number
  seconds: number
  link: string
  comment: string
  reason: string | null
  amendsResultId: number | null
  /** The event the run is on (`MyResultSubmissionsApi.Sent.eventId`): its race's for a run from the
   *  calendar, the one he chose for a described one, and nothing where he typed one or named none. */
  eventId: number | null
  /** That event's name as it is now, or the name he typed; nothing where he named none (a run sent
   *  before V66). */
  eventName: string | null
  /** The kind of that event (`MyResultSubmissionsApi.Sent.eventKind`, V101): `race` or `unscored`, the one
   *  he sent a described run under. A run of an unscored race is listed with no points. */
  eventKind: string
  /** Whether a picture of his waits on it as its proof (`MyResultSubmissionsApi.Sent.hasPicture`). The
   *  picture itself is not answered; the form that changes the run says that it stays. */
  hasPicture: boolean
}

/**
 * ONE SPONSOR AS THE FRONT PAGE DRAWS IT (`SponsorApi.Shown`, PDL 24.11.2026, „Strana za upravljanje
 * sponzorima"): in the box „Sponzor dana" and as a tile of the strip, and nowhere else on the portal
 * („Sponzori stoje samo na naslovnoj strani", 17.11.2026). A link to the sponsor's own page, and no
 * address of the portal names one („Sponzor nema podstranu na portalu").
 */
export type SponsorShown = {
  /** The key of a list, and nothing a reader is shown. */
  id: number
  /** The name, which is the link on the box of the day and the name of the tile in the strip. */
  name: string
  /** Where both of those lead, in a new window. Never written out on the page: „Domen sponzora se ne
   *  ispisuje" (PDL P24, 18.11.2026). */
  url: string
  /** The public address of the logo as THIS place draws it: in `ofTheDay` its cut for the box, in
   *  `strip` its cut for a tile, its empty rim cut away and made small by the server („portal sam pravi
   *  obe verzije", PDL 19.12.2026), or the original where it has no cut. Drawn 82px tall on the box of
   *  the day (64 until 20.12.2026) and inside a 120×48 tile on the strip, never distorted (PDL P24). A sponsor with no logo
   *  is not answered here at all (`SponsorApi`; derived, not a sentence of the owner's). */
  logo: string
  /** Two lines on the box of the day, at most 80 characters (PDL P24, 18.11.2026), in `language`. */
  description: string
  /**
   * THE LANGUAGE THE DESCRIPTION IS REALLY WRITTEN IN, `sr` or `en`. On `/en` a sponsor with no
   * English description is answered in Serbian („ako engleska nije upisana, engleska naslovna pokazuje
   * srpsku", PDL 24.11.2026), and its words are then marked as Serbian for a screen reader, which is
   * the reason `StaticPage.language` exists too.
   */
  language: string
}

/** What the front page reads (`SponsorApi.FrontPage`): the sponsor of the day, worked out by the
 *  server in the league's time zone, and the strip, the main sponsor first and then the manual order. */
export type FrontPageSponsors = {
  /** Nobody where nobody is in the rotation, and then there is no box and the calendar runs to the
   *  bottom („kad nijedan sponzor nije u rotaciji, boksa nema i kalendar ide do dna, kao danas"). */
  ofTheDay: SponsorShown | null
  strip: SponsorShown[]
}

/** WHEN ONE WRITTEN PAGE CHANGED AND WHEN IT CHANGES NEXT (`PageDaysApi.PageDays`). */
export type PageDays = {
  slug: string
  /** Nothing while the page is read from the text it had before there were versions, whose day stands in the text. */
  lastChangedOn: string | null
  /** The first day still to come on which a published text comes into force. */
  changesOn: string | null
}

/** One version of a page, as the list of the pages names it (`PageWriteApi.Brief`). */
export type PageVersionInBrief = {
  number: number
  /** The moment it was published, or for Version 1 the moment the versions were introduced. */
  publishedAt: string
  publishedBy: string | null
  /** Nothing on Version 1, whose day stands in its text. */
  validFrom: string | null
}

/** The draft of a page, as the list of the pages names it (`PageWriteApi.DraftInBrief`). */
export type PageDraftInBrief = {
  revision: number
  savedAt: string
  savedBy: string
  basedOn: number
  /** Whether another version is the latest one now. */
  behind: boolean
  changed: number
  englishToReview: number
}

/** ONE WRITTEN PAGE AS THE ADMINISTRATION'S LIST DRAWS IT (`PageWriteApi.PageInBrief`), in the server's order. */
export type PageInBrief = {
  slug: string
  /** The Serbian title of the text in force. */
  title: string
  sections: number
  /** How many articles its text has; nought for a page that is not written in articles. */
  articles: number
  inForce: PageVersionInBrief
  scheduled: PageVersionInBrief | null
  draft: PageDraftInBrief | null
}

/**
 * ONE SPONSOR AS THE ADMINISTRATION'S LIST DRAWS IT (`SponsorWriteApi.Entered`), in the order of the
 * strip: the main one first, then the manual order („Redosled u traci: glavni sponzor prvi, pa ručni
 * redosled koji se podešava u administraciji", PDL 24.11.2026). The list keeps the server's order and
 * never sorts again.
 */
export type SponsorEntered = {
  id: number
  name: string
  url: string
  descriptionSr: string
  /** Nothing where no English is written; the English front page then shows the Serbian one. */
  descriptionEn: string | null
  /** At most one sponsor is the main one, and none need be („Glavni sponzor je najviše jedan"). */
  main: boolean
  /** Whether it takes its turn in the box „Sponzor dana". */
  inRotation: boolean
  /** Whether it stands in the strip at the foot of the front page. */
  inStrip: boolean
  /** The manual order, which only the arrows of the list move. */
  position: number
  /** The public address of the logo as it was sent, or nothing where none has been sent yet. */
  logo: string | null
  /** The address the box „Sponzor dana" draws it from: its cut for the box, or the original where it
   *  has none, exactly as the front page is answered (`SponsorApi`); nothing where no logo is sent. */
  boxLogo: string | null
  /** The same for a tile of the strip. */
  stripLogo: string | null
}

/**
 * THE FIVE KINDS OF THE WORK LIST OF THE SCREEN „TAKMIČARI” (owner, 19.12.2026: „Radna lista ima zasebne
 * vrste: Uplate, Biografije, Fotografije, Nepotvrđene prijave, Podsetnici”), in the order of their
 * priority: „1. Nerešene uplate. 2. Moderacija profila. 3. Nepotvrđene prijave. 4. Podsetnici za uplatu.”
 */
export const ROSTER_TASKS = ['payment', 'bio', 'photo', 'unconfirmed', 'reminder'] as const

export type RosterTaskKind = (typeof ROSTER_TASKS)[number]

/** One task of a competitor's work list (`RosterApi.Task`). */
export type RosterTask = {
  kind: RosterTaskKind
  /** The day it began, which orders the list: „Unutar istog prioriteta najstariji nerešeni zahtev prvi”. */
  since: string
  /** The line of a bank statement a payment task is about, and what arrived on it. */
  line?: number
  amount?: number
  /** The season that line was taken for: „svaka uplata u prikazu nosi svoju godinu” (owner, 20.12.2026). */
  season?: number
}

/** The four reasons of a deactivation (owner, 19.12.2026), as the trail writes them (`membership_change.reason`). */
export const DEACTIVATION_REASONS = ['paymentReversed', 'recordingError', 'withdrawal', 'other'] as const

export type DeactivationReason = (typeof DEACTIVATION_REASONS)[number]

/** One payment of a season, standing or cancelled (`RosterApi.Paid`). */
export type RosterPaid = {
  season: number
  amount: number
  currency: 'RSD' | 'EUR'
  recordedOn: string
  recordedBy: string
  cancelled: boolean
}

/**
 * One act on a season of the member, from the trail (`RosterApi.Change`), in the shape the schema gives each act:
 * a cancellation names the basis it ended and no other (V63, `(action = 'cancelled') = (basis_after is null)`), a
 * change of basis names both, and a reactivation starts from nothing (V121,
 * `membership_change_only_a_reactivation_starts_from_nothing`).
 */
export type RosterChange =
  | {
      season: number
      action: 'cancelled'
      basisBefore: MembershipBasis
      /** Absent on a cancellation written before the reasons existed (V121). */
      reason?: DeactivationReason
      note?: string
      decidedOn: string
      decidedBy: string
    }
  | { season: number; action: 'basisChanged'; basisBefore: MembershipBasis; basisAfter: MembershipBasis; decidedOn: string; decidedBy: string }
  | { season: number; action: 'reactivated'; basisAfter: MembershipBasis; decidedOn: string; decidedBy: string }

/** A bio or a photo on the row: none, waiting for a moderator, or approved. */
export type ProfileState = 'none' | 'waiting' | 'approved'

/**
 * ONE ROW OF THE SCREEN „TAKMIČARI” (`RosterApi.Competitor`). Every field after `tasks` is ABSENT where the
 * reader holds no right that opens it, which is the server's decision and not the screen's (owner,
 * 19.12.2026: „Moderator vidi samo kolone svog prava ... server ih ne šalje").
 */
export type RosterRow = {
  competitorId: number
  memberNumber?: string
  firstName: string
  lastName: string
  gender: Gender
  /** `YYYY-MM-DD`, and absent for a member with no account. */
  registeredOn?: string
  categories: { season: number; ageBand: AgeBand; beginner: boolean }[]
  tasks: RosterTask[]
  city?: string
  country?: string
  /**
   * Every season he holds. `reduced` only on a season held on a payment: whether it was accepted short, „pun iznos” or
   * „umanjen iznos” (owner, 21.12.2026, N8; `BalanceBook.seasonsAcceptedShort`).
   */
  memberships?: { season: number; basis: MembershipBasis; ranked: boolean; paid?: number; paidCurrency?: string; reduced?: boolean }[]
  payments?: RosterPaid[]
  changes?: RosterChange[]
  currency?: 'RSD' | 'EUR'
  expected?: number
  price?: number
  balance?: number
  /** How many he brought in who ever held a membership (owner, 21.12.2026, P1; `TheMembersHeBroughtIn`). */
  referrals?: number
  /** Whether his book has any line, so the balance opens its history even at nought. */
  balanceHistory?: boolean
  phone?: string
  viber?: boolean
  invitation?: 'due' | 'passwordSet' | 'noAccount'
  emailConfirmed?: boolean
  mayBeDeleted?: boolean
  /** „Obriši prijavu” would delete him but for a line of a statement paired with him (owner, 20.12.2026). */
  aPaymentHoldsTheDeletion?: boolean
  bio?: ProfileState
  photo?: ProfileState
  /** Which letter stands in the first place of the column Akcije (`WhichLetter`), and absent where none does. */
  letter?: RosterLetter
  /** Whether „Reset lozinke” stands in its second place. */
  mayReset?: boolean
  /** When each letter last went to his account, with the key of that sending (V128), by its kind. */
  lastSent?: Partial<Record<RosterLetterKind, { id: number; at: string; afterTheAddress?: true }>>
  /** His size of today. */
  shirtSize?: ShirtSize
  /** Every shirt of a season ordered for him (V159), oldest season first; a season not among them was not ordered. */
  shirts?: RosterShirt[]
}

/** The seven sizes of a shirt, in their order (`competitor_shirt_size_known`, V8). */
export const SHIRT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const

export type ShirtSize = (typeof SHIRT_SIZES)[number]

/** One shirt that was ordered (`RosterShirtApi.Shirt`): the size and the sex it was ordered in, the day and who wrote it down, and the
 *  same of its giving, which is both or neither. */
export type RosterShirt = { season: number; size: ShirtSize; gender: Gender; orderedOn: string; orderedBy: string } & (
  | { givenOn: string; givenBy: string }
  | { givenOn?: undefined; givenBy?: undefined }
)

/** The last Excel file of the shirts of a season (`RosterShirtApi.TakenFile`), while no order was written down after it: its
 *  two columns, each the seven sizes in their order. */
export type RosterShirtFile = { season: number; takenAt: string; takenBy: string; men: number[]; women: number[] }

/** The letters the first place of the column Akcije holds (owner, 20.12.2026: „podsetnik za uplatu, nova potvrda maila
 *  ili nova pozivnica”). */
export type RosterLetter = 'reminder' | 'confirmation' | 'invitation'

/** The four letters whose sending is remembered (V128), the reset among them. */
export type RosterLetterKind = RosterLetter | 'newPassword'

/** One member he brought in (`RosterBookApi.Brought`), with the reward the book holds for him, if it holds one. */
export type RosterBrought = {
  competitorId: number
  memberNumber?: string
  firstName: string
  lastName: string
  seasons: number[]
  /** Served as `reward` and `rewardCurrency`, and kept here as one, since one is nothing without the other. */
  reward?: { amount: number; currency: 'RSD' | 'EUR' }
}

/** The answer of `GET /api/roster/{competitorId}/referrals`. */
export type RosterReferrals = {
  brought: RosterBrought[]
  /** How many rewards of his book name a member who has since been deleted. */
  rewardsOfTheDeleted: number
  balance: { amount: number; currency: 'RSD' | 'EUR' }
}

/** What a letter is about, in the three words the server counts the post by (`WhatItIsAbout.java`), in the order they are drawn. */
export const MAIL_KINDS = ['account', 'payment', 'result'] as const

export type MailKind = (typeof MAIL_KINDS)[number]

/** One day of the post (`PanelMailApi.Day`). What it sent is also what it spent of the limit: a letter is one. */
export type MailDay = {
  day: string
  sent: Record<MailKind, number>
  refused: number
}

/** The answer of `GET /api/panel/mail`: every day from the one the counting began, thirty at the most, today the last. */
export type PanelMail = {
  today: string
  since: string
  limit: number
  days: MailDay[]
}

/** The five reasons of a line of the book (`BookLine.Reason`, `balance_entry_reason_known`). */
export const BOOK_REASONS = ['referral', 'membership', 'overpayment', 'conversion', 'reversal'] as const

export type BookReason = (typeof BOOK_REASONS)[number]

/** One line of his book (`RosterBookApi.Line`): the amount with its sign, and his balance in that money after it. */
export type RosterBookLine = {
  on: string
  reason: BookReason
  season?: number
  amount: number
  currency: 'RSD' | 'EUR'
  after: number
  recordedBy: string
  /** The member a reward is for; absent on every other reason, and on a reward whose member was deleted. */
  referred?: { firstName: string; lastName: string; memberNumber?: string }
}

/** The answer of `GET /api/roster/{competitorId}/balance`: the newest line first. */
export type RosterBook = {
  lines: RosterBookLine[]
  balance: { amount: number; currency: 'RSD' | 'EUR' }
}

/** The whole answer of `GET /api/roster`: the season on sale once, and every competitor. */
export type Roster = {
  seasonOnSale: number
  competitors: RosterRow[]
  shirtFiles?: RosterShirtFile[]
}

/** The answer of `GET /api/roster/notes` (`CompetitorNotesApi`): how many notes the administration keeps about whom. */
export type RosterNotesCounts = { competitors: { competitorId: number; notes: number }[] }

/** The answer of `GET /api/panel/notes`: the last three notes written, the newest first. */
export type PanelNotes = {
  notes: {
    id: number
    competitorId: number
    /** Null for a registration that never got a number. */
    memberNumber: string | null
    firstName: string
    lastName: string
    body: string
    writtenOn: string
  }[]
}

/** One row of the table „Po mesecima” of the panel (`PanelSeasonApi.Period`): a month, or everything before the first. */
export type PanelPeriod = {
  /** The first day; absent on the row of everything before the first month, where those with no day of registration are. */
  from?: string
  to: string
  newcomers: number
  payments: number
  money: { RSD: number; EUR: number }
}

/** The answer of `GET /api/panel/season`: the season on sale, who holds it and on what, and the months, the newest first. */
export type PanelSeason = {
  season: number
  competitors: number
  payment: number
  feeExempt: number
  balance: number
  recent: { from: string; newcomers: number; payments: number }
  periods: PanelPeriod[]
}
