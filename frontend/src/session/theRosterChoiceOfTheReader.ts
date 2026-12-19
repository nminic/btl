import type { RosterTaskKind } from '../data/types'

/**
 * THE CHOICE OF THE FILTERS OF THE SCREEN „TAKMIČARI”, kept for the visit and for the reader who made it
 * (owner, PDL, the screen „Takmičari”: „Izbor se pamti dok se ne promeni.”). It lives in a variable of this
 * module and in no store of the browser, so the policy of privacy has nothing to name (its words are the
 * owner's alone), and it goes the way everything else that depends on who is reading goes: dropped by
 * `dropWhatDependsOnTheReader` (`session/theCachesFollowTheReader.ts`), which every change of reader passes
 * through, a sign out included.
 *
 * <p>The address wins over it and writes into it (`pages/admin/Roster.tsx`); it is read only where the address
 * says nothing, which is how a return through the menu finds what was left.
 */
export type RosterChoice = {
  operational: 'all' | 'action'
  /** `null` is every kind of the work list. */
  kinds: ReadonlySet<RosterTaskKind> | null
}

let kept: RosterChoice | null = null

export function rememberedRosterChoice(): RosterChoice | null {
  return kept
}

export function rememberRosterChoice(choice: RosterChoice): void {
  kept = choice
}

export function forgetTheRosterChoice(): void {
  kept = null
}
