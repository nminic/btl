import { UNNUMBERED_DATA_ADDRESS } from '../../app/routes'
import { isStaff, type Role } from '../../roles/context'
import { ENTITY_FORMS, MEMBERS, type EntityDef } from './entityForms'
import { EVENT_TABLE_PATH, EVENT_TABLE_PROVISIONAL_PATH } from './eventTableList'
import { ROSTER_PATH } from './rosterList'
import { TEAM_TABLE_PATH, TEAM_TABLE_PROVISIONAL_PATH } from './teamTableList'
import { QUEUE, QUEUES, type Queue } from './queues'
import { entityRight, queueRight, type Right } from './rights'

/**
 * What every administrative address asks of whoever opens it.
 *
 * Written down once, beside the addresses themselves, and applied by the route
 * table rather than by the screens (routeObjects.tsx). Fourteen screens each
 * carrying their own check is fourteen chances to write `isStaff` and be done
 * with it, which is exactly what had happened: the superadmin could untick all
 * sixteen boxes of a moderator, and that moderator could still open the price
 * list and change what a membership costs.
 *
 * A fifteenth screen therefore cannot be added without answering this question,
 * because a route under `administracija` that is not in here has no entry at all
 * and a test says so (guard.test.tsx).
 */
export type Need =
  /** Administration itself: anything at all inside it, whether a queue or a
   *  record. The address draws no content of its own, so somebody who may open
   *  nothing there has nothing to arrive at. */
  | { of: 'anything' }
  /**
   * The way into a section: at least one thing inside it must be open.
   *
   * The two hubs used to ask only for staff, and that is what every moderator
   * is. So a moderator holding one queue was still offered both section names in
   * the menu, and both bounced him to the front page: two links that do nothing,
   * on the one screen that is supposed to say what there is (owner, 30.07.2026).
   * Asked as a need rather than in the menu, so the door and the menu go on
   * answering out of one table.
   */
  | { of: 'anyQueue' }
  | { of: 'anyEntity' }
  /** The superadmin alone, for the one entity no tick can ever open (PDL P21). */
  | { of: 'superadmin' }
  /** One box in the matrix. The right travels whole rather than as its key, so
   *  a refusal can name in words what the moderator has to ask for. */
  | { of: 'right'; right: Right }

const HUB_NEEDS: Record<string, Need> = {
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
  'administracija/entiteti': { of: 'anyEntity' },
  'administracija/verifikacija': { of: 'anyQueue' },
}

/**
 * What one entity's screen asks of whoever opens it, and what one queue asks.
 *
 * The right is made from the entity or the queue in hand rather than fetched out
 * of the matrix by a key made from it (rights.ts). The same fact reached two
 * ways is two facts as soon as one of them is edited, and the fetched one could
 * come back empty besides: an entity whose right was filed under a name spelt
 * differently produced a door that asked for nothing at all, which is a door
 * standing open.
 */
function needForEntity(entity: EntityDef): Need {
  return entity.superadminOnly === true
    ? { of: 'superadmin' }
    : { of: 'right', right: entityRight(entity) }
}

function needForQueue(queue: Queue): Need {
  return { of: 'right', right: queueRight(queue) }
}

/* Read off the same two lists the matrix is built from, so an entity or a queue
 * arrives with its guard on the day it arrives, and cannot arrive with a column
 * in the matrix and no door on the screen behind it. */
export const NEEDS: Record<string, Need> = {
  ...HUB_NEEDS,
  ...Object.fromEntries(ENTITY_FORMS.map((entity) => [entity.path, needForEntity(entity)])),
  ...Object.fromEntries(QUEUES.map((queue) => [queue.path, needForQueue(queue)])),
  /* The address of the old „Unos rezultata za događaj” asks what it asked, the right of the queue of results; it only leads
     on to the screen „Događaji”, behind that screen's own door (`EventAddressesThatLeadHere.tsx`), as the address of the
     queue itself does. */
  'administracija/unos-rezultata': needForQueue(QUEUE.results),
  /* The data of somebody with no member number ask what the data of a member ask: „Podatke člana bez
     članskog broja menjaju isti kao danas: admin i moderator sa pravom nad članovima" (owner, 10.11.2026). */
  [UNNUMBERED_DATA_ADDRESS]: needForEntity(MEMBERS),
  /* THE SCREEN „TAKMIČARI”, TO THE SUPERADMIN ALONE until every phase is built and checked (owner, 19.12.2026:
     „nova stavka „Takmičari” se crta samo superadminu; stari ekrani Uplate i Trkački profil ostaju dok sve faze
     nisu gotove i proverene”). Its route already serves by the rights (`RosterApi`), so opening it to the
     moderators later is this one line. */
  [ROSTER_PATH]: { of: 'superadmin' },
  /* AND THE SCREEN „DOGAĐAJI”, THE SAME WAY (the plan of 20.12.2026, „Faza 1”: „Vidi ga samo superadmin”; „Jedno pravo
     po strani”: „Posle spajanja ekrana moderator dobija pristup strani i na njoj sve radnje. Do tada nove ekrane vidi samo
     superadmin.”). It took over the address of the old „Događaji” in phase 4, so this line overrides the right
     `entity:events` that `ENTITY_FORMS` gives that address above. */
  [EVENT_TABLE_PATH]: { of: 'superadmin' },
  /* AND THE ADDRESS IT STOOD AT BEFORE PHASE 4, which leads on to it behind the same door. */
  [EVENT_TABLE_PROVISIONAL_PATH]: { of: 'superadmin' },
  /* AND THE SCREEN „TIMOVI”, THE SAME WAY (owner, 19.12.2026: „Pušta se kao Takmičari: faze idu na produkciju, novi
     ekran vidi samo superadmin dok sve nije gotovo, stari „Timovi” i „Novi timovi” rade dalje”). */
  [TEAM_TABLE_PATH]: { of: 'superadmin' },
  /* AND THE ADDRESS IT STOOD AT BEFORE PHASE 3, which leads on to it behind the same door. */
  [TEAM_TABLE_PROVISIONAL_PATH]: { of: 'superadmin' },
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
    /* Either sector will do. The address itself draws nothing, so what makes it
       worth arriving at is that something stands beside it. */
    return (
      mayOpen({ of: 'anyQueue' }, role, may) || mayOpen({ of: 'anyEntity' }, role, may)
    )
  }

  if (need.of === 'anyQueue') {
    /* Asked of the queue itself rather than of its entry in the table above.
       The queue is in hand, and its address is only the name the table files it
       under, so going out to the table by that name is a lookup that has to
       answer for an address the table has never heard of. It is the same
       question either way, put to the thing that answers it. */
    return QUEUES.some((queue) => mayOpen(needForQueue(queue), role, may))
  }

  if (need.of === 'anyEntity') {
    /* Every one of them, the price list included since it joined the section
       (mayOpen.ts). It used to be left out here too, and had to be, because a
       moderator whose one entity right was the price list was offered a section
       that opened empty. */
    return ENTITY_FORMS.some((entity) => mayOpen(needForEntity(entity), role, may))
  }

  return may(need.right.key)
}
