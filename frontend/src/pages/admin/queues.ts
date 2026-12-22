import { ADMIN_SYMBOL, type AdminSymbol } from '../../app/adminSymbol'
import type { Decisions } from '../../session/context'
import { waitingIn } from './pending'
import { PENDING_QUEUE_IDS, type ItemKind, type PendingItem, type PendingQueueId } from '../../data/types'

/* "Red za proveru" was one queue for results. It is now one story, because a
 * moderator approves a great deal more than results, and every one of these
 * comes from a decision that was already written down (PDL P28a).
 *
 * All five have a screen, and every screen asks the same first question: is this
 * good enough to publish. Saying yes never asks the moderator for anything. What
 * the other answer is differs from queue to queue, and it is stated here rather
 * than on the screens, because it is a fact about the queue and not about the
 * screen that serves it.
 */

/**
 * The moderator's second decision on a queue, and therefore what the first one is
 * called as well.
 *
 * Three answers rather than a yes or a no. It used to be one boolean, "does
 * refusing ask why", and the three exceptions the owner settled on 30.07.2026
 * (PDL P22) are three different things rather than degrees of the same one:
 *
 * - `sendBack`: approve, or hand the work back with a reason. Three of the five.
 *   A member who is refused with no reason writes back to ask, so the reason is
 *   the cheaper of the two paths rather than politeness.
 * - `instruct`: approve, or hand the picture back with a reason. A picture is the
 *   one thing asked for in words precise enough to work from. It is called a
 *   reason like everywhere else and written into the same box; what differs is
 *   that the queue asks for one somebody can act on, which is what the empty
 *   field says (SendBack). Both sorts on that queue reach the inbox of whoever
 *   sent them in, each under its own heading (`returned`).
 * - `delete`: accept, or delete on the spot. No reason is asked for, and nothing
 *   at all is sent to the member. A comment is not work to be improved: it goes
 *   out onto the portal or it does not, and a moderator reads them by the dozen.
 *   The word matters as much as the click. "Refused" suggests a refused comment
 *   is being kept somewhere and could be brought back, and none is.
 *
 * There were four. `editAndPublish` was the biography: the moderator adjusted
 * the text as they saw fit and published what they left, with no second
 * decision and nothing going back. The owner withdrew that on 06.08.2026 and
 * confirmed it on 11.08.2026 (PDL P22): „Sve što se odbije vraća se članu", uz
 * obavezan razlog, i član sme da pošalje ponovo. A biography is the words a
 * member wrote about themselves, and a moderator rewriting them and publishing
 * the result puts somebody else`s sentences on their profile under their name.
 * So it is `sendBack` like the other four, and the exception is the comment,
 * which is deleted rather than returned.
 */
export type QueueOutcome = 'sendBack' | 'instruct' | 'delete'

/**
 * Which five there are: the queues `/api/verification` answers for (pending.ts), named in
 * one list in `data/types.ts` and not again here, so a queue added there and forgotten
 * here is a compilation error rather than a screen that quietly serves nothing.
 *
 * It was that list and the results until R1 of the results flows, because a result
 * waited in the browser's session rather than in the answer; the results are in the
 * answer now, and the list names them.
 */
export type QueueId = PendingQueueId

export type Queue = {
  id: QueueId
  labelKey: string
  sourceKey: string
  path: string
  /** Its drawing in the strip beside administration (PDL P21, O10, 28.11.2026), asked of every queue
   *  so that a sixth cannot arrive in the strip without one. */
  symbol: AdminSymbol
  /** What happens to an item here that is not approved as it stands. Stated on
   *  every queue rather than defaulted, so a ninth arrives having answered the
   *  question instead of inheriting somebody else's answer. */
  outcome: QueueOutcome
  /**
   * The heading a refusal on this queue reaches the member under, or nothing
   * where nothing is sent.
   *
   * Owner, 15.08.2026: „Poruka ide sa svih redova." Until then a refusal wrote
   * to the member on the racing profile alone, so on the other five a moderator
   * wrote a reason nobody would ever read, and the screen had to say so.
   *
   * On the queue rather than in a table somewhere, for the same reason as
   * `outcome`: a queue added later answers the question instead of inheriting
   * somebody else's answer. The racing profile names none here, because it holds
   * two sorts and answers per item (`returned`).
   */
  returnedKey?: string
}

const ADDRESS = 'administracija/verifikacija'

