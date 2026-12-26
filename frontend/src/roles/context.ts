import { createContext } from 'react'
import type { Moderator } from '../data/types'

/* The roles are final and come from PDL P21 (see ADL A8). Two of them are not
 * here on purpose: a league organiser and a sponsor get their own screens
 * later, and "registered but unpaid" is a state of a competitor, not a role. */
export const ROLES = ['visitor', 'competitor', 'moderator', 'superadmin'] as const

export type Role = (typeof ROLES)[number]

/**
 * A role somebody signed in can be, which is every role but one.
 *
 * „Visitor" is the portal's own word for nobody being signed in: `isMember` below reads
 * it that way, and so does every screen that asks. So it is not an answer `GET /api/me`
 * can carry and mean anything by - the answer only exists for somebody the chain has
 * already let through - and a session that believed it would draw a visitor's header
 * above an account's menu. Measured on 20.09.2026: `{"role":"visitor","account":99}`
 * signed somebody in and named them „Nalog 99".
 *
 * <b>Its boundary, written down rather than left to be found.</b> Nothing stops the
 * SCHEMA from pointing an account's `role_id` at the visitor row - `V6` takes any row of
 * `role` and there is no check narrowing it - so this is the portal refusing an answer
 * the server is not known to be unable to give, rather than a shape the wire guarantees.
 * Refusing is the safe side of that: the portal then treats such an account as nobody,
 * which is what the word says, instead of half signing them in.
 */
export type SignedInRole = Exclude<Role, 'visitor'>

/**
 * The three of them, derived from the four rather than written out beside them.
 *
 * A fifth role added above joins this list on the same line it is added, so a league
 * organiser cannot arrive as a role the portal knows and a session quietly refuses.
 */
export const SIGNED_IN_ROLES: readonly SignedInRole[] = ROLES.flatMap((one) =>
  one === 'visitor' ? [] : [one],
)

/**
 * A MODERATOR AS THE SERVER NAMED HIM: who he is and the boxes ticked for him, and nothing else.
 *
 * <p>Not a {@link Moderator}, because the answer of `GET /api/me` is not the row of the matrix: it
 * carries no name and no address, and a record with those made up would be a record that lies about
 * them. What `useMay` reads is the boxes, so that is all this holds. It held the account as `id` until
 * 08.12.2026 and nothing read it (PENDING, review of PR 888; measured by a mutation that put 0 there),
 * and a field nobody reads is one somebody will take for a fact about the matrix.
 *
 * <p><b>`told` is what tells it from the development switch's record, and it is the whole point of
 * having a type of its own.</b> The switch's record is read through the visit's overlay
 * (`useSession().rights`), which `AdminModerators` writes for every moderator whose boxes the
 * superadmin changes, keyed by the moderator's id, and which nothing clears at a sign out. Read
 * through that overlay, a superadmin who changed X's boxes, signed out and let X sign in at the same
 * tab would hand X the boxes of his own visit. So this record is read off the server's answer and
 * never through the overlay (derived by the coordinator on 07.12.2026 from the owner's decision of
 * 06.12.2026, not an option the owner chose).
 */
export type TheServersModerator = {
  readonly told: 'byTheServer'
  /** The codes as `admin_right.code` spells them: `entity:events`, `entity:members`. */
  rights: readonly string[]
}

export type RoleValue = {
  role: Role
  /**
   * Which moderator is at the keyboard, and null for every other role.
   *
   * The role alone is not enough and never was. What a moderator may do is
   * granular by entity and by action, and the superadmin gives each of them a
   * different set (PDL P21, ADL A8), so "a moderator" is not somebody whose
   * rights can be looked up: the rights belong to a row in the matrix, and
   * without a name there is no row. That gap is why sixteen ticked boxes changed
   * nothing on any screen.
   *
   * The record travels rather than the id, so asking what somebody may do costs
   * no request and cannot answer "still loading" on a screen that has to decide
   * whether to draw itself.
   *
   * <b>A REAL SESSION FILLS THIS FROM THE SERVER, SINCE 06.12.2026.</b> Owner, PDL
   * 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima: nov inkrement
   * uvodi rutu koja prijavljenom moderatoru vraća njegova prava, pa meni i vrata
   * Administracije rade po njima." Until that day this said „A REAL SESSION LEAVES THIS
   * NULL", and a moderator who really signed in held no right on any screen while the server
   * gave him every one he had been ticked. `GET /api/me` now carries `rights` for a role whose
   * rights are given one box at a time (`MeApi`, `WhatHeMayDo.givenOneByOne`), and both places
   * that sign somebody in hand the answer over whole through {@link TheServersModerator}
   * (`session/theServer.ts`, `moderatorAtTheKeyboard`).
   *
   * <b>When the server has answered, the server decides</b> (derived by the coordinator on
   * 07.12.2026 from the owner's decision of 06.12.2026, not an option the owner chose): a moderator gets the record
   * the answer makes, and every other role gets null, whatever the development switch had set.
   * When no answer comes, nothing is written, so the switch still walks the prototype with no
   * server running (`roles/RoleSwitch.tsx`, `useTheServersSession`).
   *
   * <b>A SUPERADMIN IS NOT TOUCHED BY THIS</b>: `rights_mode = 'all'` is a fact about the
   * ROLE (`V5`), so `useMay` answers yes without ever looking for a record, and the server hands
   * him no list at all.
   *
   * <b>What the record says is what was true when the answer came</b>, and it is asked again
   * exactly when the role is: at a sign in and at the first screen of a visit. A box the
   * superadmin unticks meanwhile still draws its door until then, and the server refuses what
   * is behind it with 404 on the very next request (`WhatHeMayDo` reads the ticks on every
   * one). That is the shape a moderator whose role is taken away already has
   * (`ModeratorWriteApi`, „AND HIS SESSION IS NOT ENDED"), copied rather than invented.
   */
  moderator: Moderator | TheServersModerator | null
  /** Become somebody: a role, and for a moderator which one of them. */
  become: (role: Role, moderator?: Moderator | TheServersModerator | null) => void
}

export const RoleContext = createContext<RoleValue | null>(null)

/** Everything a competitor sees, moderators and superadmin see too. */
export function isMember(role: Role): boolean {
  return role !== 'visitor'
}

/**
 * Whether this role belongs in administration at all.
 *
 * The outer door and nothing more. Which screens behind it open is a question
 * about rights, not about the role, and it is asked separately (useMay in
 * src/pages/admin/rights.ts).
 */
export function isStaff(role: Role): boolean {
  return role === 'moderator' || role === 'superadmin'
}
