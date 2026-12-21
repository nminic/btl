import { screen, waitFor, within } from '@testing-library/react'
import { expect } from 'vitest'
import { must } from './at'
import type { setupUser } from './user'

/**
 * THE CARD OF AN ITEM OF THE QUEUE OF TEAMS, OPENED THE WAY THE SCREEN „TIMOVI” OPENS IT.
 *
 * <p>Since phase 3 of that screen (the plan of 20.12.2026) the queue „Novi timovi” is gone and its cards are decided in the
 * window of one item, over the table at `administracija/timovi`. The cases that used to find a card in the list of the queue
 * find it here instead: the row whose text carries `of` is looked up in the table, its action is pressed (the name of a
 * proposal opens its window, „Odobri izmenu” and „Odobri logo” open the others), and the card is the list item of the window,
 * which is `PendingQueue` itself drawing the one item, so every button, field and sentence on it is the old card's own.
 *
 * <p>Waits for the table by its name, and for the window by its dialog role, so a case that arrives before the answers do
 * waits on them and not on the clock.
 */
export async function openTheCardOf(user: ReturnType<typeof setupUser>, of: RegExp): Promise<HTMLElement> {
  const table = await screen.findByRole('table', { name: 'Timovi (administracija)' })
  const named = within(table)
    .getAllByRole('row')
    .filter((one) => of.test(one.textContent ?? ''))
  /* A proposal and the team made of an earlier one can carry one name, and only the row that waits has a window to open. */
  const row = must(
    named.find((one) => within(one).queryByRole('button', { name: /^Odobri (predlog|izmenu|logo)/ }) !== null) ?? named[0],
    `a row of the table of teams for ${String(of)}`,
  )
  const action = within(row).queryByRole('button', { name: /^Odobri (predlog|izmenu|logo)/ })

  await user.click(action ?? must(within(row).getAllByRole('button')[0], 'the name of the proposal on its row'))

  const window = await screen.findByRole('dialog', { name: /^(Predlog tima|Izmena tima|Logo tima):/ })

  return must(within(window).getAllByRole('listitem')[0], 'the card in the window')
}

/**
 * THE CASES THAT PROPOSE A TEAM AS A MEMBER AND DECIDE IT AS THE ADMINISTRATION, in one visit.
 *
 * <p>The queue they decided in was open to a moderator. The screen „Timovi” is the superadmin's alone while the screens are
 * built (the owner, 19.12.2026), and a superadmin has no member number for good (PDL P21), so a case that begins as the member
 * who proposes switches the role the way the portal's own switch does, and then goes to the screen.
 */
export async function asTheSuperadmin(
  user: ReturnType<typeof setupUser>,
  router: { navigate: (to: string) => Promise<void> },
): Promise<void> {
  await user.selectOptions(await screen.findByLabelText('Uloga'), 'superadmin')
  /* Waited for by what the switch itself shows, so the navigation below is made as the superadmin and not before the role changed. */
  await waitFor(() => {
    expect(screen.getByLabelText('Uloga')).toHaveValue('superadmin')
  })
  await router.navigate('/sr/administracija/timovi')
}

/**
 * THE HEADING OF A CARD OF THE QUEUE OF TEAMS, found the way the screen „Timovi” shows it: in the window of its item.
 *
 * <p>A window that is already open and holds the heading answers at once (after a decision the window goes on to the next
 * item by itself, so the next card is already there). Otherwise every item that waits is opened in turn from its action in the
 * table (a proposal, a change and a logo each have one) and closed again until the heading is the one asked for, which is
 * what a reader would have to do to find a change whose card is headed by the name it asks for and not by the team's own.
 */
export async function theHeadingOfTheCard(user: ReturnType<typeof setupUser>, name: string): Promise<HTMLElement> {
  const windows = () => screen.queryAllByRole('dialog', { name: /^(Predlog tima|Izmena tima|Logo tima):/ })
  const inOpen = () => windows().map((one) => within(one).queryByRole('heading', { name })).find((one) => one !== null && one !== undefined)

  const already = inOpen()

  if (already !== undefined) {
    return already
  }

  const table = await screen.findByRole('table', { name: 'Timovi (administracija)' })

  for (const action of within(table).getAllByRole('button', { name: /^Odobri (predlog|izmenu|logo)/ })) {
    await user.click(action)
    await screen.findAllByRole('dialog', { name: /^(Predlog tima|Izmena tima|Logo tima):/ })

    const found = inOpen()

    if (found !== undefined) {
      return found
    }

    await user.click(within(must(windows()[0], 'the window just opened')).getByRole('button', { name: 'Zatvori' }))
  }

  return screen.findByRole('heading', { name })
}

/**
 * THE CARD OF AN ITEM, WHETHER ITS WINDOW IS ALREADY OPEN OR NOT: the list item of the open window when its text is the one asked
 * for, and otherwise the window is put away and the item's own is opened (`openTheCardOf`). For the cases that walk several cards
 * of one queue in turn and used to find each in the list they all stood in.
 */
export async function showTheCard(user: ReturnType<typeof setupUser>, of: RegExp): Promise<HTMLElement> {
  const open = screen.queryAllByRole('dialog', { name: /^(Predlog tima|Izmena tima|Logo tima):/ }).at(-1)

  if (open !== undefined) {
    const card = within(open).queryAllByRole('listitem')[0]

    if (card !== undefined && of.test(card.textContent ?? '')) {
      return card
    }

    await user.click(within(open).getByRole('button', { name: 'Zatvori' }))
  }

  return openTheCardOf(user, of)
}

/**
 * THE ROW OF A TEAM IN THE TABLE „TIMOVI”, WHICHEVER OF THE TWO VIEWS THE SCREEN OPENED ON.
 *
 * <p>The screen opens on „Zahteva akciju” when anything waits and on „Svi timovi” when nothing does (owner, 19.12.2026), so a
 * team that waits on nothing is not a row of the first view. The view „Svi timovi” is pressed when it is not the one on, and the
 * row is the one whose text carries `of`.
 */
export async function theRowOfTheTeam(user: ReturnType<typeof setupUser>, of: RegExp): Promise<HTMLElement> {
  await screen.findByRole('table', { name: 'Timovi (administracija)' })
  const all = await screen.findByRole('button', { name: /^Svi timovi \d+$/ })

  if (all.getAttribute('aria-pressed') !== 'true') {
    await user.click(all)
  }

  return must(
    within(await screen.findByRole('table', { name: 'Timovi (administracija)' }))
      .getAllByRole('row')
      .find((one) => of.test(one.textContent ?? '')),
    `a row of the table of teams for ${String(of)}`,
  )
}
