import type { PendingItem, Race, Result } from '../../data/types'
import { askTheServer, type Answer } from '../account/askTheServer'
import { isTheSessionEnded } from '../account/serverWords'
import { authorHasAResult, byAge, countedFor, EVENT_TASKS, figureOf, type CommentTask, type EventTask, type EventTaskKind, type RunTask } from './eventWork'
import { anApproval, decisionPath, namingWhatHeSaw, type Answered } from './verificationWrites'

/*
 * THE GROUP REVIEW („Odobri sve”), worked out here once and drawn by `GroupReview.tsx`. The rules of the window itself (the
 * groups, the marks, the sending, what an answer makes of an item) hold for every screen that opens it; what may go into a
 * group and in what order is each screen's own: „Događaji” here, „Timovi” in `groupReviewTeams.ts`,
 * „Takmičari” in `groupReviewProfiles.ts`.
 *
 * <p>The owner's decisions it carries out, word for word:
 * - 20.12.2026: „„Odobri sve” se vraća kao grupni pregled … dugme otvara prozor koji vodi kroz svaku stavku, a na kraju
 *   „Odobri sve pregledane (N)” odobrava samo pregledane i podobne; bez kućica, bez slepog odobravanja.”
 * - 20.12.2026 (R2): „prikazuju se cele stavke koje staju u prozor; „Pregledane (N), dalje” priprema podobne stavke grupe
 *   osim preskočenih; skrol i navigacija ne menjaju status; jedna završna potvrda „Odobri sve pregledane (N)” objavljuje
 *   samo spremne i još važeće stavke; u grupnom toku nema trenutnog „Odobri i sledeći”.”
 * - 20.12.2026 (R4, 7): „Grupni pregled nema „Odbij”: stavka se preskoči i odbije pojedinačno u svom prozoru sa razlogom.”
 * - 21.12.2026: the plan `predlozi/finalno/grupni-pregled-plan-v1.html` accepted whole, its eight questions as recommended:
 *   (1) „prijava sa trke van kalendara nikad ne ulazi u grupu”, (2) „komentar čiji autor više nema odobren rezultat ne
 *   ulazi u grupu”, (3) „sve vrste izabrane u filteru „Zahteva akciju”, vrsta po vrsta, grupa nikad ne meša vrste”,
 *   (4) „„Odobri sve” se ne crta kad nijedna stavka nije podobna”, (5) „ishod se vidi u samom prozoru, po stavci”,
 *   (6) „grupa u kojoj je sve preskočeno ima dugme „Dalje””, (7) „u grupi nijedno slovo ne menja status”.
 * - 22.12.2026 (PDL „grupni pregled, Događaji”): an item that is gone is „Nema je više”, „Stavke više nema u radnoj
 *   listi.”; an item whose picture failed between the preparing and the sending is „Nije poslato”, and „Pokušaj ponovo”
 *   takes it too, without ever approving it while the picture does not work; (d) „Privremena greška servera (5xx) pri
 *   slanju vodi se kao „Nije poslato” i ulazi u „Pokušaj ponovo””.
 *
 * <p><b>No route of its own</b> (the plan, „Tehnički izbor”: „Odluke idu postojećom rutom, jedna po jedna … pa se nijedno
 * pravilo ne piše dvaput”): each approval is the very request the window of one task sends, so the server asks of it
 * everything it asks of one, and the group can be no looser than a single press.
 */

/** What the rules of the window ask of an item of any screen: the kind it is grouped by, and the waiting item itself. */
export type Reviewed = { kind: string; item: PendingItem }

/** The kinds a group may hold: every kind of the work list but a new race, which never goes into one (question 1). */
export type GroupTask = RunTask | CommentTask

