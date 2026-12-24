import { screen, waitFor, within } from '@testing-library/react'
import { must } from './at'
import type { Pressing } from './user'

/**
 * THE SCREEN „DOGAĐAJI” AS THE CASES OF THE OLD LIST READ IT, SINCE PHASE 4 (the plan of 20.12.2026, „Faza 4: prelaz”).
 *
 * <p>Until phase 4 the form of an event stood over the old list at `administracija/dogadjaji`, reached from a row's „Izmeni”
 * and left by „Nazad na spisak”. Since then the address is the screen „Događaji”, and the form is the window „Podaci
 * događaja” over its table (`EventTableWindows.tsx`): opened by „Novi događaj”, by the name of an event in its row, or by the
 * address (`?nov=`, `?izmena=`, `?kopija=`), and left by the window's „Zatvori”. The cases that used to walk the list walk
 * this instead, and what they measure of the form is the form's own.
 */

/** The window „Podaci događaja” (or „Novi događaj”, or „Kopija događaja”) as it stands. */
export async function theWindowOfTheEvent(): Promise<HTMLElement> {
  return screen.findByRole('dialog', { name: /^(Novi događaj|Podaci događaja: |Kopija događaja: )/ })
}

/** „Zatvori” of that window, which is the way out the old form's „Nazad na spisak” was. */
export async function theWayOutOfTheWindow(): Promise<HTMLElement> {
  return within(await theWindowOfTheEvent()).getByRole('button', { name: 'Zatvori' })
}

/**
 * The table of the screen, waited for by its name, in the view „Događaji”: the screen opens on „Zahteva akciju” where
 * something waits (the plan: „Ekran se otvara na „Zahteva akciju” kad nešto čeka”), and the old list had no such view.
 */
export async function theTableOfEvents(user: Pressing): Promise<HTMLElement> {
  /* In either language, so a case on `/en` walks the same table. */
  const table = await screen.findByRole('treegrid', { name: /^(Događaji \(administracija\)|Events \(administration\))$/ })
  const view = screen.getByRole('button', { name: /^(Događaji|Events)$/ })

  if (view.getAttribute('aria-pressed') !== 'true') {
    await user.click(view)
  }

  return table
}

/**
 * HOW MANY EVENTS OF THE SCREEN CARRY THIS NAME, in „Prošli” and „Predstojeći” both and over every year, which is what the
 * old list searched (it searched every event once a word was typed).
 */
export async function eventsCalled(user: Pressing, name: string): Promise<number> {
  await theTableOfEvents(user)

  let count = 0

  for (const period of ['past', 'upcoming']) {
    await user.selectOptions(screen.getByRole('combobox', { name: 'Period' }), period)

    const search = screen.getByRole('searchbox', { name: /^(Događaj, mesto ili član|Event, town or member)$/ })

    await user.clear(search)
    await user.type(search, name)
    count += screen.queryAllByRole('button', { name: `Podaci događaja: ${name}` }).length
  }

  return count
}

/**
 * THE ROW OF THE FIRST EVENT WHOSE NAME HOLDS THESE WORDS, brought onto the table by a search over both periods (the way the
 * old list was searched), and on this day where one is given (`dd.mm.gggg.`, as the column „Datum” writes it), because one
 * race is run in many seasons. Answers the name of the event in its row, which is the button that opens its window.
 */
export async function showTheEvent(user: Pressing, name: string, day?: string): Promise<HTMLElement> {
  await theTableOfEvents(user)

  /* TWO ROUNDS, THE FIRST OF WHICH WAITS FOR NOTHING (24.12.2026). One wait over both periods stood here, so an event
     that is still ahead cost the whole four seconds of the wait on „Prošli” before „Predstojeći” was so much as asked:
     measured 9,9 s for the case that opens one twice, and past the 20 s of its clock on CI. What is on the table as soon
     as the search is typed is taken at once; only where neither period shows it is each period waited on, as before. */
  for (const patience of [0, 4000]) {
    for (const period of ['past', 'upcoming']) {
      await user.selectOptions(screen.getByRole('combobox', { name: 'Period' }), period)

      /* Over every year, which is what the old list searched: „Prošli” opens on one season. */
      const year = screen.queryByRole('combobox', { name: /^(Godina|Year)$/ })

      if (year !== null) {
        await user.selectOptions(year, within(year).getByRole('option', { name: /^(Sve godine|All years)$/ }))
      }

      const search = screen.getByRole('searchbox', { name: /^(Događaj, mesto ili član|Event, town or member)$/ })

      await user.clear(search)
      await user.type(search, name)

      const found = () =>
        screen
          .queryAllByRole('button', { name: /^(Podaci događaja|Event data): / })
          .filter((one) => (one.textContent ?? '').includes(name))
          .filter((one) => day === undefined || (one.closest('tr')?.textContent ?? '').includes(day))

      /* Waited for: over every year the table draws a thousand events, and what was searched stands a while after the
         last letter (measured 21.12.2026: not there after one second on a loaded machine, there after a little more). */
      const there =
        patience === 0
          ? (found()[0] ?? null)
          : await waitFor(() => must(found()[0], `the name of ${name}`), { timeout: patience }).catch(() => null)

      if (there !== null) {
        return there
      }
    }
  }

  throw new Error(`no event of the screen is called ${name}${day === undefined ? '' : ` on ${day}`}`)
}

/** Opens the window „Podaci događaja” of that event from its row (`showTheEvent`). */
export async function openTheDataOf(user: Pressing, name: string, day?: string): Promise<HTMLElement> {
  await user.click(await showTheEvent(user, name, day))

  return theWindowOfTheEvent()
}

/** Opens the window „Podaci događaja” of the first event the table draws, where any event of a race will do. */
export async function openTheFirstEvent(user: Pressing): Promise<HTMLElement> {
  await theTableOfEvents(user)
  await user.click(must(screen.getAllByRole('button', { name: /^Podaci događaja: / })[0], 'the first event of the table'))

  return theWindowOfTheEvent()
}

/**
 * THE WINDOW OF THE COMMENTS THAT WAIT ON ONE EVENT, opened from the work list of the screen „Događaji” the way the
 * administration opens it since phase 2 (PDL „Događaji faza 2”, (a)): the view „Zahteva akciju” with the kind „Komentari”,
 * and the first event that has one. The comments were decided on the queue „Komentari” until phase 4; the card in the window
 * is that queue's own (`PendingQueue`), so every button, box and sentence on it is the old card's.
 */
export async function openTheWaitingComments(user: Pressing): Promise<HTMLElement> {
  await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })
  await user.click(must(screen.getAllByRole('button', { name: /^Komentari na čekanju: / })[0], 'an event with a comment waiting'))

  return screen.findByRole('dialog', { name: /^Komentari na čekanju: / })
}

/** The work list of the screen „Događaji” with only the comments chosen, where the cases of the old queue „Komentari” begin. */
export const THE_COMMENTS_WAITING = '/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari'
