import type { AgeBand } from '../data/categories'
import type {
  Competitor,
  League,
  Price,
  RacingPair,
  ServedPendingItem,
  Team,
} from '../data/types'

/**
 * WHAT THE BACKEND ANSWERS WITH, WRITTEN DOWN ONCE.
 *
 * **Why one home and not two, which is the whole reason this file exists.** Two things
 * need to know the shape of an answer: the guard that holds it against the types and
 * against the generated file (`data/servedShape.test.ts`), and the harness that has to
 * STAND IN for the server when a case measures what a screen does with it
 * (`test/serverAnswers.ts`). Until 21.09.2026 the second kept its own list of the
 * fields to take away, and a hand-written list is a thing that goes short: `active` was
 * on it, `referredBy` was on it, and `membershipBasis` was not, so a member's own fee
 * screen read a field the server does not give him and the whole suite stayed green.
 *
 * **So the harness does not keep a list at all any more.** It keeps the KEYS of the
 * records below, and what is not on them is not in the answer. A field the server stops
 * sending is taken away here, in one place, and the harness follows without being told;
 * a field it starts sending is added here and the guard beside it says whether the
 * generated file agrees.
 *
 * **What a record here is a record OF, said exactly.** The set of field NAMES a row
 * carries and the SORT of each. The values are real ones read off `/api/...` on QA on
 * 20.09.2026 where a row existed to read, and built out of the record the server
 * declares (`backend/src/main/java/com/btl/portal/web`) where none did. Nothing reads a
 * value here for its own sake.
 */

/**
 * A member as a VISITOR is answered one, which is fourteen names and no more.
 *
 * The one conditional field is not here and that is the shape rather than a shortfall:
 * `membershipBasis` answers null unless the CALLER is the administration, and
 * `@JsonInclude(NON_NULL)` leaves a null key out altogether (`CompetitorApi`).
 *
 * **There were three of them until 25.09.2026.** `referralCode` and `referredCount`
 * answered null unless the row was the caller's own; P26a took both off this resource
 * for every caller, so a visitor's fourteen names are now everybody's fourteen names
 * and the only thing that still depends on who is asking is the basis.
 */
export const aCompetitor = {
  memberNumber: '000001',
  firstName: 'Vladan',
  lastName: 'Đurišić',
  gender: 'M' as const,
  city: 'Beograd',
  country: 'RS',
  category: { season: 2027, ageBand: '40-54' as const, beginner: false },
  categories: [{ season: 2027, ageBand: '40-54' as const, beginner: false }],
  firstSeason: 2014,
  bio: '',
  teamId: 1,
  teamSince: 2014,
  profileHidden: false,
  birthdayShown: 'none' as const,
  birthday: null,
  /* The portrait and its square, answered since 26.09.2026 (PDL P28f) and the same
     arrangement a team's mark is under above: both halves come off one JOINED row of
     `photo`, every column of which is NOT NULL (V8), so they go out together or neither
     does. The address is the DIGEST of the content and never `photo.id`, which is
     countable (`PhotoApi`) - a different digest from the team's, because no two roles on
     this file may share one value. */
  photo: '/api/photos/3c9e5f41',
  smallPhoto: '/api/photos/3c9e5f41/small',
  crop: { x: 0.42, y: 0.18, size: 0.64 },
}

/**
 * And a member with no portrait, which is the OTHER state of those two fields and has to be
 * written down beside the row above rather than inferred from it.
 *
 * **It is two facts wearing one shape and that is the decision**: a member who has sent
 * nothing, and a member who hides his profile read by somebody who may not read it. Owner,
 * 26.09.2026 (PDL P28f), requires „Oba slucaja dobijaju isti ishod", because an answer that
 * told them apart would name him as one of the members who hide. So there is no third sample
 * to write: the portal cannot see a difference and neither can this.
 *
 * The same shape as `aTeamWithNoMark`, and for the same reason it is a named row rather than
 * a `Partial` written at a call site: the two nothings travel together.
 */
