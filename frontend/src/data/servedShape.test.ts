import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RESOURCE_NAMES, type ResourceName } from './client'
/* The answers themselves live in one place, because the harness that stands in for the
   server has to read the same thing this holds (`test/theAnswer.ts` says why). */
import {
  aCompetitor,
  aCompetitorToTheAdministration,
  aLeague,
  aPair,
  aPricePeriod,
  aProcessingFee,
  aTeam,
  aTeamWithNoMark,
  aWaitingItem,
  aWaitingPicture,
  myOwnRow,
  readAsWaitingItem,
  readAsWaitingItemWithNoNumber,
  readAsAdministrationsRow,
  readAsFee,
  readAsMemberWithNoPortrait,
  readAsLeague,
  readAsMyOwnRow,
  readAsPrice,
  readAsPair,
  readAsTeam,
  readAsTeamToAVisitor,
  readAsTeamWithNoMark,
  readAsVisitorsMember,
} from '../test/theAnswer'
import { must } from '../test/at'
import { asAnswered } from '../test/theAnswer'
import type {
  Attending,
  BtlEvent,
  EventComment,
  FrontPageSponsors,
  Moderator,
  Race,
  Result,
  Roster,
  Runner,
  SentRun,
  ServedMessage,
  ServedTeamInvitation,
  SponsorEntered,
  PageDays,
  PageInBrief,
  PanelMail,
  PanelNotes,
  PanelSeason,
  RosterNotesCounts,
  PriceStanding,
  PriceStandingRow,
  StaticPage,
  SystemHealth,
  WhatIsWaiting,
} from './types'
import type { DucatFamily } from './ducatRule'
import type { FrozenSeason } from './frozen'
import type { Place } from './places'


/**
 * THE ANSWER THE BACKEND REALLY GIVES, held against the types the screens read.
 *
 * **Why this file exists.** Moving `BASE` from `/mock` to `/api` was refused once,
 * and the refusal was right: the addresses answer, but what they answer with was
 * not the shape a screen could read. The shapes were brought together on
 * 20.09.2026, and what a change like that needs is not a promise but a case: the
 * answer written down as it came off the wire, and handed to the very types the
 * portal reads it through.
 *
 * **THE SWITCH HAPPENED ON 21.09.2026 AND THIS FILE IS WHAT IT WAS WAITING FOR, so
 * it grows rather than goes.** Nothing under `src/` fetches the wire in a test run,
 * so the only way a case can hold the answer's SHAPE is to write it down, and the
 * only way to keep a written-down shape honest is to hand it to the types the
 * screens read it through. That was true while `BASE` was `/mock` and it is true
 * now; what changed is which resources have been seen, and the five fields a member
 * was drawn by that the schema said nothing about - three of them are answered
 * since, one has moved home and one has gone.
 *
 * **The compiler is the assertion, and that is deliberate.** Each sample below is
 * written as a plain value and then handed to a name that carries the type. A
 * field of the wrong sort, or one the type needs and the answer has not got, is a
 * build that does not finish; nothing here has to be run for that half to hold.
 * Written the other way round, as a literal annotated in place, TypeScript would
 * also refuse a field the answer carries and the type does not, which is the one
 * thing that must be allowed: a field the server answers and no screen reads yet.
 * `/api/leagues` was that example until 01.10.2026, when the standing and the list
 * of competitions began counting by `raceIds` and the field went onto the type.
 *
 * **ALL FIFTEEN ARE READ BY THEIR TYPES SINCE 21.09.2026, WHICH IS THE OTHER HALF
 * OF THE OWNER'S ORDER CARRIED OUT.** `/api/competitors` answered thirteen fields
 * on 20.09.2026 and the file the portal drew a member from carried eighteen. „Uskladi
 * oblike, pa polje po polje odluci" is what happened to the five:
 *
 * - `ageBand` is answered, worked out for the season rather than stored (PR 334);
 * - `membershipBasis` is answered to the administration and to nobody else (PR 332);
 * - `referralCode` was answered on the caller's own row and on no other (PR 330) and is
 *   GONE since 25.09.2026, answered to nobody at all;
 * - `referredBy` is GONE, and `referredCount` stood where it stood until the same day
 *   and is gone with it;
 * - `active` is GONE with nothing in its place, because the owner made the absence of
 *   the ROW carry it (13.09.2026).
 *
 * **WHY THE LAST TWO WENT, AND IT IS THE SAME MEASUREMENT TWICE.** `referredBy` could
 * not leave because it holds a KEY and never a code (V7), so the count was worked out on
 * the far side and the portal handed the number. That answer was still on a list ending
 * `AMemberIsActive`, so the member whose fee has LAPSED reached neither the link nor the
 * count - and he is the one V24 section 6 promises them to. Owner, 25.09.2026 (PDL
 * P26a): the link „se sklanja sa javne liste takmicara" and stays only on „Moja
 * članarina". Both now come off `GET /api/me`, which answers one row and that row is his
 * whether or not his fee is standing.
 *
 * The one that is conditional is optional on the type, which is the same sentence
 * said in TypeScript: a row that is not the caller's own, or an answer that is not the
 * administration's, has not got them.
 *
 * **`/api/ducats` was the second such resource until V27 and is not one any
 * more.** It answered with nine of the sixteen names a coin is drawn by, and the
 * seven that were missing - the two legends, which arc the period takes, the mark,
 * the artwork and what a piece of a run is counted in - were a decision of V15
 * that V27 reversed. So `aDucat` is handed to `DucatFamily` like every other
 * sample here, and the list of what the server has not got is empty rather than
 * seven names long. That empty list is the case, not a tidy-up: a field that
 * rejoins it is a screen drawing something out of nothing.
 *
 * **What a sample is a sample OF, said exactly, because it is not everything.**
 * What this file holds against the types is the set of FIELD NAMES a row carries
 * and the SORT of each (number, text, nothing, list), and those are what was read
 * off `127.0.0.1:8081/api/...` on QA on 20.09.2026, against the database carrying
 * the owner's own history. **The values beside them are not all the server's**,
 * and that was found in review the same day: the event of id 273 answers from
 * another town than the one written here, the race of id 275 with another length,
 * climb and length-class, and the result of id 275 with another time and score.
 * Nothing reads a value here for its own sake - `sortOf` reduces every one of them
 * to its sort before a word of this is compared - so what is wrong is the sentence
 * and never the answer, and the sentence is now the narrow one it should always
 * have been.
 *
 * **Two of the samples are not answers at all and are no longer filed as if they
 * were.** `aCopiedEvent` and `aCountedResult` are the OTHER state of a field that
 * has two, built here out of the row above them, and they have to be built: on QA
 * `copiedFrom` is nothing in all 319 events and `memberNumber` is nothing in all
 * 264 results, so the state where each is a value has no row to be read off. They
 * stand under a heading of their own below, saying so.
 *
 * Four addresses answered 401 with an empty body and one answered with an empty
 * list, so for those there was no row to see at all; those are marked „off the
 * record" and are copied from the record the server declares
 * (`backend/src/main/java/com/btl/portal/web`), which is what Jackson writes out.
 *
 * **And the reach of the two comparisons below, which is one way and not two.**
 * `shared` and `missing` both walk the keys of the SERVED row, so what they answer
 * is „the file holds a field, or a sort, the answer has not". The other direction
 * is invisible to them: `/api/pages` answers with `includes: []` on all four pages
 * and no page in the file carries that field at all, and both of these pass. What
 * the backend has and the portal has not is the half the owner kept for himself
 * („Uskladi oblike, pa polje po polje odluci", 20.09.2026), so it is written down
 * here rather than guarded.
 */

/* ---- off the wire ------------------------------------------------------- */

const anEvent = {
  id: 273,
  slug: 'fruskogorski-maraton-2010-05-08',
  name: 'Fruškogorski maraton',
  date: '2010-05-08',
  city: 'Novi Sad',
  country: 'RS',
  kind: 'race' as const,
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  copiedFrom: null,
  startTime: '',
  startsAt: '',
}

const aRace = {
  id: 275,
  eventId: 273,
  name: 'Fruškogorski maraton',
  renamed: false,
  date: '2010-05-08',
  kind: 'length' as const,
  limitSeconds: 0,
  distanceKm: 42.2,
  ascentM: 1200,
  descentM: 1200,
  category: 'marathon' as const,
  dots: ['marathon' as const],
  startTime: '09:00',
  cutoffSeconds: 21600,
  endsAt: '2010-05-08T15:00',
  startsAt: '',
}

/** A result of somebody who has registered and has no member number yet, which is
 *  an ordinary row since V16 and the reason `Result.memberNumber` takes nothing. */
