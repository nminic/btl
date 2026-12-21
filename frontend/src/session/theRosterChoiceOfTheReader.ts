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
 *
 * <p><b>Since phase 5a it keeps the whole choice and the words searched for</b> (owner, 19.12.2026: „„Pamti se” znači:
 * dok se strana ne učita ponovo. Izbor preživljava povratak kroz meni, dugme Nazad i osvežavanje samog ekrana”; the
 * draft of phase 5, accepted 21.12.2026: „panel, redosled, pretraga i sezona ostaju posle prozora, posle povratka sa
 * stranice takmičara i posle dugmeta Nazad”). The words of the address the screen owns are kept as they were written,
 * the season, the panel and the sort among them; the words searched for are kept here and never in the address,
 * because „je to često ime nekoga ko još nije član, a adresa ostaje u logu servera” (ADL, 07.11.2026).
 */
export type RosterChoice = {
  operational: 'all' | 'action'
  /** `null` is every kind of the work list. */
  kinds: ReadonlySet<RosterTaskKind> | null
}

let kept: RosterChoice | null = null
let keptAddress: string | null = null
let keptTerm = ''

export function rememberedRosterChoice(): RosterChoice | null {
  return kept
}

export function rememberRosterChoice(choice: RosterChoice): void {
  kept = choice
}

/** The words of the address the screen owns, as they last stood, or nothing where the reader chose nothing yet. */
export function rememberedRosterAddress(): string | null {
  return keptAddress
}

export function rememberRosterAddress(address: string): void {
  keptAddress = address
}

/** The words searched for, which stay out of the address. */
export function rememberedRosterTerm(): string {
  return keptTerm
}

export function rememberRosterTerm(term: string): void {
  keptTerm = term
}

export function forgetTheRosterChoice(): void {
  kept = null
  keptAddress = null
  keptTerm = ''
}
