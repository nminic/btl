import type { Competitor, PendingItem, Team } from '../../data/types'
import { addressesAgainst, addressesIn, addressOf, logoRefusal, organisers, proposed, refusal } from './teamProposal'
import { byAge, matches, TEAM_TASKS, type TeamLine, type TeamTask, type TeamTaskKind } from './teamTableList'
import { anApprovalOfThePicture, anApprovalOfTheTeam, type Answered } from './verificationWrites'

/*
 * THE GROUP REVIEW OF „TIMOVI”: what goes into it, what may not, and which of its items cannot both pass, with each other or with
 * one that waits outside of it. The window and
 * its rules are one with „Događaji” (`GroupReview.tsx`, `groupReviewRules.ts`, where the owner's decisions are quoted).
 *
 * <p>The decisions that are of „Timovi” alone, word for word:
 * - 21.12.2026, the plan `grupni-pregled-plan-v1.html`, question 3: „obim prolaza su sve vrste izabrane u filteru „Zahteva
 *   akciju”, vrsta po vrsta, grupa nikad ne meša vrste”.
 * - 22.12.2026 (PDL „grupni pregled, Timovi”): (a) „Dva predloga od kojih može da prođe samo jedan (isti član ili isti naziv) oba
 *   ulaze u grupu, a uz svaki stoji upozorenje da može da prođe samo jedan, prvi po redu”; (b) „Izmena tima u grupi crta uvek
 *   svih pet polja (naziv, mesto, država, opis, link), izmenjeno istaknuto, isto kao u pojedinačnom prozoru.”; (d) „Upozorenje o
 *   sudaru stoji i kad je druga stavka van pregleda: ako filter ili pretraga sakriju drugi predlog istog člana ili istog naziva,
 *   uz stavku koja se vidi piše da postoji i drugi predlog, koji nije u ovom pregledu.”
 */

/** An item that may go into a group: a proposal, or a change or a logo with the team it is about as it stood at the opening. */
export type TeamReviewTask =
  | { kind: 'proposal'; item: PendingItem }
  | { kind: 'edit'; item: PendingItem; team: Team }
  | { kind: 'logo'; item: PendingItem; team: Team; photoId: number }

/** The scope of one review of „Timovi”: what may go into a group, and what may not with the key of the sentence that says why. */
export type ScopeOfTeams = {
  fit: readonly TeamReviewTask[]
  barred: readonly { task: TeamTask; why: string }[]
}

/**
 * WHAT WAITS AND IS LEFT OUT of a review by its filter or its search, all of it (owner, 22.12.2026, (d): „ako filter ili
 * pretraga sakriju drugi predlog istog člana ili istog naziva, uz stavku koja se vidi piše da postoji i drugi predlog”).
 * One that would be barred as it stands is a rival as well, since it can pass once it is corrected (review of PR 971,
 * S1). What has been decided is not among the tasks handed in, since the list the screen draws no longer holds it.
 *
 * @param all      every task that waits, whatever is chosen and searched
 * @param inReview the items the review holds, barred ones among them
 */
export function waitingOutside(all: readonly TeamTask[], inReview: ReadonlySet<string>): readonly TeamTask[] {
  return all.filter((task) => !inReview.has(task.item.id))
}

/** The proposals of which the same member sent another under the same name: their lines cannot be told apart by these two. */
export function sentTwice(tasks: readonly { kind: TeamTaskKind; item: PendingItem }[]): ReadonlySet<string> {
  const proposals = tasks.filter((task) => task.kind === 'proposal').map((task) => task.item)

  return new Set(
    proposals
      .filter((one) =>
        proposals.some((other) => other !== one && other.memberNumber === one.memberNumber && other.subject === one.subject),
      )
      .map((one) => one.id),
  )
}

/**
 * WHAT „ZAHTEVA AKCIJU” SHOWS AT THIS MOMENT, item by item: of the rows the search keeps, the tasks of the kinds chosen and no
 * other. A row stands in the list by one task of a kind chosen and may hold one of a kind that is not.
 */
export function tasksInView(
  lines: readonly TeamLine[],
  competitors: readonly Competitor[],
  term: string,
  chosen: ReadonlySet<TeamTaskKind>,
): TeamTask[] {
  return lines.filter((line) => matches(line, competitors, term)).flatMap((line) => line.tasks.filter((task) => chosen.has(task.kind)))
}

/**
 * The task as a group holds it, or the key of the sentence that says why it may not go into one: the sentences the window of one
 * item says today (`refusal`, `logoRefusal`), over what the member sent, since a group corrects nothing.
 *
 * <p>A logo whose team the list no longer has is held to the rule of a change of such a team (derived, mine, from „bez slepog
 * odobravanja”: there is nothing to put beside it under „Sada”).
 */
