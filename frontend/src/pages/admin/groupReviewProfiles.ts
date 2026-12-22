import type { PendingItem, RosterRow, RosterTaskKind } from '../../data/types'
import { byAge } from './teamTableList'
import { anApprovalOfThePicture, anApprovalOfTheText, type Answered } from './verificationWrites'

/*
 * THE GROUP REVIEW OF „TAKMIČARI”: what goes into it, what may not, and what each of its items sends. The window and its rules are
 * one with „Događaji” and „Timovi” (`GroupReview.tsx`, `groupReviewRules.ts`, where the owner's decisions are quoted).
 *
 * <p>What is of „Takmičari” alone, from the plan `grupni-pregled-plan-v1.html`, accepted whole on 21.12.2026: „Na Takmičarima
 * zaglavlje broji i stavke i ljude („5 stavki, 4 takmičara”), jer jedan čovek može da ima i biografiju i fotografiju.”; and of
 * the kinds of its work list only the biography and the photograph go into a group: a payment, a registration not confirmed
 * and a reminder are not approved by a look at them and are not of this review at all.
 *
 * <p><b>AN ITEM GOES IN ONLY WHERE BOTH READINGS HOLD IT</b>: the row of the list says the kind waits (`RosterApi`), which is what
 * the screen shows, and the queue holds the item (`VerificationApi`), which is what is read and approved. The two are read at
 * two moments, so either may be ahead of the other, and what only one of them holds is not reviewed (derived, mine, from „bez
 * slepog odobravanja”).
 */

/** The kinds of the work list that go into a group, in the order of the filter. */
export const PROFILE_TASKS = ['bio', 'photo'] as const

export type ProfileTaskKind = (typeof PROFILE_TASKS)[number]

/** A task of a member's profile that waits, with the item of the queue it is about. */
export type ProfileTask = { kind: ProfileTaskKind; item: PendingItem }

/** An item that may go into a group: the whole text, or a picture by its key. */
export type ProfileReviewTask = { kind: 'bio'; item: PendingItem } | { kind: 'photo'; item: PendingItem; photoId: number }

/** The scope of one review of „Takmičari”: what may go into a group, and what may not with the key of the sentence that says why. */
export type ScopeOfProfiles = {
  fit: readonly ProfileReviewTask[]
  barred: readonly { task: ProfileTask; why: string }[]
}

/**
 * WHAT „ZAHTEVA AKCIJU” SHOWS OF THE PROFILES AT THIS MOMENT, item by item: of the rows the search and the filters keep, the
 * biographies and the photographs of the kinds chosen. A row stands in the list by a task of any kind chosen, a payment among
 * them, and its biography is not taken in unless the biographies are chosen.
 *
 * @param rows    the rows the screen shows
 * @param waiting what the queue of the profiles holds and nobody has decided
 * @param chosen  the kinds chosen, of those the reader's right settles
 */
export function profilesInView(
  rows: readonly RosterRow[],
  waiting: readonly PendingItem[],
  chosen: ReadonlySet<RosterTaskKind>,
): ProfileTask[] {
  return rows.flatMap((row) =>
    PROFILE_TASKS.filter((kind) => chosen.has(kind) && row.tasks.some((task) => task.kind === kind)).flatMap((kind) =>
      waiting.filter((item) => item.kind === kind && item.memberNumber === row.memberNumber).map((item) => ({ kind, item })),
    ),
  )
}

/** The scope, kind by kind in the order of the filter and the oldest first within a kind (the plan, §2), whatever order the
    reader has given the table. */
export function scopeOfProfiles(tasks: readonly ProfileTask[]): ScopeOfProfiles {
  const fit: ProfileReviewTask[] = []
  const barred: { task: ProfileTask; why: string }[] = []
  const ordered = tasks.toSorted((one, other) => PROFILE_TASKS.indexOf(one.kind) - PROFILE_TASKS.indexOf(other.kind) || byAge(one.item, other.item))

  for (const { kind, item } of ordered) {
    if (kind === 'bio') {
      fit.push({ kind, item })
    } else if (item.photoId === null) {
      barred.push({ task: { kind, item }, why: 'groupReview.barredWhy.pictureFailed' })
    } else {
      fit.push({ kind, item, photoId: item.photoId })
    }
  }

  return { fit, barred }
}

/**
 * THE APPROVAL ONE ITEM SENDS, the one the window „Moderacija profila” sends when nothing was moved: the words as they were read, or
 * the picture by its key and its circle (PDL 10.10.2026: „Odobrava se samo slika koju je moderator video”; 18.10.2026: „Odluka
 * moderatora o tekstu važi samo za tekst koji je video”). The circle is never moved here: that is done in the window of one item.
 */
export function approvalOfAProfile(task: ProfileReviewTask): Answered {
  return task.kind === 'bio' ? anApprovalOfTheText(task.item.body) : anApprovalOfThePicture(task.photoId, task.item.crop)
}