const aResult = {
  id: 275,
  memberNumber: null,
  raceId: 275,
  raceName: 'Fruškogorski maraton',
  eventName: 'Fruškogorski maraton',
  eventSlug: 'fruskogorski-maraton-2010-05-08',
  date: '2010-05-08',
  distanceKm: 42.2,
  ascentM: 1200,
  descentM: 1200,
  seconds: 15_600,
  points: 231.44,
  category: 'marathon' as const,
  /* A run of 2010, which no season counts: the league begins in 2027, and `membership` holds no
     season before it (V22). */
  inItsSeason: false,
  inItsStanding: false,
  /* Nobody to name: the server answers `"runner": null` for a competitor with no member number
     (`ResultApi`), the key there and the value nothing. */
  runner: null,
  dots: ['marathon' as const],
}

/** A list whose rows carry their own address, and every block says whether it
 *  draws anything: `gallery` is there and empty on a block that draws none. */
const aPage = {
  slug: 'politika-privatnosti',
  title: 'Politika privatnosti',
  /* The language the words really came back in, which the route answers per page since V37
     and the portal has read since 28.09.2026. `sr` here because this is the answer to
     `?lang=sr`, where V37 refuses to hold a translation row at all
     (`static_page_translation_not_serbian`), so the original is what comes back. */
  language: 'sr',
  sections: [{ heading: '1. Ko smo i koji propisi važe', body: 'Vašim podacima…', gallery: null }],
  includes: [],
}

/** The days of a written page (`PageApi`, `GET /api/page-days`), in both states of both: a page nobody has changed since there
 *  are versions, and one that has and that changes again. */
const aPageNobodyChanged: PageDays = { slug: 'politika-privatnosti', lastChangedOn: null, changesOn: null }
const aPageThatChangesAgain: PageDays = { slug: 'pravilnik', lastChangedOn: '2027-01-01', changesOn: '2028-01-01' }

/** A page in brief for the administration (`PageWriteApi`, `GET /api/pages/standing`): with the text the portal had before there
 *  were versions and nothing under way, and with everything at once. */
const aPageInBrief: PageInBrief = {
  slug: 'politika-privatnosti',
  title: 'Politika privatnosti',
  sections: 7,
  articles: 0,
  inForce: { number: 1, publishedAt: '2026-12-23T05:58:12Z', publishedBy: null, validFrom: null },
  scheduled: null,
  draft: null,
}
const aPageUnderWay: PageInBrief = {
  ...aPageInBrief,
  inForce: { number: 2, publishedAt: '2027-01-04T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-01-05' },
  scheduled: { number: 3, publishedAt: '2027-01-06T10:00:00Z', publishedBy: 'Nikola Minić', validFrom: '2027-02-01' },
  draft: {
    revision: 4,
    savedAt: '2027-01-07T10:00:00Z',
    savedBy: 'Nikola Minić',
    basedOn: 3,
    behind: false,
    changed: 2,
    englishToReview: 1,
  },
}
/** How the system is (`PanelHealthApi`), with everything it holds. */
const theHealth: SystemHealth = {
  errors: {
    lastDay: 1,
    last: '2026-12-27T10:42:00Z',
    kinds: [{ at: '2026-12-27T10:42:00Z', place: 'PaymentApi.record', kind: 'PSQLException', times: 1 }],
  },
  builtAt: '2026-12-27T15:05:00Z',
  copy: { state: 'good', run: '2026-12-27T03:00:08Z', good: '2026-12-27T03:00:08Z', bytes: 5 },
  proof: { state: 'unknown', run: null, good: null, bytes: null },
  disk: { state: 'good', free: 1, total: 2 },
  calendars: { offered: true, linked: 1, failing: 0, broken: 0, lastWritten: null },
}
/** The last notes on the panel of the administration (`CompetitorNotesApi`), about a member and about a registration that never
 *  got a number, and how many there are about whom. */
const thePanelNotes: PanelNotes = {
  notes: [
    { id: 9, competitorId: 41, memberNumber: '000041', firstName: 'Mira', lastName: 'Clanovic', body: 'Tekst.', writtenOn: '2026-12-20' },
    { id: 4, competitorId: 42, memberNumber: null, firstName: 'Bora', lastName: 'Bez', body: 'Tekst.', writtenOn: '2026-11-03' },
  ],
}
const theNotesOfTheRoster: RosterNotesCounts = { competitors: [{ competitorId: 41, notes: 2 }] }

/** The season on the panel of the administration (`PanelSeasonApi`): a month, and the row of everything before the first, which
 *  has no first day. */
const thePanelSeason: PanelSeason = {
  season: 2027,
  competitors: 10,
  payment: 3,
  feeExempt: 1,
  balance: 1,
  recent: { from: '2026-11-28', newcomers: 2, payments: 1 },
  periods: [
    { from: '2026-12-01', to: '2026-12-31', newcomers: 2, payments: 1, money: { RSD: 0, EUR: 40 } },
    { to: '2026-10-31', newcomers: 8, payments: 2, money: { RSD: 9000, EUR: 0 } },
  ],
}

/** A row of the price list with whom a change of it touches (`PriceEffectApi`, `GET /api/pricing/standing`): a period on sale
 *  that was changed, and the processing charge, which has no days, no dinars and no ranking. */
const aPriceOnSale: PriceStandingRow = {
  key: 'regular',
  label: '1. do 31. decembra',
  kind: 'period',
  from: '12-01',
  to: '12-31',
  eur: 40,
  rsd: 4800,
  ranking: true,
  inSaleNow: true,
  startsOn: null,
  startsForSeason: null,
  locked: false,
  lockMovesOn: null,
  alsoMovesSeason: null,
  inDinars: { owing: 7, codePrepared: 5, nothingToTransfer: 1 },
  inEuro: { owing: 2, codePrepared: 1, nothingToTransfer: 0 },
  recorded: 14,
  lastChange: {
    changedAt: '2026-12-12T10:04:00Z',
    changedBy: 'Nikola Minić',
    before: { key: 'regular', label: '1. do 31. decembra', eur: 38, rsd: 4560 },
    after: { key: 'regular', label: '1. do 31. decembra', eur: 40, rsd: 4800 },
  },
}
const theChargeStanding: PriceStandingRow = {
  ...aPriceOnSale,
  key: 'processing',
  label: 'Taksa za obradu plaćanja',
  kind: 'fee',
  from: null,
  to: null,
  eur: 3,
  rsd: null,
  ranking: null,
  lastChange: null,
}
const aPriceToCome: PriceStandingRow = { ...aPriceOnSale, key: 'late', inSaleNow: false, startsOn: '2027-01-01', startsForSeason: 2027 }
const theReferralStanding: PriceStandingRow = { ...aPriceToCome, key: 'referral', kind: 'referral', locked: true, lockMovesOn: '2027-01-01', alsoMovesSeason: 2027 }
/** The letters of the portal: a day with every kind, so each number of the served file is held to a number. */
const thePanelMail: PanelMail = {
  today: '2027-03-27',
  since: '2027-02-01',
  limit: 300,
  days: [{ day: '2027-03-27', sent: { account: 4, payment: 3, result: 2 }, refused: 0 }],
}
const thePriceStanding: PriceStanding = {
  countedAt: '2026-12-23T11:00:00Z',
  seasonOnSale: 2027,
  nextPeriod: { key: 'late', startsOn: '2027-01-01' },
  rows: [aPriceOnSale, theChargeStanding, aPriceToCome, theReferralStanding],
}

/** All sixteen since V27, which is why this one is read by its type below. The
 *  legend on the bottom arc is empty because the period stands there, and the unit
 *  is empty because the family is one ducat and counts no pieces. */
const aDucat = {
  id: 'duk-mesecni-km',
  name: 'Mesečni kilometri',
  kind: 'totalKm' as const,
  value: 125,
  period: 'month' as const,
  top: 'ISTRČANIH',
  topFemale: '',
  bottom: '',
  periodAt: 'bottom' as const,
  mark: 'distance' as const,
  art: 'none' as const,
  tier: 1 as const,
  step: 0,
  last: 0,
  tierUpFrom: 0,
  counted: '',
}

/** Three long, or four where a town's English name really differs. The lengths are
 *  written down here because that is what the answer holds; whether the portal reads
 *  them is what the two names below say. */
const aTown: [number, string, string] = [1_796_236, 'Shanghai', 'CN']
const anEnglishTown: [number, string, string, string] = [792_680, 'Beograd', 'RS', 'Belgrade']

/* ---- the other state of a field, built rather than read ------------------ */

