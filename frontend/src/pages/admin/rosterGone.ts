import type { Gone } from './RosterRowParts'

/**
 * THE WORD THE PAGE OF A COMPETITOR LEAVES FOR THE LIST WITH, once it has deleted him (owner, 21.12.2026, N6: „posle
 * brisanja sa stranice ekran vodi nazad na spisak, uz oblačić”). The shape of `pages/teamDeleted.ts`: carried in the
 * state of the navigation and not in a query or in the session, because it belongs to that one arrival at the list, and
 * asked of by shape, because `location.state` is `unknown` and any other screen may have put anything in it.
 */
export function goneState(gone: Gone): { rosterGone: Gone } {
  return { rosterGone: gone }
}

/** Who the page said went, or `null` for an arrival that carries no such word. */
export function goneIn(state: unknown): Gone | null {
  if (typeof state !== 'object' || state === null || !('rosterGone' in state)) {
    return null
  }

  return state.rosterGone === 'member' || state.rosterGone === 'registration' ? state.rosterGone : null
}
