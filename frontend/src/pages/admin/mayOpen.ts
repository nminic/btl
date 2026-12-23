import { useCallback, useMemo } from 'react'
import { useRole } from '../../roles/useRole'
import { ENTITY_FORMS, type ListedEntity } from './entityForms'
import { mayOpen, needFor, needForQueue } from './needs'
import { QUEUES, type Queue } from './queues'
import { useMay } from './rights'

/**
 * Whether whoever is at the keyboard may open a given address.
 *
 * The same question the door asks, asked the same way (needs.ts), and asked
 * before a screen is named rather than after it is opened. A moderator is not to
 * be aware that there are actions nobody gave him (owner, 30.07.2026): naming
 * five queues to somebody who may work in one is telling him about four doors
 * he cannot open, and every one of them is an invitation to ask what is behind
 * it.
 *
 * A predicate rather than a boolean per call, because the lists that use it ask
 * this of every entry and a hook cannot be called in a loop.
 *
 * Its own file rather than beside either of the two it stands between: needs.ts
 * reads the rights to build the table of what each address wants, so rights.ts
 * cannot read back from needs.ts without the two importing each other.
 */
export function useMayOpen(): (path: string) => boolean {
  const { role } = useRole()
  const may = useMay()

  return useCallback(
    (path: string) => {
      const need = needFor(path)

      // Every address outside administration wants nothing and is open to
      // everybody, which is most of the portal.
      return need === undefined || mayOpen(need, role, may)
    },
    [role, may],
  )
}

/**
 * WHETHER THE LIST OF WHAT WAITS (`GET /api/verification`) MAY BE ASKED FOR AT ALL.
 *
 * The server answers it 404 to a moderator who holds no queue (ADL A8), so it is not asked where the server would refuse,
 * by the same question the door already asks (`useMayOpen`), and there is no second place that decides what a
 * moderator holds (e2e, PR 885: asked whatever he held, it was a failed read in the console on every screen). Owner, PDL
 * 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima"; the choice not to ask is derived by the
 * coordinator on 07.12.2026 from that and from „Ekran ne traži oznake kartice koja nije javna", not an option the owner
 * chose. The second answer that stood here, the list of who owes a fee, is gone with its screen (Takmičari, phase 5d).
 */
export function useMayAskWhatWaits(): boolean {
  return usePermittedQueues().length > 0
}

/**
 * The queues this person may work in, in the order of `QUEUES`.
 *
 * BY THE RIGHT ITSELF AND NOT BY AN ADDRESS. A queue has no address since the old screens of the verification went,
 * and `useMayOpen` answers yes to an address the table has never heard of, which is every address outside
 * administration: asked by one, every queue would be open to everybody.
 */
export function usePermittedQueues(): Queue[] {
  const { role } = useRole()
  const may = useMay()

  return useMemo(() => QUEUES.filter((queue) => mayOpen(needForQueue(queue), role, may)), [role, may])
}

/**
 * The entities this person may open.
 *
 * All eight for the superadmin. For a moderator, those whose box is ticked, less the three
 * whose screens are the superadmin's alone so far (`needs.ts`) and less moderators themselves: assigning rights is the single thing the superadmin
 * cannot hand over (PDL P21), so that one has no box to tick and is answered by
 * the same table as everything else (needs.ts).
 *
 * The price list among them since 06.08.2026. It was left out because nothing
 * is created or removed on it and the section was about creating and removing;
 * what that produced was a screen in no section, which the panel had to link to
 * because nothing else did. The section is Podaci now, and a price list is
 * data.
 */
export function usePermittedEntities(): ListedEntity[] {
  const open = useMayOpen()

  return useMemo(
    () => ENTITY_FORMS.filter((entity) => open(entity.path)),
    [open],
  )
}
