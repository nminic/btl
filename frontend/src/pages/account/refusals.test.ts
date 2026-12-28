import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WHEN_ASKING_FOR_A_NEW_PASSWORD,
  WHEN_ASKING_FOR_THE_LINK_AGAIN,
  WHEN_CHANGING_A_TEAM,
  WHEN_CONFIRMING_AN_ADDRESS,
  WHEN_LEAVING_A_TEAM,
  WHEN_MOVING_TO_A_NEW_ADDRESS,
  WHEN_PROPOSING_A_TEAM,
  WHEN_RATING_AN_EVENT,
  WHEN_REGISTERING,
  WHEN_SAYING_YOU_ARE_GOING,
  WHEN_SETTING_A_PASSWORD,
  WHEN_WRITING_TO_A_MEMBER,
} from './refusals'
import {
  WHEN_MODERATING_LEAGUE_RACES,
  WHEN_WRITING_A_LEAGUE,
} from '../admin/leagueWrites'
import { WHEN_WRITING_A_PRICE } from '../admin/priceWrites'
import { WHEN_NAMING_A_POST } from '../admin/visitsRead'
import { must } from '../../test/at'
import { WHEN_WRITING_A_MODERATOR } from '../admin/moderatorWrites'
import { WHEN_ACTIVATING, WHEN_BOOKING_A_PAYMENT } from '../admin/activation'
import {
  WHEN_CONFIRMING_THE_GROUP,
  WHEN_CREDITING,
  WHEN_SETTING_A_LINE_ASIDE,
  WHEN_TAKING_A_STATEMENT,
  WHEN_UNBINDING,
} from '../admin/statement'
import {
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  WHEN_PAYING_OVER_THE_EXEMPTION,
} from '../admin/memberMembership'
import {
  WHEN_DELETING_A_TEAM,
  WHEN_THE_ADMINISTRATION_MOVES_A_MEMBER,
  WHEN_THE_ADMINISTRATION_WRITES_A_TEAM,
} from '../admin/teamWrites'
import { WHEN_MOVING_THE_CIRCLE_OF_A_PICTURE, WHEN_SENDING_A_PICTURE } from '../member/photoWrites'
import { WHEN_LETTING_MYSELF_IN } from '../member/fromTheBalance'
import { WHEN_CHOOSING_THE_LANGUAGE_OF_MAIL } from '../member/mailLanguage'
import { WHEN_SETTING_UP_THE_CALENDAR } from '../member/calendarInThePhone'
import { WHEN_ADDING_TO_GOOGLE } from '../member/googleCalendarRead'
import { WHEN_CHANGING_MY_ADDRESS } from '../member/myAccount'
import { WHEN_DELETING_A_MEMBER } from '../admin/memberWrites'
import { WHEN_ANSWERING_A_PAIR_INVITE, WHEN_INVITING_INTO_A_PAIR } from '../member/pairWrites'
import { WHEN_BREAKING_A_PAIR } from '../member/MyRacingPairs'
import {
  WHEN_A_WOMAN_ANSWERS_A_TEAM_INVITE,
  WHEN_ANSWERING_A_TEAM_INVITE,
} from '../member/teamWrites'
import {
  WHEN_A_WOMAN_APPLIES_TO_A_TEAM,
  WHEN_APPLYING_TO_A_TEAM,
  WHEN_DECIDING_AN_APPLICATION,
  WHEN_INVITING_A_WOMAN_INTO_A_TEAM,
  WHEN_INVITING_INTO_A_TEAM,
} from '../joiningThisTeam'
import { WHEN_WRITING_AN_EVENT, WHEN_WRITING_A_RACE } from '../admin/eventWrites'
import { WHEN_SENDING_A_COURSE } from '../admin/courseOfARace'
import { THE_LEAGUE_ENTERING } from '../event/leagueResultWrites'
import { SHARED_WITH_THE_MEMBERS_OWN, WHEN_CORRECTING_A_MEMBER } from '../profile/memberData'
import { WHEN_SENDING_AN_INVITATION } from '../admin/memberInvitation'
import { WHEN_SENDING_A_LETTER } from '../admin/rosterLetter'
import { WHEN_DELETING_A_NOTE, WHEN_SAVING_A_NOTE } from '../admin/rosterNotes'
import { WHEN_GIVING_A_SHIRT } from '../admin/rosterShirts'
import { WHEN_WRITING_A_SPONSOR } from '../admin/sponsorWrites'
import {
  WHEN_PROPOSING,
  WHEN_PUBLISHING,
  WHEN_REPLACING_A_DRAFT,
  WHEN_SAVING_A_DRAFT,
  WHEN_WITHDRAWING,
} from '../admin/pageWrites'

/**
 * EVERY REASON THESE TWO ROUTES CAN NAME HAS A SENTENCE ON THE SCREEN THAT MEETS IT.
 *
 * <p><b>Why a floor at all, when each screen already has a branch for a reason it does
 * not know.</b> That branch prints the reason's own code at the reader, which is
 * honest and is not an answer: somebody who is told `thePasswordHasLeaked` in English
 * has been told nothing he can act on. The branch is there so a screen one release
 * behind its server cannot lie; this is there so it is never one release behind.
 *
 * <p><b>The list is read out of the server rather than remembered.</b> Both routes
 * declare their reasons as constants, which is the whole of what is read here: a
 * fourth reason added to `PasswordResetApi` stops this gate on the day it is written,
 * rather than reaching a reader as a code he cannot read. That is the shape `CLAUDE.md`
 * asks of any list inside a guard - the list is written by hand, and the floor under
 * it is a query over the source of truth, in the same commit.
 *
 * <p><b>Read across the two halves of the repo on purpose.</b> `test/serverConfig.test.ts`
 * already reads `deploy/` and `.env.example` from here for the same reason: the fact
 * being held lives on the other side of a boundary the gate runs over anyway.
 *
 * <p><b>WHAT THIS FLOOR DOES NOT MEASURE, AND IT IS A BOUNDARY AND NOT A GAP (PENDING „pod nad odbijenicama
 * meri IMENA, a nista ne meri OBLIK tela").</b> It reads the NAMES a route declares and asks that each
 * has a sentence. A body the server cannot read at all (a number where a text is expected, a field of
 * the wrong type, JSON that is not JSON) never reaches a name: the reader of the body (Jackson) refuses it before
 * any of the route's own constants can be reached, so the class „the body is not of the shape the route takes"
 * is invisible to this file by construction, and it is the class that reached QA. Nothing in this file
 * should be read as saying a body a screen can send is a body a route can read.
 */

/** Where the server's own words live. */
const WEB = join(process.cwd(), '..', 'backend', 'src', 'main', 'java', 'com', 'btl', 'portal', 'web')

/**
 * Every reason one route can answer with.
 *
 * A `static final String` and nothing else, so `LOG` and every other constant these
 * classes hold stay out of it without being named.
 *
 * <p><b>The whitespace is `\s*` and not a space, and that is a measurement of 25.09.2026
 * rather than caution.</b> It read ` = ` exactly, so a declaration whose name is long
 * enough to push the value onto the NEXT LINE was invisible to it. `LeagueWriteApi` has
 * one - `THE_SEASON_CANNOT_MOVE_WHILE_RACES_COUNT` wraps at the hundred-column mark - and
 * this gate found it the moment that file was added: it counted ten where the class
 * declares eleven, and reported the eleventh as a reason the screen claimed but no route
 * could answer. Exactly backwards, which is what a guard that reads LINES says about a
 * language that is written in BLOCKS.
 *
 * <p>Left as it was, the guard would have gone on passing for the five files it already
 * read while being blind to any future constant that happened to be named a few letters
 * longer. Nothing about those five moves: their counts are the same three, one, three,
 * six and three, which this file states out loud and would fail on.
 */
function reasonsIn(file: string): string[] {
  const java = readFileSync(join(WEB, file), 'utf-8')

  return [...java.matchAll(/static final String \w+\s*=\s*"([^"]+)";/g)]
    .map((one) => one[1] ?? '')
    .filter((one) => !A_RIGHT.test(one))
}

/**
 * THE RIGHT A ROUTE ASKS FOR (`entity:teams`), told from a reason by its own shape and by no list: a kind, a colon and a
 * name, which is how the server spells every right there is, and no reason a route answers with holds a colon. Until
 * 26.12.2026 each class that declares one was excused by name, so the day a right moved from one class to another
 * (the seven rights of the owner's decision of that day) moved this file as well, for a word no screen ever reads.
 */
const A_RIGHT = /^[a-z]+:[a-z]+$/

/** The value `owner` gives `name`, if `owner` is a class beside the routes that declares it as a literal, or one of the
 *  rules of the written pages, whose words the route of the pages answers with (`PageDraftChecks`, 23.12.2026), or of what
 *  is wrong with the file of a course (`NotACourse`, 27.12.2026). */
function declaredBy(owner: string, name: string): string[] {
  const path = [WEB, join(WEB, '..', 'domain', 'page'), join(WEB, '..', 'domain', 'course')].map((where) => join(where, `${owner}.java`)).find((one) => existsSync(one))

  if (path === undefined) {
    return []
  }

  const found = new RegExp(`static final String ${name}\\s*=\\s*"([^"]+)";`).exec(readFileSync(path, 'utf-8'))

  return found?.[1] === undefined ? [] : [found[1]]
}

/**
 * Every reason one route can answer with: the ones it declares ({@link reasonsIn}) and the ones it answers
 * by NAMING ANOTHER CLASS'S CONSTANT (`CompetitorWriteApi.THE_GROUP_IS_EMPTY` in `ResultsByTheLeagueApi`),
 * read off that one name and the class it names, so nothing is followed further than the reference.
 *
 * <p><b>The boundary:</b> a name reached in any other way (a static import, a constant that is itself a
 * name rather than a literal in the class it is borrowed from, a value passed in from a caller) is not
 * seen, and a screen that claims it fails the case below. That is the safe direction: it asks for a
 * decision rather than letting a key stand.
 */
function answerableBy(file: string): string[] {
  return answerableIn(file, readFileSync(join(WEB, file), 'utf-8'))
}

/** {@link answerableBy} over a source handed in, so a case can hold what one added line does to it. */
function answerableIn(file: string, java: string): string[] {
  return [
    ...reasonsIn(file),
    ...borrowedIn(java).map(([, value]) => value),
    ...borrowedThroughCollaboratorsIn(file, java).map(([, value]) => value),
  ]
}