export const aCompetitorWithNoPortrait = {
  ...aCompetitor,
  memberNumber: '000009',
  firstName: 'Strahinja',
  lastName: 'Vukićević',
  photo: null,
  smallPhoto: null,
  crop: null,
}

/**
 * The same member's row as HE is answered it, WHICH SINCE 25.09.2026 IS THE FOURTEEN AND
 * NOTHING ELSE.
 *
 * **It is kept as its own name although it now equals `aCompetitor`, and that is the
 * point rather than an oversight.** Four files read „the caller's own row" through this
 * name, and what they are saying is „the row belonging to whoever is asking". That
 * sentence is still worth being able to write; what changed is the answer to it, and a
 * spread that adds nothing is the plainest way to say so. `servedShape.test.ts` requires
 * the two to agree field for field, so the day something is added to one of them without
 * the other it fails rather than drifts.
 *
 * **What it carried and why both went.** His own `referralCode` and `referredCount`,
 * answered on his row and on no other. The owner took them off the public list on
 * 25.09.2026 (PDL P26a) because that query ends `AMemberIsActive` and a member whose fee
 * has lapsed never had a row for them to be put on - and he is the man V24 section 6
 * promises the link to. Both are on `myOwnRecordFromMe` below, which is `/api/me`.
 *
 * **And NOT his basis, which is the correction of 21.09.2026 and the reason a screen
 * was wrong.** The condition on that field is the CALLER and never the row - written
 * `case when cast(:administration as boolean) then held.basis end` - so a
 * member does not get it here even about himself. Where he does get it is `/api/me`,
 * which answers one row and that row is his (`MeApi.MyOwnRecord`), and that is the
 * owner's sentence of 20.09.2026 kept in both halves: „Clan vidi SVOJ osnov clanstva;
 * tudj ne vidi niko osim administracije."
 */
export const myOwnRow = {
  ...aCompetitor,
}

/**
 * And a row as the ADMINISTRATION is answered one: the basis, on every row of the
 * answer rather than on its own.
 */
export const aCompetitorToTheAdministration = {
  ...aCompetitor,
  membershipBasis: 'payment' as const,
  membershipSeason: 2027,
}

/** A team as the administration is answered one: the seat is a member number, and the
 *  mark and its square are both there, which is the only way a picture ever arrives
 *  (`TeamApi`, both halves or neither). */
export const aTeam = {
  id: 1,
  slug: 'dunavski-trkaci',
  name: 'Dunavski trkači',
  city: 'Novi Sad',
  country: 'RS',
  bio: '',
  link: '',
  logo: '/api/photos/7d1f0a2b',
  smallLogo: '/api/photos/7d1f0a2b/small',
  crop: { x: 0.5, y: 0.35, size: 0.72 },
  /* Empty, because the administration is signed in and every record names its own team to it
     (`TeamApi`, `alsoInTheTeam`). The other state is `aTeamToAVisitor` below. */
  alsoInTheTeam: [],
  organizerMemberNumber: '000001',
  /* Who leads it, on what ground and who would after him, and its first season, to the administration alone
     (`TeamApi`, owner, PDL 20.12.2026, R2). */
  leading: { memberNumber: '000001', ground: 'founder' as const, nextMemberNumber: '000007', nextGround: 'longest' as const },
  firstSeason: 2027,
}

/**
 * AND A TEAM AS A VISITOR IS ANSWERED ONE, WHEN ONE OF ITS MEMBERS HIDES HIS PROFILE: the
 * other state of `alsoInTheTeam`, written down because the row above can only show it empty.
 *
 * Since 02.10.2026 `/api/competitors` answers such a member's `teamId` and `teamSince` as null
 * to a reader who may not read a hidden profile, and this resource names him on his team instead, with the
 * season he is in it from (PDL, odeljak 16, [ODLUKA 27.09.2026, owner]). No seat, because a
 * visitor is told nobody's. Built from the record the server declares and not read off QA: no
 * member there hides his profile while standing in a team.
 */
