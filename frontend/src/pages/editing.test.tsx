import { configure, screen, within } from '@testing-library/react'
import { at, must } from '../test/at'
import { SLOW } from '../test/slow'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { theTableOfEvents } from '../test/theScreenOfEvents'
import { setupUser } from '../test/user'
import { fakeQueue } from '../test/fakeQueue'
import { vi } from 'vitest'

/* Several cases here draw a whole screen and walk it: up to 2,5 of the five seconds a case has by default,
   on the runner of 26.12.2026 (`test/slow.ts`). */
vi.setConfig({ testTimeout: SLOW })

/* THE SERVER'S TEAMS ARE IN FRONT OF EVERY CASE HERE since 23.11.2026, because the screens of teams
 * speak to routes (`POST /api/teams/direct`, `PUT` and `DELETE /api/teams/{id}`) and read the lists
 * again after a write instead of keeping the row in the session. `fakeQueue()` remembers what was
 * written and serves the two lists it changes. */
/* Every wait is given half of what a case is given (`admin/saveWhileSaving.test.tsx`), so a town that
   never arrives fails on its own assertion and not on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

let theServerOfTeams: { stop: () => void } | null = null

beforeEach(() => {
  theServerOfTeams = fakeQueue()
})

afterEach(() => {
  theServerOfTeams?.stop()
  theServerOfTeams = null
})

/**
 * THE TOWN OF A TEAM IS NOT A CELL ANY MORE (phase 3 of the screen „Timovi”, the plan of 20.12.2026: „Promena mesta i države u samoj
 * ćeliji” goes to the window „Podaci tima”, and „tabela je samo za čitanje”). The three cases that measured the cell through the
 * old screen of teams went with it; the cell itself (Enter, Escape, a value left as it was) is measured on its own in
 * `admin/entityForms.test.tsx`, and the window that took its place in `admin/teamTableScreen.test.tsx`.
 */
describe('changing data in administration', () => {
  it('changes the place of an event on its form and nowhere else', async () => {
    /* The town was a cell until 11.08.2026, and stopped being one when it began
       carrying the country it is in (forms/types.ts). A cell writes one field
       of one record, so a town corrected in the row left the event in the
       country of the town it used to be in, and no screen shows a country.
       The name beside it went the same way and for the same shape of reason,
       its address. */
    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    /* The table of the screen „Događaji” since phase 4, whose row is read and not written (the plan of 20.12.2026). */
    const table = await theTableOfEvents(setupUser())
    const row = at(within(table).getAllByRole('row'), 1)

    expect(within(row).queryByRole('button', { name: /^Mesto:/ })).toBeNull()
    expect(within(row).queryByRole('textbox')).toBeNull()
  })

  it('changes the name of an event on its form and nowhere else', async () => {
    /* Not in a cell, which is the whole of it. A cell writes one field of one
       record, and the address an event answers at is made out of its name and
       its day (entityForms.ts): renamed in the row, an event went on answering
       at the address of the name it used to have, and nothing said so. That the
       form writes the address again on every save is proved where it can be
       seen, on the category of a race (entityForms.test.tsx). */
    const user = setupUser()
    const server = serverThat(() => null)

    try {
      renderAt('/sr/administracija/dogadjaji', 'superadmin')

      const table = await theTableOfEvents(user)
      const row = at(within(table).getAllByRole('row'), 1)

      expect(within(row).queryByRole('button', { name: /^Događaj:/ })).toBeNull()

      await user.click(within(row).getByRole('button', { name: /^Podaci događaja: / }))

      const name = await screen.findByLabelText(/^Naziv događaja/)
      await user.clear(name)
      await user.type(name, 'Novi naziv trke')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })

      /* What the old list drew after the save was what this visit had written; the screen „Događaji” reads the server
         again, so what is asked is what went to it: the event under its new name, from the form and from nowhere else. */
      const sent = server.asked.filter((one) => one.init?.method === 'PUT' && /^\/api\/events\/\d+$/.test(one.path))

      expect(sent).toHaveLength(1)
      expect(JSON.parse(String(sent[0]?.init?.body)).name).toBe('Novi naziv trke')
    } finally {
      server.stop()
    }
  })
})

describe('the text of a competition', () => {
  /* **Read on the list of competitions** (owner, 07.09.2026): „Propozicije i Nagrade treba da se
     izlistavaju na ovoj strani, a ne kad se uđe u ligu". **And changed nowhere on it since
     21.11.2026** (PDL „Glava lista lige: na desktopu sve u jednom redu”): „male veze „Izmeni” kod
     Propozicija i Nagrada nestaju”, and the pencil in the head of the sheet leads to the form in the
     administration instead (`pages/league/leagueShowcase.test.tsx` holds where it leads). Until that
     day this block measured a box that was written in place, and each of its cases went with it.

     Every case below names the sheet of one competition and asks inside it. */
  const boxOf = async (name: RegExp) =>
    within(
      must(
        (await screen.findByRole('heading', { level: 2, name })).closest('article'),
        'the box of the competition',
      ),
    )

  it('is not shown while nobody has written it, and cannot be written here, by whoever runs it either', async () => {
    renderAt('/sr/lige?sezona=2027&liga=planinska-2027', 'superadmin')

    const box = await boxOf(/Planinska liga/)

    expect(box.queryByRole('heading', { name: 'Propozicije' })).not.toBeInTheDocument()
    expect(box.queryByRole('heading', { name: 'Nagrade' })).not.toBeInTheDocument()
    expect(box.queryByRole('button', { name: 'Izmeni' })).not.toBeInTheDocument()
    expect(box.queryByRole('textbox')).not.toBeInTheDocument()
  }, SLOW)

  it('is shown once it has been written, to a visitor and to whoever runs it alike, and offers no box to write in', async () => {
    for (const role of ['visitor', 'superadmin'] as const) {
      const { unmount } = renderAt('/sr/lige?sezona=2027', role)

      const box = await boxOf(/RunTrace liga/)

      expect(box.getByRole('heading', { name: 'Propozicije' })).toBeVisible()
      expect(box.getByRole('heading', { name: 'Nagrade' })).toBeVisible()
      expect(box.queryByRole('button', { name: 'Izmeni' }), role).not.toBeInTheDocument()
      expect(box.queryByRole('textbox'), role).not.toBeInTheDocument()
      unmount()
    }
  }, SLOW)
})

/* „CANCELS SENDING A RESULT BACK" STOOD HERE UNTIL R1 OF THE RESULTS FLOWS. It entered a result
   through the form and found it on the moderator's queue, both inside this browser's session, then
   opened the box that refuses it and gave the box up. The queue reads the server since R1 and the
   form's copy never reaches it, so the walk found no row and ran out its five seconds (CI, PR 502).
   What it measured, the box given up and nothing sent, is held in
   `pages/admin/resultsQueue.test.tsx`, „closes when the moderator gives it up, and sends nothing".
   And „leaves an already written competition text alone unless it is changed" stood under it until
   21.11.2026, when the box it pressed left the list of competitions (`pages/league/LeagueText.tsx`). */