/**
 * THE ROUTES THAT ANSWER WITH WHAT A COLLABORATOR SAYS, by the one call that asks it: `MemberDataWriteApi`
 * hands the town of a request to `towns.named(...)` and answers with the refusal it comes back with, whose
 * words are `MeWriteApi.THE_TOWN_IS_NOT_SAID_ONCE` and `MeWriteApi.THE_TOWN_IS_NOT_KNOWN`, named in
 * `TownNamed.java` and in no line of the route's own file (PENDING, 11.12.2026, a low finding on this
 * file: the filter that left the two keys out of this card's line said the route "neither declares nor names"
 * them, and so hid two living sentences from the floor).
 *
 * <p><b>The question stays about one line, as `CLAUDE.md` asks of a guard over code:</b> does the CODE of
 * this route hold the call (a comment, or a string that merely says it, does not), and what does the
 * collaborator's own file name. It does not follow a value through the route. A route that stops calling
 * the collaborator stops answering what it says, and that is a red gate with the key in the message; a
 * collaborator that stops naming a reason takes the reason off what the route answers, the same way.
 */
const ANSWERED_THROUGH_A_COLLABORATOR: Record<string, [call: string, collaborator: string][]> = {
  'MemberDataWriteApi.java': [['towns.named(', 'TownNamed.java']],
  'CourseWriteApi.java': [['CourseFile.of(', join('..', 'domain', 'course', 'CourseFile.java')]],
}

/** {@link ANSWERED_THROUGH_A_COLLABORATOR} read for one route: the names its collaborators' code takes. */
function borrowedThroughCollaboratorsIn(file: string, java: string): [owner: string, value: string][] {
  return (ANSWERED_THROUGH_A_COLLABORATOR[file] ?? [])
    .filter(([call]) => codeOf(java).includes(call))
    .flatMap(([, collaborator]) => borrowedIn(readFileSync(join(WEB, collaborator), 'utf-8')))
}

/**
 * EVERY NAME OF ANOTHER CLASS THE CODE OF A ROUTE READS, with the class it is declared by: the owner, so
 * that what the owner excuses as `NOT_A_REASON` (a subject line, a word of the schema) stays excused here.
 *
 * <p><b>The code and not the comments, since PR 916 (PENDING, „SREDNJI 1. Pod `refusals.test.ts` se tiho
 * proširuje”).</b> It read the whole file, so `// LeagueWriteApi.THE_SEASON_IS_FROZEN` above a line, or a
 * `{@link}` in a javadoc, made that reason answerable by a route that never names it, and a key left behind
 * on the route's screen passed both cases below. A comment says what a reader should know, never what the
 * route answers.
 */
function borrowedIn(java: string): [owner: string, value: string][] {
  return [...codeOf(java).matchAll(/\b([A-Z]\w*)\.([A-Z][A-Z0-9_]*)\b/g)].flatMap(([, owner, name]) =>
    owner === undefined || name === undefined
      ? []
      : declaredBy(owner, name)
          .filter((value) => !A_RIGHT.test(value))
          .map((value): [string, string] => [`${owner}.java`, value]),
  )
}

/**
 * The Java source with every comment and the inside of every literal blanked out, read the way the compiler
 * reads it: a `//` or a `/*` inside a string or a character literal opens nothing (`"https://..."` is a string, and
 * the code after it on the same line is still code), a text block is a string until its closing `"""`, and a
 * name written inside a string (`"LeagueWriteApi.THE_SEASON_IS_FROZEN"`) is words, not a reference.
 */
function codeOf(java: string): string {
  let out = ''
  let at = 0

  while (at < java.length) {
    if (java.startsWith('//', at)) {
      const end = java.indexOf('\n', at)
      at = end === -1 ? java.length : end
    } else if (java.startsWith('/*', at)) {
      const end = java.indexOf('*/', at + 2)
      at = end === -1 ? java.length : end + 2
      out += ' '
    } else {
      const quote = ['"""', '"', "'"].find((one) => java.startsWith(one, at))

      if (quote === undefined) {
        out += java.charAt(at)
        at += 1
      } else {
        let end = at + quote.length

        while (end < java.length && !java.startsWith(quote, end)) {
          end += java.charAt(end) === '\\' ? 2 : 1
        }

        end = Math.min(end + quote.length, java.length)
        out += `${quote} ${quote}`
        at = end
      }
    }
  }

  return out
}

/**
 * EVERY KEY A SCREEN CLAIMS THAT NONE OF ITS OWN ROUTES CAN ANSWER, read per screen and not over the
 * union of all routes (PENDING, PR 908, the author's own medium finding): asked over the union, the key
 * `anUnscoredRaceIsNotInALeague` left behind in `eventWrites.ts` passed, because `LeagueWriteApi` still
 * declares it. A screen is registered on the line of every route it meets (`WHEN_SENDING_A_LETTER`
 * on two), so what it may claim is what THOSE routes can answer, and nothing another route declares.
 */
function claimedBeyondTheirRoutes(
  lines: [file: string, screens: Record<string, string>[], howMany: number][],
  answerableOf: (file: string) => string[] = answerableBy,
): string[] {
  const screens = new Set(lines.flatMap(([, ofTheLine]) => ofTheLine))

  return [...screens].flatMap((screen) => {
    const files = lines.filter(([, ofTheLine]) => ofTheLine.includes(screen)).map(([file]) => file)
    const answerable = new Set(files.flatMap((file) => answerableOf(file)))

    return Object.keys(screen)
      .filter((reason) => !answerable.has(reason))
      .map((reason) => `${files.join(' + ')}: ${reason}`)
  })
}

/**
 * A FILE IS READ AGAINST THE SCREENS THAT MEET IT, AND SINCE 24.09.2026 THERE CAN BE MORE
 * THAN ONE.
 *
 * <p>It was one screen per file until `TeamWriteApi` gained a second act: proposing a team
 * and leaving one are two addresses in one class, and the reasons of the two are answered on
 * two different screens. Folded into one dictionary they would still have passed this gate,
 * and a reader of that dictionary would have had to work out which of its names can reach
 * which screen.
 *
 * <p><b>The count is still over the FILE and is what keeps this honest.</b> The union only
 * widens where a reason may be answered; it does not excuse one that is answered nowhere,
 * and a reason added to either route still has to arrive as a red gate with a number in the
 * message.
 */
/**
 * THE CONSTANTS THESE CLASSES DECLARE THAT ARE NOT REASONS AT ALL, named per file.
 *
 * <p><b>Why this list exists, and it is a measurement of 26.09.2026 rather than a
 * convenience.</b> {@link reasonsIn} reads every `static final String` a class declares,
 * which is the only question a guard on this side of the repo can ask - there is no Java
 * compiler in this run, and „which of these reaches the `Refused` record" would mean
 * following a value through code, the shape `CLAUDE.md` says has no floor. That proxy held
 * for the first six files, whose every such constant is a refusal. `PricingWriteApi`
 * declares two that are not: `A_FEE = "fee"` and `A_REFERRAL = "referral"` are the KINDS of
 * row it treats differently, and V4's `price_row_kind_known` is where they come from.
 *
 * <p><b>The floor under this list is the count beside it and not a second opinion about
 * it.</b> `howMany` is over every constant the file declares, this one included, so a
 * constant added to one of these classes - reason or not - fails the case with the number in
 * the message, and somebody decides once which of the two it is. A list that could grow
 * silently would be the thing this whole file exists to refuse.
 *
 * <p><b>And it is checked to be pulling its weight:</b> a name written here that the file
 * does not declare fails too, so a constant renamed on the server does not leave an
 * exemption standing for a string that no longer exists.
 */
const NOT_A_REASON: Record<string, string[]> = {
  /* The role a session carries, compared and never answered. */
  'EmailChangeApi.java': ['superadmin'],
  /* Where Google sends a member back to, and the cookie that says the browser is the one that started. */
  'GoogleCalendarApi.java': ['/api/google-calendar/return', '__Secure-btl-google'],
  'PricingWriteApi.java': ['fee', 'referral'],
  /* Warnings on a course that was taken, which `admin/RaceCourse.tsx` says beside its measures. */
  'CourseWriteApi.java': ['theLengthDiffers', 'theAscentDiffers', 'theCourseHasNoHeights'],
  /* Two pieces of the questions `VisitsApi` puts to the tables, and nothing it answers. */
  'VisitsApi.java': [' where day between ? and ?', " and source <> 'reopened'"],
  /* `StatementApi` (25.10.2026, PDL „Učitavanje izvoda iz banke") names the three states a payment on a
     statement can be in, which the route answers 200 with: they are words of the answer, not refusals. */
  'StatementApi.java': [
    'booked',
    'alreadyRecorded',
    'waiting',
    'setAside',
    /* SINCE 20.12.2026 (phase 3 of „Takmičari”): a line credited whole to the balance of an exempt member, the three
       outcomes of a line in „Potvrdi sve pouzdane (N)” besides `booked`, which the route answers 200 with, and the
       fragment of SQL every route that settles a line reads (`SETTLED_LINE`, `PaymentApi` borrows it): none of them
       is a refusal. */
    'credited',
    'settled',
    'notReliable',
    'refused',
    '(payment_id is not null or set_aside_at is not null or credited_at is not null)',
  ],
  /* `MePhotoApi` declared one of these on 26.09.2026 and gained two more on 27.09.2026
     with `mine`, the GET this class did not use to have (PDL 21a/21b):
     `THE_PROFILES_TAB = "profiles"` is the NAME OF A QUEUE, the one PDL P28a calls
     „Profili", and it is the value the route writes into `verification.queue` and reads
     back by. `A_PUBLISHED_PICTURE_IS_ASKED_FOR_AT = "/api/photos/"` and
     `MY_WAITING_PICTURE_IS_ASKED_FOR_AT = "/api/me/photo/"` are the two prefixes `mine`
     builds a picture's address out of, never a reason a send was turned away. None of the
     three is a refusal and no screen answers any of them, which is what the third case
     below checks about every name on this list. */
  'MePhotoApi.java': ['profiles', '/api/photos/', '/api/me/photo/'],
  /* `CompetitorWriteApi` declares three that are not refusals either, and they fall into two
     kinds. `delete` and `anonymise` are the two words the DELETE's `account` parameter may
     carry (PDL P23, 14.09.2026), so they are what a request SAYS rather than why one was
     turned away - the same kind of constant as `PricingWriteApi`'s two. `<Obrisani član>` is
     what V33's trigger writes where a deleted member's name stood, kept so that its test can
     read it back. It held two more until 18.10.2026 (`<Obrisana članica>` and the letter `M`
     the route read his gender off to choose between the two): the message to the other half of
     a pair stopped carrying a replacement name and says "vašeg partnera" or "vaše partnerke"
     instead (PDL P18, "Raskid para: ime u nominativu"), which `PairWriteApi` now chooses. */
  'CompetitorWriteApi.java': ['delete', 'anonymise', '<Obrisani član>'],
  /* THE TWO WORDS `membership.basis` SPELLS, and they are the schema's vocabulary rather than
     anything the route refuses. `MembershipWriteApi` turns the ground a moderator pressed into
     one of them and writes it to the column; `membership_basis_known` (V38) is what decides the
     set, and `MembershipConstraintsTest` reads it out of `pg_constraint` rather than believing a
     copy. Same kind of constant as `PricingWriteApi`'s two above. */
  'MembershipWriteApi.java': ['feeExempt', 'balance'],
  /* THE FOUR REASONS OF A DEACTIVATION (owner, 19.12.2026), the words a request SAYS and the trail writes
     (`membership_change_reason_known`, V121), not why one was turned away: the same kind as `delete` and
     `anonymise` of `CompetitorWriteApi`. */
  'MemberMembershipApi.java': ['paymentReversed', 'recordingError', 'withdrawal', 'other'],
  /* `PairWriteApi` declares three that are not refusals, and none of them is a new KIND: two
     subject lines and a letter, the same shapes `CompetitorWriteApi` and `MePhotoApi` already
     hold above. Its `THE_LEAGUE` is no longer one of them: since 12.11.2026 it is
     `THE_LEAGUE = Postman.THE_LEAGUE`, a name rather than a literal, the same shape
     `TeamJoiningWriteApi` has below, so the pattern never matches it. `THE_PAIR_IS_BROKEN` is
     what the other half reads in his inbox when a pair ends (`pair.brokenSubject` in
     `i18n/sr.json`); `THE_PAIR_INVITATION`, added 28.09.2026 the same day `ask` began writing
     the invitation itself into the recipient's inbox, is the same shape one act earlier - what
     he reads when he is ASKED (`pair.inviteSubject`), never a reason anybody is refused; `MAN`
     is the letter `competitor.gender` carries for a man, the same value `CompetitorWriteApi`'s
     own `M` already excuses above, read here off a different class for a different reason.
     None of the three is answered by asking a question and none is refused by anybody: the
     class writes them rather than replies with them. */
  'PairWriteApi.java': [
    'Trkački par je raskinut',
    'Poziv u trkački par',
    'M',
  ],
  /* `TeamJoiningWriteApi` declares one that is not a refusal, and it is a shape this table
     already holds twice: a SUBJECT LINE, the one a team's administrator reads when the man
     he asked has joined somewhere else (`teams.inviteMissedSubject` in `i18n/sr.json`). It
     is the same kind of constant as `PairWriteApi`'s `THE_PAIR_IS_BROKEN` above, and it is
     the whole of that class's Serbian that is a constant rather than a method: the other
     seven sentences take a value, so they are `static String` METHODS and this pattern does
     not see them at all. `THE_LEAGUE` is not here either, and not because it is excused -
     it is `private static final String THE_LEAGUE = PairWriteApi.THE_LEAGUE`, a name rather
     than a literal, so the pattern above never matched it and the count of six says so. */
  'TeamJoiningWriteApi.java': ['Poziv u tim je ostao bez odgovora'],
  /* `ResultsByTheLeagueApi` declares one that is not a refusal: `Rezultati`, the name the portal writes a member's
     inbox line under, the same shape as the subject lines `PairWriteApi` declares above. */
  'ResultsByTheLeagueApi.java': ['Rezultati'],
  /* What a save says of the English of a section, „said” or „no” (24.12.2026): the screen sends the words, and the server
     refuses none of them. */
  'PageWriteApi.java': ['said', 'no'],
}