export const aTeamToAVisitor = {
  ...aTeam,
  organizerMemberNumber: undefined,
  leading: undefined,
  firstSeason: undefined,
  alsoInTheTeam: [{ memberNumber: '000009', since: 2027 }],
}

/** And a team with no mark, answered to a signed in member who did not found it:
 *  nothing where the picture would be, nothing where its square would be, and no seat
 *  at all. The two nothings travel together, which is why this one is written down
 *  beside the row above. */
export const aTeamWithNoMark = {
  ...aTeam,
  id: 4,
  slug: 'novoosnovani-tim',
  name: 'Novoosnovani tim',
  logo: null,
  smallLogo: null,
  crop: null,
  organizerMemberNumber: undefined,
  leading: undefined,
  firstSeason: undefined,
  foundedByMe: false,
  administeredByMe: false,
}

/** Both of them, the man first, which is the order the schema stores them in. Named
 *  rather than written in place so the two are a PAIR and not a list that happens to
 *  hold two: ADL A14 refuses an assertion here, and a type annotation says the same
 *  thing without one. */
const twoMembers: [string, string] = ['000001', '000009']

/** A pair, which is three names and not four: the day it was made is answered to
 *  nobody (owner, 13.09.2026). */
export const aPair = {
  id: 1,
  season: 2019,
  memberNumbers: twoMembers,
}

/** A league, as `/api/leagues` answers it. `raceIds` is the races the competition counts and
 *  `eventIds` the days those fall on, which the server derives from them; both are on the type
 *  since 01.10.2026, when the standing and the list began counting by the first. */
export const aLeague = {
  id: 1,
  slug: 'btl-liga-2019',
  name: 'BTL liga 2019',
  season: 2019,
  rules: '',
  prizes: '',
  raceIds: [275],
  eventIds: [273],
  /* A league with no mark answers null to all three halves of it (`LeagueApi`, V108). */
  logo: null,
  crop: null,
  smallLogo: null,
  highlightsEvents: false,
  frozen: false,
}

/* Handed to the names the screens read them through, here rather than in the guard, so
   that the compiler answers for this file on its own: a record that stops being
   readable as what the portal reads it as is a build that does not finish, whether or
   not anybody runs a case. */
export const readAsVisitorsMember: Competitor = aCompetitor
export const readAsMyOwnRow: Competitor = myOwnRow
export const readAsAdministrationsRow: Competitor = aCompetitorToTheAdministration
export const readAsMemberWithNoPortrait: Competitor = aCompetitorWithNoPortrait
/**
 * ONE ITEM WAITING FOR A MODERATOR, as `/api/verification` answers it since
 * 22.09.2026.
 *
 * **This resource was the one this file did not hold, and that is exactly where the
 * portal broke.** Until 22.09.2026 `servedShape.test.ts` named `verification` in its
 * `notSeen` list because „its whole shape is a decision the owner has not taken", and
 * the answer was grouped by tab: the portal asked for a flat list, was handed
 * `{queue, waiting}` wrappers, and drew one as though it were an item. Nothing here
 * held the two ends against each other, so the first person to find out was the owner,
 * on QA.
 *
 * **A teams row and not a comments one, chosen rather than taken first.** The four
 * fields the 22.09.2026 increment added are the teams tab's, so a sample off any other
 * tab would carry them empty and the guard beside it would be satisfied by a server
 * that always answered empty.
 *
 * **`rating` is blank here on the same ground** (ADL A64 A1, 22.09.2026). It answers
 * for real off the comments tab; a teams row carries it nought exactly as the server
 * really sends it for every tab but its own, which is the value this sample has to
 * show and not merely the presence of the key.
 *
 * **`currentDate` and `proposedDate` are not here at all, since PDL P10a, 22.09.2026.**
 * They answered for real off the schedule tab, from V30 until the owner's later
 * decision the same day took the tab away: „Redova je pet, ne šest." `ServedPendingItem`
 * omits both now, the same as `email` and `picture` - fields the schema has
 * nowhere to hold - so this sample has nothing to carry blank for them any more.
 *
 * **`crop` is null here, and that is the value this row has to show.** It is answered since
 * 10.10.2026 (`VerificationApi.Waiting.crop`): the circle of the picture the row holds, and
 * null on every row that holds none, as a teams row does not. Its other state is
 * {@link aWaitingPicture}.
 */