/**
 * WHY A TASK OF THE WORK LIST CANNOT GO INTO A GROUP, or nothing where it can. Asked at the opening, of what the screen
 * knows then; the picture of a proof is asked later, of what its own element reports (`cardPicture.ts`).
 *
 * - `newRace`: the plan's question 1, „nikad ne ulazi u grupu, ide pojedinačno na „Upiši trku””.
 * - `authorLost`: question 2, the comment whose author has no approved result at the event (R4, 3).
 * - `authorUnknown`: the results are not known, so whether the warning of R4, 3 is owed is not known either; the warning
 *   is never left unsaid where it may be true (derived, mine, from question 2).
 * - `countedUnknown`: a correction is read as what is counted beside what is asked (owner, 19.12.2026), and what is
 *   counted is not known; what was not seen whole is not approved (owner, 28.11.2026 and 20.12.2026: „bez slepog
 *   odobravanja”; derived, mine).
 */
export type Barred = 'newRace' | 'authorLost' | 'authorUnknown' | 'countedUnknown'

export function barredOf(task: EventTask, races: readonly Race[], results: readonly Result[] | null): Barred | null {
  if (task.kind === 'newRace') {
    return 'newRace'
  }

  if (task.kind === 'comment') {
    const has = authorHasAResult(task.item, task.event.id, races, results)

    return has === null ? 'authorUnknown' : has ? null : 'authorLost'
  }

  if (task.kind === 'correction' && (results === null || countedFor(task.item, results) === undefined)) {
    return 'countedUnknown'
  }

  return null
}

/** The scope of one review, frozen at the moment it opens (the plan, §1: „Spisak se zamrzava pri otvaranju”). */
export type Scope = {
  /** What may go into a group, kind by kind in the order of the work list's kinds, the oldest first within a kind. */
  fit: readonly GroupTask[]
  /** What may not, with the reason, in the same order. */
  barred: readonly { task: EventTask; why: Barred }[]
}

/** The order of a review: kind by kind (question 3: „vrsta po vrsta”), and within a kind the oldest first (the plan, §2). */
export function inReviewOrder<T extends EventTask>(tasks: readonly T[]): T[] {
  return tasks.toSorted((one, other) => EVENT_TASKS.indexOf(one.kind) - EVENT_TASKS.indexOf(other.kind) || byAge(one, other))
}

export function scopeOf(tasks: readonly EventTask[], races: readonly Race[], results: readonly Result[] | null): Scope {
  const fit: GroupTask[] = []
  const barred: { task: EventTask; why: Barred }[] = []

  for (const task of inReviewOrder(tasks)) {
    const why = barredOf(task, races, results)

    if (why === null) {
      fit.push(task)
    } else {
      barred.push({ task, why })
    }
  }

  return { fit, barred }
}

/** A list that holds one at least, which is what a review, a kind of it and a group of it always are. */
export type NonEmpty<T> = [T, ...T[]]

/** Whether a list holds one at least, said to the compiler so what follows needs no question of its own. */
export function nonEmpty<T>(list: readonly T[]): list is NonEmpty<T> {
  return list.length > 0
}

function mapEvery<T, U>(list: readonly [T, ...T[]], make: (one: T) => U): NonEmpty<U> {
  const [first, ...rest] = list

  return [make(first), ...rest.map(make)]
}

/**
 * GROUPS OF WHOLE ITEMS, as many as the room holds (the plan, §2: „onoliko celih stavki koliko stane u njegovu visinu …
 * Stavka se nikad ne seče na dve grupe. Stavka koja je sama viša od prozora … stoji sama u svojoj grupi”).
 *
 * @param heightOf the height of an item as the window measured it
 * @param room     the height the window gives a group
 */
export function groupsOf<T>(items: readonly [T, ...T[]], heightOf: (one: T) => number, room: number): NonEmpty<NonEmpty<T>> {
  const [first, ...rest] = items
  let open: NonEmpty<T> = [first]
  let taken = heightOf(first)
  const groups: NonEmpty<NonEmpty<T>> = [open]

  for (const one of rest) {
    const height = heightOf(one)

    if (taken + height > room) {
      open = [one]
      groups.push(open)
      taken = height
    } else {
      open.push(one)
      taken += height
    }
  }

  return groups
}

/** One group of a review: its kind, its items, and its place among the groups of that kind. */
export type Group<K extends string = EventTaskKind> = { kind: K; ids: NonEmpty<string>; nth: number; of: number }