/**
 * The five, each under its own id, so a screen can be handed the queue it
 * serves instead of looking it up and then proving it found something.
 *
 * Written down as the record and not as a list, which is the way round it used
 * to be: the list was what was written and the record was made from it with
 * `Object.fromEntries`. That gives a record typed by "any string at all", so
 * `QUEUE.teams` was a queue that might not be there, and fourteen entries in the
 * route table, two screens and the counter each had to answer for a ninth id
 * that has never been written anywhere. This way every one of the five is there
 * because the type says which five there are, and nothing is proved twice.
 *
 * The type also ties the key to the id: `Queue & { id: K }` refuses an entry
 * filed under a name other than its own, which is the one mistake a record of
 * this shape invites and the one a list could not make.
 */
export const QUEUE: { [K in QueueId]: Queue & { id: K } } = {
  results: {
    id: 'results',
    symbol: ADMIN_SYMBOL.stopwatch,
    returnedKey: 'verification.resultReturned',
    labelKey: 'verification.results',
    sourceKey: 'verification.fromResults',
    path: `${ADDRESS}/rezultati`,
    outcome: 'sendBack',
  },
  /**
   * THE ONE ENTRY THAT IS NO LONGER A QUEUE, and it keeps its place here because a TAB is
   * still what it is: an address, a name and a right.
   *
   * <p><b>It has no `returnedKey` and no `outcome` that can be reached, and the absence is
   * the owner's decision of 27.09.2026 rather than a gap.</b> „Reda za verifikaciju uplate
   * NEMA i ne uvodi se. Nista se ne upisuje, nista ne trigeruje, nijedan clan nista ne
   * pritiska." Nobody sends anything in, so there is nothing to hand back and nobody to write
   * to: a heading for a returned submission would be the portal telling a member his
   * submission was refused about a submission he never made. `outcome` stays only because the
   * type requires every queue to answer the question rather than inherit somebody else's
   * answer, and the screen offers no control that reaches it.
   */
  payments: {
    id: 'payments',
    symbol: ADMIN_SYMBOL.wallet,
    labelKey: 'verification.payments',
    sourceKey: 'verification.fromPayments',
    path: `${ADDRESS}/uplate`,
    outcome: 'sendBack',
  },
  teams: {
    id: 'teams',
    symbol: ADMIN_SYMBOL.vestSpark,
    returnedKey: 'verification.teamReturned',
    labelKey: 'verification.teams',
    sourceKey: 'verification.fromTeams',
    path: `${ADDRESS}/timovi`,
    outcome: 'sendBack',
  },
  profiles: {
    id: 'profiles',
    symbol: ADMIN_SYMBOL.picture,
    labelKey: 'verification.profiles',
    sourceKey: 'verification.fromProfiles',
    path: `${ADDRESS}/trkacki-profil`,
    /* The one queue whose items are not all decided the same way, so this is
       never read: `outcomeFor` answers off the item before it ever reaches the
       queue. It stands because the type asks every queue for one, and a review
       measured what that costs: changed to `delete`, all 1901 tests passed,
       because nothing can reach it. What it says is therefore the same thing
       `outcomeFor` says for the sort that is not named, so the two cannot
       disagree in a way anybody would notice. */
    outcome: 'instruct',
  },
  comments: {
    id: 'comments',
    symbol: ADMIN_SYMBOL.speech,
    labelKey: 'verification.comments',
    sourceKey: 'verification.fromComments',
    path: `${ADDRESS}/komentari`,
    outcome: 'delete',
  },
}

/**
 * The same five as a list, in the order they are shown in.
 *
 * Built from the list of queues the answer holds rather than from the order the record
 * above happens to be written in. The record's order is not a decision anybody took: it is
 * whatever the keys were typed in, and `Object.values` follows it silently. This way the
 * order lives in one place (src/data/types.ts), beside the shape of the items themselves,
 * and the results come first there because they are the queue with the most in it and the
 * one a moderator opens daily.
 */
export const QUEUES: Queue[] = PENDING_QUEUE_IDS.map((id) => QUEUE[id])

/**
 * WHETHER A QUEUE STANDS AS A ROW OF THE STRIP BESIDE ADMINISTRATION, which is every queue but „Novi timovi" (the plan of
 * 20.12.2026, phase 3: what waited there waits in the view „Zahteva akciju" of the screen „Timovi", whose number is counted in
 * rows, `useTeamTableCount`). The one place the strip (`SectionNav`) and the number in the header (`app/Shell`) both read it,
 * so the header is the sum of the numbers the strip draws and the two cannot part (owner, 21.12.2026, PDL „ODLUKE
 * 21.12.2026 … Timovi faza 3 (PR 946)", (c): „Zaglavlje „Administracija N" je zbir brojeva koji stoje uz stavke trake").
 */