export const aWaitingItem = {
  queue: 'teams' as const,
  id: 7,
  date: '2026-09-18',
  memberNumber: '000001',
  who: 'Ana Anić',
  subject: 'Timočka trkačka družina',
  subjectId: '',
  body: 'Devet ljudi iz Zaječara',
  kind: '' as const,
  city: 'Zaječar',
  country: 'RS',
  photoId: null,
  crop: null,
  rating: { organisation: 0, value: 0, ambience: 0 },
  /* The run a result waits with, which the server answers on every item since R1 of the
     results flows and fills on the results tab alone, so a teams row carries all ten
     empty: nothing for a number or a day, and the empty string for text. */
  raceId: null,
  raceDate: null,
  raceKind: '',
  distanceKm: null,
  ascentM: null,
  descentM: null,
  seconds: null,
  link: '',
  eventId: null,
  eventName: null,
  eventKind: null,
  runSentAt: null,
}

/**
 * AND A PICTURE WAITING, which is the other state of `crop` and has to be written down
 * separately for the same reason `aWaitingItemAboutNobody` is: a sample with the field null
 * everywhere would be satisfied by a server that never answered a circle.
 *
 * **The names under `crop` are the portal's own**, `x`, `y` and `size` - the diameter is
 * `size` here and `crop_diameter` in the column - and `servedShape.test.ts` holds them
 * against the ones the served file carries. A circle answered under another name would be
 * read by `cropIn` as „no square of its own" and lose the crop without an error.
 */
export const aWaitingPicture = {
  ...aWaitingItem,
  id: 9,
  queue: 'profiles' as const,
  kind: 'photo' as const,
  subject: 'Slika Ane',
  body: '',
  city: '',
  country: '',
  photoId: 31,
  crop: { x: 0.3, y: 0.7, size: 0.45 },
}

/**
 * AND ONE ABOUT SOMEBODY WITH NO MEMBER NUMBER, which is the other state of that field
 * and has to be written down separately for the same reason `aCountedResult` is.
 *
 * **Two ordinary ways of there being no number, and the payments tab exists for both.**
 * `verification.competitor_id` is nullable by V9's own decision - „A payment waiting to
 * be recognised may be about a person who is not one yet" - and since V16 somebody who
 * has registered and whose fee is not recorded IS a row in `competitor` and has none.
 *
 * **JSON null and not an empty string**, which is what `/api/comments` and
 * `/api/results` already answer for the same fact and what `TeamApi` wrote down the
 * measurement for: the empty string is a sentence of its own on the screen that reads
 * it, so the two must not be spelled alike.
 */
export const aWaitingItemAboutNobody = {
  ...aWaitingItem,
  id: 8,
  queue: 'payments' as const,
  memberNumber: null,
  who: 'Gordana Gorić',
  subject: 'Gordana Gorić',
  subjectId: '',
  body: '',
  city: 'Kraljevo',
}

export const readAsTeam: Team = aTeam
export const readAsTeamWithNoMark: Team = aTeamWithNoMark
/* The compiler holds the shape of one member named on a team only where a sample names one:
   an empty list is assignable to a list of anything. */
export const readAsTeamToAVisitor: Team = aTeamToAVisitor
export const readAsWaitingItem: ServedPendingItem = aWaitingItem
/* The other state of `crop`: with `Crop.size` renamed, or the circle typed as plain `Crop`
   where a row may hold none, this line or the one above does not build. */
export const readAsWaitingPicture: ServedPendingItem = aWaitingPicture
/* The compiler is the assertion here as everywhere in this file: with
   `ServedPendingItem.memberNumber` back to plain text this line does not build, which is
   the whole of the claim that the server may answer nothing. */