/**
 * WHAT A ROUTE NAMES OF A CLASS THAT IS NOT ON THE TABLE AND IS NOT A REFUSAL, one sentence for each.
 *
 * <p><b>Why it exists (PR 918, the review's medium finding „Granica 'samo vlasnici koji su na tabeli'
 * ostavlja živu rupu”).</b> A borrowed name was asked of the screen only where its owner is a file of this
 * table, so `MeWriteApi.A_FIELD_IS_TOO_LONG` in `MemberDataWriteApi` and `ResultWriteApi.THE_RACE_HAS_NOT_BEEN_RUN`
 * in `ResultsByTheLeagueApi` were real reasons with no floor: taking either out of its dictionary left the
 * gate green (67 of 67 and 71 of 71). The reason the author gave for the narrower reading was that the code of
 * a route names plenty of constants that are not reasons. That is true, and it is what this table is for: the
 * question is asked of EVERY name a route borrows, and what is not a refusal is written down once, here, with
 * why, so that a name nobody decided about arrives as a red gate and not as a quiet pass.
 *
 * <p>Keyed by the file that declares the constant. A class that IS on the table says it in
 * {@link NOT_A_REASON} instead, so the two never name the same owner.
 */
const NOT_A_REASON_OF_A_CLASS_NOT_ON_THE_TABLE: Record<string, string[]> = {
  /* The NAME of the session cookie, which `PasswordResetApi` clears; a word of the transport. */
  'SessionCookie.java': ['__Host-btl'],
  /* What Google is asked to permit, a word of the address the member is sent to. */
  'GoogleCalendars.java': ['https://www.googleapis.com/auth/calendar.app.created'],
  /* WHOSE the English of a section is, a word of the draft that is saved and no refusal of it. */
  'PageText.java': ['person', 'machine'],
  /* Where a line of a proposed text comes from, the other half of the same field. */
  'EnglishOfASection.java': ['translated'],
  /* The address of a route, which `MemberDataWriteApi` answers for as well; a path, not a sentence. */
  'MemberDataApi.java': ['/api/members/unnumbered/{competitorId}/data'],
  /* A fragment of SQL both attendance routes share so that there is one spelling of „the race is still ahead”. */
  'AttendanceApi.java': ['r.date >= :today'],
  /* A fragment of SQL, who stands on „Takmičari”, which the notes of the administration borrow so that a note is written about
     nobody the screen does not list. */
  'RosterApi.java': ['(c.member_number is not null or a.id is not null)'],
  /* A fragment of SQL, the country a member lives in, which `StatementApi` borrows to read the currency of many
     members in one query (`HIS_COUNTRY`): no refusal. */
  'CurrencyOfMember.java': ['coalesce(town_country.code, typed_country.code)'],
  /* The six states of a line of a bank statement that waits for a person: `StatementApi` answers 200 with
     them, so they are words of the answer, the same kind as the three states `NOT_A_REASON` holds for that
     class. The Payments screen draws a sentence for each (`statement.test.ts` reads `WhyALineWaits.java`). */
  'WhyALineWaits.java': [
    'reliable',
    'nobodyNamed',
    'unbound',
    'pairedMemberLeft',
    'unknownReference',
    'anotherSeason',
    'noReference',
    'noNumber',
    'notTheSeasonOnSale',
    'notInDinars',
    'notTheExpectedAmount',
    'aPaymentStands',
    'aCancelledPayment',
    'twoLines',
  ],
}

/**
 * REASONS A FILE REALLY NAMES THAT NO SCREEN ANSWERS YET, BECAUSE THE SCREEN THAT WOULD MEET
 * THEM HAS NOT BEEN WRITTEN.
 *
 * <p><b>A different thing from {@link NOT_A_REASON}, and kept apart on purpose.</b> That one
 * says „this constant is not a refusal at all". This one says „it is a refusal, it is real,
 * and the act it belongs to has no screen" - which is a statement about the calendar rather
 * than about the constant, and it has to expire.
 *
 * <p><b>Why it exists at all, measured on 26.09.2026.</b> This gate is over the FILE, which
 * is what keeps it honest, and `CompetitorWriteApi` is the first file here with two acts of
 * which only ONE has a screen: `DELETE /api/competitors/{memberNumber}` is sent by
 * `admin/RosterWindows.tsx` and its three reasons are answered, while
 * `POST /api/competitors` is the group entry that sends invitations (PDL P8b, 25.09.2026)
 * and has no screen anywhere in `frontend/src`. The three alternatives were all worse:
 * leaving the file off this list gives the three live reasons no floor at all; writing six
 * sentences for a screen that does not exist invents a user interface for another
 * increment; and filing them under `NOT_A_REASON` would be a plain lie about what they are.
 *
 * <p><b>The floor under it is the case below, and it has teeth in both directions.</b> A
 * name here the file does not declare fails, so a reason renamed on the server does not
 * leave a standing excuse. And a name here that a screen DOES answer fails too, which is
 * what makes this list expire by itself: the day the group entry screen names its six in a
 * dictionary, this entry has to shrink or the gate goes red.
 */
const NOT_YET_ON_ANY_SCREEN: Record<string, string[]> = {
  'CompetitorWriteApi.java': [
    'theGroupIsEmpty',
    'theGroupIsTooBig',
    'theAddressIsTwiceInTheGroup',
    'theFormIsNotComplete',
    'theAddressIsNotShaped',
    'theAddressIsTaken',
  ],
  /* `MemberDataWriteApi` stood here from 22.10.2026 with all seven of its names, while no screen sent
     `PUT /api/members/{memberNumber}/data`. Since 23.10.2026 the card „Podaci" sends it
     (`profile/TheMembersData.tsx`), so the seven have a dictionary on the line for that file below and
     the entry went, as the case at the bottom of this file requires of a reason whose screen has
     arrived. */
  /* `PairWriteApi` stood here until 10.10.2026 with two names, `aQuestionAlreadyStands` and
     `aPairAlreadyHolds`, both `POST /api/pairs`'s, which no screen sent: „Pozovi u trkački par"
     wrote its question into the session. Since P2 it sends the route (`profile/InviteToPair.tsx`,
     through `member/pairWrites.ts`), so both names have a dictionary on the line for that file
     below and the entry went, as the case at the bottom of this file requires. */
  /* `TeamJoiningWriteApi` stood here until 10.10.2026 with two names, `aQuestionAlreadyStands`
     and `heHasAlreadyBeenAsked`, one for each of the class's two POST routes, which no screen
     sent: „Prijavi se u tim" and „Pozovi u tim" wrote into the session. Since T5 the first is
     sent from the team's page (`pages/AskingThisTeam.tsx`) and the second from a profile
     (`profile/InviteToTeam.tsx`), both through `pages/joiningThisTeam.ts`, so both names have a
     dictionary on the line for that file below and the entry went, as the case at the bottom of
     this file requires of a reason whose screen has arrived. */
  /* `GET /api/visits` turns away two days that are no period. „Posete” reckons its own from today
     (`admin/visitsReckoned.ts`), so nobody writes one there; a screen that lets somebody pick the days answers it. */
  'VisitsApi.java': ['thePeriodIsNotOne'],
  /* THE UNSCORED RACE stood here with `LeagueWriteApi`'s `anUnscoredRaceIsNotInALeague` from step 1 of its
     increment until step 3, which maps it on the panel of a competition's races (`admin/leagueWrites.ts`,
     PDL 14.11.2026), so the entry went, as the case at the bottom of this file requires. */
}