export function standsInTheStrip(queue: Queue): boolean {
  return queue.id !== QUEUE.teams.id
}

/**
 * WHETHER THE ROW OF A QUEUE CARRIES A NUMBER IN THE STRIP, which is every row that stands there but the three whose work a new
 * screen already counts: „Rezultati” (the reports, corrections and new races of the work list of „Događaji”), „Komentari” (the
 * comments that wait on its events) and „Trkački profil” (the biographies and photographs that wait, which are tasks of „Takmičari”).
 * The rows stay, to be clicked, and the number is the screen's alone (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3
 * (PR 946)", (e): „Dok stari ekrani stoje, stara stavka trake čiji posao već broji novi ekran (npr. „Komentari”, čije komentare
 * broji „Događaji”) gubi broj, a ostaje da se klikne; zaglavlje je zbir onoga što traka pokazuje, i svaka stavka se broji jednom.”,
 * and the derivation under it: „„Trkački profil” takođe gubi broj, jer njegove stavke (biografija i fotografija koje čekaju) broji
 * i „Takmičari”, pa bi se u zaglavlju brojale dvaput. „Uplate” zadržavaju broj dok se ne izmeri da ih „Takmičari” broje u celini.”).
 * „Uplate” keep theirs: measured 21.12.2026 that „Takmičari” do not count all of what „Uplate” count (see the report of the
 * half second, „pola-sekunde.md”). Read by the strip (`SectionNav`) and by the number in the header (`app/Shell`), so the header
 * is the sum of the numbers the strip draws and the two cannot part.
 *
 * @param eventsScreenCounts whether the reader may open the screen „Događaji”, which is whether it counts anything for him:
 *        a reader who may not (my derivation from the same decision, there is nobody else to count that work) keeps the
 *        numbers on the two rows, as he had them, and the screen adds nothing for him
 * @param rosterScreenCounts the same for the screen „Takmičari” and the row „Trkački profil”
 */
export function carriesANumberInTheStrip(queue: Queue, eventsScreenCounts: boolean, rosterScreenCounts: boolean): boolean {
  return (
    standsInTheStrip(queue) &&
    !(eventsScreenCounts && (queue.id === QUEUE.results.id || queue.id === QUEUE.comments.id)) &&
    !(rosterScreenCounts && queue.id === QUEUE.profiles.id)
  )
}

/**
 * Whether this item can be handed back at all.
 *
 * One queue asks for a reason the member is meant to act on, and there the
 * reason has somewhere to go: the inbox of whoever sent the picture in (PDL
 * P22). An item on that queue carrying no member number has nowhere, and an
 * empty recipient is not "nobody" in this portal, it is **everybody**: the inbox
 * shows a member what was written to them and what was written to the whole
 * league, and the league is the empty one (session/context.ts, Message.to).
 *
 * So a picture with no sender is not a picture that can be sent back quietly to
 * nobody. It is one instruction away from "Slika je mutna, vidi ti se lice" on
 * the front of every member's inbox. Every picture in the data carries a number
 * today, which is exactly the kind of safety that lasts until the backend hands
 * over the first row that does not.
 */
export function canSendBack(
  queue: Queue,
  item: { kind: ItemKind; memberNumber: string },
): boolean {
  /* The comments are deleted rather than returned and write to nobody, so
     nothing is asked of them. */
  if (queue.outcome === 'delete') {
    return true
  }

  /* Everywhere else a refusal is written to whoever sent the thing in, so it
     needs both a heading to arrive under and a member to arrive at. An empty
     recipient in this portal is not nobody but the whole league (Message.to),
     so a refusal with no number would put a moderator's words about one person
     on the front of every member's inbox. A heading is missing only where the
     item is of no sort the queue knows, which is a record nobody understands.
   *
     Since 15.08.2026 that is four queues rather than one (owner: „Poruka ide sa
     svih redova"), which is why this asks the queue rather than naming the
     racing profile. */
  return returned(queue, item) !== null && item.memberNumber !== ''
}