/**
 * THE GROUPS OF A REVIEW, kind by kind (question 3: „grupa nikad ne meša vrste”), each kind split by the room. The items
 * come in the order of the review (`scopeOf`), so a kind is one run of them.
 */
export function layOut<T extends Reviewed>(
  fit: readonly [T, ...T[]],
  heightOf: (id: string) => number,
  room: number,
): NonEmpty<Group<T['kind']>> {
  const [first, ...rest] = fit
  let kind: NonEmpty<T> = [first]
  const kinds: NonEmpty<NonEmpty<T>> = [kind]

  for (const one of rest) {
    if (one.kind === kind[0].kind) {
      kind.push(one)
    } else {
      kind = [one]
      kinds.push(kind)
    }
  }

  const [head, ...tail] = mapEvery(kinds, (one) => {
    const split = groupsOf(one, (task) => heightOf(task.item.id), room)

    return mapEvery(split, (group): Group<T['kind']> => ({
      kind: one[0].kind,
      ids: mapEvery(group, (task) => task.item.id),
      nth: split.indexOf(group) + 1,
      of: split.length,
    }))
  })

  return tail.reduce<NonEmpty<Group<T['kind']>>>((all, groups) => [...all, ...groups], head)
}

/**
 * WHERE THE REVIEW STANDS: the group that holds the item the window keeps on the screen (the plan, „Promena veličine
 * prozora: grupe se slažu iznova, ali pripremljene i preskočene ostaju vezane za stavku”), the first group where none is
 * kept yet, and the groups on either side of it.
 */
export function standing<K extends string>(
  groups: NonEmpty<Group<K>>,
  anchor: string | null,
): { at: number; group: Group<K>; before: Group<K> | null; after: Group<K> | null } {
  const group = groups.find((one) => anchor !== null && one.ids.includes(anchor)) ?? groups[0]
  const at = groups.indexOf(group)

  return { at, group, before: groups[at - 1] ?? null, after: groups[at + 1] ?? null }
}

/** What a correction says is counted now: the counted result, or that it is not among those read. */
export function countedWords(run: RunTask['item'], results: readonly Result[] | null, locale: string, notRead: string): string {
  const counted = results === null ? undefined : countedFor(run, results)

  return counted === undefined ? notRead : figureOf(run.raceKind, counted, locale)
}
/** What the administrator has done with an item of a group: passed it over, let it be made ready, or brought it back after
 *  passing it over, which is not ready until a press of „Pregledane” finds it in its group. Nothing is none of these. */
export type Mark = 'skipped' | 'prepared' | 'restored'

/**
 * „PREGLEDANE (N), DALJE”, the one press that changes a status (the plan, §2: „To je jedini klik koji menja status”):
 * every item of the group that was not passed over and whose picture, where it has one, had arrived by this press is made
 * ready. An item whose picture had not arrived is left unprepared and not counted, the rule of the old „Odobri sve”
 * (PDL 11.10.2026: „ne šalje odobravanje za red čija slika nije stigla DO TRENUTKA PRITISKA … red ostaje i ne broji se”,
 * and „Odbijeno: da „Odobri sve” bude neaktivno dok ijedna slika visi”).
 */
export function prepared(group: readonly string[], marks: ReadonlyMap<string, Mark>, seen: (id: string) => boolean): Map<string, Mark> {
  const next = new Map(marks)

  for (const id of group) {
    if (next.get(id) === 'skipped') {
      continue
    }

    if (seen(id)) {
      next.set(id, 'prepared')
    } else {
      next.delete(id)
    }
  }

  return next
}

/** The N of „Pregledane (N), dalje”: what the press would make ready, counted by the same rule it makes them by. */
export function readyIn(group: readonly string[], marks: ReadonlyMap<string, Mark>, seen: (id: string) => boolean): number {
  return group.filter((id) => marks.get(id) !== 'skipped' && seen(id)).length
}