function asReviewed(task: TeamTask, teams: Team[], members: Competitor[]): TeamReviewTask | string {
  const { kind, item } = task
  const team = teams.find((one) => String(one.id) === item.subjectId)

  if (kind === 'proposal') {
    return whyNot(item, teams, members) ?? { kind, item }
  }

  if (team === undefined) {
    return 'verification.teamGone'
  }

  if (kind === 'edit') {
    return whyNot(item, teams, members) ?? { kind, item, team }
  }

  if (item.photoId === null) {
    return 'groupReview.barredWhy.pictureFailed'
  }

  return logoRefusal(item, teams, members) ?? { kind, item, team, photoId: item.photoId }
}

function whyNot(item: PendingItem, teams: Team[], members: Competitor[]): string | null {
  return refusal(proposed(item), addressesAgainst(item, teams, addressesIn(teams)), item, organisers(members, teams), teams, members)
}

/** The scope, kind by kind in the order of the filter and the oldest first within a kind (the plan, §2). */
export function scopeOfTeams(tasks: readonly TeamTask[], teams: Team[], members: Competitor[]): ScopeOfTeams {
  const fit: TeamReviewTask[] = []
  const barred: { task: TeamTask; why: string }[] = []
  const ordered = tasks.toSorted((one, other) => TEAM_TASKS.indexOf(one.kind) - TEAM_TASKS.indexOf(other.kind) || byAge(one.item, other.item))

  for (const task of ordered) {
    const read = asReviewed(task, teams, members)

    if (typeof read === 'string') {
      barred.push({ task, why: read })
    } else {
      fit.push(read)
    }
  }

  return { fit, barred }
}

/**
 * The address an item asks for by its name, or nothing where it asks for none: a logo, and a change that keeps its team's name,
 * that is its address, which the team holds already. The server asks a change of a name against every team but its own
 * (`VerificationWriteApi.whyTheTeamCannotBeMade`), so whoever else waits for that address takes nothing from such a change.
 */
function addressItAsksFor(task: TeamTask, teams: readonly Team[]): string | null {
  if (task.kind === 'logo') {
    return null
  }

  const address = addressOf(task.item.subject)
  const keeps = task.kind === 'edit' && teams.some((one) => String(one.id) === task.item.subjectId && addressOf(one.name) === address)

  return keeps ? null : address
}

/** Items of which only one can pass: the ground they meet on, the others in the review, the first of those in the order they are
    sent in, and the others that wait outside of it. */
export type Clash = {
  on: 'member' | 'name'
  others: readonly TeamReviewTask[]
  first: TeamReviewTask
  outside: readonly TeamTask[]
}

/**
 * WHICH ITEMS OF THE REVIEW CANNOT PASS TOGETHER WITH THIS ONE (owner, 22.12.2026, (a)): another proposal of the same member, who
 * may found one team, and another item that asks for the same name, a change of a team's name among them. The same name is the
 * same address and not the same letters, as everywhere on the portal (`addressOf`). A change that keeps its team's name meets nobody
 * on a name, whether or not somebody else's proposal for that name still waits (`addressItAsksFor`).
 *
 * <p>Read over everything the review holds and in its order, which is the order of the sending, so two items that stand in two
 * groups are told of each other. What was passed over is deliberately not read here: the sentence says „prva po redu koja nije
 * preskočena”, which stays true whatever is passed over and given back, and an item whose height does not change with a press
 * does not lay the groups out again under the hand.
 *
 * <p>The same two grounds are asked of what waits outside of the review (`waitingOutside`), which has no place in the order of the
 * sending and so is never „the first”.
 */
export function clashesOf(
  task: TeamReviewTask,
  fit: readonly TeamReviewTask[],
  outside: readonly TeamTask[],
  teams: readonly Team[],
): Clash[] {
  const address = addressItAsksFor(task, teams)
  const grounds: { on: Clash['on']; meets: (other: TeamTask) => boolean }[] = [
    {
      on: 'member',
      meets: (other) => task.kind === 'proposal' && other.kind === 'proposal' && other.item.memberNumber === task.item.memberNumber,
    },
    { on: 'name', meets: (other) => address !== null && addressItAsksFor(other, teams) === address },
  ]

  return grounds.flatMap(({ on, meets }) => {
    const others = fit.filter((other) => other !== task && meets(other))
    const first = others.reduce((earliest, one) => (fit.indexOf(one) < fit.indexOf(earliest) ? one : earliest), task)

    const away = outside.filter(meets)

    return others.length === 0 && away.length === 0 ? [] : [{ on, others, first, outside: away }]
  })
}

/**
 * THE APPROVAL ONE ITEM SENDS, the one its own window sends when nothing was corrected: the team as the member asked for it, named
 * beside what was seen, which here is the same; and a logo by its key and its circle.
 */
export function approvalOfATeamTask(task: TeamReviewTask): Answered {
  return task.kind === 'logo'
    ? anApprovalOfThePicture(task.photoId, task.item.crop)
    : anApprovalOfTheTeam(proposed(task.item), proposed(task.item))
}