/* Two fields the answer gives in two states, and QA holds only one of each: on the
   day the samples were taken `copiedFrom` was nothing in all 319 events and
   `memberNumber` was nothing in all 264 results. The state with a value in it
   therefore has no row to be copied from, and is made here out of the row above.
   Written this way round on purpose: what is claimed is only that the field may
   hold that sort, which is what the comparison below reads, and never that some
   row on QA holds exactly this. */

/** An event that WAS copied, which is what says `copiedFrom` is a number or
 *  nothing and never text. */
const aCopiedEvent = { ...anEvent, id: 274, copiedFrom: 273 }

/** And a result of somebody who has a member number. */
const aCountedResult = {
  ...aResult,
  id: 276,
  memberNumber: '000001',
  /* And who ran it, as `ResultApi.Runner` names a member with a number: five names. */
  runner: { firstName: 'Ana', lastName: 'Anić', gender: 'F' as const, ageBand: '25-39' as const, beginner: false },
}

/** A swim of a member, which the league does not score: the row of a result with no points, so the
 *  profile draws „–" where the others draw a number (`GET /api/unscored-results`). */
const anUnscoredResult = {
  ...aCountedResult,
  id: 277,
  raceName: 'Plivanje na Adi Ciganliji',
  eventName: 'Plivanje na Adi Ciganliji',
  eventSlug: 'plivanje-na-adi-ciganliji-2026',
  date: '2026-07-12',
  distanceKm: 1.9,
  ascentM: 0,
  descentM: 0,
  seconds: 2460,
  points: 0,
  category: 'short' as const,
}

/** And one of somebody who has registered and has no member number yet, as `results` has. */
const anUnscoredResultOfNobody = { ...anUnscoredResult, id: 278, memberNumber: null, runner: null }

/* ---- off the record the server declares --------------------------------- */

const anAttendance = { raceId: 273, memberNumber: '000001', resultEntered: false }

const aComment = {
  id: 1,
  eventId: 273,
  memberNumber: '000007',
  who: 'Strahinja Vukićević',
  date: '2010-05-08',
  rating: { organisation: 5, value: 4, ambience: 5 },
  body: 'Odlična organizacija.',
}

/** And a comment whose author is gone, which is the other state of the same
 *  field: the comment stays and the link to a profile goes (`CommentApi`). */
const anOrphanedComment = { ...aComment, id: 2, memberNumber: null }

const aModerator = {
  id: 4,
  firstName: 'Jelena',
  lastName: 'Radulović',
  email: 'jelena.radulovic@primer.rs',
  rights: ['entity:members'],
}

/* ---- and the whole of the assertion ------------------------------------- */

/* Handed over as values rather than as literals written in place, for the reason
   in the header: a field the answer carries and the portal does not read yet must
   be allowed through, and a literal would be refused for carrying it. */
const readAsEvent: BtlEvent = anEvent
const readAsRace: Race = aRace
const readAsResult: Result = aResult
const readAsPage: StaticPage = aPage
const readAsDucat: DucatFamily = aDucat
const readAsTown: Place = aTown
const readAsEnglishTown: Place = anEnglishTown
const readAsAttendance: Attending = anAttendance
const readAsComment: EventComment = aComment
const readAsModerator: Moderator = aModerator

/** Somebody a moderator who checks results may pick (`ResultsByTheLeagueApi.runners`). */
const aRunner = {
  memberNumber: '000002',
  firstName: 'Ana',
  lastName: 'Babić',
}

const readAsRunner: Runner = aRunner

/** A season the record of the freeze holds (`FrozenSeasonApi.frozenSeasons`, `season_frozen`). */
const aFrozenSeason = { season: 2027 }

const readAsFrozenSeason: FrozenSeason = aFrozenSeason

/**
 * THE SPONSORS OF THE FRONT PAGE (`SponsorApi.FrontPage`, PDL 24.11.2026), the third answer that is a
 * record and not a list, in both of its states: somebody of the day, and nobody, which is the answer the
 * served file gives (`mock/sponsors.json`). A sponsor of the day whose description is Serbian on the
 * English page carries `language: 'sr'`, so a type that dropped the field fails the build here.
 */
const aSponsorShown = {
  id: 7,
  name: 'Volt',
  url: 'https://volt.primer.rs/',
  logo: '/api/photos/5e1f0a9c',
  description: 'Energetsko piće za duge treninge i noćne trke.',
  language: 'sr',
}
const aFrontPageWithASponsor = { ofTheDay: aSponsorShown, strip: [aSponsorShown] }
const aFrontPageWithNobody = { ofTheDay: null, strip: [] }

const readAsFrontPageWithASponsor: FrontPageSponsors = aFrontPageWithASponsor
const readAsFrontPageWithNobody: FrontPageSponsors = aFrontPageWithNobody

/**
 * EVERY SPONSOR, AS THE ADMINISTRATION READS THEM (`SponsorWriteApi.Entered`), in both states of the two
 * fields that may be empty: an English description and a logo, each written and not.
 */
const aSponsorEntered = {
  id: 7,
  name: 'Volt',
  url: 'https://volt.primer.rs/',
  descriptionSr: 'Energetsko piće za duge treninge i noćne trke.',
  descriptionEn: 'An energy drink for long sessions and night races.',
  main: true,
  inRotation: true,
  inStrip: false,
  position: 2,
  logo: '/api/photos/5e1f0a9c',
  boxLogo: '/api/photos/5e1f0b01',
  stripLogo: '/api/photos/5e1f0b02',
}
const aSponsorWithNothingYet = {
  ...aSponsorEntered,
  id: 5,
  descriptionEn: null,
  main: false,
  position: 0,
  logo: null,
  boxLogo: null,
  stripLogo: null,
}

const readAsSponsorEntered: SponsorEntered = aSponsorEntered
const readAsSponsorWithNothingYet: SponsorEntered = aSponsorWithNothingYet

/**
 * THE EIGHTEENTH RESOURCE, whose answer is the second record on this list and the first whose
 * ADDRESS carries a slash.
 *
 * <p><b>Every one of the four lists holds a row, in the sample and in the served file alike,
 * and that is the point of both.</b> Four empty arrays satisfy every type in the portal and
 * say nothing at all about what a row looks like, so a fixture written that way would be a
 * floor under nothing. The shape is taken off `MyApplicationsApi`'s four records field for
 * field, so a column dropped from any of them is a build that does not finish, and the case
 * below holds the file against it as well.
 *
 * <p><b>`teamId` on a proposal is null and on an invitation is not, which is the one field on
 * this answer with two states</b> and `MyApplicationsApi.TeamProposal` says which is which:
 * „null for a brand new team, which has no address yet; filled for a proposed change to a team
 * that already exists". `memberNumber` on a pair invite has two as well - the route writes null
 * where the other half's fee has lapsed - and both states are held below.
 */
const whatIsWaitingAnswer = {
  teamApplications: [{ id: 11, teamId: 3, date: '2026-10-04' }],
  teamInvitations: [{ id: 7, teamId: 4, date: '2026-10-06' }],
  teamProposals: [{ id: 21, teamId: null, name: 'Dunavski trkači', date: '2026-10-02' }],
  pairInvites: [{ id: 31, memberNumber: '000031', sentByMe: false, date: '2026-10-05' }],
  alreadyInATeam: false,
  seasonToPayFor: null,
}

/** One invitation of it, for the half the record above cannot say: an empty `teamInvitations`
 *  would satisfy it completely, and that list is the whole reason this resource is read. */
const aServedTeamInvitation = { id: 7, teamId: 4, date: '2026-10-06' }

const readAsWhatIsWaiting: WhatIsWaiting = whatIsWaitingAnswer
const readAsServedTeamInvitation: ServedTeamInvitation = aServedTeamInvitation

/**
 * THE NINETEENTH RESOURCE: ONE RUN OF THE ASKER'S THAT WAITS, AND ONE A MODERATOR SENT BACK.
 *
 * <p><b>Written off the record the route declares, `MyResultSubmissionsApi.Sent`, and NOT read
 * off the wire.</b> The route answers only to a signed in member, and the samples above that
 * were read off QA were read without one; the same is true of the four resources this list took
 * from their records on 21.09.2026. The names and the sort of each are the record's: the three
 * `Long`/`String` components that may be empty (`raceId`, `reason`, `amendsResultId`) are
 * nothing in JSON, and each is written below in both of its states, which is what lets the case
 * further down hold the served file to „a number or nothing" rather than to one of the two.
 *
 * <p><b>The two states the route serves and no third</b> (`state`): an approved run is a result
 * and is read at `/api/results`. A run waiting has no reason; a run sent back has one, and a
 * correction names the counted result it would replace.
 */