export const readAsWaitingItemWithNoNumber: ServedPendingItem = aWaitingItemAboutNobody
export const readAsPair: RacingPair = aPair
export const readAsLeague: League = aLeague

/**
 * TWO ROWS OF THE PRICE LIST, as `GET /api/pricing` answers them, and two rather than one
 * because the two shapes of that answer differ by THREE NULLS.
 *
 * <p>A period carries a window of the year, a dinar price and an answer about the standing.
 * The processing fee carries none of the three, and V4 holds each of them in both
 * directions - {@code price_row_period_has_days}, {@code price_row_only_fee_has_no_rsd},
 * {@code price_row_only_period_is_ranked}. Written down as one row only, the shape the
 * screens really have to survive would have been the one not held.
 *
 * <p><b>The nulls are the point rather than a detail.</b> `PricingApi` says why it answers
 * them instead of copying the portal's own spelling: „The portal's own type writes
 * {@code ''} and {@code false} in those places, which is an artefact of a TypeScript field
 * nobody made optional and not a decision anybody took, and copying it here would be
 * answering „no period" and „not ranked" where the truth is „the question does not apply"."
 * Read through a field typed `string`, that null drew „undefined - undefined" in a cell.
 *
 * <p><b>The amounts are whole numbers here and the column is `numeric(10,2)`</b>, which is
 * the state the list really ships in (V4) rather than a simplification: every one of the
 * seven rows is whole today, and `PricingApi` writes down that the schema does not say it
 * has to stay that way - what keeps it so is the rule that a price is TYPED whole (PDL, ODLUKA
 * 02.10.2026, „Iznosi se unose kao celi brojevi"; the route refuses a fraction with
 * `theAmountIsNotWhole` since 10.10.2026). `pages/memberFlows.test.tsx` is where a price with
 * para is served, because that is a question about a SENTENCE and not about a shape.
 */
export const aPricePeriod = {
  key: 'early',
  label: '11. do 20. novembra',
  kind: 'period',
  from: '10-15',
  to: '10-31',
  eur: 35,
  rsd: 4200,
  ranking: true,
}

export const aProcessingFee = {
  key: 'processing',
  label: 'Taksa za obradu plaćanja',
  kind: 'fee',
  from: null,
  to: null,
  eur: 3,
  rsd: null,
  ranking: null,
}

export const readAsPrice: Price = aPricePeriod
export const readAsFee: Price = aProcessingFee