/**
 * THE SERVER'S OWN SENTENCE FOR AN ITEM DECIDED ELSEWHERE (`VerificationWriteApi.SOMEBODY_ANSWERED_IT_ALREADY`), which
 * is what tells „Već odlučeno” from a refusal. Held to the Java constant by `groupReviewRules.test.ts`, so a server that
 * rewords it fails a case here rather than turning every item decided elsewhere into a refusal.
 */
export const ALREADY_DECIDED = 'O stavci je već odlučeno.'

/**
 * THE SERVER'S OWN SENTENCES FOR AN ITEM THAT WAS CHANGED WHILE THE REVIEW STOOD (`VerificationWriteApi`,
 * `THE_CHANGE_OF_THE_TEAM_WAS_CHANGED`, `THE_PICTURE_WAS_CHANGED`, `THE_TEXT_WAS_CHANGED` and `THE_RUN_WAS_CHANGED`): the member
 * sent another change of the team, another picture or the same one with its circle moved, wrote his biography over, or changed
 * the run he sent, so what was reviewed is not what waits (the plan, §5: „Promenjeno, pogledaj
 * ponovo”). Held to the Java constants by `groupReviewRules.test.ts`, as the sentence above is.
 */
export const THE_CHANGE_OF_THE_TEAM_WAS_CHANGED = 'Izmena tima je promenjena, pogledaj je ponovo.'
export const THE_PICTURE_WAS_CHANGED = 'Slika je promenjena, pogledaj je ponovo.'
export const THE_TEXT_WAS_CHANGED = 'Tekst je promenjen, pogledaj ga ponovo.'
export const THE_RUN_WAS_CHANGED = 'Prijava je promenjena, pogledaj je ponovo.'
export const CHANGED_MEANWHILE: readonly string[] = [
  THE_CHANGE_OF_THE_TEAM_WAS_CHANGED,
  THE_PICTURE_WAS_CHANGED,
  THE_TEXT_WAS_CHANGED,
  THE_RUN_WAS_CHANGED,
]

/**
 * WHAT BECAME OF ONE ITEM (the plan, §5: „Odobreno, „Već odlučeno” …, „Server je odbio” sa rečenicom servera, i „Nije
 * poslato” kad veza pukne”), and „Nema je više” for an item the route no longer has (owner, 22.12.2026).
 *
 * <p>„Nije poslato” carries whether it was the picture: an item whose picture failed after it was made ready is not sent
 * (PDL 16.10.2026: „u trenutku slanja još jednom se pita da li je slika pala”), says so, and is taken by „Pokušaj ponovo”
 * like any other item not sent (owner, 22.12.2026, against my recommendation), where it is asked again and not sent again
 * while the picture still does not work.
 */
export type Outcome =
  | { got: 'approved' }
  | { got: 'decided' }
  | { got: 'changed'; said: string }
  | { got: 'gone' }
  | { got: 'refused'; answer: Exclude<Answer, { got: 'done' }> }
  | { got: 'notSent'; picture: boolean }

/**
 * Whether an answer says the way to the server is broken rather than that it said no to this item: nothing came back,
 * the site is locked, or the session ended. Sending stops there (the plan: „Slanje staje”), since the next item would
 * meet the same; everything else is about this item alone and sending goes on, a 5xx too: it is „Nije poslato” and
 * „Pokušaj ponovo” takes it (owner, 22.12.2026, (d)), and the next item is still sent, since a proxy that answers 502
 * for one request may answer the next.
 */
export function stopsTheSending(answer: Exclude<Answer, { got: 'done' }>): boolean {
  return answer.got === 'nothing' || answer.got === 'locked' || isTheSessionEnded(answer)
}