const aSentRunThatWaits = {
  id: 41,
  state: 'waiting' as const,
  raceId: 671,
  raceName: 'Mala Sveta gora',
  raceDate: '2026-06-27',
  raceKind: 'length',
  city: 'Novi Sad',
  country: 'RS',
  distanceKm: 21.1,
  ascentM: 123,
  descentM: 123,
  seconds: 6930,
  link: 'https://rezultati.rs/mala-sveta-gora-2026',
  comment: 'Startni broj 512',
  reason: null,
  amendsResultId: null,
  eventId: 1118,
  eventName: 'Mala Sveta gora',
  eventKind: 'race',
  hasPicture: false,
}

/** A run on a race the calendar does not hold, sent back: no race, and the kind and the town
 *  are the member's own. */
const aDescribedRunSentBack = {
  id: 40,
  state: 'rejected' as const,
  raceId: null,
  raceName: 'Trka oko Palićkog jezera',
  raceDate: '2026-08-01',
  raceKind: 'free',
  city: 'Subotica',
  country: 'RS',
  distanceKm: 15.5,
  ascentM: 40,
  descentM: 35,
  seconds: 4980,
  link: 'https://trkapalic.rs/rezultati',
  comment: '',
  reason: 'Na stranici rezultata nema tvog imena.',
  amendsResultId: null,
  /* An event he typed: a name and no key (V66). */
  eventId: null,
  eventName: 'Palićki krug',
  eventKind: 'race',
  hasPicture: false,
}

/** A correction of a counted result, sent back: the race is the counted result's, and
 *  `amendsResultId` is that result's key. */
const aCorrectionSentBack = {
  id: 38,
  state: 'rejected' as const,
  raceId: 1352,
  raceName: 'Tron polumaraton',
  raceDate: '2017-03-04',
  raceKind: 'length',
  city: 'Banja Luka',
  country: 'BA',
  distanceKm: 21.1,
  ascentM: 42,
  descentM: 42,
  seconds: 7400,
  link: 'https://tron.ba/rezultati-2017',
  comment: 'Vreme sa sata.',
  reason: 'Zvanično vreme je 2:05:01, kako i stoji.',
  amendsResultId: 2,
  eventId: 291,
  eventName: 'Tron polumaraton',
  eventKind: 'race',
  hasPicture: false,
}

const readAsSentRunThatWaits: SentRun = aSentRunThatWaits
const readAsDescribedRunSentBack: SentRun = aDescribedRunSentBack
const readAsCorrectionSentBack: SentRun = aCorrectionSentBack

/**
 * A LINE OF THE INBOX THAT ONLY TELLS, which is what every message the portal writes is.
 *
 * `from` is the LEAGUE'S OWN NAME and not a person's, and that is the owner's decision of
 * 19.09.2026 rather than this sample's convenience: „Kad portal sam pise poruku clanu,
 * posiljalac je NAZIV LIGE", chosen between three offered endings. So „did the portal write
 * this or did a person" is not a state of this field's PRESENCE - V13 holds `from_name`
 * `not null` with `message_from_name_not_blank` beside it - and a sample that showed it
 * absent would be writing down a shape the schema forbids.
 */
const aServedNotice = {
  id: 41,
  from: 'Balkanska trkačka liga',
  subject: 'Fotografija je prihvaćena',
  body: 'Tvoja profilna fotografija je pregledana i objavljena je na tvom profilu.',
  date: '2026-07-18',
  read: true,
  teamInvitationId: null,
  pairInviteId: null,
}

/**
 * AND ONE THAT ASKS, which is the second state of the two fields the one above has nothing
 * in.
 *
 * Two samples and not one, for the reason `copiedFrom` has two: a field that is a number or
 * nothing shows one of the two in any one row, and a file that had written text in its place
 * would be „text against nothing" with nothing to fail. Written down as a TEAM invitation and
 * a PAIR invitation at once deliberately - the schema's `message_asks_at_most_one_question`
 * forbids that row, and this is a sample of a SORT rather than of a row, so it is the cheapest
 * place to say that both fields are keys and neither is text.
 */
const aServedQuestion = {
  ...aServedNotice,
  id: 42,
  subject: 'Tim te poziva',
  read: false,
  teamInvitationId: 7,
  pairInviteId: 9,
}

const readAsServedNotice: ServedMessage = aServedNotice
const readAsServedQuestion: ServedMessage = aServedQuestion

/** Every row of what the portal serves today, by resource. */
function servedRows(name: ResourceName): Record<string, unknown>[] {
  const file = readFileSync(join(process.cwd(), 'src', 'test', 'mock', `${name}.json`), 'utf8')
  const rows: unknown = JSON.parse(file)

  if (!Array.isArray(rows)) {
    throw new Error(`${name}.json is not a list`)
  }

  must(rows[0], `a first row of ${name}`)

  return rows.map((row: unknown) => {
    /* Read as what it is rather than claimed to be a record: a served file that had
       become a list of numbers would otherwise be compared field by field against
       nothing at all and agree with everything. */
    if (row === null || typeof row !== 'object') {
      throw new Error(`a row of ${name}.json is not a record`)
    }

    return { ...row }
  })
}

/** The first of them, for the questions that are about the shape of a row rather
 *  than about what a column holds. */
function servedRow(name: ResourceName): Record<string, unknown> {
  return must(servedRows(name)[0], `a first row of ${name}`)
}

/**
 * THE WHOLE ANSWER, for the one resource that does not answer with a list.
 *
 * <p><b>`payments` is that one and it is the reason this function exists.</b> Fifteen
 * resources answer with an array of rows and {@link servedRows} refuses anything else,
 * deliberately: a served file that had become a list of numbers would otherwise be compared
 * against nothing and agree with everything. `GET /api/payments` answers a RECORD - the season
 * once, and the accounts under it - because the season is a fact about the question rather than
 * about any row, and a screen that worked the year out for itself would name a different one.
 *
 * <p>So the refusal above stays exactly as strict as it was, and the resource whose answer is
 * not a list is read by a function that says so in its name.
 */
function servedAnswer(name: ResourceName): Record<string, unknown> {
  const file = readFileSync(join(process.cwd(), 'src', 'test', 'mock', `${name}.json`), 'utf8')
  const answer: unknown = JSON.parse(file)

  if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) {
    throw new Error(`${name}.json is not a record`)
  }

  return { ...answer }
}

/** What sort of thing a value is, in the words a JSON answer can be told apart by:
 *  nothing is its own answer rather than „object", because nothing and an object
 *  are the difference this whole change is about. */
function sortOf(value: unknown): string {
  if (value === null) {
    return 'null'
  }

  return Array.isArray(value) ? 'list' : typeof value
}

/**
 * Every sort a field holds across a whole set of rows.
 *
 * **The whole column and not the first row, and that is the difference between a
 * guard and a coincidence.** A field that is a number or nothing shows one of the
 * two in any one row: read off row nought alone, `copiedFrom` written back as an
 * empty string would be „text against nothing", and „nothing" has to be tolerated
 * because a sample cannot show both. Read over the column, the file says
 * `{nothing, number}` and text is not in it.
 */
function sortsUnder(rows: Record<string, unknown>[], field: string): Set<string> {
  return new Set(rows.filter((row) => field in row).map((row) => sortOf(row[field])))
}

/**
 * What the file holds that the answer never does, field by field.
 *
 * Walked from the SERVED fields, so a field the backend has and the file has not
 * is simply not compared; the other way round is the list of what the backend does
 * not serve, and that is named out loud below.
 *
 * The answer's sorts are the union over every sample of that resource, which is
 * why a field with two states gets two samples: `copiedFrom` is a number on an
 * event that was copied and nothing on one that was not, and both are written
 * down, so the file may hold either and nothing else.
 */
function shared(
  answers: Record<string, unknown>[],
  served: Record<string, unknown>[],
): string[] {
  const row = must(served[0], 'a first served row')

  return Object.keys(row)
    .filter((field) => answers.some((answer) => field in answer))
    .flatMap((field) => {
      const there = sortsUnder(answers, field)
      const loose = [...sortsUnder(served, field)].filter((sort) => !there.has(sort))

      return loose.map(
        (sort) => `${field}: served ${sort}, answered ${[...there].sort().join(' or ')}`,
      )
    })
}

/** What the server has not got, of what the file carries. */
function missing(answer: Record<string, unknown>, served: Record<string, unknown>): string[] {
  return Object.keys(served).filter((field) => !(field in answer)).sort()
}

/**
 * THE LIST OF THE SCREEN „TAKMIČARI” (`RosterApi`, 19.12.2026), in both states of its rows: a member the
 * superadmin is served whole, with a task that names a line of a statement, and a registration with no
 * number, no account and none of the fields a reader's rights may leave out.
 */