/**
 * The heading a refusal on this queue reaches the member under, or nothing
 * where a refusal is not sent at all.
 *
 * One place, because three things read it: whether the item may be handed back
 * without a member number, whether a message goes out, and what that message is
 * called. Written out at each of them, the biography was added to one of the
 * three on 15.08.2026 and left out of the other two, so a refusal that could not
 * be stopped also could not arrive.
 *
 * The racing profile is the one queue that holds two sorts, so it is the one
 * that answers by the sort; every other queue holds one kind of thing and
 * answers with the heading written beside it in the table above. Only the
 * comments answer with nothing, because a comment is deleted rather than handed
 * back and writes to nobody (PDL P22), which is what having no `returnedKey`
 * says.
 *
 * Four queues out of five, therefore, since 15.08.2026 (owner: „Poruka ide sa
 * svih redova"). It was one until then, and the words over the reason box on the
 * other three said so.
 */
export function returned(queue: Queue, item: { kind: ItemKind }): string | null {
  if (queue.id === 'profiles') {
    /* The one queue that holds two sorts, and they are refused differently.
       The empty sort belongs to the queues that hold one kind of thing and
       this one never carries it (data/types.ts); an item that does is a record
       nobody understands, and the safe answer is that it cannot be handed back
       rather than that it is a picture. A review found the old shape treating
       everything that is not a biography as one, which put the wrong heading in
       the one function written to stop exactly that. */
    if (item.kind === '') {
      return null
    }

    return item.kind === 'bio' ? 'verification.bioReturned' : 'verification.photoReturned'
  }

  /* The teams hold two sorts as well since 05.09.2026: a new team put forward, and a
     change to one that exists. Refused under one heading, the administrator of a team
     whose change was turned down read „Predlog tima je vraćen" about a team they never
     proposed (review, 05.09.2026). The same fault this function was written to stop,
     one queue further along. */
  if (queue.id === 'teams' && item.kind === 'teamEdit') {
    return 'verification.teamChangeReturned'
  }

  /* And a third since 25.11.2026: a team's logo, sent by the member who runs the team (V112). */
  if (queue.id === 'teams' && item.kind === 'teamLogo') {
    return 'verification.teamLogoReturned'
  }

  /* The comments are deleted rather than returned, and nothing is sent
     (PDL P22): a comment is not work to be improved. */
  return queue.returnedKey ?? null
}

/**
 * Where a refusal on this queue would arrive and under what heading, or nothing
 * where it would arrive nowhere.
 *
 * The two questions asked together, because they are always asked together and
 * the answer to one is worthless without the other: a heading with no recipient
 * sends a member`s refusal to the whole league (an empty `Message.to` is
 * everybody), and a recipient with no heading gives them a key instead of a
 * sentence.
 *
 * Asked by the screens that write the message and by the words drawn over the
 * box a moderator types into, so what is promised and what is done can never
 * disagree. Written out at each of them, the payments queue promised a message
 * while its screen never sent one, and the results queue did the same; a review
 * measured both on 16.08.2026.
 */
export function refusalTo(
  queue: Queue,
  item: { kind: ItemKind; memberNumber: string },
): { to: string; heading: string } | null {
  const heading = returned(queue, item)

  return heading === null || !canSendBack(queue, item)
    ? null
    : { to: item.memberNumber, heading }
}

/**
 * What is to be done with one item, which is what the queue says except where
 * the queue holds two sorts of thing.
 *
 * The racing profile is that one queue (owner, 06.08.2026): a member's
 * biography and their picture are looked at together, because they are the same
 * profile, and the decision over each is not quite the same. Both are refused
 * with a reason and handed back to the member (PDL P22); what differs is what
 * the moderator is asked to write, since a picture is changed by an instruction
 * precise enough to work from and a text is written again.
 *
 * Read off the item and not off its shape. A biography is a paragraph and a
 * picture is a file name, and telling them apart by looking would be a rule that
 * holds until somebody writes a biography that reads like a file name.
 */
export function outcomeFor(queue: Queue, item: { kind: ItemKind }): QueueOutcome {
  if (queue.id !== 'profiles') {
    return queue.outcome
  }

  /* Both go back to the member, and they go back differently. A biography is
     refused with a reason and the member writes another; a picture is handed
     back with an instruction precise enough to work from, which is what the
     empty box on that queue asks for (SendBack.tsx, PDL P22). */
  return item.kind === 'bio' ? 'sendBack' : 'instruct'
}

