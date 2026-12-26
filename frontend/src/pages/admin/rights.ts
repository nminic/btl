import { useCallback } from 'react'
import type { Moderator } from '../../data/types'
import { useRole } from '../../roles/useRole'
import type { Rights } from '../../session/context'
import { useSession } from '../../session/useSession'
import { ENTITY_FORMS, type ListedEntity } from './entityForms'

/* What a moderator may do, one box at a time (PDL P21, P28a, ADL A8).
 *
 * A RIGHT IS ONE SECTION OF ADMINISTRATION, WHOLE: changing its records and deciding on what waits there (owner,
 * 26.12.2026: „Moderatori treba da imaju pune pristupe gornjim sekcijama, tako da je potrebno da imaju ukupno 7 kolona sa
 * pravima.”). Until that day there were twelve, seven over the records and five over the queues of the verification, and a
 * moderator could be given the one without the other. The queues are still what an item waits in (`queues.ts`); they are
 * no longer a thing anybody is given. Which section decides on which queue is written beside the doors (`needs.ts`).
 *
 * Still never one level called "moderator": the superadmin gives each of them a different set.
 *
 * Read off the list of the entities, so a ninth arrives with its column rather than waiting for somebody to remember
 * this file. Only the words are added here, and a test says so out loud when they are missing.
 *
 * This is also the file that answers the question, and not only the one that
 * draws the boxes: useMay below is what every administrative screen is guarded
 * by (Guard.tsx). A table nothing consults is a screen that looks as though it
 * does something and does not, which is worse than no screen at all.
 */

export type Right = {
  /** The key it is written down under, which is `admin_right.code` on the server. */
  key: string
  /** What stands over the column, beside the box on a telephone, and in the box's own name after the moderator's. */
  nameKey: string
}

/**
 * The right that opens one section.
 *
 * Made from the thing it guards rather than looked up by a key made from it: built here, the key is spelt once and the
 * right cannot be missing, because there is nothing to look up.
 */
export function entityRight(entity: Pick<ListedEntity, 'id'>): Right {
  return { key: `entity:${entity.id}`, nameKey: `rights.column.entity.${entity.id}` }
}

/**
 * Every box a moderator has, in the order it is drawn, which is the order of the menu.
 *
 * One per entity, less the one no moderator may ever open. Moderators are the only such entity, and the exclusion is
 * read off the entity rather than named here (entityForms.ts, `superadminOnly`), because it is a fact about the entity:
 * the screen behind it is closed to a moderator by PDL P21, and no tick anywhere could open it.
 */
export const RIGHTS: Right[] = ENTITY_FORMS.filter((entity) => entity.superadminOnly !== true).map(entityRight)

/**
 * Whether this moderator holds this right, read through what has been ticked
 * during this visit.
 *
 * The same overlay the rest of administration uses: the record underneath keeps
 * what it was given, and the box remembers what was done to it. Written down
 * rather than derived, so unticking a right somebody has is remembered as
 * exactly that and not as the absence of a tick.
 */
export function allowed(moderator: Moderator, key: string, rights: Rights): boolean {
  return rights[moderator.id]?.[key] ?? moderator.rights.includes(key)
}

/** How many of the boxes in a row are ticked, which is what the list shows and
 *  what makes a moderator with none of them say so rather than look unfinished. */
export function grantedCount(moderator: Moderator, rights: Rights): number {
  return RIGHTS.filter((right) => allowed(moderator, right.key, rights)).length
}

/**
 * Whether whoever is at the keyboard holds a given right. The one question every
 * administrative screen asks, asked in one place (PDL P21, ADL A8).
 *
 * Three answers rather than one lookup, and the order is the rule:
 *
 * - The superadmin holds everything, always, and is never looked up. He has no
 *   row in the matrix precisely because there is nothing to give him or take
 *   away (PDL P28a, 30.07.2026).
 * - A moderator holds what has been ticked for **him**. Which moderator that is
 *   comes off the role, not off the word "moderator": until the switch could
 *   name one, nothing connected the person signed in to a row in the table, and
 *   the matrix could not have been enforced even by a screen that tried.
 *   **A moderator the server named holds what the server said and nothing else**
 *   (owner, PDL 06.12.2026, „Moderator koji se prijavi radi na ekranu po svojim
 *   pravima"). His record is read on its own and never through the visit's overlay:
 *   the overlay is what `AdminModerators` writes for whichever moderator the
 *   superadmin just changed, keyed by his id and kept across a sign out, so read
 *   through it a moderator signing in at the superadmin's tab would hold the
 *   superadmin's visit (derived by the coordinator on 07.12.2026 from that decision,
 *   not an option the owner chose). The overlay stays for the development switch, whose
 *   simulation is exactly what it is for.
 * - Everybody else holds nothing. A visitor and a competitor never reach these
 *   screens at all, and a moderator nobody has named is nobody. **Asked of the
 *   role and not only of the record**: a record beside a role that is not a
 *   moderator's is a record about somebody else, and the screens that ask `may`
 *   without the outer door (`Calendar`, `EventActions`, `EventDetail`, `Payments`,
 *   `whoReadsTheData`) would otherwise hand a member a moderator's boxes.
 *
 * A predicate rather than a boolean per call, because a screen that filters a
 * list asks this of every row and a hook cannot be called in a loop.
 */
export function useMay(): (right: string) => boolean {
  const { role, moderator } = useRole()
  const { rights } = useSession()

  return useCallback(
    (right: string) => {
      if (role === 'superadmin') {
        return true
      }

      if (role !== 'moderator' || moderator === null) {
        return false
      }

      return 'told' in moderator ? moderator.rights.includes(right) : allowed(moderator, right, rights)
    },
    [role, moderator, rights],
  )
}
