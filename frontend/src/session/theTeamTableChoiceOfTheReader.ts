import type { TeamTaskKind } from '../pages/admin/teamTableList'

/**
 * THE CHOICE OF THE FILTERS OF THE SCREEN „TIMOVI”, kept for the visit and for the reader who made it, the shape of
 * `theRosterChoiceOfTheReader.ts` and for its reasons (owner, 19.12.2026: „Opšta pravila sa Takmičara važe i ovde: …
 * izbor se pamti dok se strana ne učita ponovo”). A variable of this module and no store of the browser, dropped with
 * everything else that depends on who is reading (`session/theCachesFollowTheReader.ts`).
 */
export type TeamTableChoice = {
  operational: 'all' | 'action'
  /** `null` is every kind of the work list. */
  kinds: ReadonlySet<TeamTaskKind> | null
}

let kept: TeamTableChoice | null = null

export function rememberedTeamTableChoice(): TeamTableChoice | null {
  return kept
}

export function rememberTeamTableChoice(choice: TeamTableChoice): void {
  kept = choice
}

export function forgetTheTeamTableChoice(): void {
  kept = null
}