/**
 * Everything the five numbers are counted from, and nothing else.
 *
 * The list of members used to be in here as well. Memberships waiting to be
 * activated were counted off it, as the members who were not active yet; a member
 * number is now handed out the moment the fee is recorded (PDL P8, 30.07.2026),
 * so somebody who has not paid is not in that list at all and is counted in
 * `items` with the other four. The field outlived its reader by one release, and
 * while it did, the counter in the header asked for the file of members on every
 * screen of the portal in order to hand it in unread.
 */
export type Waiting = {
  /**
   * HOW MANY ACCOUNTS ARE NOT A MEMBER FOR THE SEASON, which is the length of a DERIVED list
   * and not of anything waiting in a file.
   *
   * <p><b>Its own field, and the reason is a measurement rather than symmetry.</b> (A second
   * field, `pendingResults`, stood beside it for the results a competitor sent in during the
   * visit, until R1 of the results flows put those in the answer with the rest.) Since
   * 27.09.2026 the Uplate tab reads
   * `GET /api/payments` and nothing writes `verification.queue = 'payments'` anywhere in the
   * backend - five places write that table and not one of them writes that word. So counted
   * with the other three, this tab would read a permanent NOUGHT while the screen behind it
   * listed people, and the owner's decision of 29.08.2026 („Neka ostane vidljiva i neka pise
   * 0") is what makes that reading actively harmful: a nought is the ordinary sight in this
   * column now, so a moderator has no way to tell „nothing to do" from „nobody counted".
   */
  notMembersYet: number
  items: PendingItem[]
  decisions: Decisions
}

/**
 * How many items one queue holds. One function, because the number beside a
 * queue, the number on the verification list and the number beside Verification
 * in the navigation are the same number, and two ways of counting it would
 * eventually be two different numbers.
 *
 * ONE of the five is counted from something other than the answer of waiting items:
 * payments, a DERIVED list since 27.09.2026. Nothing writes that queue, so the answer holds
 * nought for it for ever, and a tab reading nought above a screen listing twenty people is
 * worse than no number at all. The results were the second, counted off the browser's
 * session, until R1 of the results flows put them in the answer.
 *
 * Memberships were counted apart once before, and came back into the file when the
 * member number became something the system hands out (PDL P8, 30.07.2026). They are out of it
 * again for a different reason: not because a number is missing, but because there is no item.
 */
/**
 * HOW MANY ACCOUNTS THE DERIVED LIST HOLDS, read off the answer itself.
 *
 * <p><b>Read without an assertion (ADL A14), and that is not tidiness: it was a crash.</b>
 * `data/client.ts` puts the caller's type back onto what comes off the wire, so an answer of
 * another shape arrives claiming to be an `Outstanding`. Written as `answer.accounts.length`,
 * the counter threw „Cannot read properties of undefined" and took the WHOLE administration
 * down through `ErrorBoundary` - not the Uplate tab, the navigation, which stands on every
 * administrative screen. Measured, not imagined: a case that answers every resource with an
 * empty list did exactly that.
 *
 * <p>So the shape is narrowed by LOOKING at it, the same rule `admin/leagueCounted.ts` reads a
 * served field by and `pages/account/askTheServer.ts` reads a refusal by.
 *
 * <p><b>Nothing and nought are deliberately one answer.</b> A list still on its way, a list
 * that came back empty, and a route that refused a moderator who may not read it are three real
 * states and all three mean „no number to show here". Told apart, the column would have to say
 * something about two of them, and there is nothing it could usefully say: the owner's decision
 * of 29.08.2026 is that a queue shows its number and stays put.
 */
export function notMembersYetIn(served: unknown): number {
  if (served === null || typeof served !== 'object') {
    return 0
  }

  const accounts: unknown = Reflect.get(served, 'accounts')

  return Array.isArray(accounts) ? accounts.length : 0
}

export function countFor({ notMembersYet, items, decisions }: Waiting, queue: Queue): number {
  if (queue.id === 'payments') {
    return notMembersYet
  }

  return waitingIn(items, decisions, queue.id).length
}

/**
 * Everything waiting for a moderator as one number, which is what stands beside
 * Verification in the navigation (PDL P28a).
 *
 * Over the queues given, which is not always all five: a moderator sees only
 * the queues he may work in (owner, 30.07.2026), and a total counting the other
 * ones would send him looking for work he cannot reach and cannot see.
 */
export function totalWaiting(waiting: Waiting, queues: Queue[] = QUEUES): number {
  return queues.reduce((sum, queue) => sum + countFor(waiting, queue), 0)
}