describe('the reasons the server can name', () => {
  const routes: [file: string, screens: Record<string, string>[], howMany: number][] = [
    /* The counts are here so that a regular expression which stopped matching cannot
       pass as "this route names nothing". Three, one and three are what the files hold
       today; one more is exactly the event this file exists for, and it arrives as a
       red gate with the number in the message. */
    /* FOUR, TWO AND FOUR SINCE 21.11.2026, one reason added to each of the three routes that send
       a letter to an address the caller names: `tooManyAttempts`, past the hourly allowance (owner,
       ADL, „Ograničenje broja pokušaja"). The two routes that ask for a letter had no dictionary of
       their own until then, because they named nothing; each now has one, on its file's line. */
    ['PasswordResetApi.java', [WHEN_SETTING_A_PASSWORD, WHEN_ASKING_FOR_A_NEW_PASSWORD], 4],
    ['EmailConfirmationApi.java', [WHEN_CONFIRMING_AN_ADDRESS, WHEN_ASKING_FOR_THE_LINK_AGAIN], 2],
    /* 25.12.2026: seven reasons between the form in the settings and the screen its link opens, and the name of a
       role, which is no reason (`NOT_A_REASON`). */
    ['EmailChangeApi.java', [WHEN_CHANGING_MY_ADDRESS, WHEN_MOVING_TO_A_NEW_ADDRESS], 8],
    /* The third route, added 21.09.2026 when the registration screen began to send.
       It is the first one here whose refusals do not all arrive under 400: the taken
       address is a 409. That changes nothing in this file, and the reason it does not
       is the point - the gate is over the NAMES a route declares, and a name is what
       the screen looks a sentence up by, whichever number carried it. */
    /* And two more on 27.12.2026, with the field nobody sees and the shortest time (owner, „Uradi korak 1"). */
    ['RegistrationApi.java', [WHEN_REGISTERING], 6],
    /* The fourth and fifth, added 22.09.2026 when ProposeTeam.tsx and RateEvent.tsx
       began to send: two more members' writes that answer 201 rather than 204, which
       is `askTheServer`'s own widening and not a fact this gate has any reason to
       know about - the reasons a route can name are still just names. */
    /* And the sixth reason of the fourth, added 24.09.2026 with DELETE
       /api/teams/{id}/membership: one class, two acts, two screens. The count is the
       file's and went from five to six; `WHEN_LEAVING_A_TEAM` is where the sixth is
       answered, and the note on it says why it is not a line in the dictionary above.

       A THIRD SCREEN ON THE SAME FILE SINCE 26.09.2026, AND THE COUNT DID NOT MOVE. The
       administration's screen of teams now sends `DELETE /api/teams/{id}`, whose one named
       refusal is `theWindowIsShut` - the reason `WHEN_LEAVING_A_TEAM` already carries,
       under a different key, because what the reader has to do about it differs (the note
       on `WHEN_DELETING_A_TEAM` says which and why). So this file declares the same six it
       did yesterday, which is the measurement that matters: the union widened where a
       reason may be ANSWERED and the floor under it did not soften. Three acts of one
       class now, the shape `LeagueWriteApi` has at two.

       AND THE BOUNDARY OF THAT REGISTRATION, MEASURED RATHER THAN ASSUMED, because it is
       not what a reader would guess. Taking `WHEN_DELETING_A_TEAM` back out of this line
       fails NOTHING today: its only reason is `theWindowIsShut`, which
       `WHEN_LEAVING_A_TEAM` also claims, so the first case above is satisfied by the
       sibling whether the third dictionary is named here or not. What the registration
       does buy is the OTHER direction, and that was measured too: a reason added to
       `WHEN_DELETING_A_TEAM` that no route can answer fails the second case, and would
       pass unnoticed if the dictionary were not on this list. So it is registered for the
       direction that has teeth, and the direction that has none is written down here
       instead of being left to look like cover it does not give. */
    /* SEVEN SINCE 31.10.2026: `THE_SEASON_IS_NOT_PAID`, the reason `propose` gives a member who has
       not paid the season he would found the team for (PDL, ODLUKA 30.10.2026, „U prelaznom roku
       svaki ulaz u tim traži plaćenu narednu sezonu"). It is answered on the first dictionary
       only, by the owner's own sentence, which is also the one the screen draws in place of the
       form. The count moved from six exactly as the note above says it should: as a red gate with
       the number in the message. */
    /* EIGHT SINCE 23.11.2026: `THE_TEXT_IS_TOO_LONG`, a description longer than 360 (PDL P13,
       „[ODLUKE 23.11.2026 ...]"), answered on the proposal and on the change a team's own
       administrator asks for, which is the fourth dictionary of this class
       (`WHEN_CHANGING_A_TEAM`, `member/EditTeam.tsx`). */
    ['TeamWriteApi.java',
      [WHEN_PROPOSING_A_TEAM, WHEN_LEAVING_A_TEAM, WHEN_DELETING_A_TEAM, WHEN_CHANGING_A_TEAM], 8],
    /* ADDED 23.11.2026 WITH THE SCREEN THAT FINALLY SENDS IT (`admin/AdminTeams.tsx`): the
       administration's making of a team and its change, eleven reasons between them, all answered
       by one dictionary because one form meets both. */
    /* TWELVE SINCE 23.11.2026, AND A SECOND DICTIONARY: „Dodaj člana” and „Izbaci” under a team of the same
       screen (PDL P13, „Administracija dodaje i izbacuje članove tima direktno”), whose one new reason is
       `theMemberIsNotKnown`. */
    ['TeamAdministrationWriteApi.java',
      [WHEN_THE_ADMINISTRATION_WRITES_A_TEAM, WHEN_THE_ADMINISTRATION_MOVES_A_MEMBER], 12],
    ['CommentWriteApi.java', [WHEN_RATING_AN_EVENT], 3],
    /* THE SIXTH, ADDED 25.09.2026, AND IT IS THE FIRST THAT WAS OWED RATHER THAN NEW.
       `LeagueWriteApi` has named eleven reasons since B40 and six of them have been drawn
       on the screen since 24.09.2026 - with no floor under the list, so the panel that
       draws them could have gone a release behind its server and nothing would have said
       so. What made this owed rather than optional is the rule `CLAUDE.md` states: a list
       inside a guard is written by hand and the floor under it is a query over the source
       of truth, in the same commit. The other half of the eleven arrived in this very
       commit, which is the commit that has to carry the floor for all of them.

       TWO SCREENS AND ELEVEN NAMES, WHICH IS THE SHAPE `TeamWriteApi` ALREADY HAS. Four
       routes of one class fall into two acts that no screen meets both of: making,
       changing and deleting the record (`admin/AdminLeagues.tsx`; the terms and the
       prizes were also changed on `pages/Leagues.tsx` until 21.11.2026), and putting races into it or taking them out
       (`admin/LeagueRaceModeration.tsx`). `theSeasonIsFrozen` is in both tables under two
       different dictionary keys, because what the reader has to do about it differs, and
       the union is what this gate counts. */
    ['LeagueWriteApi.java', [WHEN_WRITING_A_LEAGUE, WHEN_MODERATING_LEAGUE_RACES], 12],
    /* THE SEVENTH, ADDED 26.09.2026 WITH THE SCREEN THAT MEETS IT. `PricingWriteApi` had
       named five reasons since PR 370 and nothing on this side could read any of them,
       because no screen called the route at all - `grep -rn "api/pricing" frontend/src`
       came back empty.

       EIGHT CONSTANTS AND SIX REASONS since V34 (26.09.2026), which is the first time
       those two numbers differ on this list: see `NOT_A_REASON` above. `theNameIsLonger-
       ThanTheFormAllows` is V34's own sixth, alongside the column it measures the length
       of. Two of the six cannot be reached from the screen today and both are answered
       anyway, for the reason `WHEN_WRITING_A_PRICE` gives: the form is the floor and the
       route decides (PDL P12c), so a request that goes round the screen meets the route
       with nothing in between.

       NINE CONSTANTS AND SEVEN REASONS since V40 (27.09.2026).
       `theRowIsFreeInOneCurrencyOnly` is PDL 20b: a row is free in both currencies or
       priced in both. It is the one reason on this list the FORM cannot turn back, which
       is why it is worth saying twice - nought is a perfectly good number in both amount
       boxes, so no `min` or `max` on either of them can ask whether the two agree.

       TEN CONSTANTS AND EIGHT REASONS since 10.10.2026. `theAmountIsNotWhole` is a price with a
       fraction in it (PDL, ODLUKA 02.10.2026, „Iznosi se unose kao celi brojevi", for what is typed
       confirmed on 10.10.2026), and the form turns it back before a request is sent (`integer` on
       both amount boxes), so it is the third reason on this list that is answered although the
       screen cannot reach it.

       ELEVEN AND NINE since 23.12.2026: `thePriceListHasMoved`, said by the window of a price, which says what price it
       began on (`admin/PriceWindow.tsx`). */
    ['PricingWriteApi.java', [WHEN_WRITING_A_PRICE], 11],
    /* „Posete”, 27.12.2026: the name of a post, and the period, which nobody writes (`NOT_YET_ON_ANY_SCREEN`). */
    ['VisitsApi.java', [WHEN_NAMING_A_POST], 4],
    /* THE SEVENTH, ADDED WITH B106: making a moderator, ticking his boxes and taking his
       moderatorship away are one class and one screen (`admin/AdminModerators.tsx`), so
       one dictionary covers all four reasons the class declares. */
    ['ModeratorWriteApi.java', [WHEN_WRITING_A_MODERATOR], 4],
    /* THE NINTH, ADDED 26.09.2026 WITH B108, AND IT IS THE FIRST ON THIS LIST WHOSE ROUTE
       TAKES A FILE. `MePhotoApi` had named its five since the day it was written and
       nothing on this side could read any of them, because no screen called the route at
       all: `grep -rn "me/photo" frontend/src` came back empty, tests included.

       EIGHT CONSTANTS AND FIVE REASONS SINCE 24.11.2026: `thePictureHasChanged`, the one reason of the
       administration's door on a member's card (`MemberPictureAndWordsApi`), declared here beside the others and
       answered by the second map (`WHEN_MOVING_THE_CIRCLE_OF_A_PICTURE`).

       SEVEN CONSTANTS AND FOUR REASONS SINCE 27.09.2026, and both numbers moved for
       different reasons at once. `aPictureAlreadyWaits` left the class: PDL 21c has a
       second send overwrite the row that waits rather than being refused for it, so the
       route lost a reason instead of renaming one. `mine` arrived beside it, the GET this
       class did not use to have (PDL 21a/21b), and it declares no reason of its own but
       two address prefixes the screen never had to answer for either; `NOT_A_REASON`
       above says which three constants are not reasons now and why. The three routes of
       the class are one act as far as this gate goes, because neither `GET /api/me/photo`
       nor `DELETE /api/me/photo` names a refusal at all - both answer 200 or an empty 404
       - so the one dictionary the screen hands in still covers everything the file can
       say. */
    ['MePhotoApi.java', [WHEN_SENDING_A_PICTURE, WHEN_MOVING_THE_CIRCLE_OF_A_PICTURE], 8],
    /* THE SPONSORS, added 24.11.2026 with the screen that writes them (`admin/AdminSponsors.tsx`, PDL
       „Strana za upravljanje sponzorima"). Four constants, all refusals, all answered. A fifth, about
       capitals, never reached `main`: the owner overturned that rule the same day („Kako napiše neka
       napiše. Ovo uređuje osoba koja zna šta radi.", PDL 24.11.2026). Its logo goes through `SponsorLogoApi`, which declares no reason of its own and
       answers `MePhotoApi`'s three by the same constants, so it is the line above that holds them and the
       screen answers them in `WHEN_SENDING_A_LOGO`, the same words as `WHEN_SENDING_A_PICTURE` less the
       circle a logo has not got. */
    ['SponsorWriteApi.java', [WHEN_WRITING_A_SPONSOR], 4],
    /* THE WRITTEN PAGES, added 23.12.2026 with the screen that writes them (`admin/AdminPages.tsx`): fifteen refusals
       over the four acts of the class, and the two words a save says of an English (`NOT_A_REASON`). */
    ['PageWriteApi.java', [WHEN_SAVING_A_DRAFT, WHEN_REPLACING_A_DRAFT, WHEN_PUBLISHING, WHEN_WITHDRAWING], 17],
    /* The proposed English beside them (24.12.2026): five of its own, all refusals, and three it answers in the words of
       the class above and of the account. */
    ['PageTranslationApi.java', [WHEN_PROPOSING], 5],
    /* THE LANGUAGE OF AN ACCOUNT'S MAIL, added 17.10.2026 with the panel that meets it
       (`member/MailLanguageChoice.tsx`). One constant, `theFormIsNotComplete`, and it is a refusal: a
       body with no language, or one the portal does not write in. Counted over the file like every
       row above, so a second reason arrives as a red gate with the number in the message. */
    ['MeMailLanguageApi.java', [WHEN_CHOOSING_THE_LANGUAGE_OF_MAIL], 1],
    /* THE CALENDAR IN A MEMBER'S PHONE, added 26.12.2026 with the page that meets it (`member/PhoneCalendar.tsx`): a
       choice that is not one of the two, and a server with no secret to make an address of. */
    ['MeCalendarApi.java', [WHEN_SETTING_UP_THE_CALENDAR], 2],
    /* THE CALENDAR ON HIS GOOGLE ACCOUNT, added 26.12.2026 with the class: a choice that is not one of the two, and one
       attempt too many in an hour, which it borrows (`EmailConfirmationApi.TOO_MANY_ATTEMPTS`). The other two it declares
       are an address and the name of a cookie (`NOT_A_REASON`). */
    ['GoogleCalendarApi.java', [WHEN_ADDING_TO_GOOGLE], 3],
    /* THE EIGHTH, ADDED 26.09.2026 WITH THE SCREEN THAT MEETS HALF OF IT. `CompetitorWriteApi`
       declared fourteen constants, which was the largest number on this list and the first
       where all three categories appear at once: five that were not refusals
       (`NOT_A_REASON`), six that are refusals of an act with no screen yet
       (`NOT_YET_ON_ANY_SCREEN`), and the three the administration's screen of members
       answers. It declares TWELVE since 18.10.2026: the two that left were the replacement
       name of a deleted woman and the letter `M`, neither a refusal, when the message to the
       other half of a pair stopped carrying a replacement name (see `NOT_A_REASON`).

       AND THE THREE IT ANSWERS ARE WHOLE SERBIAN SENTENCES RATHER THAN CODES, which changes
       nothing here and is worth saying because it looks like it should. This gate is over
       the NAMES a route declares and over whether a screen claims each one; what those
       names LOOK like is not its question. `WHEN_DELETING_A_MEMBER` explains why the server
       answers prose here where every other route answers a code, and why the screen maps it
       rather than letting `ServerSaid` print it. */
    ['CompetitorWriteApi.java', [WHEN_DELETING_A_MEMBER], 12],
    /* THE TENTH, ADDED 28.09.2026 WITH THE SCREEN THAT ACTIVATES A MEMBERSHIP. Nine constants
       and SEVEN reasons, which is the third file on this list where those two numbers differ;
       `NOT_A_REASON` above says which two are not refusals and why. The payments screen answers
       all seven.

       THE SCREEN CANNOT REACH ALL SEVEN AND ANSWERS THEM ANYWAY, which is the arrangement
       `WHEN_WRITING_A_PRICE` already keeps and gives the reason for: the screen is the floor and
       the route decides. One of the seven it could not predict even in principle -
       `nothingWouldComeOffTheBalance`, which the server settles on the PAIR of currencies while
       the screen is served one - and that is set out on `admin/activation.ts`.

       EIGHT CONSTANTS AND SIX REASONS since 18.10.2026. `thePaymentWasReversed` („Storno vraća
       čovek, van ovog ekrana.”) is deleted by the owner's decision of that day together with the
       state it was about (PDL P8, „Kad se osnov promeni iz „uplata” ili se uplata stornira, zapis o
       uplati se BRIŠE.”), on this door and on `PaymentApi`'s below, and V64 takes the state out of
       the schema. The two that are not refusals did not move. */
    ['MembershipWriteApi.java', [WHEN_ACTIVATING], 8],
    /* ADDED 25.10.2026 WITH THE BUTTON THAT LETS A MEMBER IN ON HIS OWN BALANCE (owner, 25.10.2026, PDL
       „Dugme „Aktiviraj članstvo" na „Mojoj članarini""): `POST /api/me/membership` had stood since
       26.09.2026 with no caller. Three constants and three reasons, each answered on „Moja članarina".
       FIVE SINCE 23.12.2026: the request says what he saw, so it can be incomplete, and what he saw can be a
       fee that has moved. */
    ['MyMembershipWriteApi.java', [WHEN_LETTING_MYSELF_IN], 5],
    /* THE ELEVENTH, ADDED 28.09.2026, AND IT IS HERE BECAUSE OF WHAT HAPPENED WITHOUT IT.
       `admin/activation.ts` carried two sentences saying `POST /api/payments` takes no amount and
       spends the balance by what a QR code promised. Both were true when written and both were
       overturned by `V42`; the contradiction arrived by a MERGE, so neither parent disagreed with
       itself and no round of review on either could see it. It was found by reading, which is the
       one thing that does not scale.

       WHAT THIS WOULD HAVE DONE INSTEAD: `theAmountIsNotMoney`, `theAmountIsNotKeptExactly`,
       `theMethodIsNotKnown`, `theReferenceIsNotShaped` and `theReferenceIsTaken` are five reasons
       this class declares that no screen answered, so the merge that brought them in would have
       gone red with the number in the message on the day it happened.

       TEN CONSTANTS AND TEN REASONS, which is the first file on this list where those two
       numbers agree, so it needs no entry in either table above. `METHODS` is a `Set<String>` and
       `A_REFERENCE` a `Pattern`, so neither is a `static final String` and neither has to be
       excused - the count is the floor that says so, and it moves if either ever becomes one.

       THE TENTH IS `theMembershipCostsNothing`, ADDED 28.09.2026, and it arrived through exactly
       the door this entry was written for. It is a BACKEND refusal, added by a branch that had no
       business on any screen - a price list free in both currencies is legal (PDL 20b) while
       `payment_amount_positive` (V16) will not take a payment of nought - and the screen would
       have gone on knowing nine names while the route could say ten. Section 21 of the project's
       own rules is the same shape the other way round: a backend branch DELETING a constant broke
       this very gate from the far side.

       AND FOUR OF THE TEN POINT AT THE SENTENCES `WHEN_ACTIVATING` ALREADY USES, which this gate
       is indifferent to and `activation.ts` gives the reason for: a refusal means the same thing
       whichever door refused it, and a second Serbian sentence for it would be a second place to
       change. What this gate asks is that every name be answered, not that every name have a
       sentence of its own.

       ELEVEN CONSTANTS AND ELEVEN REASONS since 10.10.2026, which is still a file where the two
       numbers agree. `theAmountIsNotWhole` is an amount with a fraction in it (PDL, ODLUKA
       02.10.2026, „Iznosi se unose kao celi brojevi", and POTVRĐENO 03.10.2026 for the amount of a
       payment as well). The field takes digits only (`AN_AMOUNT`), so the screen cannot send one,
       and it is answered anyway for the reason every unreachable name on this list is.

       TEN CONSTANTS AND TEN REASONS since 18.10.2026: `thePaymentWasReversed` went with the state
       it was about, the same day and for the same decision as on `MembershipWriteApi`'s line above,
       and the four sentences shared with `WHEN_ACTIVATING` became three.

       FOURTEEN SINCE 25.10.2026: a booking may name a line of a bank statement („Potvrdi", owner,
       25.10.2026), and the line can be unknown, settled, of another amount, or dinars for a member billed
       in euro. Answered on the screen „Takmičari”, the only screen that sends a line. */
    /* AND A PAYMENT WRITTEN OVER AN EXEMPTION in „Sve sezone” of that screen (`MemberMembershipApi`, PUT) is booked by
       the same booking and refused in these words, so its map is registered here as well. */
    /* FIFTEEN SINCE 19.12.2026: a payment that stands over a season the member left is refused, the way back being
       the reactivation on it (`thePaymentOfTheSeasonStands`). */
    /* SIXTEEN SINCE 20.12.2026: one transfer gives one surplus, and a second one out of the same line is refused
       (`theStatementLineHasGivenItsSurplus`, V126). */
    ['PaymentApi.java',
      [WHEN_BOOKING_A_PAYMENT, WHEN_PAYING_OVER_THE_EXEMPTION], 16],
    /* ADDED 19.10.2026 WITH THE OPTIONS ON THE MEMBER'S ROW (PDL P8, 18.10.2026): a season cancelled,
       or its basis changed. Four constants and four reasons, and three acts on one address, each with
       the map of what it can meet: `DELETE` cannot name a change, so `thisChangeIsNotOffered` is not on
       the cancellation's; a payment over the exemption meets the booking's reasons as well, and is on
       `PaymentApi`'s line above for those.

       A FOURTH ACT SINCE 20.10.2026 AND THE SAME FOUR CONSTANTS: the exemption granted on a row that
       holds no season on sale (`POST`), which can meet all four, so its map is registered here and the
       count does not move.

       FIVE SINCE THE BOXES NAMED THEIR SEASON (owner, 22.10.2026 and 24.11.2026): `theSeasonIsNotOffered`,
       which only `DELETE` and `POST` meet, since only they name a season. */
    /* THIRTEEN SINCE THE FOUR REASONS (owner, 19.12.2026): four refusals only a deactivation meets, and the four
       words of the reasons themselves, which `NOT_A_REASON` names. */
    ['MemberMembershipApi.java',
      [WHEN_CANCELLING, WHEN_CHANGING_TO_THE_EXEMPTION, WHEN_PAYING_OVER_THE_EXEMPTION,
        WHEN_GRANTING_AN_EXEMPTION], 13],
    /* ADDED 22.10.2026, AND ANSWERED SINCE 23.10.2026 BY THE CARD „PODACI" (`profile/TheMembersData.tsx`):
       the administration correcting a member's data. Seven constants and seven reasons; the sentences it
       shares with the member's own route are that route's constants (`MeWriteApi`), held by
       `member/myAccount.test.ts`, and not declared in this file. EIGHT SINCE 20.11.2026: the telephone of a
       member who asked to join the community on Viber is not emptied for him (owner, PDL P36). */
    ['MemberDataWriteApi.java', [WHEN_CORRECTING_A_MEMBER, SHARED_WITH_THE_MEMBERS_OWN], 8],
    /* ADDED 25.10.2026 WITH THE ENVELOPE ON THE MEMBER'S ROW (`admin/RosterWindows.tsx` since phase 5d): three constants, all
       three refusals of `POST /api/members/{memberNumber}/invitation`. The third arrives with a 503 and is
       said through the number as well (`admin/memberInvitation.ts`). */
    /* AND THE WINDOW BEFORE A LETTER OF THE COLUMN AKCIJE SINCE 21.12.2026 (phase 4 of „Takmičari”), which sends the
       last sending it showed and meets `aNewerOneWent`, named by `RosterLetterApi` and answered by the same map. */
    ['MemberInvitationApi.java', [WHEN_SENDING_AN_INVITATION, WHEN_SENDING_A_LETTER], 3],
    /* ADDED 21.12.2026 WITH THE COLUMN AKCIJE (phase 4 of „Takmičari”): a new link, the reset and the reminder, refused
       when the row no longer offers the letter, when a newer one went, or when the relay did not take it (a 503, said
       through the number as well). Two constants of its own: the third word is `MemberInvitationApi`'s, read from there. */
    ['RosterLetterApi.java', [WHEN_SENDING_A_LETTER], 2],
    /* ADDED 27.12.2026 WITH THE BOX „MAJICA” OF THE SCREEN „TAKMIČARI” (V140): not a member of that season, and a request
       that says no season or no answer. AND ITS ORDER SINCE 28.12.2026 (V159): a shirt he has stays ordered, and an order
       whose count is not the list any more. */
    ['RosterShirtApi.java', [WHEN_GIVING_A_SHIRT], 4],
    /* ADDED 27.12.2026 WITH THE WINDOW „BELEŠKE” (V146): no text, too long, moved on since it was read, and gone. */
    ['CompetitorNotesApi.java', [WHEN_SAVING_A_NOTE, WHEN_DELETING_A_NOTE], 4],
    /* ADDED 28.09.2026 WITH THE SCREEN THAT ANSWERS A SERVED INVITATION INTO A RACING PAIR.
       Seven constants, and the count splits three ways: three are not refusals at all
       (`NOT_A_REASON` above), two are real refusals of the act that ASKS rather than answers
       and have no screen yet (`NOT_YET_ON_ANY_SCREEN` above), and the remaining two are the
       whole of what `PUT /api/pairs/{id}` can actually name - `theFormIsNotComplete` for a
       body naming neither „Prihvati" nor „Odbij", `thePairWouldNotBeMixed` for the two turning
       out to be the same sex by the time the answer is read again. Both read straight off
       `PairWriteApi.answer` and `settle`; `A_QUESTION_ALREADY_STANDS` and `A_PAIR_ALREADY_HOLDS`
       are `ask`'s, eleven lines above `settle` in the same file, and this route never reaches
       them. `member/pairWrites.ts`'s own comment on `WHEN_ANSWERING_A_PAIR_INVITE` names this
       same split and says why the other five are not here; this entry is that decision taken.

       EIGHT CONSTANTS SINCE 28.09.2026, THE SAME DAY AND THE SAME INCREMENT AS THE SCREEN ON
       THIS LINE. `ask` now writes the invitation itself into the recipient's inbox
       (`pair_invite_id`, the shape `TeamJoiningWriteApi.inviting` already holds for a team),
       and the sentence it writes needs a subject: `THE_PAIR_INVITATION`, the same shape as
       `THE_PAIR_IS_BROKEN` and filed beside it in `NOT_A_REASON` above for the same reason - a
       message the class WRITES, never one it REFUSES with. This route is still `answer` and
       `settle`, exactly as before; the new constant belongs to `ask`, and neither of the two
       doors this route actually opens gained or lost a reason.

       A SECOND DICTIONARY ON THIS FILE SINCE 10.10.2026 (P2), when „Pozovi u trkački par" began
       to send `POST /api/pairs`: the two names that waited in `NOT_YET_ON_ANY_SCREEN` have a
       screen, and `WHEN_INVITING_INTO_A_PAIR` answers all four that route names. Two of them are
       also answered on the line's first dictionary, as on `TeamJoiningWriteApi`'s line below,
       because the two doors refuse with the same two words; the count stays at eight, since no
       constant was added or taken away. */
    /* THREE MAPS SINCE 06.11.2026, AS `TeamWriteApi.java` BELOW HAS TWO, and the third is EMPTY ON PURPOSE:
       `DELETE /api/pairs/{id}` (`PairWriteApi.end`) names no reason, only a 404 that stands for four
       causes, so its map (`WHEN_BREAKING_A_PAIR`, which the line "Raskini" hands to `ServerSaid`) is
       where a sentence goes the day it does. Registered here so that day makes this floor fail on a name
       nobody answers rather than on the count alone; the count of eight does not move.

       SEVEN SINCE 12.11.2026: `THE_LEAGUE` became `Postman.THE_LEAGUE`, a name rather than a
       literal, so the file stopped declaring the league's name itself (PR 714, the sender's name
       on mail). No reason was added or taken away. */
    ['PairWriteApi.java', [WHEN_ANSWERING_A_PAIR_INVITE, WHEN_INVITING_INTO_A_PAIR, WHEN_BREAKING_A_PAIR], 7],
    /* ADDED 28.09.2026 WITH THE SCREEN THAT ANSWERS A SERVED INVITATION INTO A TEAM, and it
       is this list's twin of the line above it in every way but one. Six constants splitting
       three ways: one is not a refusal at all (a subject line, `NOT_A_REASON`), two are real
       refusals of the two POST routes of the same class, which no screen sent until 10.10.2026
       (see the last paragraph of this note), and the remaining three are the whole of what
       `PUT /api/teams/{id}/invitations/{invitation}` can name - `theFormIsNotComplete`,
       `theWindowIsShut` and `heIsAlreadyInATeam`, all three read straight off
       `TeamJoiningWriteApi.answer` and `answering`.

       AND THE ONE WAY IT IS NOT A TWIN: TWO OF ITS THREE POINT AT SENTENCES THE SCREEN ALSO
       DRAWS BEFORE ANYTHING IS SENT. `theWindowIsShut` is `teams.inviteWaits` and
       `heIsAlreadyInATeam` is `teams.inviteOvertakenUnnamed`, and both of those stand where
       „Prihvati" would have been, decided from `GET /api/me/applications` at the moment of
       drawing (PDL, 06.09.2026: „pravo na odgovor se računa u trenutku iscrtavanja"). The
       same two facts are therefore answered twice over, once by each door, because either
       can change between the drawing and the press. This gate is indifferent to that and
       `member/teamWrites.ts` gives the reason it is right: a refusal means the same thing
       whichever door refused it, which is the arrangement `WHEN_ACTIVATING` and
       `WHEN_BOOKING_A_PAYMENT` already share four sentences by. What is asked here is that
       every name be answered, not that every name have a sentence of its own.

       A SECOND DICTIONARY ON THIS FILE SINCE 29.09.2026, when the team's own queue went to
       the server (`pages/joiningThisTeam.ts`). It is the second act of this class to get a screen,
       and the split is `TeamWriteApi`'s above: `PUT .../invitations/{invitation}` is answered
       by the member who was invited, `PUT .../applications/{application}` by the team that
       was asked, and the two are two screens. Folded into one dictionary they would still
       have passed this gate, and a reader of it would have had to work out which of its names
       can reach which screen.

       BOTH OF THE SECOND ONE'S NAMES ARE ALREADY ANSWERED BY THE FIRST, so the union does not
       widen and this line's six does not move - and that is exactly why it is added rather
       than left out. Without it the new map is held by nothing, and a key invented in it, or
       left behind after the server dropped a reason, would fail no case at all: the second
       case below reads the keys of every dictionary on this table and of no other.

       THE OTHER VERB THAT SCREEN SENDS CARRIES NO DICTIONARY AT ALL, and that is not an
       omission. `DELETE .../invitations/{invitation}` answers 204 or an empty 404 and names
       nothing, so an entry for it would claim a refusal this route cannot make; the screen
       hands `ServerSaid` an empty table there, which draws the number out loud.

       TWO MORE SINCE 10.10.2026 (T5), ONE FOR EACH POST ROUTE OF THE CLASS, which no screen
       sent until that day and which `NOT_YET_ON_ANY_SCREEN` excused until then.
       `WHEN_APPLYING_TO_A_TEAM` is `POST .../applications`, sent from the team's page, and its
       one name, `aQuestionAlreadyStands`, is the only reason `apply` gives. `WHEN_INVITING_INTO_A_TEAM`
       is `POST .../invitations`, sent from a profile, and its four are the four `invite` can
       give; three of them are names `WHEN_ANSWERING_A_TEAM_INVITE` also answers, each in words
       about the other end of the same question. So the six of this line still does not move,
       and both maps are added for the reason given above for the second one: a map on no line
       of this table is held by nothing. `DELETE .../applications/{application}` carries none,
       for the reason `DELETE .../invitations/{invitation}` carries none. */
    [
      'TeamJoiningWriteApi.java',
      [
        WHEN_ANSWERING_A_TEAM_INVITE,
        /* The two maps in the woman's word (PDL P18, 18.10.2026), added so that a key spelled
           wrong in either is read against both dictionaries like every other: a map on no line
           of this table is held by nothing. Their names are the maps' above, so the six does
           not move. */
        WHEN_A_WOMAN_ANSWERS_A_TEAM_INVITE,
        WHEN_DECIDING_AN_APPLICATION,
        WHEN_APPLYING_TO_A_TEAM,
        WHEN_A_WOMAN_APPLIES_TO_A_TEAM,
        WHEN_INVITING_INTO_A_TEAM,
        WHEN_INVITING_A_WOMAN_INTO_A_TEAM,
      ],
      /* SEVEN SINCE 31.10.2026: `THE_SEASON_IS_NOT_PAID`, the one reason of the class that two of
         its routes give, `POST .../applications` and the "Prihvati" of `PUT .../invitations/..`
         (PDL, ODLUKA 30.10.2026). Both dictionaries carry it, under the one key, because it is one
         sentence on every screen that meets it. */
      7,
    ],
    /* ADDED 28.09.2026 WITH THE SCREEN THAT WRITES ONE MEMBER'S NOTE TO ANOTHER,
       `event/GoingToEvent.tsx`. Two constants, both real refusals of
       `POST /api/inbox`, and neither exempt: there is nothing in this class that is
       not a reason.

       AND IT IS THE FIRST ENTRY HERE WHOSE TWO NAMES BOTH GET A SENTENCE OF THEIR
       OWN, which the four lines above it deliberately do not. `WHEN_WRITING_TO_A_MEMBER`
       carries the measurement: the route's `theFormIsNotComplete` answers a blank
       ADDRESSEE or a blank TITLE and never a blank text, so the sentence the screen
       already draws for an empty box („Napiši poruku...") would be the nearest one
       rather than the true one. What this gate asks is unchanged either way - that
       every name be answered - and the choice between borrowing a sentence and
       writing one is the screen's, not this file's. */
    ['InboxWriteApi.java', [WHEN_WRITING_TO_A_MEMBER], 2],
    /* ADDED 03.10.2026 WITH THE SWITCH ON AN EVENT'S PAGE GOING TO THE SERVER (b212). One
       constant, a real refusal of `PUT` and `DELETE /api/attendance/{id}`, and reachable from
       the screen: the page offers the switch by its day, which is Belgrade's since 20.10.2026
       as the server's is, so the two disagree about yesterday's event only for a tab left open
       across midnight (`WHEN_SAYING_YOU_ARE_GOING` gives the arithmetic). */
    ['AttendanceWriteApi.java', [WHEN_SAYING_YOU_ARE_GOING], 1],
    /* The two the calendar writes through, added 28.09.2026 when `admin/AdminEvents.tsx`
       and `event/EventActions.tsx` stopped writing into the session and began to send.
       Eleven and twelve, and four names appear in both under two different keys: the
       route answers one word, and what it means to the reader depends on whether he was
       saving an event or one of its mornings. The race's thirteenth arrived 10.10.2026 with
       the owner's answer that a race carrying an approved result keeps its kind (PDL P4). */
    /* Twelve since 14.11.2026: `aKindWithResultsDoesNotChange`, an event with a result does not change between a
       scored and an unscored race (PDL, „Ostale discipline kao lična evidencija"), answered on the event form.
       Thirteen the same day with `anUnscoredRaceIsNotInALeague`, the same change refused while a race of the event
       counts in a league. Twelve again since the owner's choice of 09.12.2026 (PDL, „Događaj koji postaje
       nebodovana trka: izmena prolazi bez prepreke, a njegove trke same izlaze iz lige”): that change is no longer
       refused. `aKindWithResultsDoesNotChange` is answered on the event form, so it does not stand in
       `NOT_YET_ON_ANY_SCREEN`. */
    ['EventWriteApi.java', [WHEN_WRITING_AN_EVENT], 14],
    /* The course of a race (27.12.2026): what is wrong with a file is said by `CourseFile` in the words of `NotACourse`, and
       three of the five words of the route itself are warnings on a course that was taken. */
    ['CourseWriteApi.java', [WHEN_SENDING_A_COURSE], 5],
    /* Fifteen since 23.11.2026: `theRaceWouldMakeARunImpossible`, a race whose new figures would count a run at it
       over 999,99 points (PDL P4, 10.10.2026, „Nikad broj bodova nece biti veci nego trocifren uz jos dve decimale"). */
    ['RaceWriteApi.java', [WHEN_WRITING_A_RACE], 17],
    /* THE LEAGUE'S OWN ENTRY OF RESULTS FROM THE EVENT PAGE, added 19.10.2026 with the screen that
       meets it (`event/EnterResults.tsx`, PDL P9, 18.10.2026). Eight constants and six reasons then, ten reasons now; the two
       that are not are in `NOT_A_REASON`. The route also answers with three words it borrows by name
       from `CompetitorWriteApi` and `ResultWriteApi` (the empty save, the save of too many rows, the run
       that is not whole), which the screen answers too and which are counted on those files' lines.
       Twelve since 19.10.2026: the four of the moderator's own screen, „Unos rezultata za događaj”
       (`EnterForAnEvent`), whose words the owner approved that day. The thirteenth arrived 20.10.2026
       with the owner's answer that a race of New Year's Eve may go on an event of the new year before
       ten on 1 January (PDL P9, 20.10.2026), which can move that event onto an address another event
       holds (`theEventWouldMoveOntoAnother`, the sentence the approval of a run has for the same move).
       Twelve again since 21.10.2026: the fourth of the screen's own, a day before the league
       (`theDayIsBeforeTheLeague`), went with the owner's decision that the screen takes any year up to
       today (PDL P9, 21.10.2026). Thirteen since 22.10.2026: a new race on an event of the calendar whose
       day is not in that event's year (`theDayIsNotInTheEventsYear`, PDL „Ekran 7b: dan trke mora biti u
       godini izabranog događaja”), which until then was answered as a form not filled in. Fourteen since
       06.11.2026: `anEventStillAheadWouldMoveIntoTheYearJustEnded`, the one thing the owner's answer of
       06.11.2026 takes back of the morning of 1 January (PDL P9, „server odbija trku iz stare godine na
       događaju koji još predstoji”); `RaceWriteApi` has the same one, its fourteenth.
       (07.11.2026: `theEventWouldMoveOntoAnother` stays, since an event with no race moves forward into the
       next year's address when its first race is entered; the review of PR 700 found it.) Fifteen since
       15.11.2026: `theEventIsOfAnotherKind`, a new event typed that the calendar already has, of the other kind
       than the one chosen beside it (PDL, 15.11.2026, the kind of a new event is the one the league chooses).
       Sixteen since 23.11.2026: `theRunIsImpossible`, a row or the pencil at figures worth more than 999,99
       points (PDL P4, 10.10.2026), declared again here rather than borrowed from `ResultWriteApi`.
       Nine since 23.12.2026: the seven of the save that named an event and a race of its own went with that route,
       which no screen called since phase 4 of „Događaji”. */
    ['ResultsByTheLeagueApi.java', [THE_LEAGUE_ENTERING], 8],
    /* ADDED 25.10.2026 WITH THE BANK STATEMENT ON THE PAYMENTS SCREEN (PDL 24.10.2026). Seven constants:
       four refusals, answered by the statement box, and the three states of a line in `NOT_A_REASON`. */
    /* NINE SINCE 25.10.2026: „Nije članarina" names one refusal of its own, and a fourth state. */
    /* SEVENTEEN SINCE 20.12.2026 (phase 3): three refusals of the new routes (a line not his to unbind, a man not
       exempt for the credit, a group of nothing), the state `credited`, the three outcomes of the group besides
       `booked`, and the fragment of SQL of a settled line; the routes also answer with `PaymentApi`'s words for a line,
       which `WHEN_CREDITING` answers. */
    [
      'StatementApi.java',
      [WHEN_TAKING_A_STATEMENT, WHEN_SETTING_A_LINE_ASIDE, WHEN_CONFIRMING_THE_GROUP, WHEN_UNBINDING, WHEN_CREDITING],
      17,
    ],
  ]

  /** What a file declares that really is a refusal AND has a screen today, which is every
   *  constant bar the ones named in the two tables above. */
  function refusalsIn(file: string): string[] {
    const exempt = [...(NOT_A_REASON[file] ?? []), ...(NOT_YET_ON_ANY_SCREEN[file] ?? [])]

    return reasonsIn(file).filter((one) => !exempt.includes(one))
  }

  it.each(routes)('are all answered on the screen that meets %s', (file, screens, howMany) => {
    /* THE COUNT IS OVER EVERY CONSTANT AND NOT OVER THE REFUSALS, which is what makes
       `NOT_A_REASON` a list with a floor rather than a list: a constant added to one of
       these classes moves this number whether or not it is a reason, so it cannot be
       exempted by accident - only by somebody writing it down. */
    expect(reasonsIn(file), `${file} names no reason at all, so this measures nothing`).toHaveLength(
      howMany,
    )
    expect(
      [...refusalsIn(file), ...borrowedRefusalsIn(file)].filter(
        (reason) => !screens.some((screen) => Object.hasOwn(screen, reason)),
      ),
    ).toEqual([])
  })

  /**
   * THE REASONS A ROUTE ANSWERS BY NAMING ANOTHER CLASS'S CONSTANT, asked of its screen like its own since PR
   * 916 (PENDING, „Pod u drugom smeru”). The case above read only what the file declares, so
   * `theGroupIsEmpty`, which `ResultsByTheLeagueApi` answers as `CompetitorWriteApi.THE_GROUP_IS_EMPTY`,
   * could be taken out of `event/leagueResultWrites.ts` and every case stayed green. What the owner excuses
   * as `NOT_A_REASON` is excused here too, and nothing it lists in `NOT_YET_ON_ANY_SCREEN` is: that table
   * waits for the OWNER's screen, and the borrowing route's screen is already here.
   *
   * <p><b>Every name, since PR 918 (the review's medium finding), and the boundary that stood here was
   * measured to leave a hole.</b> It asked only names whose owner is a file of this table, because the code
   * of a route names plenty of constants that are not reasons (`SessionCookie.NAME`,
   * `CompetitorApi.OVER_THE_MEMBERS`, a fragment of SQL in `AttendanceApi`). That left
   * `MeWriteApi.A_FIELD_IS_TOO_LONG` in `MemberDataWriteApi` and `ResultWriteApi.THE_RACE_HAS_NOT_BEEN_RUN`
   * in `ResultsByTheLeagueApi` unasked: each could be taken out of its dictionary with every case green.
   * Now every borrowed name is a reason unless somebody has written down that it is not, once, with why:
   * `NOT_A_REASON` for a class on the table, `NOT_A_REASON_OF_A_CLASS_NOT_ON_THE_TABLE` for any other. The
   * direction it errs in is a red gate that asks for a decision, never a quiet pass.
   */
  function borrowedRefusalsIn(file: string): string[] {
    const java = readFileSync(join(WEB, file), 'utf-8')

    return [...borrowedIn(java), ...borrowedThroughCollaboratorsIn(file, java)]
      .filter(([owner, value]) => !(NOT_A_REASON[owner] ?? []).includes(value))
      .filter(([owner, value]) => !(NOT_A_REASON_OF_A_CLASS_NOT_ON_THE_TABLE[owner] ?? []).includes(value))
      .map(([, value]) => value)
  }

  it('and a reason a route borrows by name is asked of its screen as well', () => {
    expect(borrowedRefusalsIn('ResultsByTheLeagueApi.java'), 'the borrowed name is not read').toContain(
      'theGroupIsEmpty',
    )
    expect(borrowedRefusalsIn('CompetitorWriteApi.java'), 'a subject line the owner excuses is a reason').not.toContain(
      'Trkački par je raskinut',
    )
    /* The two of PR 918, whose owners are not on the table: a real reason is asked wherever it is borrowed from,
       and what is not a reason of such a class is excused by name and not by the class being absent. */
    expect(borrowedRefusalsIn('MemberDataWriteApi.java'), 'a reason of a class not on the table').toContain(
      'aFieldIsTooLong',
    )
    expect(borrowedRefusalsIn('ResultsByTheLeagueApi.java'), 'a reason of a class not on the table').toContain(
      'theRaceHasNotBeenRun',
    )
    expect(borrowedRefusalsIn('CompetitorWriteApi.java'), 'a right is no reason').not.toContain(
      'entity:members',
    )
    expect(borrowedRefusalsIn('StatementApi.java'), 'a state of a line is no reason').not.toContain('noReference')
  })

  it('and a route answers what its collaborator says only while the code of the route asks it', () => {
    /* The two keys of the town (`MeWriteApi`'s words, named in `TownNamed.java` and in no line of
       `MemberDataWriteApi.java`) are answered by that route through `towns.named(`. The control is the
       route as it stands; then the call renamed, and then the call said in a comment only, which is words
       and not a call: both take the keys off what the route answers, and a screen that still claims them
       fails the case below with the keys in the message. */
    const route = readFileSync(join(WEB, 'MemberDataWriteApi.java'), 'utf-8')
    const towns = ['theTownIsNotSaidOnce', 'theTownIsNotKnown']

    expect(answerableIn('MemberDataWriteApi.java', route)).toEqual(expect.arrayContaining(towns))
    expect(borrowedRefusalsIn('MemberDataWriteApi.java')).toEqual(expect.arrayContaining(towns))

    for (const stopped of [route.replaceAll('towns.named(', 'towns.other('), route.replaceAll('towns.named(', '// towns.named(')]) {
      const still = answerableIn('MemberDataWriteApi.java', stopped)

      expect(still).not.toContain(towns[0])
      expect(still).not.toContain(towns[1])
      expect(still, 'the rest of what the route answers is untouched').toContain('aFieldIsTooLong')
    }
  })

  it('and a name of another class that stands only in a comment answers nothing', () => {
    /* The mutation of SREDNJI 1, PR 916: a key left on the screen of `EventWriteApi`, with the borrowed name
       written above a line of the route rather than in it. The second half is the control, the same name as
       code, which the route then does answer; and the third is the string that holds `//`, which a reading
       by lines would take for a comment and lose the code after it. */
    const event = readFileSync(join(WEB, 'EventWriteApi.java'), 'utf-8')
    const leftBehind = { ...WHEN_WRITING_AN_EVENT, theSeasonIsFrozen: 'left behind' }
    const withAdded = (line: string) => (file: string) =>
      file === 'EventWriteApi.java' ? answerableIn(file, `${event}\n${line}\n`) : answerableBy(file)
    const claimed = (line: string) =>
      claimedBeyondTheirRoutes([['EventWriteApi.java', [leftBehind], 14]], withAdded(line))

    expect(claimed('// LeagueWriteApi.THE_SEASON_IS_FROZEN')).toEqual(['EventWriteApi.java: theSeasonIsFrozen'])
    expect(claimed('/** {@link LeagueWriteApi#x} LeagueWriteApi.THE_SEASON_IS_FROZEN */')).toEqual([
      'EventWriteApi.java: theSeasonIsFrozen',
    ])
    expect(claimed('String a = LeagueWriteApi.THE_SEASON_IS_FROZEN;')).toEqual([])
    expect(claimed('String a = "https://x"; String b = LeagueWriteApi.THE_SEASON_IS_FROZEN;')).toEqual([])
    expect(claimed('char a = \'"\'; String b = LeagueWriteApi.THE_SEASON_IS_FROZEN;')).toEqual([])
    expect(claimed('String a = "// LeagueWriteApi.THE_SEASON_IS_FROZEN";')).toEqual([
      'EventWriteApi.java: theSeasonIsFrozen',
    ])
  })

  it('and the screens claim no reason their route cannot answer', () => {
    /* The other direction, and it is not decoration: a key left behind by a reason the
       server dropped is a sentence in the dictionary that nothing can ever draw, and
       the next reader has no way to tell it from one that is live. */
    expect(claimedBeyondTheirRoutes(routes)).toEqual([])
  })

  it('and that is asked of each screen against its own routes, not against every route there is', () => {
    /* The case that holds the shape above (PR 908, the author's own finding): a key the
       route of its screen dropped, while another route still declares it, is the very key
       the case above exists for, and a union of every route's reasons let it stay. */
    const leftBehind = { ...WHEN_WRITING_AN_EVENT, anUnscoredRaceIsNotInALeague: 'left behind' }

    expect(reasonsIn('LeagueWriteApi.java'), 'the other route no longer declares it').toContain(
      'anUnscoredRaceIsNotInALeague',
    )
    expect(
      claimedBeyondTheirRoutes([
        ['EventWriteApi.java', [leftBehind], 14],
        ['LeagueWriteApi.java', [WHEN_WRITING_A_LEAGUE, WHEN_MODERATING_LEAGUE_RACES], 12],
      ]),
    ).toEqual(['EventWriteApi.java: anUnscoredRaceIsNotInALeague'])
  })

  /**
   * EVERY EXEMPTION IS LOAD-BEARING, and this is the floor that makes `NOT_A_REASON` a list
   * with a bottom rather than a list.
   *
   * <p><b>Found by a mutation before any review saw it, on 26.09.2026.</b> The first draft of
   * this file held two things about an exemption: that the constant is one the class really
   * declares, and that the count beside it covers every constant whether exempt or not. Both
   * are true and neither is enough - adding a REAL reason to the list
   * (`theFormIsNotComplete`) satisfied the first, moved neither count, and quietly took that
   * reason out of the gate. A screen could then drop its sentence and nothing would say so.
   *
   * <p><b>What is asked instead is what an exemption is FOR.</b> The only constant that needs
   * one is a constant that would otherwise fail the case above: one no screen answers, because
   * it is not a refusal at all. So a name here whose reason IS answered on a screen is an
   * exemption doing nothing, and it is refused - which is exactly the mutation, and it is the
   * whole class of that mutation rather than that one name.
   *
   * <p><b>And it is a question about one lookup, not about following a value.</b> „Does any
   * screen that meets this file claim this name" is read off the dictionaries; it needs no
   * Java parsed and nothing traced from a constant to the place it is answered with, which is
   * the shape `CLAUDE.md` says has no bottom.
   */
  it('excuses only a constant that no screen answers, and none that any screen does', () => {
    for (const [file, exempt] of Object.entries(NOT_A_REASON)) {
      const declared = reasonsIn(file)
      const screens = must(
        routes.find(([named]) => named === file),
        `${file} is excused from a gate it is not on`,
      )[1]

      /* A name left here after the server renamed or dropped it is an exemption standing for
         a string that does not exist, and it would silently excuse the next constant spelt
         the same way. */
      expect(exempt.filter((one) => !declared.includes(one)), `${file}: not declared`).toEqual([])

      /* And the half the mutation found: an exemption for something a screen does answer is
         an exemption that hides a live reason. */
      expect(
        exempt.filter((one) => screens.some((screen) => Object.hasOwn(screen, one))),
        `${file}: answered on a screen, so it is a reason and may not be excused`,
      ).toEqual([])
    }

    /* And that the walk above walked something: an empty table would satisfy every line
       of it. */
    expect(Object.keys(NOT_A_REASON)).not.toEqual([])
  })

  /**
   * THE FLOOR UNDER THE TABLE OF WHAT A ROUTE BORROWS AND IS NOT A REFUSAL, in the three directions an
   * exemption can go wrong: it stands for a name no route borrows any more (the constant was renamed or
   * dropped, or the route stopped naming it), it excuses a name a screen of the borrowing route does answer
   * (a live reason hidden), or it names a class that is on the table, which has `NOT_A_REASON` for it.
   */
  it('excuses a borrowed name only while some route borrows it, and no screen of that route answers it', () => {
    const everyBorrowing = routes.map(([file, screens]) => ({
      screens,
      borrowed: borrowedIn(readFileSync(join(WEB, file), 'utf-8')),
    }))

    for (const [owner, values] of Object.entries(NOT_A_REASON_OF_A_CLASS_NOT_ON_THE_TABLE)) {
      expect(
        routes.some(([named]) => named === owner),
        `${owner} is on the table, so its constants are excused by NOT_A_REASON`,
      ).toBe(false)

      for (const value of values) {
        const borrowing = everyBorrowing.filter((one) =>
          one.borrowed.some(([named, said]) => named === owner && said === value),
        )

        expect(borrowing.length, `${owner}: ${value} is borrowed by no route, so nothing is excused`).toBeGreaterThan(0)
        expect(
          borrowing.filter((one) => one.screens.some((screen) => Object.hasOwn(screen, value))),
          `${owner}: ${value} is answered on a screen, so it is a reason and may not be excused`,
        ).toEqual([])
      }
    }

    expect(Object.keys(NOT_A_REASON_OF_A_CLASS_NOT_ON_THE_TABLE)).not.toEqual([])
  })

  /**
   * AND THE SAME FLOOR UNDER THE OTHER TABLE, which is the one that has to expire.
   *
   * <p>The second expectation is the whole point of it. A reason waiting here for a screen
   * that does not exist is honest; the same reason still waiting once a screen DOES answer
   * it is an excuse standing over a live sentence, and nothing else would notice, because
   * `refusalsIn` filters it out before the gate above ever sees it. So the day the group
   * entry screen names its six in a dictionary, this fails and somebody deletes the entry.
   */
  it('excuses only a reason no screen answers yet, and lets none of them outlive its screen', () => {
    for (const [file, waiting] of Object.entries(NOT_YET_ON_ANY_SCREEN)) {
      const declared = reasonsIn(file)
      const screens = must(
        routes.find(([named]) => named === file),
        `${file} is excused from a gate it is not on`,
      )[1]

      expect(waiting.filter((one) => !declared.includes(one)), `${file}: not declared`).toEqual([])

      expect(
        waiting.filter((one) => screens.some((screen) => Object.hasOwn(screen, one))),
        `${file}: a screen answers this now, so it may no longer wait for one`,
      ).toEqual([])
    }

    /* The two tables say different things about the same kind of constant, so a name in
       both is one of them being wrong and there is no telling which. */
    for (const [file, waiting] of Object.entries(NOT_YET_ON_ANY_SCREEN)) {
      expect(
        waiting.filter((one) => (NOT_A_REASON[file] ?? []).includes(one)),
        `${file}: called both "not a reason" and "a reason with no screen"`,
      ).toEqual([])
    }

    expect(Object.keys(NOT_YET_ON_ANY_SCREEN)).not.toEqual([])
  })

})