/**
 * THE CALLER'S OWN RECORD, as `GET /api/me` answers it.
 *
 * **Here and not beside the reader that needs it, which is the correction of
 * 21.09.2026.** The harness kept these seven names written out by hand
 * (`test/setup.ts`), and a hand-written list of what an answer carries is exactly the
 * shape that let `membershipBasis` through: measured that day, adding `active` to it -
 * a name `MeApi` does not carry - left all 179 files and 2959 cases green. The list had
 * not gone wrong yet; there was simply nothing that could tell.
 *
 * So `/api/me` joins the same home the fourteen resources are in, and the harness builds
 * its answer out of THESE keys. What holds the keys themselves is `data/contract.test.ts`,
 * which reads the components of `MeApi.MyOwnRecord` off the backend's own source and
 * requires the two to be the same set - so a name added here that the server has not got
 * fails by name, and a name the server has that is missing here fails the same way.
 *
 * **AND THREE OF ITS TWENTY-THREE ARE HIS OWN POSTAL ADDRESS, TELEPHONE AND WAITING WORDS, since 18.10.2026**
 * (`MeApi.MyOwnRecord.address` and `.phone`): the owner saved both on QA, was told so, refreshed and
 * found both boxes empty, because nothing served them. Neither is in `test/mock/competitors.json`,
 * which is the PUBLIC record and carries neither by decision (PDL „Uvek privatno: mejl, telefon i
 * adresa"), so the harness adds them to every member's answer from this sample
 * (`test/setup.ts`, `whatMeAnswers`) and a case that means to measure a particular pair puts its
 * own server in front.
 *
 * **Twelve of its twenty-three names are the page his own profile is drawn from, since
 * 10.10.2026** (PDL P8, 25.09.2026, „Treba da moze da otvori svoj profil dokle god
 * postoji"): a member whose fee has lapsed is on no row of `/api/competitors`, so his name,
 * his town, his category, his biography and his portrait reach the screen through this
 * answer and no other (`MeApi.MyOwnRecord` says why). They carry the names
 * `CompetitorApi.Competitor` answers the same facts under, and their values are the
 * template's own (`aCompetitor`, above), so the sample is one member and not twelve words
 * that happen to stand beside seven others.
 *
 * **Not handed to a type, and that is said rather than left as an omission.** The portal
 * has no type for this record: `session/theServer.ts` reads the first seven off it, and the
 * twentieth, for who is asking (`whoTheServerSaysIAm`), the twelve for his page
 * (`whatTheServerSaysOfMyProfile`) and six of those for his data
 * (`whatTheServerSaysOfMyData`), three readers over one request on purpose, each field
 * looked for and never asserted (ADL A14). A type here would be twenty names that three
 * readers already narrow for themselves.
 *
 * **`membershipSeason` IS THE TWENTY-THIRD, since 18.10.2026**: the season `membershipBasis` is the
 * basis of, which is the season on sale (PDL P8, „Osnov članstva ima jedan dom”), present exactly
 * when the basis is. The sample says 2027, the season on sale before 15 October 2027.
 *
 * **`active` IS THE TWENTIETH, since 11.10.2026**: whether his fee stands, which is what tells a
 * member whose fee has lapsed from one whose fee stands (`MeApi.MyOwnRecord.active`,
 * `session/theServer.ts#feeStandsIn`). The sample says `true` because the sample is the member
 * the generated file calls `000001`, whose fee stands; the harness fills the real value in for
 * every member of the file (`test/setup.ts`, `whatMeAnswers`), so `000032` is answered `false`.
 */
/**
 * THE CATEGORY OF HIS CARD AS `/api/me` ANSWERS IT, out of a record of the public list: the band and the
 * mark apart, and the season it is the category OF (`MeApi.MyOwnRecord`). A record whose card names no
 * category is answered his band of 2027, which is what `/api/me` tells him whatever the public list says.
 */
export function hisCategoryFromMe(one: Competitor): { ageBand: AgeBand; beginner: boolean; categorySeason: number } {
  const card = one.category ?? one.categories[0] ?? { season: 2027, ageBand: '40-54', beginner: false }

  return { ageBand: card.ageBand, beginner: card.beginner, categorySeason: card.season }
}

export const myOwnRecordFromMe = {
  memberNumber: '000001',
  country: 'RS',
  firstSeason: 2014,
  teamId: 1,
  membershipBasis: 'payment',
  membershipSeason: 2027,
  active: true,
  referralCode: '7f07b38ff7ee7543',
  referredCount: 4,
  firstName: aCompetitor.firstName,
  lastName: aCompetitor.lastName,
  gender: aCompetitor.gender,
  city: aCompetitor.city,
  /* The category of his card, the band and the mark apart, and the season it is OF (`MeApi`). */
  ageBand: '40-54' as const,
  beginner: false,
  categorySeason: 2027,
  /* And every season he stands in the table of, as the public list carries it (`MeApi`, V81). */
  categories: aCompetitor.categories,
  teamSince: aCompetitor.teamSince,
  bio: aCompetitor.bio,
  profileHidden: aCompetitor.profileHidden,
  birthdayShown: aCompetitor.birthdayShown,
  photo: aCompetitor.photo,
  crop: aCompetitor.crop,
  smallPhoto: aCompetitor.smallPhoto,
  address: 'Bulevar Pupina 10',
  phone: '+381 60 123 456',
  /* His shirt size (`MeApi.MyOwnRecord.shirtSize`, since 23.10.2026): „Moji podaci" opens
     with it. Private like the two above, so not on the public list either. */
  shirtSize: 'L',
  /* The three he sees LOCKED on his card (`MeApi.MyOwnRecord.fatherName`, `.birthDate`, `.idNumber`, PDL
     24.10.2026), his alone: the public list carries none of them. */
  fatherName: 'Petar',
  birthDate: '1980-04-02',
  idNumber: 'AB12345',
  /* Whether he asked to join the community on Viber (`MeApi.MyOwnRecord.viberCommunity`, PDL P36,
     20.11.2026), his alone like the telephone beside it. He has not. */
  viberCommunity: false,
  /* The words of his that wait for a moderator (`MeApi.MyOwnRecord.bioWaiting`, PDL P11, 18.10.2026).
     The harness does NOT answer it for the members of the generated file (`test/setup.ts`): the server
     leaves it out for a member whose words do not wait, which is nearly every one, and a screen drawn
     over a harness that said otherwise would show every member a text that waits. A case about the
     words that wait puts its own server in front. */
  bioWaiting: 'Reči koje čekaju moderatora.',
}