/** What one answer makes of an item. */
export function outcomeOf(answer: Answer): Outcome {
  if (answer.got === 'done') {
    return { got: 'approved' }
  }

  if (answer.got === 'refused' && answer.reason === ALREADY_DECIDED) {
    return { got: 'decided' }
  }

  /* Not tried again by „Pokušaj ponovo”: what would be sent is what was reviewed, and that is what no longer waits. */
  if (answer.got === 'refused' && CHANGED_MEANWHILE.includes(answer.reason)) {
    return { got: 'changed', said: answer.reason }
  }

  if (answer.got === 'wrong' && answer.status === 404) {
    return { got: 'gone' }
  }

  /* A 5xx is the server's trouble and not its word about this item: nothing was saved, so it is not sent, and a second
     decision about it is refused by the server (`ALREADY_DECIDED`) if the first had landed after all. */
  if (answer.got === 'wrong' && answer.status >= 500) {
    return { got: 'notSent', picture: false }
  }

  return stopsTheSending(answer) ? { got: 'notSent', picture: false } : { got: 'refused', answer }
}

/**
 * THE APPROVAL ONE ITEM SENDS, which is the one its own window sends: a run names the picture of its proof as the queue
 * served it and as the review saw it (`namingWhatHeSaw`), a comment names nothing.
 */
export function approvalOf(task: GroupTask): Answered {
  return task.kind === 'comment' ? anApproval() : namingWhatHeSaw(anApproval(), task.item)
}

/**
 * THE SENDING, ONE BY ONE AND IN THE ORDER OF THE REVIEW (the plan, §5: „Odluke idu na server jedna po jedna, istom
 * rutom i sa istim podacima kao pojedinačno odobrenje”). Before each item with a picture it is asked once more whether the
 * picture has failed, and such an item is not sent. Where the way to the server breaks, the item and every one after it
 * are „not sent”, and the answer that broke it is handed back so the window can say it.
 *
 * @param approval   what an item sends, the approval its own window sends
 * @param ask        the request, `askTheServer` but for a test
 * @param failed     whether an item's picture has failed, asked live at each turn
 * @param onProgress told before each request, with its place counting from one
 * @param onAnswer   told of each answer as it comes, so what the server did is written down at once
 */
export async function sendAll<T extends Reviewed>(
  items: readonly T[],
  {
    approval,
    ask = askTheServer,
    failed,
    onProgress,
    onAnswer,
  }: {
    approval: (task: T) => Answered
    ask?: (path: string, body: Answered) => Promise<Answer>
    failed: (task: T) => boolean
    onProgress: (at: number) => void
    onAnswer: (task: T, outcome: Outcome) => void
  },
): Promise<{ outcomes: Map<string, Outcome>; broke: Exclude<Answer, { got: 'done' }> | null }> {
  const outcomes = new Map<string, Outcome>()
  let broke: Exclude<Answer, { got: 'done' }> | null = null

  for (const [at, task] of items.entries()) {
    if (broke !== null) {
      outcomes.set(task.item.id, { got: 'notSent', picture: false })
      continue
    }

    if (failed(task)) {
      outcomes.set(task.item.id, { got: 'notSent', picture: true })
      continue
    }

    onProgress(at + 1)

    const answer = await ask(decisionPath(task.item.id), approval(task))
    const outcome = outcomeOf(answer)

    if (answer.got !== 'done' && stopsTheSending(answer)) {
      broke = answer
    }

    outcomes.set(task.item.id, outcome)
    onAnswer(task, outcome)
  }

  return { outcomes, broke }
}

/** Items of a review beside what became of each, in the order of the review. */
export type Sent<T> = readonly { task: T; outcome: Outcome }[]

/** Each of these items beside what became of it, in their order; an item of which nothing is known yet is left out. */
export function whatBecameOf<T extends Reviewed>(items: readonly T[], outcomes: ReadonlyMap<string, Outcome>): Sent<T> {
  return items.flatMap((task) => {
    const outcome = outcomes.get(task.item.id)

    return outcome === undefined ? [] : [{ task, outcome }]
  })
}

/** What was approved, of everything sent. */
export function approvedOf<T>(sent: Sent<T>): T[] {
  return sent.filter((one) => one.outcome.got === 'approved').map((one) => one.task)
}

/** Whether an answer says the work list on the screen is not what the server holds: every answer about the item itself but
    an approval. An item that was not sent says nothing of the list. */
export function saysItIsStale(sent: Sent<unknown>): boolean {
  return sent.some(({ outcome }) => outcome.got !== 'approved' && outcome.got !== 'notSent')
}