const aRosterAnswer: Roster = {
  seasonOnSale: 2028,
  competitors: [
    {
      competitorId: 41,
      memberNumber: '000002',
      firstName: 'Ana',
      lastName: 'Babić',
      gender: 'F',
      registeredOn: '2026-11-02',
      categories: [{ season: 2027, ageBand: '40-54', beginner: false }],
      tasks: [{ kind: 'payment', since: '2027-11-25', line: 7, amount: 4750, season: 2028 }],
      city: 'Beograd',
      country: 'RS',
      memberships: [{ season: 2027, basis: 'payment', ranked: true, paid: 4200, paidCurrency: 'RSD', reduced: true }],
      payments: [
        { season: 2027, amount: 4200, currency: 'RSD', recordedOn: '2026-11-03', recordedBy: 'Mira Clanovic', cancelled: true },
        { season: 2027, amount: 4200, currency: 'RSD', recordedOn: '2026-11-12', recordedBy: 'Mira Clanovic', cancelled: false },
      ],
      changes: [
        {
          season: 2027,
          action: 'cancelled',
          basisBefore: 'payment',
          reason: 'recordingError',
          note: 'uplata tudja',
          decidedOn: '2026-11-10',
          decidedBy: 'Mira Clanovic',
        },
      ],
      currency: 'RSD',
      expected: 4800,
      price: 4800,
      balance: 0,
      referrals: 1,
      balanceHistory: false,
      phone: '064 123 4567',
      viber: true,
      invitation: 'passwordSet',
      emailConfirmed: true,
      mayBeDeleted: false,
      aPaymentHoldsTheDeletion: false,
      bio: 'waiting',
      photo: 'approved',
      mayReset: true,
      lastSent: { newPassword: { id: 3, at: '2027-11-20T09:00:00Z' } },
      shirtSize: 'M',
      shirts: [{ season: 2027, size: 'L', gender: 'F', orderedOn: '2027-01-04', orderedBy: 'Pera Naruceni', givenOn: '2027-01-10', givenBy: 'Mira Clanovic' }],
    },
    {
      competitorId: 42,
      firstName: 'Bora',
      lastName: 'Bez',
      gender: 'M',
      categories: [{ season: 2027, ageBand: '25-39', beginner: true }],
      tasks: [{ kind: 'reminder', since: '2027-11-24' }],
      letter: 'reminder',
    },
  ],
  shirtFiles: [
    { season: 2027, takenAt: '2026-12-28T18:30:00Z', takenBy: 'Mira Clanovic', men: [0, 0, 1, 0, 0, 0, 0], women: [0, 0, 0, 2, 0, 0, 0] },
  ],
}

