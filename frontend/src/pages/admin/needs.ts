import { UNNUMBERED_DATA_ADDRESS } from '../../app/routes'
import { isStaff, type Role } from '../../roles/context'
import { ENTITY_FORMS, EVENTS, MEMBERS, TEAMS, type ListedEntity } from './entityForms'
import type { Queue, QueueId } from './queues'
import { entityRight, type Right } from './rights'

/**
 * What every administrative address asks of whoever opens it.
 *
 * Written down once, beside the addresses themselves, and applied by the route
 * table rather than by the screens (routeObjects.tsx). Fourteen screens each
 * carrying their own check is fourteen chances to write `isStaff` and be done
 * with it, which is exactly what had happened: the superadmin could untick every
 * box of a moderator, and that moderator could still open the price
 * list and change what a membership costs.
 *
 * A fifteenth screen therefore cannot be added without answering this question,
 * because a route under `administracija` that is not in here has no entry at all
 * and a test says so (guard.test.tsx).
 */
export type Need =
  /** Administration itself: anything at all inside it. The address draws the panel for the administrator alone and sends
   *  everybody else on, so somebody who may open nothing there has nothing to arrive at. */
  | { of: 'anything' }
  /** The superadmin alone, for the one entity no tick can ever open (PDL P21). */
  | { of: 'superadmin' }
  /** One box of the moderators' table. */
  | { of: 'right'; right: Right }

const WAY_IN: Record<string, Need> = {
  /* At least one thing to open, and not merely the word staff.
   *
   * It asked only for staff, back when the address drew a panel listing whatever
   * that person could reach; a moderator holding nothing got a page that said so
   * by being short. The panel is gone (owner, 06.08.2026) and the sectors beside
   * it draw nothing where there is nothing to draw, so the same person now gets
   * a white screen with a hidden heading, reached by a link the header still
   * offers him. Every other "you may open nothing here" on the portal answers
   * with the front page, and so does this. */
  administracija: { of: 'anything' },
}

/**
 * What one entity's screen asks of whoever opens it.
 *
 * The right is made from the entity in hand rather than fetched out of a list by a key
 * made from it (rights.ts). The same fact reached two
 * ways is two facts as soon as one of them is edited, and the fetched one could
 * come back empty besides: an entity whose right was filed under a name spelt
 * differently produced a door that asked for nothing at all, which is a door
 * standing open.
 */
function needForEntity(entity: Pick<ListedEntity, 'id' | 'superadminOnly'>): Need {
  return entity.superadminOnly === true
    ? { of: 'superadmin' }
    : { of: 'right', right: entityRight(entity) }
}

/**
 * THE SECTION THAT DECIDES ON WHAT WAITS IN EACH QUEUE, since a queue is no right of its own any more (owner, 26.12.2026:
 * „Moderatori treba da imaju pune pristupe gornjim sekcijama”; which queue falls to which section is the contract of the
 * same day, shown to the owner in the draft: the payments and the racing profiles are the competitors', the results and
 * the comments the events', the new teams the teams'). It is the screen each queue's work stands on (`useQueueCounts.ts`).
 *
 * A record over every queue there is, so a queue added to `data/types.ts` and forgotten here is a compilation error.
 */
const SECTION_OF: Record<QueueId, ListedEntity> = {
  results: EVENTS,
  payments: MEMBERS,
  teams: TEAMS,
  profiles: MEMBERS,
  comments: EVENTS,
}

/** Asked of the queue and never of an address: no queue has one since the old screens of the
 *  verification went, and an address this table has never heard of is one that is open to
 *  everybody (`mayOpen.ts`). */
export function needForQueue(queue: Pick<Queue, 'id'>): Need {
  return needForEntity(SECTION_OF[queue.id])
}

/* Read off the same list the moderators' table is built from, so an entity arrives with its
 * guard on the day it arrives, and cannot arrive with a column there and
 * no door on the screen behind it. */
export const NEEDS: Record<string, Need> = {
  ...WAY_IN,
  ...Object.fromEntries(ENTITY_FORMS.map((entity) => [entity.path, needForEntity(entity)])),
  /* The data of somebody with no member number ask what the data of a member ask: „Podatke člana bez
     članskog broja menjaju isti kao danas: admin i moderator sa pravom nad članovima" (owner, 10.11.2026). */
  [UNNUMBERED_DATA_ADDRESS]: needForEntity(MEMBERS),
}

/** What an address asks for, or nothing where it asks for nothing: every screen
 *  outside administration. */
export function needFor(path: string): Need | undefined {
  return NEEDS[path]
}

/**
 * Whether somebody may open an address that asks for something.
 *
 * The one place the question is answered, because two places would answer it
 * differently within a release. The door asks it (Guard.tsx), and so does the
 * navigation, before naming a screen at all: a moderator is not to be aware that
 * there are actions nobody gave him (owner, 30.07.2026).
 *
 * It answers yes or no and nothing else. It used to say which of three refusals
 * it was, so the screen could name the right to go and ask for; there is no
 * refusal screen any more (Guard.tsx), and a sentence naming a right is the one
 * thing that decision was meant to stop being said.
 */
export function mayOpen(need: Need, role: Role, may: (right: string) => boolean): boolean {
  if (!isStaff(role)) {
    return false
  }

  if (need.of === 'superadmin') {
    return role === 'superadmin'
  }

  if (need.of === 'anything') {
    /* Any one of the sections will do, and every queue belongs to one of them (`SECTION_OF`). */
    return ENTITY_FORMS.some((entity) => mayOpen(needForEntity(entity), role, may))
  }

  return may(need.right.key)
}