/**
 * AND THE ANSWER THE RECORD ABOVE ARRIVES INSIDE, which is what `/api/me` really is.
 *
 * **Its three names were written out by hand in the harness until 21.09.2026, one floor
 * above the one that had just been closed.** Measured that day: a harness answering a
 * FOURTH outer name that `MeApi.WhoIAm` has not got left 141 cases green, and a new
 * component on `WhoIAm` that the harness never answered left the same 141 green. The
 * direction that was covered - the harness answering LESS - is covered by behaviour,
 * because a screen reading a name that is not there draws nothing. The direction that was
 * open is the harness answering MORE, and that is exactly the direction `membershipBasis`
 * came through.
 *
 * Held the same way the record inside it is: `data/contract.test.ts` reads the components
 * of `record WhoIAm(` off the backend's own source and requires the same set.
 *
 * `member` is absent altogether where the caller races for nobody, which is the state
 * `MeApi` writes out in as many words - „Absent rather than null, and rather than an
 * object of nulls". Taking a key away is what the harness does there, and this record is
 * the whole answer rather than the only shape of it.
 */
export const whoIAm = {
  role: 'competitor',
  account: 1,
  member: myOwnRecordFromMe,
  /* The language of the account's mail (V59), which the screen that changes it starts from. */
  mailLanguage: 'sr',
  /* The seasons a run may be reported for at this moment (`MeApi.WhoIAm.seasonsOpenForAReport`, PDL
     P9), the same for every account: the year he is in, and until ten on New Year's morning the year
     just ended. The sample says the first season, which is the ordinary state of 2027. On the account
     since 20.10.2026, so the moderator's screen reads it as the member's form does. */
  seasonsOpenForAReport: [2027],
  /* Whether he may delete his own account (`MeApi.WhoIAm.mayLeave`, owner 20.11.2026), which only somebody who
     never became a member may. The sample is a member with a number, so no; a case about the button puts its own
     server in front. */
  mayLeave: false,
  /* Whether the server has the settings of Google (`MeApi.WhoIAm.googleCalendarOffered`). The sample has none, which is
     the state of every server but the production one; a case about the box of the Google calendar says otherwise. */
  googleCalendarOffered: false,
  /* The boxes the superadmin ticked for him (`MeApi.WhoIAm.rights`, owner PDL 06.12.2026), which the server
     answers a moderator alone and leaves out for every other role. The sample is a member, so the harness leaves
     it out of what it answers for him (`asAnswered` keeps only what the caller's answer carries); it stands here
     because the set of names is the server's, and the name is one of them. */
  rights: [],
}

/**
 * One row of the generated file reduced to what the server would really answer with.
 *
 * The keys of the record above and nothing else, which is what replaces the list the
 * harness used to keep: a field the file carries and the answer does not simply has no
 * key to be copied into.
 */
export function asAnswered(
  row: Record<string, unknown>,
  shape: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(Object.keys(shape).filter((name) => name in row).map(
    (name) => [name, row[name]],
  ))
}