describe('the answer the backend gives', () => {
  it('is read by the types the screens read, field for field', () => {
    /* The compiler has already said so by the time this runs; what is left is to
       name the values, so that a sample deleted in a tidy-up takes a failing case
       with it rather than going quietly. */
    /* The queue's item, and the two halves of it that the wrapper hid: the tab is ON
       the item, and the key is a number here where the portal identifies by text. A
       sample that lost either would be the shape that broke the screen. */
    expect(readAsWaitingItem.queue).toBe('teams')
    expect(readAsWaitingItem.id).toBe(7)
    /* And the second state of the one field of a queue item that has two, which is the
       same shape `copiedFrom` and `memberNumber` are written down twice for above: the
       server answers nothing where there is no member number to give, and the portal's
       empty string is a different sentence that must not stand in for it. */
    expect(readAsWaitingItemWithNoNumber.memberNumber).toBeNull()
    expect(readAsWaitingItem.memberNumber).toBe('000001')

    expect(readAsEvent.id).toBe(273)
    expect(readAsEvent.copiedFrom).toBeNull()
    expect(readAsRace.renamed).toBe(false)
    expect(readAsResult.memberNumber).toBeNull()
    expect(readAsPage.slug).toBe('politika-privatnosti')
    expect(readAsDucat.id).toBe('duk-mesecni-km')
    /* The arc the period takes is the empty one, which is the rule V27 put in the
       schema and the shape a screen reads it back by. */
    expect(readAsDucat.periodAt).toBe('bottom')
    expect(readAsDucat.bottom).toBe('')
    expect(readAsTown).toHaveLength(3)
    expect(readAsEnglishTown).toHaveLength(4)
    expect(readAsAttendance.raceId).toBe(273)
    expect(readAsComment.eventId).toBe(273)
    expect(readAsModerator.id).toBe(4)
    expect(readAsRunner.memberNumber).toBe('000002')
    expect(readAsFrozenSeason.season).toBe(2027)
    expect(readAsFrontPageWithASponsor.ofTheDay?.language).toBe('sr')
    expect(readAsFrontPageWithASponsor.strip.map((one) => one.logo)).toEqual(['/api/photos/5e1f0a9c'])
    expect(readAsFrontPageWithNobody.ofTheDay).toBeNull()
    expect(readAsSponsorEntered.descriptionEn).toBe('An energy drink for long sessions and night races.')
    expect(readAsSponsorWithNothingYet.descriptionEn).toBeNull()
    expect(readAsSponsorWithNothingYet.logo).toBeNull()
    /* The four that had never been seen until 21.09.2026, and for each of them the
       state that is the whole reason it is written down twice or not at all. */
    /* THE ONE CONDITIONAL FIELD LEFT, in each of the states its condition puts it in:
       nothing for a visitor, nothing for a member on HIS OWN ROW - which is the thing a
       screen was wrong about until 21.09.2026, because the condition is the CALLER and
       never the row - and the word itself where the caller is the administration.

       There were three until 25.09.2026. The caller's own two went to `/api/me` whole
       (PDL P26a), so the member's own row and a visitor's row are now the same fourteen
       names, and the line below that read his count off his row went with them. */
    expect(readAsVisitorsMember.membershipBasis).toBeUndefined()
    expect(readAsMyOwnRow.membershipBasis).toBeUndefined()
    expect(readAsAdministrationsRow.membershipBasis).toBe('payment')
    /* THE PORTRAIT, IN BOTH OF THE STATES ITS ANSWER HAS, and written down twice for the
       same reason the mark below it is: `CompetitorApi` reads the address and the square off
       one JOINED row whose every column is NOT NULL, so the pair is answered whole or not at
       all, and a sample showing one of the two would let the other drift.

       The address is the whole path and the portal never builds one, which is what the first
       of these says: read through a bare digest instead, a screen would have to know where
       pictures live and that decision has one home (`PhotoApi`, and `data/types.ts`).

       Null covers TWO facts on purpose - no portrait, and a hidden profile read with no
       session - because PDL P28f of 26.09.2026 requires „Oba slucaja dobijaju isti ishod". */
    expect(readAsVisitorsMember.photo).toBe('/api/photos/3c9e5f41')
    expect(readAsVisitorsMember.crop).toEqual({ x: 0.42, y: 0.18, size: 0.64 })
    expect(readAsMemberWithNoPortrait.photo).toBeNull()
    expect(readAsMemberWithNoPortrait.crop).toBeNull()
    expect(readAsTeam.organizerMemberNumber).toBe('000001')
    /* Both halves of the mark gone together, which is the arrangement `TeamApi`
       refuses to answer in any other way. */
    expect(readAsTeamWithNoMark.logo).toBeNull()
    expect(readAsTeamWithNoMark.crop).toBeNull()
    expect(readAsTeamWithNoMark.foundedByMe).toBe(false)
    expect(readAsTeamWithNoMark.administeredByMe).toBe(false)
    /* The members a visitor is owed on a team, empty to an active member and to the administration
       and naming a member who hides his profile to a visitor (`TeamApi`, since 02.10.2026; since
       03.10.2026 equally to a free account and a member whose fee has lapsed). Both states, because the
       compiler can hold the shape of an entry only where a sample has one. */
    expect(readAsTeam.alsoInTheTeam).toEqual([])
    expect(readAsTeamToAVisitor.alsoInTheTeam).toEqual([{ memberNumber: '000009', since: 2027 }])
    expect(readAsPair.memberNumbers).toHaveLength(2)
    /* **The races a competition counts, read through the type** since 01.10.2026. Taking the field
       off `League` fails the build on this line and taking it off the sample fails the case, and
       the two are different breakages: the sample is what the server answers, the type is what the
       portal reads it as. `275` and `273` are not the same number on purpose, because a race and
       an event are two sequences and a reading that took one for the other would pass otherwise. */
    expect(readAsLeague.raceIds).toEqual([275])
    expect(readAsLeague.eventIds).toEqual([273])
    /* THE FIFTEENTH, AND ITS THREE NULLS ARE THE WHOLE OF WHY IT IS WRITTEN DOWN TWICE.
       A period answers all seven fields; the processing fee answers four of them and says
       „the question does not apply" to the other three, which is V4's own shape in both
       directions and `PricingApi`'s own words. Read through a `string` instead of a
       `string | null`, that first null is what draws „undefined - undefined" in a cell of
       the public price table. */
    expect(readAsPrice.from).toBe('10-15')
    expect(readAsPrice.rsd).toBe(4200)
    expect(readAsPrice.ranking).toBe(true)
    expect(readAsFee.from).toBeNull()
    expect(readAsFee.to).toBeNull()
    expect(readAsFee.rsd).toBeNull()
    expect(readAsFee.ranking).toBeNull()
    /* THE SEVENTEENTH RESOURCE, in both states of the two fields that have two. The key is a
       NUMBER here, where the portal addresses one message by text (`/:locale/poruke/:id`), so
       whoever compares the two puts the number through `String` and never the address through
       `Number`. And a message that only tells carries `null` rather than nothing at all, which
       is what `data/useResource.ts` turns into the absence the screens ask about. */
    expect(readAsServedNotice.id).toBe(41)
    expect(readAsServedNotice.teamInvitationId).toBeNull()
    expect(readAsServedNotice.pairInviteId).toBeNull()
    expect(readAsServedQuestion.teamInvitationId).toBe(7)
    expect(readAsServedQuestion.pairInviteId).toBe(9)
    /* The sender is a NAME whichever wrote it, which is the owner's decision of 19.09.2026 and
       the reason no screen tells a forged message from a written one. */
    expect(readAsServedNotice.from).toBe('Balkanska trkačka liga')
    /* THE NINETEENTH RESOURCE, in both states of the three fields that have two. The key a
       run is sent again by is the SUBMISSION's (`?ponovo=`) and the key a correction is sent to
       is the RESULT's (`amendsResultId`), two numbers a screen must never read as one, which is
       why both are named here. */
    expect(readAsSentRunThatWaits.reason).toBeNull()
    expect(readAsSentRunThatWaits.amendsResultId).toBeNull()
    expect(readAsDescribedRunSentBack.raceId).toBeNull()
    expect(readAsCorrectionSentBack.id).toBe(38)
    expect(readAsCorrectionSentBack.amendsResultId).toBe(2)
  })

  it('agrees with the served file about the sort of every field they share', () => {
    /* The half the compiler cannot do: it reads the types, and this reads what is
       on the disc. A file that drifted back to text identities or to the words
       „yes" and „no" would still satisfy every type in the portal, because the
       types are what drifted with it. */
    const against: [ResourceName, Record<string, unknown>[]][] = [
      ['events', [anEvent, aCopiedEvent]],
      ['races', [aRace]],
      ['results', [aResult, aCountedResult]],
      /* The same row with no points, in both states of the member number it already has two of. */
      ['unscored-results', [anUnscoredResult, anUnscoredResultOfNobody]],
      ['pages', [aPage]],
      ['page-days', [aPageNobodyChanged, aPageThatChangesAgain]],
      ['pages/standing', [aPageInBrief, aPageUnderWay]],
      ['ducats', [aDucat]],
      ['attendance', [anAttendance]],
      ['comments', [aComment, anOrphanedComment]],
      /* Both shapes of the price list against the served file, and the pair matters here
         more than anywhere else on this list: the fee is the only row of the seven whose
         three nulls have to survive the round trip, and a file that had written `''` and
         `false` in their place - which is what `data/pricing.ts` spells - would satisfy
         every type in the portal while drawing „undefined - undefined" on the page the
         rulebook publishes. */
      ['pricing', [aPricePeriod, aProcessingFee]],
      ['moderators', [aModerator]],
      ['results/runners', [aRunner]],
      ['frozen-seasons', [aFrozenSeason]],
      /* Both states of the logo and of the English description, so the file may hold „text or nothing"
         in each and not only the one a single sample shows. */
      ['sponsors/all', [aSponsorEntered, aSponsorWithNothingYet]],
      /* Both states of the inbox against the served file. The pair is what makes the two
         question ids measured as KEYS: one sample alone would say „a number" or „nothing", and
         the file may then hold either of those and nothing else. */
      ['inbox', [aServedNotice, aServedQuestion]],
      /* The three samples of the asker's runs, so each field with two states is held to „a
         number or nothing" and „text or nothing" rather than to the one a single sample shows. */
      ['me/result-submissions', [aSentRunThatWaits, aDescribedRunSentBack, aCorrectionSentBack]],
    ]

    for (const [name, answers] of against) {
      expect(shared(answers, servedRows(name)), name).toEqual([])
    }
  })

  it('reads the letters of the portal, the record, the days inside it and the three kinds of a day', () => {
    const served = servedAnswer('panel/mail')
    const days = (Array.isArray(served.days) ? served.days : []).map((one: unknown) => (one !== null && typeof one === 'object' ? { ...one } : {}))

    expect(missing({ ...thePanelMail }, served)).toEqual([])
    expect(days).toHaveLength(30)
    expect(shared(thePanelMail.days.map((one) => ({ ...one })), days), 'panel/mail.days').toEqual([])
  })

  it('reads the price list of the administration, the record and the rows inside it', () => {
    const served = servedAnswer('pricing/standing')
    const rows = (Array.isArray(served.rows) ? served.rows : []).map((one: unknown) => (one !== null && typeof one === 'object' ? { ...one } : {}))

    expect(missing({ ...thePriceStanding }, served)).toEqual([])
    expect(rows).toHaveLength(7)
    expect(shared(thePriceStanding.rows.map((one) => ({ ...one })), rows), 'pricing/standing.rows').toEqual([])

    for (const row of rows) {
      expect(missing({ ...aPriceOnSale }, row)).toEqual([])
    }
  })

  it('reads how the system is, the record and each of what is in it', () => {
    const served = servedAnswer('panel/health')
    const inside = (part: unknown) => (part !== null && typeof part === 'object' ? { ...part } : {})
    const errors = inside(served.errors)

    expect(missing({ ...theHealth }, served)).toEqual([])
    expect(missing({ ...theHealth.errors }, errors)).toEqual([])
    expect(missing({ ...theHealth.errors.kinds[0] }, inside('kinds' in errors && Array.isArray(errors.kinds) ? errors.kinds[0] : null))).toEqual([])
    expect(missing({ ...theHealth.copy }, inside(served.copy))).toEqual([])
    expect(missing({ ...theHealth.proof }, inside(served.proof))).toEqual([])
    expect(missing({ ...theHealth.disk }, inside(served.disk))).toEqual([])
    expect(missing({ ...theHealth.calendars }, inside(served.calendars))).toEqual([])
  })

  it.each([
    ['panel/notes', 'notes', thePanelNotes.notes, 3],
    ['roster/notes', 'competitors', theNotesOfTheRoster.competitors, 2],
  ] as const)('reads %s of the administration, the record and the rows inside it', (name, field, samples, many) => {
    const rows = [servedAnswer(name)[field]].flat().map((one: unknown) => (one !== null && typeof one === 'object' ? { ...one } : {}))

    expect(Object.keys(servedAnswer(name))).toEqual([field])
    expect(rows).toHaveLength(many)
    expect(shared(samples.map((one) => ({ ...one })), rows), `${name}.${field}`).toEqual([])
    samples.forEach((one, at) => expect(missing({ ...one }, rows[at] ?? {})).toEqual([]))
  })

  it('reads the season on the panel of the administration, the record and the months inside it', () => {
    const served = servedAnswer('panel/season')
    const rows = (Array.isArray(served.periods) ? served.periods : []).map((one: unknown) => (one !== null && typeof one === 'object' ? { ...one } : {}))

    expect(missing({ ...thePanelSeason }, served)).toEqual([])
    expect(rows).toHaveLength(3)
    expect(shared(thePanelSeason.periods.map((one) => ({ ...one })), rows), 'panel/season.periods').toEqual([])
    expect(missing({ ...thePanelSeason.periods[0] }, rows[0] ?? {})).toEqual([])
    expect(missing({ ...thePanelSeason.periods[1] }, rows[2] ?? {})).toEqual([])
  })

  it('reads the list of the screen „Takmičari”, the record and the rows inside it', () => {
    expect(aRosterAnswer.competitors[1]?.memberNumber).toBeUndefined()
    expect(missing({ ...aRosterAnswer }, servedAnswer('roster'))).toEqual([])

    const served: unknown = servedAnswer('roster').competitors
    const rows = Array.isArray(served) ? served : []

    expect(
      shared(
        aRosterAnswer.competitors.map((one) => ({ ...one })),
        rows.map((one: unknown) => (one !== null && typeof one === 'object' ? { ...one } : {})),
      ),
      'roster.competitors',
    ).toEqual([])
    const first: unknown = must(rows[0], 'a first row of the roster')

    if (first === null || typeof first !== 'object') {
      throw new Error('a row of roster.json is not a record')
    }

    expect(missing({ ...aRosterAnswer.competitors[0] }, { ...first })).toEqual([])
  })

  it('reads the third record answer, the sponsors of the front page, with nobody in the served file on purpose', () => {
    /* THE SERVED FILE ANSWERS NOBODY, and that is the portal as it is until the administration enters a
       sponsor: every screen of this suite that draws the front page draws the page of a league with none,
       which is the page it has been since 20.11.2026 and the one its pictures were taken of. So the two
       fields of the record are held against the file here, and the sponsor INSIDE them is held by the
       samples above against the type, and by the cases that answer the route themselves
       (`pages/homeSponsored.test.tsx`). Unlike `payments`, whose accounts this file reads out of the
       served answer below, a sponsor in this file would move every front page of the suite. */
    expect(missing(aFrontPageWithNobody, servedAnswer('sponsors'))).toEqual([])
    expect(servedAnswer('sponsors')).toEqual(aFrontPageWithNobody)
  })

  it('reads the second record answer, and the one list on it a screen really sends back', () => {
    /* THE EIGHTEENTH RESOURCE, held the same way as the seventeen before it: the sample is a
       plain value handed to a name that carries the type, so a field of the wrong sort or one
       the type needs and the answer has not got is a build that does not finish.

       WHAT THIS CATCHES THAT NO OTHER CASE WOULD, and it is one field rather than a shape.
       `member/ServedTeamInvite.tsx` builds `/api/teams/{teamId}/invitations/{id}` out of a row
       of `teamInvitations`, and `teamId` is the only place on the whole portal that number can
       come from - `GET /api/inbox` carries the invitation and no team at all
       (`data/useResource.ts`, `asServed`). An answer that stopped carrying it would leave that
       screen with half an address and nothing else would say so. */
    expect(readAsWhatIsWaiting.alreadyInATeam).toBe(false)
    expect(readAsServedTeamInvitation.teamId).toBe(4)

    expect(missing(whatIsWaitingAnswer, servedAnswer('me/applications'))).toEqual([])

    /* AND THE ROWS INSIDE IT, because the record above says nothing about them: four empty
       arrays in the file would satisfy that line completely, and an empty `teamInvitations` is
       exactly the state in which this whole resource does nothing. Each of the four is asked
       for by name rather than swept, so a list that is empty in the file fails here with its
       own name in the message instead of quietly contributing nothing. */
    const waiting = servedAnswer('me/applications')

    for (const [list, answered] of [
      ['teamApplications', whatIsWaitingAnswer.teamApplications],
      ['teamInvitations', whatIsWaitingAnswer.teamInvitations],
      ['teamProposals', whatIsWaitingAnswer.teamProposals],
      ['pairInvites', whatIsWaitingAnswer.pairInvites],
    ] as const) {
      const served: unknown = waiting[list]
      const rows = Array.isArray(served) ? served : []
      const row = must(rows[0], `a first row of me/applications.${list}`)

      if (row === null || typeof row !== 'object') {
        throw new Error(`a row of me/applications.${list} is not a record`)
      }

      expect(shared([...answered], [{ ...row }]), `me/applications.${list}`).toEqual([])
    }
  })

  it('names what it does not serve, which is the half nobody has decided yet', () => {
    /* Owner, 20.09.2026: „Uskladi oblike, pa polje po polje odluci." This is the
       second half written down rather than left to be rediscovered: every field
       the portal draws and the server says nothing about. A field that leaves this
       list is a decision somebody took, and a field that joins it is a screen
       drawing something out of nothing. */
    expect(missing(anEvent, servedRow('events'))).toEqual([])
    expect(missing(aRace, servedRow('races'))).toEqual([])
    expect(missing(aResult, servedRow('results'))).toEqual([])
    expect(missing(anUnscoredResult, servedRow('unscored-results'))).toEqual([])
    expect(missing(aPage, servedRow('pages'))).toEqual([])
    expect(missing(aPageNobodyChanged, servedRow('page-days'))).toEqual([])
    expect(missing(aPageInBrief, servedRow('pages/standing'))).toEqual([])
    expect(missing(anAttendance, servedRow('attendance'))).toEqual([])
    expect(missing(aComment, servedRow('comments'))).toEqual([])
    expect(missing(aModerator, servedRow('moderators'))).toEqual([])
    expect(missing(aRunner, servedRow('results/runners'))).toEqual([])
    expect(missing(aFrozenSeason, servedRow('frozen-seasons'))).toEqual([])
    expect(missing(aSentRunThatWaits, servedRow('me/result-submissions'))).toEqual([])

    /* AND THE DUCATS, WHICH LEFT THIS LIST ON 20.09.2026 RATHER THAN SHRANK IN IT.
       Seven names stood here - `art`, `bottom`, `counted`, `mark`, `periodAt`, `top`
       and `topFemale` - with V15's sentence for a reason: the mark, the artwork and
       the words on the two arcs „is the portal's and stays in the portal". V27
       overturned that and gave them columns, so the answer carries all sixteen names
       a coin is drawn by and this list is empty. Left standing rather than deleted
       because an empty list is the claim: a name that comes back is a screen drawing
       something out of nothing. */
    expect(missing(aDucat, servedRow('ducats'))).toEqual([])

    /* AND TWO OF THE QUEUE, WHICH ARE TWO AND NOT TWELVE ANY MORE (22.09.2026, ADL A64,
       and `crop` left on 10.10.2026). Twelve names stood on the server's own list with one
       reason for all of
       them - „there is no column for any of them" - and it was true of none of them by
       22.09.2026: V11 had already given a proposal its own row with the town, the
       country and the team a change is about, `competitor` carries the sender's name,
       which sort of thing a row is can be read off the schema twice over, and V30 gave
       the comments and the schedule tabs a row of their own too, so `rating`,
       `currentDate` and `proposedDate` briefly answered for real off those. PDL P10a,
       the same day, removed the schedule tab and the two columns with it; `rating` is
       the one of the three still standing. Nine of the twelve were answered that day.

       The two below still have no home, each for its own reason, and each is in
       `PENDING.md` with the table that lacks it: the address of a registration has no
       column, and the picture is not a missing column at all but ADL A60 - a picture
       held only by something awaiting a decision answers exactly as a picture that is
       not there, so an address served here would draw a broken frame.

       `crop` was the third and is answered since 10.10.2026, for the rows that hold a
       picture (`aWaitingPicture`, whose three names are held against the file's own just
       below): three fractions of the picture's own edges are not an address, and a
       decision about the picture names them beside its key. */
    expect(missing(aWaitingItem, servedRow('verification'))).toEqual(['email', 'picture'])

    /* AND THE NAMES UNDER IT, which `missing` cannot see: it compares the names at the top of a
       record, and `crop` is one name at the top and three inside. The portal's own word for the
       diameter is `size`, and `cropIn` answers the whole picture, without an error, for a record
       that says anything else - so a circle answered under another name would lose every crop in
       silence. */
    const servedCrop = servedRow('verification').crop

    expect(typeof servedCrop === 'object' && servedCrop !== null ? Object.keys(servedCrop).sort() : null).toEqual(
      Object.keys(aWaitingPicture.crop).sort(),
    )

    /* **AND THE FOUR THAT WERE NEVER SEEN UNTIL 21.09.2026, COUNTED RATHER THAN
       LISTED.** Every name the generated file carries that the answer does not, over
       every resource there is a record of, in one place. That set is the whole of what
       `test/setup.ts` can hide: it answers a resource out of that file, so a screen
       reading a name on this list is reading the seed and not the portal.

       Written as one derived table and not as four assertions, because the question is
       about the CLASS: „is there a field the file carries and the server does not, that
       nobody has swept". Three of the four were found that way rather than remembered,
       and the fourth was missed by a hand-written list and cost a round.

       Each name on it is a decision that has been taken, and the decision is beside it:

       - `active`, because a member whose fee has lapsed is not on the list at all
         (owner, 13.09.2026), so the flag has nothing left to say;
       - `referredBy`, because the column holds the KEY of whoever brought a member (V7)
         and a key does not leave the server; what the screen wanted it for arrives
         counted, and since 25.09.2026 it arrives through `/api/me`;
       - `referralCode`, which was answered on the caller's own row until 25.09.2026 and
         is on this list from that day, because the owner took it off the public list
         altogether (PDL P26a) - the list ends `AMemberIsActive`, so the member whose fee
         has lapsed, whom V24 section 6 promises it to, was answered nothing;
       - `membershipBasis`, which a member is not given even on his own row - the
         condition is the CALLER and never the row - and which reaches him through
         `/api/me` instead (owner, 20.09.2026, „Clan vidi SVOJ osnov clanstva");
       - `membershipSeason`, the season that basis is the basis of (PDL P8, 18.10.2026), which
         leaves with the basis and is withheld with it;
       - `since`, the day a pair was made, answered to nobody (owner, 13.09.2026). */
    const answers: [ResourceName, Record<string, unknown>][] = [
      ['competitors', myOwnRow],
      ['teams', aTeam],
      ['pairs', aPair],
      ['leagues', aLeague],
    ]

    const held = answers.flatMap(([name, answer]) =>
      missing(answer, servedRow(name)).map((field) => `${name}.${field}`),
    )

    expect(held).toEqual([
      'competitors.active',
      'competitors.membershipBasis',
      'competitors.membershipSeason',
      'competitors.referralCode',
      'competitors.referredBy',
      'pairs.since',
    ])

    /* **AND THE HARNESS TAKES AWAY EXACTLY THOSE, which is the floor the list it used
       to keep never had.** `membersAsServed` builds its answer out of the KEYS of the
       records above (`test/theAnswer.ts`), so this is not two lists agreeing: it is the
       same record read twice. A name that leaves the answer leaves the harness on the
       same day, and this says out loud that it did. */
    const asTheServerWould = asAnswered(servedRow('competitors'), myOwnRow)

    expect(
      Object.keys(servedRow('competitors')).filter((one) => !(one in asTheServerWould)).sort(),
    ).toEqual(['active', 'membershipBasis', 'membershipSeason', 'referralCode', 'referredBy'])

    /* **AND THE SAME QUESTION ASKED OF THE OTHER TWO READERS, which is what makes the
       list above a statement about the CALLER rather than about the field.**

       UNTIL 25.09.2026 THE THREE ANSWERS DIFFERED AND THAT WAS THE POINT: a visitor was
       given neither the basis nor the code, the administration the basis on every row
       and the code on none but its own, and the caller his own code on his own row. Only
       `active` and `referredBy` were missing whoever asked.

       SINCE P26a THE CODE IS MISSING WHOEVER ASKS TOO, so the caller's own row and a
       visitor's row hold the same names and the only one left that turns on who is
       asking is the basis. The three comparisons stay side by side rather than
       collapsing into one: what they say now is that the three answers agree, and a
       resource that starts telling any of them apart again fails here. */
    expect(missing(aCompetitor, servedRow('competitors'))).toEqual([
      'active',
      'membershipBasis',
      'membershipSeason',
      'referralCode',
      'referredBy',
    ])

    expect(missing(aCompetitorToTheAdministration, servedRow('competitors'))).toEqual([
      'active',
      'referralCode',
      'referredBy',
    ])

    /* The team with no mark, whose two nothings are the state the file has no row of:
       every generated team carries a square, so the answer's own `null` is only ever
       read here. */
    expect(missing(aTeamWithNoMark, servedRow('teams'))).toEqual([])
  })

  it('is measured for every resource the contract names, or the reason is written here', () => {
    /* The floor under the list above: a fifteenth resource cannot arrive without
       somebody either measuring it or saying why it is not measured. */
    const measured: ResourceName[] = [
      'events',
      'races',
      'results',
      'pages',
      'ducats',
      'places',
      'attendance',
      'comments',
      'moderators',
      /* The four that answered 200 with an empty list on the day the samples were
         taken, so no row of theirs had been seen. They are written down off the
         record the server declares, the same way the four above them are, and they
         joined the list on 21.09.2026 because `BASE` moved and a resource the portal
         reads with nothing said about its shape is exactly what this file exists to
         forbid. */
      'competitors',
      'leagues',
      'pairs',
      'teams',
      /* THE FIFTEENTH, AND THE ONE THIS LIST USED TO EXCUSE (22.09.2026). What stood
         below said `verification` „answers 401 and its whole shape is a decision the
         owner has not taken: the answer is grouped by tab and carries nine fields fewer
         than the screen draws", and left it out on that ground. Both halves were true,
         and leaving it out is what let the two ends drift until „Administracija →
         Verifikacija → Timovi" threw in front of the owner: the portal read a
         `{queue, waiting}` wrapper as an item. The answer is a flat list of items now,
         so there is a shape to write down, and it is written down. */
      'verification',
      /* THE SIXTEENTH NAME AND THE FIFTEENTH RESOURCE, added 26.09.2026 with the screens
         that read it. It arrives measured on the day it arrives, which is the whole of what
         this list is for: `/api/pricing` had been answered and unread for weeks, so there
         was never a moment when the two ends could have been held against each other. */
      'pricing',
      /* THE INBOX, added 27.09.2026 with the three screens that read it. Like `pricing` it was answered long before anything asked for it, and this is the one whose
         absence the owner met himself: a message the server had kept was drawn out of the
         browser's own `useState` instead, so signing out took it away. */
      'inbox',
      /* THE EIGHTEENTH NAME AND THE SECOND RECORD, added 28.09.2026 with the screen that
         answers a team's invitation. Like the three before it, it was answered long before
         anything asked for it; unlike them, what its absence cost was not a stale number but
         a whole act - `PUT /api/teams/{id}/invitations/{invitation}` needs a team that only
         this route hands the invited member, so the portal could send an invitation and had
         nowhere to answer one. */
      'me/applications',
      /* THE NINETEENTH NAME, added 10.10.2026 with „Moji rezultati" read off the server. Like
         the five before it, it was answered before anything asked for it (PR 506), and what its
         absence cost was a list that lived in the browser: a run really sent was gone from it on
         the next reload, and a run sent back never reached it once the moderator's queue had
         moved onto the server. */
      'me/result-submissions',
      /* THE TWENTY-FIRST, added 19.10.2026 with the league's own entry of results on the event page,
         which reads it. Three fields, none optional. */
      'results/runners',
      /* THE TWENTY-SECOND, added 06.11.2026 with the screens of a frozen season, which read it to
         know which seasons are drawn from their snapshot. One field. The snapshot itself is not a name
         here: its address carries the season and is read by `useFrozenTables`, and its shape is held
         by `FrozenSeasonApiTest`'s floor `Answers` and by `frozen.test.ts`. */
      'frozen-seasons',
      /* THE TWENTY-THIRD, added 14.11.2026 with the profile and „Moji rezultati" showing the races the
         league does not score. The row of `results` with 0 points; measured in both states of the member
         number it shares with it. */
      'unscored-results',
      /* THE SPONSORS (PDL 24.11.2026), measured on the day they arrive: the front page's record in both
         of its states and the administration's list in both states of its two optional fields. */
      'sponsors',
      'sponsors/all',
      /* THE LIST OF THE SCREEN „TAKMIČARI” (19.12.2026), measured on the day it arrives: the record and its
         rows in both states, whole and with every field the rights may leave out absent. */
      'roster',
      /* THE TWO OF THE WRITTEN PAGES (23.12.2026), measured on the day they arrive, each in both states of what it leaves
         empty. */
      'page-days',
      'pages/standing',
      /* THE PRICE LIST OF THE ADMINISTRATION (23.12.2026), measured on the day it arrives: the record, and a row in both states
         of everything it leaves empty. */
      'pricing/standing',
      /* THE LETTERS OF THE PORTAL (27.12.2026), measured on the day they arrive: the record, and a day with every kind. */
      'panel/mail',
      /* HOW THE SYSTEM IS (27.12.2026), measured on the day it arrives, the record and each of what is in it. */
      'panel/health',
      /* THE SEASON ON THE PANEL OF THE ADMINISTRATION (27.12.2026), measured on the day it arrives: the record, and a period in
         both its states. */
      'panel/season',
      /* THE NOTES OF THE ADMINISTRATION (27.12.2026), measured on the day they arrive: a note about a member and one about nobody
         with a number, and the count of the mark. */
      'panel/notes',
      'roster/notes',
    ]

    /* AND NOTHING IS EXCUSED ANY MORE. */
    const notSeen: ResourceName[] = []

    /* THE EMPTINESS IS ASSERTED AND NOT MERELY WRITTEN, and that is a finding rather
       than a flourish. The line below on its own says every resource is on one list or
       the other, which is satisfied just as well by moving a name from the first to the
       second: measured before this line existed, taking `verification` out of `measured`
       and putting it back in `notSeen` left this case GREEN. That is precisely the road
       the portal went down once already - the resource was excused here for a day and
       the screen it feeds threw in front of the owner - so the road is shut.

       A sixteenth resource that genuinely cannot be measured makes this red, on purpose:
       the way past it is a written decision, not a name quietly added to a list. */
    expect(notSeen).toEqual([])

    expect([...measured, ...notSeen].sort()).toEqual([...RESOURCE_NAMES].sort())
  })
})
